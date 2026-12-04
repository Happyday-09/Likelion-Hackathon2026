import { useState } from "react";
import { api } from "../api";
import { Access, dateLabel, EndpointProps, External, Feedback, LoadState, RepoDetails, useAction, useResource } from "./shared";

type Grant = { id: string; expiresAt: string };
type NewGrant = { code: string; expiresAt: string; id?: string };

export function RepositoryPanel({ base, token, access, onUpdate }: EndpointProps & { access: Access; onUpdate: () => void }) {
  const [repo, setRepo] = useState(access.project.repository?.fullName ?? "");
  const [expanded, setExpanded] = useState(false);
  const [repositoryToken, setRepositoryToken] = useState("");
  const resource = useResource<{ repository: RepoDetails | null }>(base + "/repository", token);
  const details = resource.data?.repository?.project;
  const action = useAction();
  return <div className="ws-stack">
    {access.role === "owner" && <section className="ws-panel"><h2>GitHub 저장소 연결</h2>
      <form className="ws-form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
        const credential = repositoryToken.trim();
        setRepositoryToken("");
        await api(base + "/repository", { method: "PUT", token, body: { repo: repo.trim(), ...(credential && { repositoryToken: credential }) } }); setExpanded(false); resource.refresh(); onUpdate();
      }, "저장소 활동을 불러왔습니다."); }}>
        <label>저장소 주소<input value={repo} onChange={(e) => setRepo(e.target.value)} required placeholder="owner/repository" /></label>
        <label>비공개 저장소용 GitHub 토큰 (선택)<input type="password" autoComplete="off" spellCheck={false} value={repositoryToken} onChange={(e) => setRepositoryToken(e.target.value)} /></label>
        <button className="btn btn-primary" disabled={action.busy || !repo.trim()}>{action.busy ? "저장소 조회 중…" : repo.trim() === access.project.repository?.fullName ? "저장소 새로고침" : "저장소 연결"}</button>
      </form><Feedback {...action} /></section>}
    {!resource.data ? <LoadState {...resource} /> : details ? <section className="readme">
      <div className="readme-head"><div><h2>README.md</h2></div><span>{details.defaultBranch}</span></div>
      <div className="ws-readme"><h3><External url={details.url}>{details.fullName}</External></h3>{details.description && <p>{details.description}</p>}
        {details.readme ? <pre>{expanded ? details.readme : details.readme.split("\n").slice(0, 6).join("\n").slice(0, 600)}</pre> : <p className="ws-muted">이 저장소에 README가 없습니다.</p>}
        {expanded && details.readmeTruncated && <External url={details.url + "#readme"}>GitHub에서 README 전체 열기 ↗</External>}
      </div>
      {(details.readme.length > 600 || details.readme.split("\n").length > 6) && <button className="readmore" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "접기" : "더보기"}</button>}
    </section> : <section className="ws-panel"><h2>저장소</h2><p className="ws-muted">연결한 저장소가 없습니다.</p></section>}
  </div>;
}

export function AccessPanel({ base, token, access }: EndpointProps & { access: Access }) {
  const [invite, setInvite] = useState<NewGrant>();
  const [issued, setIssued] = useState<NewGrant>();
  const grants = useResource<{ codes: Grant[] }>(base + "/evaluator-codes", token);
  const inviteAction = useAction();
  const codeAction = useAction();
  const copy = useAction();
  const [revoking, setRevoking] = useState("");
  function grantInfo(grant: NewGrant) {
    return <div className="ws-inset"><label>발급한 코드<input readOnly value={grant.code} onFocus={(e) => e.target.select()} /></label>
      <div className="ws-tools"><small>{dateLabel(grant.expiresAt)}까지</small><button className="btn btn-secondary" onClick={() => void copy.run(() => navigator.clipboard.writeText(grant.code), "코드를 복사했습니다.")}>코드 복사</button></div></div>;
  }
  return <div className="ws-stack">
    <section className="ws-panel"><h2>프로젝트 ID</h2><p className="ws-muted">참여할 사람에게 프로젝트 ID와 코드를 함께 전달하세요.</p>
      <label>프로젝트 ID<input readOnly value={access.project.id} onFocus={(e) => e.target.select()} /></label>
    </section>
    <section className="ws-panel"><h2>팀원 초대</h2><p className="ws-muted">초대 코드는 24시간 동안 한 번 사용할 수 있습니다.</p>
      <button className="btn btn-primary" disabled={inviteAction.busy} onClick={() => void inviteAction.run(async () => setInvite(await api<NewGrant>(base + "/invites", { method: "POST", token, body: {} })))}>초대 코드 발급</button>
      {invite && grantInfo(invite)}<Feedback {...inviteAction} />
    </section>
    <section className="ws-panel"><h2>평가자 접근</h2><p className="ws-muted">평가 코드는 7일 동안 유효합니다. 코드를 회수하면 해당 코드로 접속한 평가자의 접근도 종료됩니다.</p>
      <button className="btn btn-primary" disabled={codeAction.busy} onClick={() => void codeAction.run(async () => {
        setIssued(await api<NewGrant>(base + "/evaluator-codes", { method: "POST", token, body: {} })); grants.refresh();
      })}>평가 코드 발급</button>
      {issued && grantInfo(issued)}
      <h3>발급한 평가 코드</h3>
      {!grants.data ? <LoadState {...grants} /> : !grants.data.codes.length ? <p className="ws-muted">발급한 코드가 없습니다.</p> : grants.data.codes.map((g) => <div className="ws-item ws-tools" key={g.id}><div><strong>코드 {g.id.slice(0, 8)}</strong><small className="ws-muted">{dateLabel(g.expiresAt)} 만료</small></div>
        {revoking === g.id ? <div className="ws-pills"><button className="btn btn-secondary" disabled={codeAction.busy} onClick={() => setRevoking("")}>취소</button><button className="btn btn-primary" disabled={codeAction.busy} onClick={() => void codeAction.run(async () => {
          await api(base + "/evaluator-codes/" + encodeURIComponent(g.id), { method: "DELETE", token }); if (issued?.id === g.id) setIssued(undefined); setRevoking(""); grants.refresh();
        }, "평가 코드를 회수했습니다.")}>회수 확정</button></div> : <button className="btn btn-secondary" onClick={() => setRevoking(g.id)}>회수</button>}</div>)}
      <Feedback {...codeAction} />
    </section><Feedback {...copy} />
  </div>;
}
