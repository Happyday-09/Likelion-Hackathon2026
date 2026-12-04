import { randomUUID } from 'node:crypto';
import { normalizeAgentHistory } from '../../shared/agent-history.js';
import { RequestError } from '../../shared/request-error.js';
import { buildReport } from './report.js';

const decisions = ['수정', '사용', '삭제'];
const supportedTools = ['claude-code', 'codex', 'chatgpt'];
const categories = ['코드 생성', '디버깅', '아키텍처 설계', '기타'];
const maxEntries = 30;
const maxEntryLength = 12_000;
const maxReviewTextLength = 2_000;
const maxMessageLength = 4_000;

function isText(value, maxLength = Infinity) {
  return typeof value === 'string' && value.length <= maxLength && value.trim().length > 0;
}

export function createFinalSayService({ generate } = {}) {
  const sessions = new Map();

  function getSession(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) throw new RequestError(404, 'Final Say 세션을 찾을 수 없습니다.');
    return session;
  }

  async function requestGeneration(task, input) {
    if (typeof generate !== 'function') {
      throw new RequestError(503, 'Final Say AI 기능이 연결되지 않았습니다.');
    }
    try {
      return await generate(task, input);
    } catch (error) {
      if (error instanceof RequestError) throw error;
      throw new RequestError(502, 'Final Say AI 응답을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }

  function createSession({ tool, entries }) {
    if (!supportedTools.includes(tool)) {
      throw new RequestError(400, '도구는 claude-code, codex, chatgpt 중 하나를 선택해 주세요.');
    }
    if (!Array.isArray(entries) || entries.length === 0 || entries.length > maxEntries) {
      throw new RequestError(400, '질문과 답변을 담은 기록을 1~30건 입력해 주세요.');
    }
    if (entries.some((entry) => !isText(entry?.prompt, maxEntryLength) || !isText(entry?.answer, maxEntryLength))) {
      throw new RequestError(400, '질문과 답변은 각각 12,000자 이내로 입력해 주세요.');
    }

    const session = {
      id: randomUUID(),
      tool,
      entries: entries.map(({ prompt, answer }) => ({
        id: randomUUID(), prompt, answer, draft: null, review: null,
      })),
    };
    sessions.set(session.id, session);
    return session;
  }

  async function analyzeSession({ entries }) {
    const drafts = await requestGeneration('classify', {
      decisions: [...decisions],
      entries: entries.map(({ id, prompt, answer }) => ({ id, prompt, answer })),
    });
    if (!Array.isArray(drafts)) {
      throw new RequestError(502, 'Final Say 분석 응답 형식이 올바르지 않습니다.');
    }

    const draftsByAnswer = new Map(drafts.map((draft) => [draft?.answerId, draft]));
    for (const [index, entry] of entries.entries()) {
      const draft = draftsByAnswer.get(entry.id);
      entry.draft = null;
      if (!decisions.includes(draft?.decision) || !isText(draft.evidence)) continue;

      const evidence = draft.evidence.trim();
      const hasEvidence = entry.answer.includes(evidence) || entries.slice(index + 1).some(
        ({ prompt }) => prompt.includes(evidence),
      );
      if (hasEvidence) entry.draft = { decision: draft.decision, evidence };
    }
    return entries;
  }

  function reviewAnswer({ entries }, answerId, { decision, category, reason, error }) {
    const entry = entries.find(({ id }) => id === answerId);
    if (!entry) throw new RequestError(404, '검토할 답변을 찾을 수 없습니다.');

    if (!decisions.includes(decision) || !categories.includes(category) || !isText(reason, maxReviewTextLength)) {
      throw new RequestError(400, '수정, 사용, 삭제 중 하나와 활용 유형을 선택하고 판단 이유를 2,000자 이내로 입력해 주세요.');
    }
    if (error != null && (!isText(error.description, maxReviewTextLength) || !isText(error.evidence, maxReviewTextLength))) {
      throw new RequestError(400, '오류 내용과 근거를 각각 2,000자 이내로 입력해 주세요.');
    }

    entry.review = { decision, category: category.trim(), reason: reason.trim() };
    if (error != null) {
      entry.review.error = { description: error.description.trim(), evidence: error.evidence.trim() };
    }
    return entry;
  }

  async function coachSession({ entries }, { message, history }) {
    if (!isText(message, maxMessageLength)) {
      throw new RequestError(400, '코칭 메시지를 4,000자 이내로 입력해 주세요.');
    }

    const cases = entries.filter(({ review }) => review).map(({ prompt, review }) => ({ prompt, review }));
    const reply = await requestGeneration('coach', {
      message: message.trim(),
      ...(history !== undefined && { history: normalizeAgentHistory(history) }),
      report: buildReport(entries),
      cases: structuredClone(cases),
    });
    if (!isText(reply)) throw new RequestError(502, 'Final Say 코칭 응답 형식이 올바르지 않습니다.');
    return reply;
  }

  const deleteSession = (sessionId) => sessions.delete(sessionId);

  return { getSession, createSession, deleteSession, analyzeSession, reviewAnswer, coachSession };
}
