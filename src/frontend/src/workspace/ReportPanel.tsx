import { useState } from "react";
import ConversationTools from "./ConversationTools";
import { downloadDocx } from "../api";
import { Access, activityNames, categories, criteriaNames, dateLabel, decisions, EndpointProps, External, Feedback, LoadState, measure, Report, ReportCase, TimelineEvent, toolNames, useAction, useResource } from "./shared";

function CaseDetails({ item, events }: { item: ReportCase; events: TimelineEvent[] }) {
  const { review, metrics, link } = item;
  const activity = link && events.find((e) => e.id === link.type + ":" + link.id);
  return <div className="ws-stack ws-case">
    <div className="badges"><span className="badge">{review.decision}</span><span className="badge badge-accent">{review.category}</span><span className="badge">{toolNames[item.tool]}</span></div>
    <p className="ws-prose">{review.reason}</p>
    {review.error && <div className="ws-inset"><strong>발견한 오류</strong><p>{review.error.description}</p><strong>확인 근거</strong><p>{review.error.evidence}</p></div>}
    {link && <p>연결된 활동 · {activity?.url ? <External url={activity.url}>{activity.title}</External> : activityNames[link.type] + " " + link.id}</p>}
    {metrics.codeChange && <p>코드 수정률 {measure(metrics.codeChange.percent, "%")} · 추가 {metrics.codeChange.inserted}줄 · 삭제 {metrics.codeChange.deleted}줄 · 교체 {metrics.codeChange.replaced}줄</p>}
    {metrics.promptImprovement && <p>질문 기준 {metrics.promptImprovement.addedCount}개 추가 {metrics.promptImprovement.criteria.map((c) => criteriaNames[c]).join(" · ")}</p>}
  </div>;
}
function Stat({ name, value, note }: { name: string; value: string; note?: string }) {
  return <div className="stat-card"><span>{name}</span><strong>{value}</strong>{note && <small>{note}</small>}</div>;
}

export default function ReportPanel({ base, token, access, revision, initialMemberId }: EndpointProps & { access: Access; revision: number; initialMemberId?: string }) {
  const [memberId, setMemberId] = useState(initialMemberId ?? "");
  const [type, setType] = useState("");
  const suffix = memberId ? "?memberId=" + encodeURIComponent(memberId) : "";
  const report = useResource<Report>(base + "/report" + suffix, token, revision);
  const events = useResource<{ timeline: TimelineEvent[] }>(base + "/timeline" + suffix, token, revision);
  const action = useAction();
  const r = report.data;
  const rows = events.data?.timeline ?? [];
  const memberName = (id: string) => access.project.members.find((m) => m.id === id)?.displayName || "팀원";
  const personal = memberId && r?.members[0];
  const activityRows = rows.filter((e) => !type || e.type === type);
  return <div className="ws-stack">
    <ConversationTools base={base} token={token} context={access.role === "evaluator" ? "evaluation" : "report"} download={
      <button type="button" className="btn btn-secondary" disabled={!r || action.busy} onClick={() => void action.run(() => downloadDocx(base + "/report.docx" + suffix, token, access.project.name + "-" + (memberId ? memberName(memberId) : "팀") + "-리포트.docx"))}>Word 다운로드</button>
    }>
      <label className="ws-select-label">리포트 범위<span className="ws-select-wrap"><select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
        <option value="">팀 전체</option>{access.project.members.map((m) => <option key={m.id} value={m.id}>{m.displayName}{m.id === access.member?.id ? " (나)" : ""}</option>)}
      </select></span></label>
    </ConversationTools>
    <Feedback {...action} />
    {!r ? <LoadState {...report} /> : <>
      <div className="stat-grid">
        <Stat name="확정한 AI 판단" value={measure(r.reviewed, "건")} note={`검토 대기 ${r.pending}건`} />
        <Stat name="수정·삭제 비율" value={measure(r.revisedOrDiscardedPercent, "%")} note={`확정 판단 ${r.reviewed}건 기준`} />
        <Stat name={personal ? "개인 커밋" : "팀 저장소 커밋"} value={measure(personal ? personal.commits : r.counts.commits, "회")} note="GitHub 최근 조회 범위" />
        <Stat name={personal ? "개인 PR" : "팀 저장소 PR"} value={measure(personal ? personal.pulls : r.counts.pulls, "건")} note={personal ? "등록한 GitHub 계정 기준" : "GitHub 최근 조회 범위"} />
      </div>
      <section className="ws-panel"><h2>AI 활용 지표</h2><p className="ws-muted">{r.scope.ai} {r.scope.metrics}</p>
        <dl className="ws-metrics">
          <div><dt>평균 코드 수정률</dt><dd>{measure(r.metrics.codeChangeRate, "%")} <small>사례 {r.metrics.codeChangeSamples}건</small></dd></div>
          <div><dt>질문에 추가한 기준</dt><dd>{measure(r.metrics.promptCriteriaAdded, "개")} <small>사례 {r.metrics.promptImprovementSamples}건</small></dd></div>
          <div><dt>AI 판단을 연결한 PR</dt><dd>{measure(r.metrics.aiRecordedPullPercent, "%")} <small>{measure(r.metrics.pullsWithAiRecords)} / 저장소 PR {measure(r.metrics.trackedPulls)}건</small></dd></div>
        </dl>
        <h3>판단과 활용 유형</h3><div className="ws-pills">{decisions.map((d) => <span key={d}>{d} {r.decisions[d]}건</span>)}</div>
        <div className="ws-distribution">{categories.map((c) => {
          const count = r.usageTypes[c] ?? 0;
          const percent = r.reviewed ? r.usageTypePercentages?.[c] ?? 0 : null;
          return <div key={c}><div><strong>{c}</strong><span>{count} / {r.reviewed}건 · {measure(percent, "%")}</span></div>
            {percent !== null && <meter min={0} max={100} value={percent} aria-label={c + " 활용 비율"} aria-valuetext={percent + "%"} />}</div>;
        })}</div>
      </section>
      <section className="ws-panel"><h2>팀원 기여</h2><div className="ws-table"><table><thead><tr>{["팀원", "커밋", "커밋 비중", "PR", "핵심 버그 해결", "확정 판단"].map((x) => <th key={x}>{x}</th>)}</tr></thead>
        <tbody>{r.members.map((m) => <tr key={m.id}><th scope="row">{m.displayName}</th><td>{measure(m.commits)}</td><td>{measure(r.counts.commits && m.commits != null ? Math.round(m.commits * 1000 / r.counts.commits) / 10 : null, "%")}</td><td>{measure(m.pulls)}</td><td>{measure(m.coreBugs)}</td><td>{m.reviewed}</td></tr>)}</tbody>
      </table></div><p className="ws-muted">{r.scope.github || "조회 가능한 GitHub 활동이 없습니다."} 커밋 비중은 조회된 저장소 커밋 중 등록 계정이 작성한 비율입니다.</p></section>
      <section className="ws-panel"><h2>판단 사례 <small>{r.cases.length}건</small></h2>
        {r.cases.map((item) => <details key={item.sessionId + item.id} className="ws-item"><summary>{memberName(item.authorId)} · {item.review.category} · {item.review.decision}</summary><CaseDetails item={item} events={rows} /></details>)}
        {!r.cases.length && <p className="ws-muted">이 범위에 표시할 확정 사례가 없습니다.</p>}
        {r.publications.some((p) => p.links.length > 0) && <><h3>공유한 증빙 링크</h3>{r.publications.map((p) => p.links.length > 0 && <div key={p.sessionId} className="ws-inset"><strong>{memberName(p.memberId)} · {dateLabel(p.publishedAt)}</strong><ul>{p.links.map((l) => <li key={l}><External url={l}>{l}</External></li>)}</ul></div>)}</>}
      </section>
    </>}
    <section className="ws-panel"><div className="ws-tools"><h2>활동 타임라인</h2><label>활동 종류<select value={type} onChange={(e) => setType(e.target.value)}><option value="">모든 활동</option>{Object.entries(activityNames).map(([v, n]) => <option value={v} key={v}>{n}</option>)}</select></label></div>
      {!events.data ? <LoadState {...events} /> : activityRows.length ? <ol className="ws-timeline">{activityRows.map((e) => <li key={e.id}>
        <span className="badge">{activityNames[e.type]}</span><div><strong>{e.url ? <External url={e.url}>{e.title}</External> : e.title}</strong><small>{e.author || "작성자 미상"} · {dateLabel(e.at)}</small>
          {e.type === "ai" && e.related && <small>연결 활동 · {activityNames[e.related.type]} {e.related.id}</small>}</div>
      </li>)}</ol> : <p className="ws-muted">표시할 활동이 없습니다.</p>}
    </section>
  </div>;
}
