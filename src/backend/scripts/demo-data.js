// 대화와 측정 예시는 모두 시연을 위해 작성한 가상 사례입니다.
export const teamName = '[시연] 마감알림 · 캠퍼스 과제 보드';
export const personalName = '[시연] 한 줄 회고';
export const referenceRepo = 'octocat/Spoon-Knife';
export const accounts = {
  lead: { email: 'lead@demo.example', name: '한서윤', role: 'student', bio: '시연 팀장 · 과제 마감 시간과 알림 기준을 설계합니다.' },
  member: { email: 'member@demo.example', name: '박도현', role: 'student', bio: '시연 팀원 · 과제 보드의 알림과 접근성을 검토합니다.' },
  review: { email: 'review@demo.example', name: '윤지안', role: 'manager', bio: '시연 평가자 · 팀원이 공개한 판단과 검증 근거를 살펴봅니다.' },
};

const firstPrompt = '과제 마감일이 지나면 제출 버튼을 닫는 조건을 만들어 줘.';
const followupPrompt = '한국 시간 23시 59분 마감 과제를 UTC 서버에서 열어 봤어. 입력은 오프셋이 있는 ISO 시각으로 제한해. 마감 1초 전은 허용하고 정각부터 차단하는 테스트를 작성해 줘.';
const suggested = 'function isClosed(now, due) {\n  return now.getDate() > due.getDate();\n}';
const revised = 'function isClosed(now, due) {\n  return now.getTime() >= due.getTime();\n}';

export const teamSessions = [
  { author: 'lead', tool: 'codex', entries: [
    { prompt: firstPrompt, answer: '오늘 날짜가 마감 날짜보다 크면 제출을 닫을 수 있습니다.\n' + suggested,
      review: { decision: '수정', category: '디버깅', reason: '날짜 숫자만 비교하던 조건을 절대 시각 비교로 교체했다. 마감 전날과 당일뿐 아니라 월이 바뀌어도 같은 규칙을 쓴다.',
        error: { description: '날짜 숫자 비교가 월 경계와 마감 정각을 놓쳤다.', evidence: '1월 31일 23:59 마감인 과제를 2월 1일 00:00에 열면 1 > 31이 거짓이어서 제출 버튼이 남았다.' } },
      evidence: { codeComparison: { original: suggested, final: revised }, promptComparison: { firstPrompt, followupPrompt, criteria: [
        { type: 'reproduction', evidence: '한국 시간 23시 59분 마감 과제를 UTC 서버에서' },
        { type: 'constraints', evidence: '입력은 오프셋이 있는 ISO 시각으로 제한' },
        { type: 'testCriteria', evidence: '마감 1초 전은 허용하고 정각부터 차단' },
      ] } }, share: true },
    { prompt: followupPrompt, answer: '마감 시각을 2026-01-31T23:59:00+09:00으로 고정하세요. 이에 대응하는 UTC 14:58:59는 열림, 14:59:00과 14:59:01은 닫힘으로 검사하면 됩니다.',
      review: { decision: '사용', category: '코드 생성', reason: '고정 시각 세 개를 사용하는 표 기반 테스트를 채택했다. 로컬 시간대나 실행 시각이 바뀌어도 같은 값을 기대할 수 있다.' }, share: true },
  ] },
  { author: 'member', tool: 'claude-code', entries: [
    { prompt: '과제 알림을 보낸 직후 작업자가 중단되면 다음 작업에서 같은 알림이 두 번 나가. 전송 횟수를 줄이는 설계를 제안해 줘.',
      answer: '작업자 메모리에 전송한 과제 번호를 Set으로 저장하고, 이미 있으면 전송을 건너뛰세요.',
      review: { decision: '삭제', category: '아키텍처 설계', reason: '메모리 집합은 프로세스를 다시 띄울 때 사라진다. 수신자·과제·알림 종류를 합친 키를 전송 서비스에도 전달하는 방식을 별도로 설계했다.',
        error: { description: '작업자 재시작 뒤에 중복 방지 상태가 사라진다.', evidence: '같은 과제에 대해 발송 직후 작업자를 재시작한 시연에서 같은 수신함에 동일한 알림 두 건이 도착했다.' } }, share: true },
  ] },
  { author: 'member', tool: 'chatgpt', entries: [
    { prompt: '과제 카드에서 마감 임박 상태를 색만으로 표현하고 있어. 화면 낭독기와 키보드 사용자에게도 같은 정보를 주려면?',
      answer: '마감까지 남은 시간을 카드 안의 텍스트로 표시하고, 정확한 마감 시각을 time 요소에 넣으세요. 색상은 보조 신호로 두면 됩니다.',
      review: { decision: '사용', category: '기타', reason: '카드에 “오늘 18시 마감”을 넣었다. 색상을 끄고 읽어도 과목명과 마감 시각이 한 번씩 순서대로 전달되는 것을 확인했다.' }, share: true },
    { prompt: '팀 내부 시안에서 카드 설명을 얼마나 줄일지 결정하는 메모를 만들고 싶어.',
      answer: '기존 문구와 짧은 문구를 나란히 놓고 학생에게 무엇을 먼저 읽었는지 물어보세요.',
      review: { decision: '수정', category: '기타', reason: '팀 내부 문구 실험은 아직 진행 중이다. 축약안의 의미를 확인할 인터뷰 질문만 남겼다.' } },
  ] },
  { author: 'lead', tool: 'chatgpt', entries: [
    { prompt: '마감 연장 정책 초안에서 교수자에게 먼저 확인해야 할 항목을 뽑아 줘.',
      answer: '이미 제출한 학생의 재제출 허용 여부와 알림 재발송 여부를 별개로 확인하세요.' },
  ] },
];

export const personalSessions = [
  { author: 'lead', tool: 'codex', entries: [
    { prompt: '회고를 공백만 입력하고 저장했을 때 빈 카드가 생겨. 이 경우를 걸러내는 조건을 작성해 줘.',
      answer: '입력값을 trim()한 뒤 길이가 0이면 저장하지 않고 작성자에게 한 줄을 입력해 달라고 안내하세요.',
      review: { decision: '사용', category: '코드 생성', reason: '한 칸 공백과 줄바꿈만 있는 입력을 각각 확인했다. 한글 한 글자는 저장되어 정상 입력과 빈 입력을 구분할 수 있었다.' } },
  ] },
];
