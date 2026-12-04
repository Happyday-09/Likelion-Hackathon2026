import { createContext, useContext, useId, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import { dateLabel, errorText, Feedback, LoadState, toolNames, useResource, type EndpointProps, type SessionSummary } from "./shared";

type Mode = "coach" | "practice" | "interview";
const modes = {
  coach: { title: "AI 활용 코칭", description: "이 세션에서 확정한 판단을 바탕으로 피드백을 받으세요." },
  practice: { title: "모의 면접", description: "이 세션의 판단 이유와 근거를 바탕으로 면접 질문에 답해 보세요." },
  interview: { title: "AI 모의 면접", description: "팀이 평가용으로 공유한 판단을 바탕으로 면접 질문을 준비하세요." },
};
const memberModes: Mode[] = ["coach", "practice"];
const evaluatorModes: Mode[] = ["interview"];

type ChatMessage = { role: "assistant" | "user"; content: string };
type Chat = { history: ChatMessage[]; draft: string; busy: boolean; error: string };
const emptyChat: Chat = { history: [], draft: "", busy: false, error: "" };

type Conversations = {
  chats: Record<string, Chat>;
  edit: (path: string, draft: string) => void;
  send: (path: string) => Promise<void>;
};
const ConversationContext = createContext<Conversations | null>(null);

export function ConversationProvider({ token, children }: { token: string; children: ReactNode }) {
  const [chats, setChats] = useState<Record<string, Chat>>({});
  const pending = useRef(new Set<string>());
  function patch(path: string, changes: Partial<Chat>) {
    setChats((all) => ({ ...all, [path]: { ...(all[path] ?? emptyChat), ...changes } }));
  }
  async function send(path: string) {
    const chat = chats[path] ?? emptyChat;
    const content = chat.draft.trim();
    if (!content || pending.current.has(path)) return;
    pending.current.add(path);
    patch(path, { busy: true, error: "" });
    try {
      const history = chat.history.slice(-12).map((message) => ({ ...message, content: message.content.slice(0, 4000) }));
      const { reply } = await api<{ reply: string }>(path, { method: "POST", token, body: { message: content, history } });
      patch(path, { draft: "", history: [...chat.history, { role: "user", content }, { role: "assistant", content: reply }] });
    } catch (e) {
      patch(path, { error: errorText(e) });
    } finally {
      pending.current.delete(path);
      patch(path, { busy: false });
    }
  }
  return <ConversationContext.Provider value={{ chats, edit: (path, draft) => patch(path, { draft }), send }}>
    {children}
  </ConversationContext.Provider>;
}

function Conversation({ path }: { path: string }) {
  const store = useContext(ConversationContext);
  const messageId = useId();
  if (!store) throw new Error("프로젝트 대화 상태를 찾을 수 없습니다.");
  const chat = store.chats[path] ?? emptyChat;
  return <>
    <div className="ws-chat" role="log" aria-label="대화 기록">{chat.history.map((message, i) =>
      <div className={message.role === "user" ? "message me" : "message"} key={i}>
        <span>{message.role === "user" ? "나" : "AI"}</span><p>{message.content}</p>
      </div>
    )}</div>
    <form className="ws-form" onSubmit={(e) => { e.preventDefault(); void store.send(path); }}>
      <div className="ws-message-field">
        <label htmlFor={messageId}>메시지</label>
        <textarea id={messageId} maxLength={4000} value={chat.draft} onChange={(e) => store.edit(path, e.target.value)} disabled={chat.busy} />
      </div>
      <button className="btn btn-primary" disabled={!chat.draft.trim() || chat.busy}>{chat.busy ? "응답 기다리는 중…" : "전송"}</button>
    </form>
    <Feedback error={chat.error} />
  </>;
}

type Props = EndpointProps & {
  context: "session" | "report" | "evaluation";
  children: ReactNode;
  download: ReactNode;
};
export default function ConversationTools({ base, token, context, children, download }: Props) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const panelId = useId();
  const needsSession = context === "report";
  const list = useResource<{ sessions: SessionSummary[] }>(needsSession && mode ? base + "/sessions" : null, token);
  const sessions = list.data?.sessions;
  const sessionId = sessions?.find((s) => s.id === selectedId)?.id ?? sessions?.at(-1)?.id;
  const target = needsSession ? sessionId && base + "/sessions/" + encodeURIComponent(sessionId) : base;
  return <>
    <div className="ws-tools ws-report-tools">
      {children}
      <div className="ws-report-actions">
        <div className="ws-conversation-buttons" role="group" aria-label="AI 대화">
          {(context === "evaluation" ? evaluatorModes : memberModes).map((key) =>
            <button key={key} type="button" className="btn btn-secondary" aria-controls={panelId} aria-expanded={mode === key} onClick={() => setMode(mode === key ? null : key)}>{modes[key].title}</button>
          )}
        </div>
        {download}
      </div>
    </div>
    <div id={panelId} hidden={!mode}>
      {mode && <section className="ws-panel ws-conversation" aria-labelledby={panelId + "-title"}>
        <h2 id={panelId + "-title"}>{modes[mode].title}</h2>
        <p className="ws-muted">{modes[mode].description}</p>
        {needsSession && (sessions ? sessions.length > 0 ?
          <label className="ws-select-label">내 대화 세션<span className="ws-select-wrap">
            <select value={sessionId} onChange={(e) => setSelectedId(e.target.value)}>
              {[...sessions].reverse().map((s) => <option key={s.id} value={s.id}>{toolNames[s.tool]} · {dateLabel(s.createdAt)} · 대화 {s.entryCount}쌍</option>)}
            </select>
          </span></label>
          : <p className="ws-muted">‘내 AI 대화’에서 대화를 등록한 뒤 시작하세요.</p>
          : <LoadState {...list} />)}
        {target && <Conversation path={target + (mode === "practice" ? "/interview" : "/agent")} />}
      </section>}
    </div>
  </>;
}
