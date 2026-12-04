import { buildReport } from '../final-say/report.js';
import { getStats } from '../github/stats.js';

const collections = { commit: 'commits', pull: 'pulls', issue: 'issues' };
const promptCriteria = ['reproduction', 'constraints', 'testCriteria'];

function normalizeLogin(login) {
  return typeof login === 'string' ? login.trim().toLowerCase() : '';
}

function githubLogin(activity) {
  return normalizeLogin(Object.hasOwn(activity, 'authorLogin') ? activity.authorLogin : activity.author);
}

function reference(link) {
  if (!link || !Object.hasOwn(collections, link.type)) return null;
  if (typeof link.id === 'string' && link.id.trim()) return { type: link.type, id: link.id };
  if (Number.isSafeInteger(link.id) && link.id > 0) return { type: link.type, id: link.id };
  return null;
}

function publicReview(review) {
  if (!review) return null;
  const { decision, category, reason, error } = review;
  return {
    decision,
    category,
    reason,
    ...(error && { error: { description: error.description, evidence: error.evidence } }),
  };
}

function publicMetrics(metrics) {
  const change = metrics?.codeChange;
  const improvement = metrics?.promptImprovement;
  const criteria = Array.isArray(improvement?.criteria)
    ? promptCriteria.filter((type) => improvement.criteria.includes(type))
    : null;
  return {
    codeChange: change ? {
      originalLines: change.originalLines,
      finalLines: change.finalLines,
      inserted: change.inserted,
      deleted: change.deleted,
      replaced: change.replaced,
      changedLines: change.changedLines,
      percent: change.percent,
    } : null,
    promptImprovement: criteria ? { addedCount: criteria.length, criteria } : null,
  };
}

function summarizeMetrics(cases) {
  const changes = cases.flatMap(({ metrics }) => metrics.codeChange ? [metrics.codeChange.percent] : []);
  const improvements = cases.flatMap(({ metrics }) => metrics.promptImprovement ? [metrics.promptImprovement.addedCount] : []);

  return {
    codeChangeRate: average(changes),
    codeChangeSamples: changes.length,
    promptCriteriaAdded: average(improvements),
    promptImprovementSamples: improvements.length,
  };
}

function average(values) {
  if (values.length === 0) return null;
  return Math.round(10 * values.reduce((sum, value) => sum + value, 0) / values.length) / 10;
}

function usageTypePercentages({ usageTypes, reviewed }) {
  if (reviewed === 0) return null;
  return Object.fromEntries(Object.entries(usageTypes)
    .map(([category, count]) => [category, Math.round(count / reviewed * 1_000) / 10]));
}

function timestamp(value) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function sortTimeline(first, second) {
  if (first.at !== second.at) return (second.at ?? '').localeCompare(first.at ?? '');
  return first.id.localeCompare(second.id);
}

export function buildProjectAnalytics({ project, members, sessions }) {
  const repository = project.repository ?? null;
  const commits = repository?.commits ?? [];
  const pulls = repository?.pulls ?? [];
  const issues = repository?.issues ?? [];
  const membersById = new Map(members.map((member) => [member.id, member]));
  const membersByLogin = new Map(members.filter(({ githubLogin: login }) => normalizeLogin(login))
    .map((member) => [normalizeLogin(member.githubLogin), member]));
  const timeline = [];
  for (const [type, activities] of Object.entries({ commit: commits, pull: pulls, issue: issues })) {
    for (const activity of activities) {
      const related = reference({ type, id: activity.id });
      if (!related) continue;
      const member = membersByLogin.get(githubLogin(activity));
      timeline.push({
        id: `${type}:${related.id}`,
        type,
        authorId: member?.id ?? null,
        author: member?.displayName ?? activity.author ?? null,
        at: timestamp(activity.date),
        title: activity.title,
        related,
        url: activity.url ?? null,
        state: activity.state ?? null,
      });
    }
  }

  const entries = [];
  const cases = [];
  const entriesByMember = new Map(members.map(({ id }) => [id, { sessions: 0, cases: [], pending: 0 }]));
  for (const session of sessions) {
    const member = membersById.get(session.memberId);
    if (!member) continue;
    const own = entriesByMember.get(member.id);
    own.sessions += 1;
    for (const entry of session.entries) {
      const review = publicReview(entry.review);
      entries.push({ id: entry.id, review });
      if (!review) {
        own.pending += 1;
        continue;
      }

      const link = reference(entry.link);
      const item = {
        id: entry.id,
        authorId: member.id,
        sessionId: session.id,
        tool: session.tool,
        review,
        link,
        metrics: publicMetrics(entry.metrics),
      };
      cases.push(item);
      own.cases.push(item);
      timeline.push({
        id: `ai:${session.id}:${entry.id}`,
        type: 'ai',
        caseId: entry.id,
        sessionId: session.id,
        tool: session.tool,
        authorId: member.id,
        author: member.displayName,
        at: timestamp(entry.reviewedAt ?? session.createdAt),
        title: review.category,
        related: link,
        url: null,
      });
    }
  }

  const github = getStats({
    commits: commits.map((item) => ({ ...item, author: githubLogin(item) })),
    pulls: pulls.map((item) => ({ ...item, author: githubLogin(item) })),
    issues,
    aiRecords: [],
  });
  const recordPullIds = new Set(cases.filter(({ link }) => link?.type === 'pull').map(({ link }) => String(link.id)));
  const pullsWithAiRecords = repository ? pulls.filter(({ id }) => recordPullIds.has(String(id))).length : null;
  const statsByLogin = new Map(github.members.map((stats) => [stats.name, stats]));
  const memberRows = members.map((member) => {
    const { displayName, id, githubLogin: login } = member;
    const own = entriesByMember.get(id);
    const normalizedLogin = normalizeLogin(login);
    const stats = statsByLogin.get(normalizedLogin);
    const hasGithub = Boolean(repository && normalizedLogin);
    return {
      id,
      displayName,
      githubLogin: login ?? null,
      sessions: own.sessions,
      reviewed: own.cases.length,
      pending: own.pending,
      commits: hasGithub ? (stats?.commits ?? 0) : null,
      pulls: hasGithub ? (stats?.pulls ?? 0) : null,
      coreBugs: hasGithub ? (stats?.coreBugs ?? 0) : null,
      usageTypePercentages: usageTypePercentages(buildReport(own.cases)),
      ...summarizeMetrics(own.cases),
    };
  });

  const summary = buildReport(entries);
  const report = {
    ...summary,
    usageTypePercentages: usageTypePercentages(summary),
    project: {
      id: project.id,
      name: project.name,
      repository: repository ? {
        name: repository.project.name,
        fullName: repository.project.fullName,
        url: repository.project.url,
        defaultBranch: repository.project.defaultBranch,
      } : null,
    },
    counts: {
      members: memberRows.length,
      sessions: memberRows.reduce((sum, member) => sum + member.sessions, 0),
      cases: cases.length,
      commits: repository ? commits.length : null,
      pulls: repository ? pulls.length : null,
      issues: repository ? issues.length : null,
    },
    members: memberRows,
    cases,
    metrics: {
      ...summarizeMetrics(cases),
      pullsWithAiRecords,
      trackedPulls: repository ? pulls.length : null,
      aiRecordedPullPercent: repository && pulls.length
        ? Math.round(pullsWithAiRecords / pulls.length * 1_000) / 10 : null,
    },
    scope: {
      github: repository?.scope ?? null,
      ai: '프로젝트에 연결해 검토를 확정한 AI 기록을 집계합니다. 미확정 기록은 검토 대기 건수에 포함합니다.',
      metrics: '코드 수정률과 추가된 질문 기준 수는 측정 가능한 사례의 평균입니다.',
    },
  };

  return { report, timeline: timeline.sort(sortTimeline) };
}
