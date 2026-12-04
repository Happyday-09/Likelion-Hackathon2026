import { RequestError } from '../../shared/request-error.js';

const apiOrigin = 'https://api.github.com';
const limit = 30;
const readmeLimit = 30_000;

export function repositoryCredential(value, { personal = false } = {}) {
  if (!personal && (value === undefined || value === null || value === '')) return undefined;
  const format = personal
    ? /^(?:ghp_[a-zA-Z0-9]{20,200}|github_pat_[a-zA-Z0-9_]{20,200}|[a-fA-F0-9]{40})$/
    : /^(?:gh[pousr]_[a-zA-Z0-9]{20,200}|github_pat_[a-zA-Z0-9_]{20,200}|[a-fA-F0-9]{40})$/;
  if (typeof value !== 'string' || /\s/.test(value) || !format.test(value)) {
    throw new RequestError(personal ? 400 : 503, personal
      ? 'GitHub 개인 액세스 토큰 형식을 확인해 주세요.'
      : '서버의 GitHub 인증 설정을 확인해 주세요.');
  }
  return value;
}

function parseRepository(input) {
  const value = typeof input === 'string' ? input.trim() : '';
  const match = /^(?:https?:\/\/github\.com\/|github\.com\/)?([a-z\d][a-z\d-]{0,38})\/([a-z\d_.-]{1,100})\/?$/i.exec(value);
  const name = match?.[2].replace(/\.git$/i, '');
  if (!name || name === '.' || name === '..') {
    throw new RequestError(400, 'owner/repo 또는 GitHub 저장소 주소를 입력해 주세요.');
  }
  return `${match[1]}/${name}`;
}

async function getGithub(path, { token, missingStatus } = {}) {
  let response;
  try {
    response = await fetch(`${apiOrigin}${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'DevLog-Mockup',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new RequestError(502, 'GitHub에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  }
  if (missingStatus && response.status === missingStatus) return null;
  if (response.status === 404) {
    const message = token
      ? 'GitHub 저장소를 찾지 못했습니다. 저장소 주소와 토큰의 접근 권한을 확인해 주세요.'
      : '공개 GitHub 저장소를 찾지 못했습니다. 저장소 주소를 확인해 주세요.';
    throw new RequestError(404, message);
  }
  if (response.status === 401) {
    throw new RequestError(401, 'GitHub 인증에 실패했습니다. 토큰이 유효하며 만료되지 않았는지 확인해 주세요.');
  }
  if (response.status === 429) {
    throw new RequestError(429, 'GitHub API 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
  }
  if (response.status === 403) {
    const rateLimited = response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after');
    const details = rateLimited ? null : await response.json().catch(() => null);
    const rateLimitMessage = typeof details?.message === 'string' && /\brate limit\b/i.test(details.message);
    if (rateLimited || rateLimitMessage) {
      throw new RequestError(429, 'GitHub API 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.');
    }
    throw new RequestError(403, 'GitHub 접근이 거부되었습니다. 저장소 권한과 토큰 설정을 확인해 주세요.');
  }
  if (!response.ok) {
    throw new RequestError(502, 'GitHub에서 기록을 불러오지 못했습니다.');
  }
  return response.json();
}

function activity(entry) {
  return {
    id: entry.number,
    title: entry.title,
    author: entry.user?.login ?? '알 수 없음',
    authorLogin: entry.user?.login ?? null,
    date: entry.created_at,
    url: entry.html_url,
    state: entry.state,
  };
}

function referencedIssues(pull, repoName) {
  const references = pull.body?.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/gi) ?? [];
  return Array.from(references)
    .filter((match) => !match[1] || match[1].toLowerCase() === repoName.toLowerCase())
    .map((match) => Number(match[2]));
}

export async function loadRepository(input, { token, allowPrivate = false } = {}) {
  const slug = parseRepository(input);
  const endpoint = `/repos/${slug}`;
  const repo = await getGithub(endpoint, { token });
  const isPublic = repo.private === false && (repo.visibility === undefined || repo.visibility === 'public');
  if (!isPublic && !allowPrivate) {
    throw new RequestError(404, '공개 GitHub 저장소를 찾지 못했습니다.');
  }
  const [readme, commits, pulls, issues] = await Promise.all([
    getGithub(`${endpoint}/readme`, { token, missingStatus: 404 }),
    getGithub(`${endpoint}/commits?per_page=${limit}`, { token, missingStatus: 409 }),
    getGithub(`${endpoint}/pulls?state=all&sort=created&direction=desc&per_page=${limit}`, { token, missingStatus: 410 }),
    getGithub(`${endpoint}/issues?state=all&sort=created&direction=desc&per_page=100`, { token, missingStatus: 410 }),
  ]);
  const readmeText = readme?.encoding === 'base64'
    ? Buffer.from(readme.content ?? '', 'base64').toString('utf8')
    : '';
  const readmeTruncated = readmeText.length > readmeLimit;
  return {
    source: 'github',
    project: {
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description ?? '',
      url: repo.html_url,
      private: !isPublic,
      readme: readmeTruncated
        ? `${readmeText.slice(0, readmeLimit)}\n\n[README 일부만 표시]`
        : readmeText,
      readmeTruncated,
      defaultBranch: repo.default_branch,
    },
    commits: (commits ?? []).map((commit) => ({
      id: commit.sha,
      title: commit.commit.message.split('\n')[0],
      author: commit.author?.login ?? commit.commit.author?.name ?? '알 수 없음',
      authorLogin: commit.author?.login ?? null,
      date: commit.commit.author?.date ?? commit.commit.committer?.date,
      url: commit.html_url,
    })),
    pulls: (pulls ?? []).map((pull) => ({
      ...activity(pull),
      state: pull.merged_at ? 'merged' : pull.state,
      closesIssues: pull.merged_at ? referencedIssues(pull, repo.full_name) : [],
    })),
    issues: (issues ?? []).filter((entry) => !entry.pull_request).slice(0, limit).map((issue) => ({
      ...activity(issue),
      labels: issue.labels.map((label) => label.name),
    })),
    aiRecords: [],
    scope: 'GitHub API · 기본 브랜치 최근 커밋·PR 각 최대 30건, 최근 이슈 API 응답 100건 중 PR을 제외한 최대 30건',
  };
}
