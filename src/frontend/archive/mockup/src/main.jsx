import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen,
  BriefcaseBusiness, ChartNoAxesCombined, Check, ChevronDown, CircleDot, Code2,
  Copy, FileText, GitBranch, GitCommitHorizontal, GitPullRequest, Github, KeyRound,
  LayoutDashboard, Layers3, Link2, Plus, Search, Share2, Sparkles, UserRound, X,
} from 'lucide-react';
import './styles.css';

const designs = [
  { value: 'studio', name: 'Studio', color: '#276349' },
  { value: 'terminal', name: 'Terminal', color: '#8aafff' },
  { value: 'portfolio', name: 'Portfolio', color: '#b45a36' },
];

const nav = [
  { value: 'overview', name: '프로젝트', icon: LayoutDashboard },
  { value: 'timeline', name: '타임라인', icon: Activity },
  { value: 'team', name: '기여도', icon: ChartNoAxesCombined },
  { value: 'report', name: '리포트', icon: FileText },
];

const eventTypes = [
  { value: 'commit', collection: 'commits', label: '커밋', icon: GitCommitHorizontal },
  { value: 'pull', collection: 'pulls', label: 'PR', icon: GitPullRequest },
  { value: 'issue', collection: 'issues', label: '이슈', icon: CircleDot },
  { value: 'ai', collection: 'aiRecords', label: 'AI 기록', icon: Sparkles },
];

const categories = ['코드 생성', '디버깅', '아키텍처 설계'];
const decisions = ['채택', '수정 후 채택', '기각'];
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Seoul',
});

async function request(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  }
  return response;
}

function formatDate(value) {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? '' : dateFormat.format(time);
}

function formatMetric(value, suffix = '') {
  return value === null || value === undefined ? '—' : `${value}${suffix}`;
}

function SourceTag({ source }) {
  return <span className={`source-tag ${source}`}><span />{source === 'github' ? 'GitHub에서 가져옴' : '샘플 데이터'}</span>;
}

function Segment({ label, value, onChange, options, className = '' }) {
  return <div className={`segment ${className}`} role="group" aria-label={label}>
    {options.map(({ value: key, name, icon: Icon, color }) => <button
      type="button" key={key} onClick={() => onChange(key)} aria-pressed={value === key}
      className={value === key ? 'selected' : ''}
    >
      {Icon && <Icon size={15} aria-hidden="true" />}
      {color && <i aria-hidden="true" style={{ background: color }} />}
      {name}
    </button>)}
  </div>;
}

function SectionTitle({ icon: Icon, title, subtitle, action }) {
  return <div className="section-header">
    <div>
      <div className="section-title">{Icon && <Icon size={18} aria-hidden="true" />}<h2>{title}</h2></div>
      {subtitle && <p>{subtitle}</p>}
    </div>
    {action}
  </div>;
}

function GitHubLink({ url, children }) {
  if (!url || !/^https?:\/\//i.test(url)) return <>{children}</>;
  return <a href={url} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={13} aria-hidden="true" /></a>;
}

function Timeline({ report, compact, onOpen, onAdd }) {
  const [filter, setFilter] = useState('all');
  const eventMap = new Map();
  const linked = new Map();
  for (const { value, collection } of eventTypes.slice(0, 3)) {
    for (const item of report[collection]) eventMap.set(`${value}:${item.id}`, item);
  }
  for (const record of report.aiRecords) {
    const key = `${record.relatedType}:${record.relatedId}`;
    if (!eventMap.has(key)) continue;
    linked.set(key, [...(linked.get(key) || []), record]);
  }

  const groups = eventTypes
    .filter(({ value }) => filter === 'all' || filter === value)
    .flatMap((type) => report[type.collection].map((item) => ({ type, item })))
    .filter(({ type, item }) => filter !== 'all' || type.value !== 'ai' || !eventMap.has(`${item.relatedType}:${item.relatedId}`))
    .sort((first, second) => new Date(second.item.date) - new Date(first.item.date));
  const visible = compact ? groups.slice(0, 4) : groups;
  const filterOptions = [{ value: 'all', name: '전체' }, ...eventTypes.map(({ value, label }) => ({ value, name: label }))];

  function renderRecord(record) {
    const anchor = eventMap.get(`${record.relatedType}:${record.relatedId}`);
    const anchorType = eventTypes.find(({ value }) => value === record.relatedType);
    return <div className="ai-record" key={record.id}>
      <div className="record-head"><span className="tag ai"><Sparkles size={13} aria-hidden="true" /> AI 기록</span><strong>{record.title}</strong></div>
      <div className="record-meta">{record.author} <span>·</span> {record.category} <span>·</span> {record.decision}
        {filter === 'ai' && anchor && <span>· {anchorType?.label} {String(anchor.id).slice(0, 10)} 연결</span>}
      </div>
      {record.notes && <p>{record.notes}</p>}
    </div>;
  }

  return <section className="panel timeline-panel" aria-label="엔지니어링 타임라인">
    <SectionTitle icon={Activity} title="엔지니어링 타임라인" subtitle="GitHub 활동과 연결된 AI 판단을 함께 확인합니다."
      action={onAdd && <button className="button quiet" type="button" onClick={onAdd}><Plus size={16} />AI 기록 추가</button>} />
    <Segment label="활동 유형 필터" value={filter} options={filterOptions} onChange={setFilter} />
    <ol className="timeline-list">
      {visible.map(({ type, item }) => {
        const { icon: Icon } = type;
        return <li key={`${type.value}:${item.id}`} className={`timeline-row ${type.value}`}>
          <span className="event-icon"><Icon size={17} aria-hidden="true" /></span>
          <div className="event-body">
            {type.value === 'ai' ? renderRecord(item) : <>
              <div className="event-label"><span className={`tag ${type.value}`}>{type.label} {type.value === 'commit' ? String(item.id).slice(0, 7) : `#${item.id}`}</span>{item.state && <span className="event-state">{({ open: '진행 중', closed: '종료', merged: '병합됨' })[item.state] || item.state}</span>}</div>
              <h3><GitHubLink url={item.url}>{item.title}</GitHubLink></h3>
              <div className="event-meta">{item.author} <span>·</span> {formatDate(item.date)}</div>
              {filter === 'all' && linked.get(`${type.value}:${item.id}`)?.map(renderRecord)}
            </>}
          </div>
        </li>;
      })}
    </ol>
    {!visible.length && <p className="empty">표시할 활동이 없습니다.</p>}
    {compact && groups.length > visible.length && <button className="text-button" onClick={onOpen}>전체 타임라인 보기 <ArrowRight size={16} /></button>}
  </section>;
}

function TeamStats({ report }) {
  const [scope, setScope] = useState('team');
  const [selected, setSelected] = useState('');
  const member = report.stats.members.find(({ name }) => name === selected) || report.stats.members[0];
  const personal = scope === 'individual';
  const members = personal && member ? [member] : report.stats.members;
  const records = personal ? report.aiRecords.filter(({ author }) => author === member?.name) : report.aiRecords;
  const itemCategories = personal ? categories.map((name) => {
    const count = records.filter(({ category }) => category === name).length;
    return { name, count, percent: records.length ? Math.round(100 * count / records.length) : 0 };
  }) : report.stats.categories;

  return <div className="stats-section">
    <div className="stats-controls">
      <Segment label="대시보드 범위" value={scope} onChange={setScope} options={[{ value: 'team', name: '팀' }, { value: 'individual', name: '개인' }]} />
      {personal && member && <label className="member-select">팀원 <select value={member.name} onChange={(event) => setSelected(event.target.value)}>
        {report.stats.members.map(({ name }) => <option key={name}>{name}</option>)}
      </select></label>}
    </div>
    <div className="stats-grid">
      <section className="panel work-panel">
        <SectionTitle icon={Layers3} title="작업 유형 비율" subtitle={`분류된 AI 기록 ${records.length}건 기준`} />
        {itemCategories.map(({ name, count, percent }) => <div className="bar-row" key={name}>
          <div><i className={`bar-dot type-${categories.indexOf(name)}`} />{name}<strong>{percent}%</strong></div>
          <div className="bar-track" role="progressbar" aria-label={name} aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100"><span className={`type-${categories.indexOf(name)}`} style={{ width: `${percent}%` }} /></div>
          <small>{count}건</small>
        </div>)}
      </section>
      <section className="panel contribution-panel">
        <SectionTitle icon={ChartNoAxesCombined} title={personal ? '개인 기여도' : '팀 기여도'} subtitle="GitHub 활동과 AI 활용 지표" />
        <div className="table-scroll">
          <table>
            <thead><tr><th scope="col">팀원</th><th scope="col">커밋</th><th scope="col">PR</th><th scope="col">핵심 버그</th><th scope="col">프롬프트 지수</th><th scope="col">AI 코드 수정률</th></tr></thead>
            <tbody>{members.map((entry) => <tr key={entry.name}>
              <th scope="row"><span className="avatar">{entry.name.slice(0, 2)}</span>{entry.name}</th>
              <td>{entry.commits}</td><td>{entry.pulls}</td><td>{formatMetric(entry.coreBugs)}</td>
              <td>{formatMetric(entry.promptScore)}</td><td>{formatMetric(entry.codeChangeRate, '%')}</td>
            </tr>)}</tbody>
          </table>
          {!members.length && <p className="empty">집계할 팀원이 없습니다.</p>}
        </div>
        <p className="metric-note">— 기록이 없어 집계할 수 없는 값</p>
      </section>
    </div>
  </div>;
}

function Readme({ report }) {
  const [expanded, setExpanded] = useState(false);
  const content = report.project.readme || '';
  const compressed = content.length > 700;
  return <section className="panel readme-panel">
    <SectionTitle icon={BookOpen} title="README" action={<GitHubLink url={report.project.url}>저장소 보기</GitHubLink>} />
    {content ? <pre className="readme-text">{expanded || !compressed ? content : `${content.slice(0, 700)}…`}</pre> : <p className="empty">README가 없습니다.</p>}
    {compressed && <button className="text-button" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '접기' : 'README 모두 보기'}<ChevronDown size={15} /></button>}
  </section>;
}

function ProjectHero({ report, onDownload, busy }) {
  const { project } = report;
  return <section className="project-hero">
    <div className="hero-info">
      <div className="repo-line"><Github size={17} aria-hidden="true" /><span>{project.fullName}</span><SourceTag source={report.source} /></div>
      <h1>{project.name}</h1>
      <p>{project.description || 'GitHub 저장소에 등록된 프로젝트 설명이 없습니다.'}</p>
      <div className="hero-meta"><span><GitBranch size={15} />{project.defaultBranch || '기본 브랜치'}</span><GitHubLink url={project.url}>GitHub 원본</GitHubLink></div>
    </div>
    <div className="hero-side">
      <button className="button primary" onClick={onDownload} disabled={busy}><ArrowDownToLine size={17} /> Word 리포트</button>
      <div className="hero-metrics">
        {[['커밋', report.commits.length], ['PR', report.pulls.length], ['이슈', report.issues.length]].map(([name,count]) => <div key={name}><strong>{count}</strong><span>{name}</span></div>)}
      </div>
    </div>
  </section>;
}

function AiDialog({ report, onClose, onSave, busy, error }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const [relatedType, relatedId] = form.get('related').split(':');
    onSave({
      id: crypto.randomUUID(),
      title: form.get('title').trim(),
      author: form.get('author').trim(),
      date: new Date().toISOString(),
      category: form.get('category'),
      relatedType,
      relatedId,
      decision: form.get('decision'),
      notes: form.get('notes').trim(),
      promptScore: form.get('promptScore') ? Number(form.get('promptScore')) : null,
      codeChangeRate: form.get('codeChangeRate') ? Number(form.get('codeChangeRate')) : null,
    });
  }

  return <dialog className="dialog" ref={dialog} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <SectionTitle icon={Sparkles} title="AI 기록 추가" subtitle="검토한 AI 제안과 판단을 GitHub 활동에 연결합니다."
      action={<button className="icon-button" aria-label="닫기" type="button" onClick={onClose} disabled={busy}><X size={21} /></button>} />
    <form onSubmit={submit}>
      <label>기록 제목<input name="title" required maxLength={120} placeholder="예) 토큰 만료 원인 및 재현 방법 검토" /></label>
      <label>작성자<input name="author" required maxLength={80} list="team-member-names" placeholder="GitHub 계정 또는 팀원 이름" /></label>
      <datalist id="team-member-names">{report.stats.members.map(({ name }) => <option key={name} value={name} />)}</datalist>
      <label>연결할 GitHub 활동<select name="related">
        <option value="">연결 안 함</option>
        {eventTypes.slice(0, 3).map(({ value, label, collection }) => <optgroup key={value} label={label}>
          {report[collection].map(({ id, title }) => <option key={id} value={`${value}:${id}`}>{title}</option>)}
        </optgroup>)}
      </select></label>
      <div className="form-grid">
        <label>작업 유형<select name="category">{categories.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label>판단<select name="decision">{decisions.map((name) => <option key={name}>{name}</option>)}</select></label>
      </div>
      <label>질문, AI 제안 및 판단 이유<textarea name="notes" rows="4" required maxLength={1600} placeholder="어떤 제안을 검토했고, 왜 채택하거나 기각했나요?" /></label>
      <div className="form-grid">
        <label>프롬프트 지수 (0–10, 선택)<input name="promptScore" type="number" min="0" max="10" step="0.1" /></label>
        <label>AI 코드 수정률 (0–100%, 선택)<input name="codeChangeRate" type="number" min="0" max="100" step="0.1" /></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions"><button className="button quiet" type="button" onClick={onClose} disabled={busy}>취소</button><button className="button primary" disabled={busy}>{busy ? '저장 중…' : '기록 저장'}</button></div>
    </form>
  </dialog>;
}

function App() {
  const [design, setDesign] = useState(() => {
    const saved = new URLSearchParams(window.location.search).get('design') || localStorage.getItem('devlog-design');
    return designs.some(({ value }) => value === saved) ? saved : 'studio';
  });
  const [role, setRole] = useState('candidate');
  const [page, setPage] = useState('overview');
  const [draft, setDraft] = useState(null);
  const [review, setReview] = useState(null);
  const [repo, setRepo] = useState('');
  const [code, setCode] = useState('');
  const [generated, setGenerated] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(false);
  const [dialogError, setDialogError] = useState('');

  const authoring = role === 'candidate';
  const report = authoring ? draft : review;

  useEffect(() => {
    localStorage.setItem('devlog-design', design);
  }, [design]);
  useEffect(() => {
    let active = true;
    request('/api/demo').then((response) => response.json()).then((data) => {
      if (active) setDraft(data);
    }).catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  function navigate(target) {
    setPage(target);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function run(action, operation, onError = setError) {
    setBusy(action);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (failure) {
      onError(failure.message);
    } finally {
      setBusy('');
    }
  }

  function replaceDraft(data) {
    setDraft(data);
    setGenerated('');
    navigate('overview');
  }

  function switchRole(target) {
    if (role === target) return;
    setRole(target);
    setError('');
    setNotice('');
    navigate('overview');
  }

  const payload = (data, records = data.aiRecords) => ({ data, aiRecords: records });

  function loadRepo(event) {
    event.preventDefault();
    run('github', async () => {
      const response = await request(`/api/github?repo=${encodeURIComponent(repo.trim())}`);
      replaceDraft(await response.json());
    });
  }

  function loadSample() {
    run('demo', async () => {
      replaceDraft(await (await request('/api/demo')).json());
      setRepo('');
      setNotice('샘플 프로젝트를 불러왔습니다.');
    });
  }

  function loadReview(value) {
    run('review', async () => {
      const response = await request(`/api/shares/${encodeURIComponent(value.trim())}`);
      setReview(await response.json());
      setCode(value.toUpperCase());
      navigate('overview');
    });
  }

  function saveAi(record) {
    setDialogError('');
    if (!record.title || !record.author || !record.notes) {
      setDialogError('제목, 작성자와 판단 내용을 입력해 주세요.');
      return;
    }
    run('ai', async () => {
      const response = await request('/api/analyze', payload(draft, [...draft.aiRecords, record]));
      setDraft(await response.json());
      setGenerated('');
      setDialog(false);
      setNotice('AI 기록을 저장하고 통계를 갱신했습니다.');
      navigate('timeline');
    }, setDialogError);
  }

  function download() {
    run('download', async () => {
      const response = await request('/api/report', payload(report));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `${report.project.name || 'DevLog'}-리포트.docx`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Word 리포트를 다운로드했습니다.');
    });
  }

  function share() {
    run('share', async () => {
      const { code: newCode } = await (await request('/api/shares', payload(draft))).json();
      setGenerated(newCode);
      setNotice('기업에 전달할 열람 코드를 발급했습니다.');
    });
  }

  function copy() {
    run('copy', async () => {
      await navigator.clipboard.writeText(generated);
      setNotice('열람 코드를 복사했습니다.');
    });
  }

  const showAi = () => { setDialogError(''); setDialog(true); };
  const showTimeline = () => navigate('timeline');

  return <div className={`app theme-${design}`}>
    <header className="topbar">
      <a className="wordmark" href="#main" onClick={() => navigate('overview')}>
        <span className="logo"><Code2 size={22} aria-hidden="true" /></span><strong>DevLog<span>.</span></strong>
      </a>
      <div className="topbar-tools">
        <Segment className="design-picker" label="목업 디자인" value={design} onChange={setDesign} options={designs} />
        <Segment className="role-picker" label="사용자 화면" value={role} onChange={switchRole} options={[
          { value: 'candidate', name: '지원자', icon: UserRound },
          { value: 'company', name: '기업', icon: BriefcaseBusiness },
        ]} />
      </div>
    </header>
    <div className="workbench">
      <aside className="rail">
        <span className="rail-label">{authoring ? '포트폴리오 작업 공간' : '지원자 포트폴리오'}</span>
        <nav aria-label="주 메뉴">
          {nav.map(({ value, name, icon: Icon }) => <button type="button" key={value}
            className={page === value ? 'active' : ''} aria-current={page === value ? 'page' : undefined}
            onClick={() => navigate(value)} disabled={!report && value !== 'overview'}>
            <Icon size={18} aria-hidden="true" />{name}
          </button>)}
        </nav>
        {report && <div className="rail-project"><Github size={16} aria-hidden="true" /><span title={report.project.fullName}>{report.project.fullName}</span></div>}
      </aside>
      <main className="main" id="main">
        <div className="workspace-heading">
          <div><span className="view-label">{authoring && page === 'overview' ? '내 포트폴리오' : (nav.find(({ value }) => value === page)?.name || '프로젝트')}</span>
            <p>{authoring ? '지원자 작업 공간' : '기업 열람 화면'}</p></div>
          {authoring && page === 'overview' && <form className="repo-form" onSubmit={loadRepo}>
            <label className="input-with-icon"><Github size={17} /><span className="sr-only">GitHub 저장소 주소</span><input value={repo} onChange={(event) => setRepo(event.target.value)} placeholder="GitHub URL 또는 owner/repo" required /></label>
            <button className="button quiet" disabled={!!busy}>{busy === 'github' ? '불러오는 중…' : '저장소 연결'}<ArrowRight size={16} /></button>
            <button className="text-button sample-button" type="button" onClick={loadSample} disabled={!!busy}>샘플 사용</button>
          </form>}
          {!authoring && review && <button className="button quiet" type="button" onClick={() => { setReview(null); setCode(''); setError(''); setNotice(''); navigate('overview'); }}><ArrowLeft size={16} />다른 코드 열기</button>}
        </div>
        {error && <div className="notification error" role="alert">{error}<button className="icon-button" aria-label="오류 메시지 닫기" onClick={() => setError('')}><X size={16} /></button></div>}
        {notice && <div className="notification success" role="status"><Check size={17} />{notice}<button className="icon-button" aria-label="알림 닫기" onClick={() => setNotice('')}><X size={16} /></button></div>}
        {!authoring && !review && <section className="panel review-gate">
          <div className="gate-icon"><KeyRound size={27} /></div>
          <h1>지원자 포트폴리오 열람</h1>
          <p>지원자가 보낸 공유 코드로 프로젝트의 문제 해결 과정과 기여 근거를 확인하세요.</p>
          <form className="gate-form" onSubmit={(event) => { event.preventDefault(); loadReview(code); }}>
            <label className="input-with-icon"><Search size={18} /><span className="sr-only">지원자 공유 코드</span><input value={code} onChange={(event) => setCode(event.target.value)} placeholder="지원자 공유 코드" required maxLength={40} /></label>
            <button className="button primary" disabled={!!busy}>{busy === 'review' ? '확인 중…' : '포트폴리오 열기'}<ArrowRight size={17} /></button>
          </form>
          <button className="text-button" onClick={() => loadReview('DEVLOG')} disabled={!!busy}>샘플 포트폴리오 열어보기 <ArrowRight size={16} /></button>
        </section>}
        {authoring && !report && !error && <p className="empty" role="status">프로젝트를 불러오는 중입니다…</p>}
        {authoring && !report && error && <button className="button quiet" onClick={loadSample} disabled={!!busy}>샘플 다시 불러오기</button>}
        {report && <>
          <ProjectHero report={report} onDownload={download} busy={!!busy} />
          <p className="scope"><CircleDot size={14} aria-hidden="true" />{report.scope}</p>
          {page === 'overview' && <div className="overview">
            <Readme key={report.project.fullName} report={report} />
            <Timeline key={report.project.fullName} report={report} compact onOpen={showTimeline} onAdd={authoring ? showAi : undefined} />
            <TeamStats key={report.project.fullName} report={report} />
          </div>}
          {page === 'timeline' && <Timeline report={report} onAdd={authoring ? showAi : undefined} />}
          {page === 'team' && <TeamStats report={report} />}
          {page === 'report' && <section className="panel report-panel">
            <SectionTitle icon={FileText} title="프로젝트 리포트" subtitle="프로젝트 설명, GitHub 활동, AI 활용 사례와 기여도 통계가 포함됩니다." />
            <div className="report-actions">
              <button className="button primary" disabled={!!busy} onClick={download}><ArrowDownToLine size={17} />Word 리포트 다운로드</button>
              {authoring && <button className="button quiet" disabled={!!busy} onClick={share}><Share2 size={17} />기업 열람 코드 만들기</button>}
            </div>
            {authoring && generated && <div className="share-code"><span><Link2 size={17} />열람 코드 <strong>{generated}</strong></span><button className="button quiet" type="button" onClick={copy} disabled={!!busy}><Copy size={16} />복사</button></div>}
            {authoring && <p className="metric-note">데모 공유 코드는 서버를 재시작하기 전까지 사용할 수 있습니다.</p>}
          </section>}
        </>}
      </main>
    </div>
    {dialog && authoring && report && <AiDialog report={report} onClose={() => setDialog(false)} onSave={saveAi} busy={busy === 'ai'} error={dialogError} />}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
