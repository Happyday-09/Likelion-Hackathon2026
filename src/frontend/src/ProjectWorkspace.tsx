import { useState } from "react";
import { Access, External, LoadState, useResource } from "./workspace/shared";
import { ConversationProvider } from "./workspace/ConversationTools";
import ReportPanel from "./workspace/ReportPanel";
import SessionsPanel from "./workspace/SessionsPanel";
import { AccessPanel, RepositoryPanel } from "./workspace/ProjectSettings";
import "./workspace/workspace.css";

type Props = { projectId: string; token: string; onBack: () => void; initialMemberId?: string };
type Tab = "report" | "sessions" | "repository" | "access";

export default function ProjectWorkspace(props: Props) {
  return <Workspace key={props.projectId + ":" + props.token + ":" + (props.initialMemberId ?? "")} {...props} />;
}

function Workspace({ projectId, token, onBack, initialMemberId }: Props) {
  const base = "/api/projects/" + encodeURIComponent(projectId);
  const access = useResource<Access>(base, token);
  const [tab, setTab] = useState<Tab>("report");
  const [revision, setRevision] = useState(0);
  const update = () => setRevision((v) => v + 1);
  const owner = access.data?.role === "owner";
  const evaluator = access.data?.role === "evaluator";
  const p = access.data?.project;
  const tabs: { id: Tab; label: string }[] = [{ id: "report", label: "프로젝트 리포트" }];
  if (evaluator) {
    if (p?.repository?.private === false) tabs.push({ id: "repository", label: "GitHub 저장소" });
  }
  else tabs.push({ id: "sessions", label: "내 AI 대화" }, { id: "repository", label: "GitHub 저장소" });
  if (owner) tabs.push({ id: "access", label: "참여 코드 관리" });
  return <section className="project-workspace">
    <button className="back-link" onClick={onBack}>← 프로젝트 목록</button>
    {!access.data || !p ? <LoadState {...access} /> : <ConversationProvider token={token}>
      <div className="detail-title"><div className="project-symbol large">{Array.from(p.name)[0]}</div><div>
        <div className="badges"><span className="badge badge-accent">{owner ? "팀장" : evaluator ? "평가자" : "팀원"}</span><span className="badge">팀원 {p.members.length}명</span></div>
        <h1>{p.name}</h1>{p.repository && <External url={p.repository.url}>{p.repository.fullName} ↗</External>}
      </div></div>
      <nav className="tabs ws-tabs" aria-label="프로젝트 메뉴">{tabs.map((t) => <button key={t.id} aria-current={tab === t.id ? "page" : undefined} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>{t.label}</button>)}</nav>
      {tab === "report" && <ReportPanel {...{ base, token, revision, initialMemberId }} access={access.data} />}
      {tab === "sessions" && !evaluator && <SessionsPanel {...{ base, token }} onChange={update} />}
      {tab === "repository" && (!evaluator || p.repository?.private === false) && <RepositoryPanel {...{ base, token }} access={access.data} onUpdate={() => { access.refresh(); update(); }} />}
      {tab === "access" && owner && <AccessPanel {...{ base, token }} access={access.data} />}
    </ConversationProvider>}
  </section>;
}
