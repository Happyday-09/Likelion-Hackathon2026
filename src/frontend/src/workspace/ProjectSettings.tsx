import { useState } from "react";
import { api } from "../api";
import { Access, dateLabel, EndpointProps, External, Feedback, LoadState, RepoDetails, useAction, useResource } from "./shared";

type Invite = { code: string; expiresAt: string };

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
  const [invite, setInvite] = useState<Invite>();
  const inviteAction = useAction();
  const copy = useAction();
  return <div className="ws-stack">
    <section className="ws-panel"><h2>프로젝트 코드 공유</h2><p className="ws-muted">기업 또는 교수에게 이 코드를 전달하면 공개한 프로젝트 리포트를 볼 수 있습니다.</p>
      <label>프로젝트 코드 (UUID)<input readOnly value={access.project.id} onFocus={(e) => e.target.select()} /></label>
      <button className="btn btn-secondary" onClick={() => void copy.run(() => navigator.clipboard.writeText(access.project.id), "프로젝트 코드를 복사했습니다.")}>프로젝트 코드 복사</button>
    </section>
    <section className="ws-panel"><h2>팀원 초대</h2><p className="ws-muted">팀원에게는 프로젝트 코드와 초대 코드를 함께 전달하세요. 초대 코드는 24시간 동안 한 번 사용할 수 있습니다.</p>
      <button className="btn btn-primary" disabled={inviteAction.busy} onClick={() => void inviteAction.run(async () => setInvite(await api<Invite>(base + "/invites", { method: "POST", token, body: {} })))}>초대 코드 발급</button>
      {invite && <div className="ws-inset"><label>발급한 초대 코드<input readOnly value={invite.code} onFocus={(e) => e.target.select()} /></label>
        <div className="ws-tools"><small>{dateLabel(invite.expiresAt)}까지</small><button className="btn btn-secondary" onClick={() => void copy.run(() => navigator.clipboard.writeText(invite.code), "초대 코드를 복사했습니다.")}>초대 코드 복사</button></div></div>}
      <Feedback {...inviteAction} />
    </section><Feedback {...copy} />
  </div>;
}
