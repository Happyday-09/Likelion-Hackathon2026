import { useState } from "react";
import { api } from "../api";
import { activityNames, Candidate, categories, Criterion, criteriaNames, decisions, EndpointProps, Entry, Feedback, Link, Review, useAction } from "./shared";

type EntryProps = EndpointProps & { entry: Entry; onSave: () => void };
const linkKey = (l: Link | null | undefined) => l ? l.type + ":" + l.id : "";

function Evidence({ base, token, entry, onSave, activities, suggestions }: EntryProps & { activities: Candidate[]; suggestions: Candidate[] }) {
  const [chosen, setChosen] = useState(linkKey(entry.link));
  const [original, setOriginal] = useState("");
  const [final, setFinal] = useState("");
  const [firstPrompt, setFirstPrompt] = useState(entry.prompt);
  const [followupPrompt, setFollowupPrompt] = useState("");
  const [quotes, setQuotes] = useState<Partial<Record<Criterion, string>>>({});
  const action = useAction();
  const url = base + "/answers/" + entry.id + "/evidence";
  const save = (body: unknown) => action.run(async () => {
    await api(url, { method: "PATCH", token, body }); onSave();
  }, "근거를 저장했습니다.");
  return <details className="ws-item"><summary>GitHub 및 비교 근거</summary><div className="ws-stack">
    <form className="ws-form" onSubmit={(e) => { e.preventDefault(); const selected = activities.find((a) => linkKey(a) === chosen) ?? suggestions.find((a) => linkKey(a) === chosen);
      void save({ link: selected ? { type: selected.type, id: selected.id } : null });
    }}>
      <h4>GitHub 활동 연결</h4>
      {suggestions.length > 0 && <div className="ws-inset"><strong>대화에서 찾은 연결 후보</strong>{suggestions.map((s) => <label key={linkKey(s)} className="ws-check"><input type="radio" name={entry.id + "-suggestion"} checked={chosen === linkKey(s)} onChange={() => setChosen(linkKey(s))} />{activityNames[s.type]} · {s.title}</label>)}</div>}
      <label>저장소 활동<select value={chosen} onChange={(e) => setChosen(e.target.value)}><option value="">연결 안 함</option>{entry.link && !activities.some((a) => linkKey(a) === linkKey(entry.link)) && <option value={linkKey(entry.link)}>저장된 활동 · {entry.link.id}</option>}
        {activities.map((a) => <option key={linkKey(a)} value={linkKey(a)}>{activityNames[a.type]} · {a.id.toString().slice(0, 12)} · {a.title}</option>)}</select></label>
      <button className="btn btn-secondary" disabled={action.busy || chosen === linkKey(entry.link)}>활동 연결 저장</button>
    </form>
    <form className="ws-form" onSubmit={(e) => { e.preventDefault(); void save({ codeComparison: { original, final } }); }}>
      <h4>코드 수정률</h4>{entry.metrics?.codeChange && <p>현재 수정률 {entry.metrics.codeChange.percent}% · 변경 {entry.metrics.codeChange.changedLines}줄</p>}
      <div className="form-grid"><label>AI가 제안한 원본 코드<textarea className="ws-mono" maxLength={12000} value={original} onChange={(e) => setOriginal(e.target.value)} /></label><label>최종 코드<textarea className="ws-mono" maxLength={12000} value={final} onChange={(e) => setFinal(e.target.value)} /></label></div>
      <div className="ws-pills"><button className="btn btn-secondary" disabled={action.busy || (!original && !final)}>코드 비교 저장</button>{entry.metrics?.codeChange && <button className="btn btn-ghost" type="button" disabled={action.busy} onClick={() => void save({ codeComparison: null })}>코드 비교 해제</button>}</div>
    </form>
    <form className="ws-form" onSubmit={(e) => { e.preventDefault(); const criteria = Object.entries(quotes).filter(([, evidence]) => evidence?.trim()).map(([type, evidence]) => ({ type, evidence }));
      void save({ promptComparison: { firstPrompt, followupPrompt, criteria } });
    }}>
      <h4>프롬프트 개선 근거</h4>{entry.metrics?.promptImprovement && <p>저장한 기준 {entry.metrics.promptImprovement.addedCount}개 · {entry.metrics.promptImprovement.criteria.map((c) => criteriaNames[c]).join(" · ")}</p>}
      <div className="form-grid"><label>최초 질문<textarea maxLength={12000} required value={firstPrompt} onChange={(e) => setFirstPrompt(e.target.value)} /></label><label>후속 질문<textarea maxLength={12000} required value={followupPrompt} onChange={(e) => setFollowupPrompt(e.target.value)} /></label></div>
      <p className="ws-muted">후속 질문에 새로 추가한 문구를 기준별로 그대로 인용하세요. 해당하지 않는 기준은 비워 두세요.</p>
      {Object.entries(criteriaNames).map(([type, label]) => <label key={type}>{label} 근거<input maxLength={500} value={quotes[type as Criterion] ?? ""} onChange={(e) => setQuotes({ ...quotes, [type]: e.target.value })} /></label>)}
      <div className="ws-pills"><button className="btn btn-secondary" disabled={action.busy || !firstPrompt.trim() || !followupPrompt.trim()}>질문 비교 저장</button>{entry.metrics?.promptImprovement && <button className="btn btn-ghost" type="button" disabled={action.busy} onClick={() => void save({ promptComparison: null })}>질문 비교 해제</button>}</div>
    </form><Feedback {...action} />
  </div></details>;
}

export default function EntryReview({ base, token, entry, onSave, index, activities, suggestions }: EntryProps & { index: number; activities: Candidate[]; suggestions: Candidate[] }) {
  const [decision, setDecision] = useState<Review["decision"] | "">(entry.review?.decision ?? "");
  const [category, setCategory] = useState<Review["category"] | "">(entry.review?.category ?? "");
  const [reason, setReason] = useState(entry.review?.reason ?? "");
  const [description, setDescription] = useState(entry.review?.error?.description ?? "");
  const [evidence, setEvidence] = useState(entry.review?.error?.evidence ?? "");
  const action = useAction();
  return <details className="ws-panel ws-review"><summary><span>대화 {index + 1} · {entry.prompt.slice(0, 64)}</span><span className="badge">{entry.review?.decision ?? "검토 대기"}</span></summary>
    <div className="ws-stack"><div className="ws-inset"><h4>내 질문</h4><p>{entry.prompt}</p><h4>AI 답변</h4><p>{entry.answer}</p></div>
      {entry.draft && <div className="ws-inset"><strong>AI 판단 초안 · {entry.draft.decision}</strong><p>{entry.draft.evidence}</p><button className="btn btn-secondary" onClick={() => setDecision(entry.draft!.decision)}>초안 판단 선택</button></div>}
      <form className="ws-form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
        await api(base + "/answers/" + entry.id, { method: "PATCH", token, body: { decision, category, reason, ...(description.trim() || evidence.trim() ? { error: { description, evidence } } : {}) } });
        onSave();
      }, "판단을 확정했습니다."); }}>
        <div className="form-grid"><label>판단<select value={decision} onChange={(e) => setDecision(e.target.value as Review["decision"])} required><option value="">선택하세요</option>{decisions.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label>활용 유형<select value={category} onChange={(e) => setCategory(e.target.value as Review["category"])} required><option value="">선택하세요</option>{categories.map((c) => <option key={c}>{c}</option>)}</select></label></div>
        <label>판단 이유<textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} required /></label>
        <div className="form-grid"><label>발견한 오류 (선택)<textarea value={description} onChange={(e) => setDescription(e.target.value)} required={!!evidence.trim()} maxLength={2000} /></label><label>오류 확인 근거<textarea value={evidence} onChange={(e) => setEvidence(e.target.value)} required={!!description.trim()} maxLength={2000} /></label></div>
        <button className="btn btn-primary" disabled={action.busy || !decision || !category || !reason.trim()}>판단 확정</button>
      </form><Feedback {...action} />
      <Evidence {...{ base, token, entry, onSave, activities, suggestions }} />
    </div>
  </details>;
}
