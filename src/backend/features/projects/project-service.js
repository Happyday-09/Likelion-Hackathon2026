import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { normalizeAgentHistory } from '../../shared/agent-history.js';
import { RequestError } from '../../shared/request-error.js';
import { buildReport } from '../final-say/report.js';
import { repositoryCredential } from '../github/github-client.js';
import { createFinalSayService } from '../final-say/session-service.js';
import { calculateCodeChange, calculatePromptImprovement } from './metrics.js';

const day = 24 * 60 * 60;
const defaultInviteDuration = day;
const defaultEvaluatorDuration = 7 * day;
const credentialPattern = /^[A-Za-z0-9_-]{43}$/;

export function newCredential() {
  return randomBytes(32).toString('base64url');
}

export function credentialKey(value) {
  return typeof value === 'string' && credentialPattern.test(value)
    ? createHash('sha256').update(value).digest('hex')
    : null;
}

function requiredText(value, maxLength, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new RequestError(400, `${label} 입력은 ${maxLength}자 이내여야 합니다.`);
  }
  return value.trim();
}

function expiry(duration, fallback, maxDuration) {
  const seconds = duration ?? fallback;
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > maxDuration) {
    throw new RequestError(400, `유효 기간은 1~${maxDuration}초로 입력해 주세요.`);
  }
  return new Date(Date.now() + seconds * 1_000).toISOString();
}

function isActive(grant) {
  return grant && Date.parse(grant.expiresAt) > Date.now();
}

function memberProfile({ displayName, githubLogin }, role) {
  const name = requiredText(displayName, 80, '표시 이름');
  const login = githubLogin == null ? null : requiredText(githubLogin, 39, 'GitHub 로그인');
  if (login && !/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(login)) {
    throw new RequestError(400, 'GitHub 로그인 형식이 올바르지 않습니다.');
  }
  return { id: randomUUID(), displayName: name, githubLogin: login, role };
}

function repositoryFor(project, role) {
  const repository = project.repository;
  if (!repository || (role === 'evaluator' && repository.project.private !== false)) return null;
  return repository;
}

function projectView(project, role) {
  return {
    id: project.id,
    name: project.name,
    createdAt: project.createdAt,
    members: Array.from(project.members.values()),
    repository: repositoryFor(project, role)?.project ?? null,
  };
}

function publicationLinks(links = []) {
  if (!Array.isArray(links) || links.length > 10) {
    throw new RequestError(400, '증빙 링크는 최대 10개까지 입력할 수 있습니다.');
  }
  return [...new Set(links.map((value) => {
    const link = requiredText(value, 2_048, '증빙 링크');
    const url = URL.parse(link);
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new RequestError(400, '증빙 링크는 HTTP 또는 HTTPS 주소여야 합니다.');
    }
    return url.href;
  }))];
}

function hidePrivateRepositoryLinks(publication, privateRepos) {
  if (!privateRepos.size) return publication;
  return {
    ...publication,
    links: publication.links.filter((link) => {
      const url = new URL(link);
      const host = url.hostname.replace(/^www\./, '').replace(/\.$/, '');
      if (!['github.com', 'api.github.com', 'raw.githubusercontent.com'].includes(host)) return true;
      let path;
      try {
        path = decodeURIComponent(url.pathname).toLowerCase();
      } catch {
        return false;
      }
      const start = host === 'api.github.com' ? 2 : 1;
      const slug = path.split('/').slice(start, start + 2).join('/').replace(/\.git$/, '');
      return !privateRepos.has(slug);
    }),
  };
}

export function createProjectService({ generate, loadRepo, githubToken } = {}) {
  const projects = new Map();
  const finalSay = createFinalSayService({ generate });
  const evaluatorSecret = randomBytes(32);

  function evaluatorToken(code) {
    return createHmac('sha256', evaluatorSecret).update(code).digest('base64url');
  }

  function getProject(projectId) {
    const project = projects.get(projectId);
    if (!project) throw new RequestError(404, '팀 프로젝트를 찾을 수 없습니다.');
    return project;
  }

  function registerMember(project, member) {
    const token = newCredential();
    project.members.set(member.id, member);
    project.memberTokens.set(credentialKey(token), member.id);
    return { project: projectView(project, member.role), member, token };
  }

  function createProject({ name, displayName, githubLogin }) {
    const member = memberProfile({ displayName, githubLogin }, 'owner');
    const project = {
      id: randomUUID(),
      name: requiredText(name, 120, '프로젝트 이름'),
      createdAt: new Date().toISOString(),
      members: new Map(),
      memberTokens: new Map(),
      invites: new Map(),
      evaluatorCodes: new Map(),
      evaluatorTokens: new Map(),
      sessions: new Map(),
      repository: null,
      repositoryDetails: null,
      privateRepos: new Set(),
    };
    projects.set(project.id, project);
    return registerMember(project, member);
  }

  function authorize(project, token) {
    return authorizeKey(project, credentialKey(token));
  }

  function authorizeKey(project, key) {
    const member = project.members.get(project.memberTokens.get(key));
    if (member) return { role: member.role, member };
    const grant = project.evaluatorCodes.get(project.evaluatorTokens.get(key));
    if (isActive(grant)) return { role: 'evaluator' };
    throw new RequestError(401, '팀 프로젝트 접근 권한을 확인해 주세요.');
  }

  function issueInvite(project, { expiresInSeconds }) {
    const expiresAt = expiry(expiresInSeconds, defaultInviteDuration, 7 * day);
    const code = newCredential();
    project.invites.set(credentialKey(code), { expiresAt });
    return { code, expiresAt };
  }

  function joinProject(project, { code, displayName, githubLogin }) {
    const key = credentialKey(code);
    if (!isActive(project.invites.get(key))) {
      throw new RequestError(401, '초대 코드가 유효하지 않거나 만료되었습니다.');
    }
    const member = memberProfile({ displayName, githubLogin }, 'member');
    const login = member.githubLogin?.toLowerCase();
    if (login && Array.from(project.members.values()).some((profile) => profile.githubLogin?.toLowerCase() === login)) {
      throw new RequestError(409, '팀에 이미 등록된 GitHub 로그인입니다.');
    }
    project.invites.delete(key);
    return registerMember(project, member);
  }

  function issueEvaluatorCode(project, { expiresInSeconds }) {
    const expiresAt = expiry(expiresInSeconds, defaultEvaluatorDuration, 30 * day);
    const code = newCredential();
    const id = randomUUID();
    const key = credentialKey(code);
    const tokenKey = credentialKey(evaluatorToken(code));
    project.evaluatorCodes.set(key, { id, expiresAt, tokenKey });
    project.evaluatorTokens.set(tokenKey, key);
    return { id, code, expiresAt };
  }

  function revokeEvaluatorCode(project, codeId) {
    const entry = Array.from(project.evaluatorCodes).find(([, { id }]) => id === codeId);
    if (!entry) throw new RequestError(404, '평가 코드를 찾을 수 없습니다.');
    const [key, { tokenKey }] = entry;
    project.evaluatorCodes.delete(key);
    project.evaluatorTokens.delete(tokenKey);
  }

  function listEvaluatorCodes(project) {
    return Array.from(project.evaluatorCodes.values())
      .filter(isActive)
      .map(({ id, expiresAt }) => ({ id, expiresAt }));
  }

  function evaluatorAccess(project, { code }) {
    const grant = project.evaluatorCodes.get(credentialKey(code));
    if (!isActive(grant)) throw new RequestError(401, '평가 코드가 유효하지 않거나 만료되었습니다.');
    return {
      project: projectView(project, 'evaluator'), role: 'evaluator', token: evaluatorToken(code), expiresAt: grant.expiresAt,
    };
  }

  async function attachRepository(project, { repo, repositoryToken }) {
    const personal = repositoryToken !== undefined;
    const token = repositoryCredential(personal ? repositoryToken : githubToken, { personal });
    const repository = await loadRepo(repo, { token, allowPrivate: personal });
    const { project: details, commits, pulls, issues, scope } = repository;
    const { name, fullName, url, description, defaultBranch } = details;
    const sameRepo = fullName?.toLowerCase() === project.repository?.project.fullName?.toLowerCase();
    const hasEvidence = Array.from(project.sessions.values()).some(({ evidence, publication }) =>
      Array.from(evidence.values()).some(({ link }) => link) || publication?.entries.some(({ link }) => link),
    );
    if (project.repository && !sameRepo && hasEvidence) {
      throw new RequestError(409, '연결된 GitHub 증빙을 해제한 뒤 저장소를 바꿔 주세요.');
    }
    if (fullName) {
      if (details.private === false) project.privateRepos.delete(fullName.toLowerCase());
      else project.privateRepos.add(fullName.toLowerCase());
    }
    project.repositoryDetails = repository;
    project.repository = {
      project: { name, fullName, url, description, defaultBranch, private: details.private !== false },
      commits, pulls, issues, scope,
    };
    return { project: projectView(project, 'owner') };
  }

  function createSession(project, member, input) {
    const session = finalSay.createSession(input);
    const record = { memberId: member.id, createdAt: new Date().toISOString(), publication: null, evidence: new Map() };
    project.sessions.set(session.id, record);
    return sessionView(session, record);
  }

  function getOwnSession(project, member, sessionId) {
    const record = project.sessions.get(sessionId);
    if (record?.memberId !== member.id) throw new RequestError(404, 'Final Say 세션을 찾을 수 없습니다.');
    return finalSay.getSession(sessionId);
  }

  function sessionView(session, { createdAt, publication, evidence }) {
    return {
      ...session, createdAt, publishedAt: publication?.publishedAt ?? null,
      entries: session.entries.map((entry) => ({ ...entry, ...evidence.get(entry.id) })),
    };
  }

  function ownSessionView(project, session) {
    return sessionView(session, project.sessions.get(session.id));
  }

  function listOwnSessions(project, member) {
    return Array.from(project.sessions)
      .filter(([, record]) => record.memberId === member.id)
      .map(([id, record]) => {
        const { tool, entries } = finalSay.getSession(id);
        return {
          id, tool, entryCount: entries.length, createdAt: record.createdAt, publishedAt: record.publication?.publishedAt ?? null,
        };
      });
  }

  function deleteSession(project, session) {
    finalSay.deleteSession(session.id);
    project.sessions.delete(session.id);
  }

  function reviewAnswer(session, answerId, input) {
    const entry = finalSay.reviewAnswer(session, answerId, input);
    entry.reviewedAt = new Date().toISOString();
    return entry;
  }

  function updateEvidence(project, session, answerId, { link, codeComparison, promptComparison }) {
    if (!session.entries.some(({ id }) => id === answerId)) throw new RequestError(404, '검토할 답변을 찾을 수 없습니다.');
    const evidence = project.sessions.get(session.id).evidence;
    const previous = evidence.get(answerId);
    const next = {
      link: link === undefined ? previous?.link ?? null : repositoryLink(project.repository, link),
      metrics: {
        codeChange: codeComparison === undefined ? previous?.metrics.codeChange ?? null : calculateCodeChange(codeComparison),
        promptImprovement: promptComparison === undefined
          ? previous?.metrics.promptImprovement ?? null
          : calculatePromptImprovement(promptComparison),
      },
    };
    evidence.set(answerId, next);
    return { answerId, ...next };
  }

  function publishSession(project, { id, tool, entries }, { links, answerIds }) {
    const record = project.sessions.get(id);
    const reviewed = entries.filter(({ review }) => review);
    const selected = selectReviews(reviewed, answerIds);
    if (!selected.length) throw new RequestError(400, '판단을 한 건 이상 확정한 뒤 평가용으로 공유해 주세요.');
    const publication = structuredClone({
      id, memberId: record.memberId, tool, createdAt: record.createdAt,
      publishedAt: new Date().toISOString(), links: publicationLinks(links),
      entries: selected.map(({ id: answerId, review, reviewedAt }) => ({
        id: answerId, review, reviewedAt, ...record.evidence.get(answerId),
      })),
      report: buildReport(selected),
    });
    record.publication = publication;
    return publication;
  }

  function unpublishSession(project, session) {
    project.sessions.get(session.id).publication = null;
  }

  function publishedData(project, role) {
    const repository = repositoryFor(project, role);
    const publications = Array.from(project.sessions.values(), ({ publication }) => publication).filter(Boolean);
    return {
      project: projectView(project, role),
      publications: role === 'evaluator'
        ? publications.map((publication) => hidePrivateRepositoryLinks({
          ...publication,
          entries: publication.entries.map((entry) => repository ? entry : { ...entry, link: null }),
        }, project.privateRepos))
        : publications,
      repository,
    };
  }

  function ownAnalyticsSessions(project, member) {
    return Array.from(project.sessions)
      .filter(([, record]) => record.memberId === member.id)
      .map(([id, record]) => {
        const session = finalSay.getSession(id);
        return {
          id, tool: session.tool, memberId: record.memberId, createdAt: record.createdAt,
          entries: session.entries.map(({ id: answerId, review, reviewedAt }) => ({
            id: answerId, review, reviewedAt, ...record.evidence.get(answerId),
          })),
        };
      });
  }

  async function interview(input, report, cases, task = 'interview') {
    const message = requiredText(input.message, 4_000, '면접 질문');
    const history = input.history === undefined ? undefined : normalizeAgentHistory(input.history);
    if (typeof generate !== 'function') throw new RequestError(503, 'Final Say AI 기능이 연결되지 않았습니다.');
    let reply;
    try {
      reply = await generate(task, structuredClone({ message, report, cases, ...(history && { history }) }));
    } catch {
      throw new RequestError(502, 'Final Say AI 응답을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
    if (typeof reply !== 'string' || !reply.trim()) {
      throw new RequestError(502, 'Final Say 면접 에이전트 응답 형식이 올바르지 않습니다.');
    }
    return reply;
  }

  return {
    createProject, getProject, authorize, authorizeKey, projectView, issueInvite, joinProject, issueEvaluatorCode,
    revokeEvaluatorCode, listEvaluatorCodes, evaluatorAccess, attachRepository, createSession, getOwnSession,
    listOwnSessions, ownSessionView, ownAnalyticsSessions, deleteSession, updateEvidence, publishSession, unpublishSession,
    publishedData, interview,
    analyzeSession: finalSay.analyzeSession,
    reviewAnswer,
    coachSession: finalSay.coachSession,
  };
}

function selectReviews(reviewed, answerIds) {
  if (answerIds === undefined) return reviewed;
  if (!Array.isArray(answerIds) || answerIds.length > reviewed.length ||
    !answerIds.every((answerId) => reviewed.some(({ id }) => id === answerId))) {
    throw new RequestError(400, '평가용으로 공유할 확정 답변 ID를 확인해 주세요.');
  }
  const selectedIds = new Set(answerIds);
  return reviewed.filter(({ id }) => selectedIds.has(id));
}

function repositoryLink(repository, link) {
  if (link === null) return null;
  const collection = { commit: 'commits', pull: 'pulls', issue: 'issues' }[link?.type];
  if (!['commits', 'pulls', 'issues'].includes(collection) ||
    !['string', 'number'].includes(typeof link?.id)) {
    throw new RequestError(400, '연결할 GitHub 활동의 종류와 ID를 입력해 주세요.');
  }
  const target = repository?.[collection]?.find(({ id }) => String(id) === String(link.id));
  if (!target) throw new RequestError(400, '연결된 저장소의 최근 GitHub 활동에서 증빙을 선택해 주세요.');
  return { type: link.type, id: target.id };
}
