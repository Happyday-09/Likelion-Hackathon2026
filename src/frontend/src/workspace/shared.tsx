import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";

export type Tool = "claude-code" | "codex" | "chatgpt";
export const toolNames = { "claude-code": "Claude Code", codex: "Codex", chatgpt: "ChatGPT" };
export const activityNames = { commit: "커밋", pull: "PR", issue: "이슈", ai: "AI 판단" };
export const criteriaNames = { reproduction: "재현 조건", constraints: "제약 조건", testCriteria: "테스트 기준" };
export type Criterion = keyof typeof criteriaNames;
export const decisions = ["수정", "사용", "삭제"] as const;
export const categories = ["코드 생성", "디버깅", "아키텍처 설계", "기타"] as const;
export type Review = {
  decision: typeof decisions[number]; category: typeof categories[number]; reason: string;
  error?: { description: string; evidence: string };
};
export type Link = { type: "commit" | "pull" | "issue"; id: string | number };
export type Activity = { id: string | number; title: string; url: string };
export type Candidate = Link & Activity;
export type Metrics = {
  codeChange: { percent: number; changedLines: number; inserted: number; deleted: number; replaced: number } | null;
  promptImprovement: { addedCount: number; criteria: Criterion[] } | null;
};
export type Member = { id: string; displayName: string; githubLogin: string | null; role: "owner" | "member" };
export type Repo = { fullName: string; defaultBranch: string; url: string; description: string; private: boolean };
export type RepoDetails = {
  project: Repo & { readme: string; readmeTruncated: boolean };
  commits: Activity[]; pulls: Activity[]; issues: Activity[];
};
export type Access = {
  project: { id: string; name: string; members: Member[]; repository: Repo | null };
  role: "owner" | "member" | "evaluator"; member?: Member;
};
export type SessionSummary = { id: string; tool: Tool; createdAt: string; publishedAt: string | null; entryCount: number };
export type Entry = { id: string; prompt: string; answer: string; draft: { decision: Review["decision"]; evidence: string } | null; review: Review | null; link?: Link | null; metrics?: Metrics };
export type Session = Omit<SessionSummary, "entryCount"> & { entries: Entry[] };
export type EndpointProps = { base: string; token: string };
export type Summary = { reviewed: number; pending: number; decisions: Record<Review["decision"], number>; revisedOrDiscardedPercent: number | null; usageTypes: Record<string, number> };
export type ReportCase = { id: string; sessionId: string; authorId: string; tool: Tool; review: Review; metrics: Metrics; link: Link | null };
export type Report = Summary & {
  counts: { commits: number | null; pulls: number | null; issues: number | null; sessions: number; cases: number; members: number };
  members: { id: string; displayName: string; commits: number | null; pulls: number | null; coreBugs: number | null; pending: number; reviewed: number }[];
  cases: ReportCase[];
  metrics: { codeChangeRate: number | null; codeChangeSamples: number; promptCriteriaAdded: number | null; promptImprovementSamples: number; aiRecordedPullPercent: number | null; pullsWithAiRecords: number | null; trackedPulls: number | null };
  usageTypePercentages: Record<string, number> | null;
  publications: { sessionId: string; memberId: string; publishedAt: string; links: string[] }[];
  scope: { ai: string; github: string | null; metrics: string };
};
export type TimelineEvent = { id: string; type: keyof typeof activityNames; title: string; author: string | null; at: string | null; url: string | null; related: Link | null; sessionId?: string; caseId?: string };
export const dateLabel = (v: string | null) => v ? new Date(v).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "일시 미상";
export const measure = (v: number | null, unit = "") => v == null ? "—" : v.toLocaleString("ko-KR") + unit;
export const errorText = (e: unknown) => e instanceof Error ? e.message : "요청을 완료하지 못했습니다.";

export function useResource<T>(path: string | null, token: string, revision = 0) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ path: string; token: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    api<T>(path, { token }).then(
      (data) => { if (active) setResult({ path, token, data }); },
      (error) => { if (active) setResult({ path, token, error: errorText(error) }); },
    );
    return () => { active = false; };
  }, [path, token, revision, retry]);
  const current = result?.path === path && result?.token === token ? result : undefined;
  return { data: current?.data, error: current?.error, refresh: () => setRetry((i) => i + 1) };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const run = useCallback(async (fn: () => Promise<void>, message = "") => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setError(""); setNotice("");
    try { await fn(); setNotice(message); }
    catch (e) { setError(errorText(e)); }
    finally { lock.current = false; setBusy(false); }
  }, []);
  return { busy, error, notice, run };
}
export function Feedback({ error, notice }: { error?: string; notice?: string }) {
  return <>{error && <p className="ws-error" role="alert">{error}</p>}{notice && <p className="ws-note" role="status">{notice}</p>}</>;
}
export function LoadState({ error, refresh }: { error?: string; refresh: () => void }) {
  return error ? <div role="alert" className="ws-error">{error} <button type="button" className="btn btn-secondary" onClick={refresh}>다시 시도</button></div>
    : <p role="status" className="ws-muted">불러오는 중…</p>;
}
export function External({ url, children }: { url: string; children: React.ReactNode }) {
  return /^https?:\/\//i.test(url) ? <a href={url} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>;
}
