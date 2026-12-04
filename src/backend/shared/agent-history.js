import { RequestError } from './request-error.js';

export function normalizeAgentHistory(history = []) {
  if (!Array.isArray(history) || history.length > 12 || history.some((entry) =>
    !['user', 'assistant'].includes(entry?.role) || typeof entry.content !== 'string'
    || !entry.content.trim() || entry.content.length > 4_000
  )) {
    throw new RequestError(400, 'Agent 대화 내역은 메시지당 4,000자 이내로 최근 12개까지 전달해 주세요.');
  }

  return history.map(({ role, content }) => ({ role, content: content.trim() }));
}
