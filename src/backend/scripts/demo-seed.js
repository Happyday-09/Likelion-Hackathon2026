import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { accounts, personalName, personalSessions, referenceRepo, teamName, teamSessions } from './demo-data.js';

const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('유효한 API 포트를 입력해 주세요.');
const origin = `http://127.0.0.1:${port}/api`;
const password = 'DevfolioDemo26!'; // Only for the local demonstration accounts.
const stateDir = join(homedir(), '.cache', 'devfolio-local-demo', port === 8787 ? '' : String(port));
const activeAccounts = {};

async function api(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(origin + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    const error = new Error(method + ' ' + path + ' (' + response.status + ') ' + (details.error ?? ''));
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

async function signIn(key, profile) {
  const { name, email, role, bio } = profile;
  const credentials = { email, password, role };
  let auth;
  try {
    auth = await api('/accounts/login', { method: 'POST', body: credentials });
  } catch (error) {
    if (error.status !== 401) throw error;
    auth = await api('/accounts/signup', { method: 'POST', body: { ...credentials, name } });
  }
  const { token } = auth;
  activeAccounts[key] = { token };
  if (!auth.account.bio) await api('/accounts/me', { method: 'PATCH', token, body: { bio } });
  Object.assign(activeAccounts[key], await api('/accounts/workspace', { token }));
}

async function ensureFolder(account, name) {
  const existing = account.folders.find((folder) => folder.name === name);
  if (existing) return existing.id;
  const { folder } = await api('/accounts/folders', { method: 'POST', token: account.token, body: { name } });
  account.folders.push(folder);
  return folder.id;
}

// Creating a project/member and saving its access in the account are two API calls.
// Keep only the pending demo grant until the second call succeeds, including across retries.
async function ensureProject(account, key, existing, settings, createGrant) {
  const journal = join(stateDir, key + '.json');
  if (existing) {
    if (Object.entries(settings).some(([field, value]) => existing[field] !== value)) {
      await api('/accounts/projects/' + existing.project.id, { method: 'PATCH', token: account.token, body: settings });
    }
    await rm(journal, { force: true });
    return existing;
  }

  async function register(grant) {
    return (await api('/accounts/projects/' + grant.projectId, { method: 'PUT', token: account.token,
      body: { projectToken: grant.token, ...settings } })).entry;
  }
  let pending;
  try {
    pending = JSON.parse(await readFile(journal, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (pending) {
    try {
      const entry = await register(pending);
      await rm(journal);
      return entry;
    } catch (error) {
      // The API stores its projects in memory. A server restart invalidates a saved grant.
      if (![401, 404].includes(error.status)) throw error;
    }
  }
  const result = await createGrant();
  const grant = { projectId: result.project.id, token: result.token };
  const temp = journal + '.' + process.pid;
  await writeFile(temp, JSON.stringify(grant), { mode: 0o600, flag: 'wx' });
  await rename(temp, journal);
  const entry = await register(grant);
  await rm(journal);
  return entry;
}

async function ownedProject(name, key, settings) {
  const lead = activeAccounts.lead;
  const existing = lead.projects.find((item) => item.project.name === name && item.role === 'owner');
  return ensureProject(lead, key, existing, settings, () => api('/projects', { method: 'POST',
    body: { name, displayName: accounts.lead.name } }));
}

async function ensureSessions(projectId, specs) {
  const path = '/projects/' + projectId + '/sessions';
  for (const spec of specs) {
    const { token } = activeAccounts[spec.author];
    const raw = spec.entries.map(({ prompt, answer }) => ({ prompt, answer }));
    const { sessions } = await api(path, { token });
    let session;
    for (const summary of sessions.filter((s) => s.tool === spec.tool && s.entryCount === raw.length)) {
      const candidate = await api(path + '/' + summary.id, { token });
      if (candidate.entries.every((e, i) => e.prompt === raw[i].prompt && e.answer === raw[i].answer)) {
        session = candidate;
        break;
      }
    }
    session ??= await api(path, { method: 'POST', token, body: { tool: spec.tool, entries: raw } });
    const sessionPath = path + '/' + session.id;
    const shared = [];
    for (const [i, entry] of session.entries.entries()) {
      const { review, evidence, share } = spec.entries[i];
      const answerPath = sessionPath + '/answers/' + entry.id;
      if (review && !entry.review) await api(answerPath, { method: 'PATCH', token, body: review });
      if (evidence && !entry.metrics) await api(answerPath + '/evidence', { method: 'PATCH', token, body: evidence });
      if (share) shared.push(entry.id);
    }
    if (shared.length && !session.publishedAt) {
      await api(sessionPath + '/publication', { method: 'PUT', token, body: { answerIds: shared } });
    }
  }
}

async function seed(verbose) {
  for (const [key, profile] of Object.entries(accounts)) await signIn(key, profile);
  const { lead, member, review } = activeAccounts;
  const team = await ownedProject(teamName, 'team-owner', {
    category: 'team', favorite: true, folderId: await ensureFolder(lead, '캠퍼스 해커톤'),
  });
  const projectId = team.project.id;
  const projectPath = '/projects/' + projectId;
  const teammate = await ensureProject(member, 'team-member', member.projects.find((e) => e.project.id === projectId),
    { category: 'team', favorite: true, folderId: await ensureFolder(member, '팀 활동') }, async () => {
      const { code } = await api(projectPath + '/invites', { method: 'POST', token: lead.token, body: {} });
      return api(projectPath + '/join', { method: 'POST', body: { code, displayName: accounts.member.name } });
    });
  const evaluation = await ensureProject(review, 'team-evaluator', review.projects.find((e) => e.project.id === projectId),
    { category: 'team', favorite: true, folderId: await ensureFolder(review, '캠퍼스 해커톤 심사') }, async () => {
      const { code } = await api(projectPath + '/evaluator-codes', { method: 'POST', token: lead.token,
        body: { expiresInSeconds: 30 * 24 * 60 * 60 } });
      return api(projectPath + '/evaluator-access', { method: 'POST', body: { code } });
    });
  if (!evaluation.favoriteMemberIds.includes(teammate.memberId)) {
    await api('/accounts/projects/' + projectId + '/members/' + teammate.memberId + '/favorite',
      { method: 'PUT', token: review.token, body: { favorite: true } });
  }
  await ensureSessions(projectId, teamSessions);
  const personal = await ownedProject(personalName, 'personal-owner', { category: 'personal',
    folderId: await ensureFolder(lead, '개인 실험') });
  await ensureSessions(personal.project.id, personalSessions);
  if (!team.project.repository) {
    try {
      await api(projectPath + '/repository', { method: 'PUT', token: lead.token, body: { repo: referenceRepo } });
    } catch (error) {
      if (![401, 403, 404, 429, 502, 503].includes(error.status)) throw error;
      console.warn('시연용 GitHub 저장소 연결을 건너뜁니다.', error.message);
    }
  }
  const report = await api(projectPath + '/report', { token: review.token });
  if (verbose) console.log(JSON.stringify({ team: { id: projectId, name: teamName }, personal: { id: personal.project.id, name: personalName },
    publicCounts: report.counts, decisions: report.decisions, metrics: report.metrics, repository: report.project.repository?.fullName }, null, 2));
}

export async function seedDemo({ verbose = true } = {}) {
  await mkdir(stateDir, { recursive: true, mode: 0o700 });
  const lock = join(stateDir, 'running');
  try {
    await writeFile(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const pid = Number(await readFile(lock, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('다른 시드가 시작 중입니다. 잠시 후 재실행하세요.');
    try {
      process.kill(pid, 0);
    } catch (check) {
      if (check.code !== 'ESRCH') throw check;
      await rm(lock);
      return seedDemo({ verbose });
    }
    throw new Error('다른 데모 시드가 실행 중입니다.');
  }
  try {
    await seed(verbose);
  } finally {
    await Promise.allSettled(Object.values(activeAccounts).map(({ token }) => api('/accounts/logout', { method: 'POST', token })));
    await rm(lock, { force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDemo().catch((error) => {
    console.error('데모 시드 실패 —', error.message);
    process.exitCode = 1;
  });
}
