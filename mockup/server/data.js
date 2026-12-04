import { RequestError } from './github.js';

export const categories = ['코드 생성', '디버깅', '아키텍처 설계'];
const demoRepository = 'https://github.com/team-loop/loop';
const scope = '샘플 데이터 · 커밋과 PR은 조회 기록 기준, 핵심 버그는 병합 PR의 종료 참조 기준, AI 지표는 작성자 기록 기준';

function demoEntry(id, title, author, date, link, other = {}) {
  return { id, title, author, date, url: `${demoRepository}/${link}/${id}`, ...other };
}

export const demoData = {
  source: 'demo',
  project: {
    name: 'Loop',
    fullName: 'team-loop/loop',
    description: '팀 프로젝트의 발표 일정부터 피드백까지 한곳에서 관리하는 대학 캡스톤 웹앱입니다.',
    url: demoRepository,
    defaultBranch: 'main',
    readme: [
      '# Loop',
      '',
      '캡스톤 프로젝트 팀을 위한 일정 관리 및 피드백 웹앱입니다.',
      '',
      '## 주요 기능',
      '- 팀별 발표 일정 및 마일스톤 관리',
      '- 멘토 피드백 수집 및 처리 상태 추적',
      '- 브라우저별 로그인 세션 관리',
      '',
      '## 기술 스택',
      'React · Node.js · Express',
    ].join('\n'),
  },
  commits: [
    demoEntry('d4f9a10', '세션 재발급 동시 요청 처리', '김지민', '2026-11-25T03:42:00Z', 'commit'),
    demoEntry('e2b1c43', '마일스톤 정렬 기준 추가', '박서준', '2026-11-24T06:16:00Z', 'commit'),
    demoEntry('a3f456b', '만료 세션 재현 테스트 추가', '김지민', '2026-11-23T05:44:00Z', 'commit'),
    demoEntry('794de20', 'API 오류 응답 형식 통합', '이하나', '2026-11-22T07:19:00Z', 'commit'),
    demoEntry('4fe1a28', '마일스톤 목록 기본 화면 구현', '박서준', '2026-11-20T01:35:00Z', 'commit'),
    demoEntry('abb1209', '피드백 저장과 전송 모듈 분리', '이하나', '2026-11-18T05:02:00Z', 'commit'),
  ],
  pulls: [
    demoEntry(42, '토큰 만료 후 재로그인 오류 수정', '김지민', '2026-11-25T04:20:00Z', 'pull', { state: 'merged', closesIssues: [31] }),
    demoEntry(41, '마일스톤 우선순위 정렬', '박서준', '2026-11-24T07:02:00Z', 'pull', { state: 'merged', closesIssues: [] }),
    demoEntry(39, '피드백 저장 로직 분리', '이하나', '2026-11-22T06:30:00Z', 'pull', { state: 'open', closesIssues: [] }),
  ],
  issues: [
    demoEntry(31, '토큰 만료 시 사용자가 로그아웃되는 문제', '박서준', '2026-11-23T01:20:00Z', 'issues', { state: 'closed', labels: ['bug', 'priority: high'] }),
    demoEntry(32, '피드백 데이터 모델 리뷰', '이하나', '2026-11-23T04:14:00Z', 'issues', { state: 'open', labels: ['architecture'] }),
  ],
  aiRecords: [
    { id: 'ai-1', title: '토큰 만료 경계 조건을 어떻게 재현할까?', author: '김지민', date: '2026-11-24T01:01:00Z', category: '디버깅', relatedType: 'pull', relatedId: 42, decision: '수정 후 채택', notes: '동시 요청 조건을 추가해 재현 테스트로 옮겼습니다.', promptScore: 8, codeChangeRate: 62 },
    { id: 'ai-2', title: '마일스톤 표를 위한 기본 컴포넌트 제안', author: '박서준', date: '2026-11-22T06:26:00Z', category: '코드 생성', relatedType: 'pull', relatedId: 41, decision: '수정 후 채택', notes: '정렬 상태와 키보드 탐색을 직접 구현했습니다.', promptScore: 7, codeChangeRate: 58 },
    { id: 'ai-3', title: '피드백 저장과 전송을 분리하는 방법 비교', author: '이하나', date: '2026-11-21T02:10:00Z', category: '아키텍처 설계', relatedType: 'pull', relatedId: 39, decision: '채택', notes: '모듈 경계 제안을 설계에 반영했습니다.', promptScore: 9, codeChangeRate: null },
    { id: 'ai-4', title: '토큰 만료 시 재시도 전략 비교', author: '김지민', date: '2026-11-23T02:20:00Z', category: '디버깅', relatedType: 'issue', relatedId: 31, decision: '기각', notes: '무조건 재시도하는 방식은 요청 중복을 유발해 제외했습니다.', promptScore: 7, codeChangeRate: null },
  ],
  scope,
};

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
  if (!data?.project || !text(data.project.fullName, 200) || !['demo', 'github'].includes(data.source)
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
      defaultBranch: text(data.project.defaultBranch, 200),
      readme: text(data.project.readme, 31_000),
    },
    commits: data.commits,
    pulls: data.pulls,
    issues: data.issues,
    aiRecords,
    scope: text(data.scope, 500),
  };
  return { ...result, stats: getStats(result) };
}
