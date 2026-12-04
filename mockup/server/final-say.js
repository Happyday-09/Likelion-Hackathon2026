import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { RequestError } from './github.js';

const decisions = ['수정', '사용', '삭제'];
const supportedTools = ['claude-code', 'codex'];
const categories = ['코드 생성', '디버깅', '아키텍처 설계', '기타'];
const maxEntries = 30;
const maxEntryLength = 12_000;
const maxReviewTextLength = 2_000;
const maxMessageLength = 4_000;

function isText(value, maxLength = Infinity) {
  return typeof value === 'string' && value.length <= maxLength && value.trim().length > 0;
}

function buildReport(entries) {
  const decisionCounts = { 수정: 0, 사용: 0, 삭제: 0 };
  const countsByCategory = new Map();
  const errorCases = [];
  let reviewed = 0;

  for (const { id, review } of entries) {
    if (!review) continue;
    const { decision, category, error } = review;
    reviewed += 1;
    decisionCounts[decision] += 1;
    countsByCategory.set(category, (countsByCategory.get(category) ?? 0) + 1);
    if (error) errorCases.push({ answerId: id, ...error });
  }

  return {
    reviewed,
    pending: entries.length - reviewed,
    decisions: decisionCounts,
    revisedOrDiscardedPercent: reviewed
      ? Math.round((decisionCounts.수정 + decisionCounts.삭제) / reviewed * 100)
      : null,
    usageTypes: Object.fromEntries(countsByCategory),
    errorCases,
  };
}

export function createFinalSayRouter({ generate } = {}) {
  const router = Router();
  const sessions = new Map();

  router.param('sessionId', (req, res, next, sessionId) => {
    const session = sessions.get(sessionId);
    if (!session) return next(new RequestError(404, 'Final Say 세션을 찾을 수 없습니다.'));
    res.locals.finalSaySession = session;
    next();
  });

  async function requestGeneration(task, input) {
    if (typeof generate !== 'function') {
      throw new RequestError(503, 'Final Say AI 기능이 연결되지 않았습니다.');
    }
    try {
      return await generate(task, input);
    } catch {
      throw new RequestError(502, 'Final Say AI 응답을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }

  router.post('/sessions', (req, res) => {
    const { tool, entries } = req.body ?? {};
    if (!supportedTools.includes(tool)) {
      throw new RequestError(400, '도구는 claude-code 또는 codex를 선택해 주세요.');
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
    res.status(201).json(session);
  });

  router.post('/sessions/:sessionId/analyze', async (req, res) => {
    const { entries } = res.locals.finalSaySession;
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
    res.json(entries);
  });

  router.patch('/sessions/:sessionId/answers/:answerId', (req, res) => {
    const { entries } = res.locals.finalSaySession;
    const entry = entries.find(({ id }) => id === req.params.answerId);
    if (!entry) throw new RequestError(404, '검토할 답변을 찾을 수 없습니다.');

    const { decision, category, reason, error } = req.body ?? {};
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
    res.json(entry);
  });

  router.get('/sessions/:sessionId/report', (req, res) => {
    res.json(buildReport(res.locals.finalSaySession.entries));
  });

  router.post('/sessions/:sessionId/agent', async (req, res) => {
    const { message } = req.body ?? {};
    if (!isText(message, maxMessageLength)) {
      throw new RequestError(400, '코칭 메시지를 4,000자 이내로 입력해 주세요.');
    }

    const { entries } = res.locals.finalSaySession;
    const cases = entries.filter(({ review }) => review).map(({ prompt, review }) => ({ prompt, review }));
    const reply = await requestGeneration('coach', {
      message: message.trim(),
      report: buildReport(entries),
      cases: structuredClone(cases),
    });
    if (!isText(reply)) throw new RequestError(502, 'Final Say 코칭 응답 형식이 올바르지 않습니다.');
    res.json({ reply });
  });

  return router;
}
