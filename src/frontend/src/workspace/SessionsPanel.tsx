import { useState } from "react";
import { api, downloadDocx } from "../api";
import ConversationTools from "./ConversationTools";
import EntryReview from "./EntryReview";
import SessionImport from "./SessionImport";
import { Candidate, dateLabel, EndpointProps, Feedback, LoadState, measure, RepoDetails, Report, Session, SessionSummary, Summary, toolNames, useAction, useResource } from "./shared";

type SessionProps = EndpointProps & { session: Session; onUpdate: () => void };

function Publication({ base, token, session, onUpdate, savedIds, savedLinks }: SessionProps & { savedIds: string[]; savedLinks: string[] }) {
  const [selected, setSelected] = useState(savedIds);
  const [links, setLinks] = useState(savedLinks.join("\n"));
  const [confirm, setConfirm] = useState(false);
  const action = useAction();
  const reviewed = session.entries.filter((e) => e.review);
  return <section className="ws-panel"><h2>평가용 공유</h2>
    <p className="ws-muted">선택한 판단과 이유, 오류 근거, 비교 지표와 링크가 팀 리포트에 표시됩니다. 수정한 내용은 다시 공유할 때 반영됩니다.</p>
    {session.publishedAt && <p>최근 공개 · {dateLabel(session.publishedAt)}</p>}
    <form className="ws-form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
      await api(base + "/publication", { method: "PUT", token, body: { answerIds: selected, links: links.split("\n").map((s) => s.trim()).filter(Boolean) } }); setConfirm(false); onUpdate();
    }, "선택한 판단을 공유했습니다."); }}>
      <fieldset><legend>공유할 확정 판단</legend>{reviewed.length ? reviewed.map((item) => <label className="ws-check" key={item.id}><input type="checkbox" checked={selected.includes(item.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} />대화 {session.entries.indexOf(item) + 1} · {item.review!.decision} · {item.review!.reason}</label>) : <p className="ws-muted">먼저 한 건 이상의 판단을 확정하세요.</p>}</fieldset>
      <label>공유할 증빙 링크 (선택)<textarea value={links} onChange={(e) => setLinks(e.target.value)} placeholder="한 줄에 한 주소씩, 최대 10개" /></label>
      <div className="ws-pills"><button className="btn btn-primary" disabled={!selected.length || action.busy}>{session.publishedAt ? "공유 내용 갱신" : "선택한 판단 공유"}</button>
        {session.publishedAt && !confirm && <button type="button" className="btn btn-secondary" onClick={() => setConfirm(true)}>공유 해제</button>}</div>
    </form>
    {confirm && <div className="ws-inset"><p>이 세션을 팀과 평가자 리포트에서 내릴까요?</p><div className="ws-pills"><button className="btn btn-secondary" onClick={() => setConfirm(false)}>취소</button><button className="btn btn-primary" disabled={action.busy} onClick={() => void action.run(async () => {
      await api(base + "/publication", { method: "DELETE", token }); setConfirm(false); onUpdate();
    }, "공유를 해제했습니다.")}>해제 확정</button></div></div>}
    <Feedback {...action} />
  </section>;
}

function SessionDetail({ base, token, id, back, onChange }: EndpointProps & { id: string; back: () => void; onChange: () => void }) {
  const path = base + "/sessions/" + encodeURIComponent(id);
  const [revision, setRevision] = useState(0);
  const session = useResource<Session>(path, token, revision);
  const report = useResource<Summary>(path + "/report", token, revision);
  const suggestions = useResource<{ suggestions: { answerId: string; matches: Candidate[] }[] }>(path + "/link-suggestions", token);
  const repository = useResource<{ repository: RepoDetails | null }>(base + "/repository", token);
  const published = useResource<Report>(session.data?.publishedAt ? base + "/report" : null, token, revision);
  const action = useAction();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [analysisNote, setAnalysisNote] = useState("");
  const update = () => { setRevision((n) => n + 1); onChange(); };
  const repo = repository.data?.repository;
  const activities: Candidate[] = repo ? [
    ...repo.commits.map((a) => ({ ...a, type: "commit" as const })),
    ...repo.pulls.map((a) => ({ ...a, type: "pull" as const })),
    ...repo.issues.map((a) => ({ ...a, type: "issue" as const })),
  ] : [];
  const s = session.data;
  const saved = published.data?.publications.find((p) => p.sessionId === id && p.publishedAt === s?.publishedAt);
  return <div className="ws-stack">
    <button className="back-link" onClick={back}>← 내 대화 목록</button>
    {!s ? <LoadState {...session} /> : <>
      <section className="ws-panel ws-stack">
        <ConversationTools base={path} token={token} context="session" download={
          <button className="btn btn-secondary" disabled={action.busy} onClick={() => void action.run(() => downloadDocx(path + "/report.docx", token, "대화-리포트.docx"))}>세션 Word 다운로드</button>
        }>
          <div className="ws-session-summary"><span className="badge">{toolNames[s.tool]}</span><h2>대화 검토</h2><p className="ws-muted">{dateLabel(s.createdAt)} · 질문·답변 {s.entries.length}쌍</p>
            <button className="btn btn-secondary" disabled={action.busy} onClick={() => void action.run(async () => {
          setAnalysisNote("");
          const entries = await api<Session["entries"]>(path + "/analyze", { method: "POST", token }); update();
          const count = entries.filter((e) => e.draft).length;
          setAnalysisNote(count ? `AI 판단 초안 ${count}건을 생성했습니다.` : "초안을 제안할 근거가 충분하지 않습니다. 대화를 직접 검토해 주세요.");
        })}>{action.busy ? "요청 중…" : "AI 초안 분석"}</button>
          </div>
        </ConversationTools>
        {report.data ? <div className="ws-pills"><span>확정 {report.data.reviewed}건</span><span>대기 {report.data.pending}건</span><span>수정·삭제 비율 {measure(report.data.revisedOrDiscardedPercent, "%")}</span></div> : <LoadState {...report} />}<Feedback error={action.error} notice={analysisNote} />
      </section>
      {repository.error && <LoadState {...repository} />}{suggestions.error && <LoadState {...suggestions} />}
      {s.entries.map((entry, index) => <EntryReview key={entry.id} base={path} token={token} entry={entry} index={index} onSave={update} activities={activities} suggestions={suggestions.data?.suggestions.find((v) => v.answerId === entry.id)?.matches ?? []} />)}
      {s.publishedAt && !saved ? <LoadState {...published} /> : <Publication key={s.publishedAt ?? "private"} base={path} token={token} session={s} onUpdate={update}
        savedIds={s.publishedAt ? published.data?.cases.filter((c) => c.sessionId === id).map((c) => c.id) ?? [] : []}
        savedLinks={saved?.links ?? []} />}
      <section className="ws-panel"><h2>세션 삭제</h2>{!confirmDelete ? <button className="btn btn-secondary" onClick={() => setConfirmDelete(true)}>세션 삭제</button> : <>
        <p>원본 대화, 검토 기록과 공유한 판단을 함께 삭제할까요? 삭제하면 복구할 수 없습니다.</p>
        <div className="ws-pills"><button className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>취소</button><button className="btn btn-primary" disabled={action.busy} onClick={() => void action.run(async () => {
          await api(path, { method: "DELETE", token }); onChange(); back();
        })}>삭제 확정</button></div></>}</section>
    </>}
  </div>;
}

export default function SessionsPanel({ base, token, onChange }: EndpointProps & { onChange: () => void }) {
  const [id, setId] = useState("");
  const list = useResource<{ sessions: SessionSummary[] }>(base + "/sessions", token);
  const update = () => { list.refresh(); onChange(); };
  if (id) return <SessionDetail key={id} {...{ base, token, id }} back={() => setId("")} onChange={update} />;
  return <div className="ws-stack"><SessionImport {...{ base, token }} onCreated={(sid) => { update(); setId(sid); }} />
    <section className="ws-panel"><h2>내 대화 기록</h2>{!list.data ? <LoadState {...list} /> : !list.data.sessions.length ? <p className="ws-muted">등록한 대화가 없습니다.</p> : [...list.data.sessions].reverse().map((s) => <div className="ws-item ws-tools" key={s.id}>
      <div><strong>{toolNames[s.tool]} · 대화 {s.entryCount}쌍</strong><small className="ws-muted">{dateLabel(s.createdAt)} · {s.publishedAt ? "평가용 공유 중" : "비공개"}</small></div>
      <button className="btn btn-secondary" onClick={() => setId(s.id)}>검토하기</button>
    </div>)}</section>
  </div>;
}
