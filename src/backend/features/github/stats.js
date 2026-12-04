import { RequestError } from '../../shared/request-error.js';

export const categories = ['코드 생성', '디버깅', '아키텍처 설계'];

const relatedCollections = { commit: 'commits', pull: 'pulls', issue: 'issues' };

function metric(value, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
}

function text(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function average(values) {
  const available = values.filter((value) => value !== null);
  if (!available.length) return null;
  return Math.round(10 * available.reduce((sum, value) => sum + value, 0) / available.length) / 10;
}

function coreBug(issue) {
  const labels = (Array.isArray(issue.labels) ? issue.labels : []).map((label) => String(label).toLowerCase());
  const isBug = labels.some((label) => /\bbug\b|버그/.test(label));
  const isPriority = labels.some((label) => /critical|high|\bp[01]\b|핵심|긴급/.test(label));
  return issue.state === 'closed' && isBug && isPriority;
}

export function getStats(data) {
  const { commits, pulls, issues, aiRecords } = data;
  const authors = new Set([...commits, ...pulls, ...aiRecords].map((item) => item.author).filter(Boolean));
  const coreIssues = new Set(issues.filter(coreBug).map((issue) => String(issue.id)));
  return {
    categories: categories.map((name) => {
      const count = aiRecords.filter((record) => record.category === name).length;
      return { name, count, percent: aiRecords.length ? Math.round(1_000 * count / aiRecords.length) / 10 : 0 };
    }),
    members: [...authors].map((name) => {
      const ownPulls = pulls.filter((pull) => pull.author === name);
      const fixes = new Set(ownPulls
        .filter((pull) => pull.state === 'merged')
        .flatMap((pull) => Array.isArray(pull.closesIssues) ? pull.closesIssues : [])
        .map(String)
        .filter((id) => coreIssues.has(id)));
      const records = aiRecords.filter((record) => record.author === name);
      return {
        name,
        commits: commits.filter((commit) => commit.author === name).length,
        pulls: ownPulls.length,
        coreBugs: fixes.size,
        promptScore: average(records.map((record) => record.promptScore)),
        codeChangeRate: average(records.map((record) => record.codeChangeRate)),
      };
    }).sort((first, second) => second.commits - first.commits || second.pulls - first.pulls),
  };
}

export function analyze(data, records = data?.aiRecords) {
  if (!data?.project || !text(data.project.fullName, 200) || data.source !== 'github'
      || !['commits', 'pulls', 'issues'].every((field) => Array.isArray(data[field]) && data[field].every((entry) => entry && typeof entry === 'object'))
      || !Array.isArray(records) || records.length > 200) {
    throw new RequestError(400, '프로젝트 또는 AI 기록 형식을 확인해 주세요.');
  }
  const aiRecords = records.map((record) => {
    if (!record || !categories.includes(record.category) || !text(record.title, 250) || !text(record.author, 100)) {
      throw new RequestError(400, 'AI 기록의 제목, 작성자와 작업 유형을 확인해 주세요.');
    }
    const relatedType = Object.hasOwn(relatedCollections, record.relatedType) ? record.relatedType : '';
    const target = relatedType && data[relatedCollections[relatedType]].find((item) => String(item.id) === String(record.relatedId));
    const decision = text(record.decision, 40);
    const date = new Date(record.date);
    return {
      id: text(record.id, 100) || crypto.randomUUID(),
      title: text(record.title, 250),
      author: text(record.author, 100),
      date: Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString(),
      category: record.category,
      relatedType: target ? relatedType : '',
      relatedId: target ? target.id : null,
      decision,
      notes: text(record.notes, 2_000),
      promptScore: metric(record.promptScore, 10),
      codeChangeRate: decision === '기각' ? null : metric(record.codeChangeRate, 100),
    };
  });
  const result = {
    source: data.source,
    project: {
      name: text(data.project.name, 200),
      fullName: text(data.project.fullName, 200),
      description: text(data.project.description, 2_000),
      url: text(data.project.url, 1_000),
      ...(typeof data.project.private === 'boolean' && { private: data.project.private }),
      defaultBranch: text(data.project.defaultBranch, 200),
      readme: text(data.project.readme, 31_000),
      readmeTruncated: data.project.readmeTruncated === true,
    },
    commits: data.commits,
    pulls: data.pulls,
    issues: data.issues,
    aiRecords,
    scope: text(data.scope, 500),
  };
  return { ...result, stats: getStats(result) };
}
