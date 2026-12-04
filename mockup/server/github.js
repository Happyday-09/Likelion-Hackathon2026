const apiOrigin = 'https://api.github.com';
const limit = 30;
const readmeLimit = 30_000;

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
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

async function getGithub(path, missingStatus) {
  let response;
  try {
    response = await fetch(`${apiOrigin}${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'DevLog-Mockup',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new RequestError(502, 'GitHub에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  }
  if (missingStatus && response.status === missingStatus) return null;
  if (response.status === 404) {
    throw new RequestError(404, '공개 GitHub 저장소를 찾지 못했습니다. 저장소 주소를 확인해 주세요.');
  }
  if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
    throw new RequestError(429, 'GitHub API 요청 한도에 도달했습니다. 잠시 후 다시 시도하거나 샘플을 열어 주세요.');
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

export async function loadRepository(input) {
  const slug = parseRepository(input);
  const endpoint = `/repos/${slug}`;
  const repo = await getGithub(endpoint);
  const [readme, commits, pulls, issues] = await Promise.all([
    getGithub(`${endpoint}/readme`, 404),
    getGithub(`${endpoint}/commits?per_page=${limit}`, 409),
    getGithub(`${endpoint}/pulls?state=all&sort=created&direction=desc&per_page=${limit}`, 410),
    getGithub(`${endpoint}/issues?state=all&sort=created&direction=desc&per_page=100`, 410),
  ]);
  const readmeText = readme?.encoding === 'base64'
    ? Buffer.from(readme.content ?? '', 'base64').toString('utf8')
    : '';
  return {
    source: 'github',
    project: {
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description ?? '',
      url: repo.html_url,
      readme: readmeText.length > readmeLimit
        ? `${readmeText.slice(0, readmeLimit)}\n\n[README 일부만 표시]`
        : readmeText,
      defaultBranch: repo.default_branch,
    },
    commits: (commits ?? []).map((commit) => ({
      id: commit.sha,
      title: commit.commit.message.split('\n')[0],
      author: commit.author?.login ?? commit.commit.author?.name ?? '알 수 없음',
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
