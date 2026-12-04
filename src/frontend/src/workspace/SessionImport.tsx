import { useState } from "react";
import { api } from "../api";
import { EndpointProps, Feedback, Session, Tool, toolNames, useAction } from "./shared";

export default function SessionImport({ base, token, onCreated }: EndpointProps & { onCreated: (id: string) => void }) {
  const [tool, setTool] = useState<Tool>("claude-code");
  const [mode, setMode] = useState<"file" | "pair" | "paste">("file");
  const [file, setFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [content, setContent] = useState("");
  const action = useAction();
  return <section className="ws-panel"><h2>AI 대화 가져오기</h2>
    <form className="ws-form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
      let result: Session;
      if (mode === "pair") {
        result = await api<Session>(base + "/sessions", { method: "POST", token, body: { tool, entries: [{ prompt, answer }] } });
      } else {
        const format = mode === "file" ? file?.name.split(".").pop()?.toLowerCase() : "txt";
        if (!format || !(tool === "chatgpt" ? ["md", "txt"] : ["md", "txt", "jsonl"]).includes(format)) throw new Error("선택한 도구에서 지원하는 확장자를 확인해 주세요.");
        result = await api<Session>(base + "/sessions/import", { method: "POST", token, body: { tool, format, content: mode === "file" ? await file!.text() : content } });
      }
      setPrompt(""); setAnswer(""); setContent(""); setFile(null); onCreated(result.id);
    }); }}>
      <div className="form-grid"><label>AI 도구<select value={tool} disabled={action.busy} onChange={(e) => { const t = e.target.value as Tool; setTool(t); setFile(null); setMode(t === "chatgpt" ? "pair" : "file"); }}>
        {Object.entries(toolNames).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        {tool === "chatgpt" && <label>가져오는 방식<select disabled={action.busy} value={mode} onChange={(e) => { setMode(e.target.value as typeof mode); setFile(null); }}>
          <option value="pair">질문·답변 직접 입력</option><option value="paste">대화 전체 붙여넣기</option><option value="file">파일 가져오기</option></select></label>}</div>
      {mode === "file" ? <label className="ws-upload">대화 파일 선택<input key={tool} type="file" required accept={tool === "chatgpt" ? ".txt,.md" : ".txt,.md,.jsonl"} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <small>{tool === "chatgpt" ? "TXT, Markdown" : "TXT, Markdown, JSONL"} · 질문·답변 최대 30쌍</small></label>
        : mode === "pair" ? <div className="form-grid"><label>내 질문<textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={12000} required /></label><label>ChatGPT 답변<textarea value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={12000} required /></label></div>
        : <label>대화 원문<textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder={"사용자: 첫 번째 질문\nChatGPT: 첫 번째 답변"} required /></label>}
      <button className="btn btn-primary" disabled={action.busy || (mode === "file" ? !file : mode === "pair" ? !prompt.trim() || !answer.trim() : !content.trim())}>{action.busy ? "등록 중…" : "대화 등록"}</button>
    </form><Feedback {...action} />
  </section>;
}
