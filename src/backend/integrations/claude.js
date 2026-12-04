import { RequestError } from '../shared/request-error.js';
import { createDailyTokenBudget } from './daily-token-budget.js';
import { draftFormat, instructionsByType } from './generation-prompts.js';

const endpoint = 'https://hello.timelyai.io/api/v2/chat/direct/anthropic/v1/messages';

export function createClaudeGenerator({
  key, model = 'claude-haiku-5-5', effort = 'low', dailyTokenBudget = 450000, budgetFile,
}) {
  const reserve = createDailyTokenBudget(Number(dailyTokenBudget), budgetFile);
  return async (type, input) => {
    const classify = type === 'classify';
    const maxTokens = classify ? 4096 : 2048;
    const body = JSON.stringify({
      model, max_tokens: maxTokens,
      system: instructionsByType[type],
      messages: [{ role: 'user', content: JSON.stringify(input) }],
      output_config: {
        effort,
        ...(classify && { format: { type: 'json_schema', schema: draftFormat(input.decisions, { explicitNullBranches: true }).schema } }),
      },
    });
    // Timely does not implement count_tokens. Reserve UTF-8 bytes plus protocol overhead.
    const settle = reserve(Buffer.byteLength(body) + 256 + maxTokens);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45_000),
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body,
      });
      if (!response.ok) {
        if (response.status >= 400 && response.status < 500 && response.status !== 408) settle(0);
        throw new RequestError(502, `Timely Claude 요청이 실패했습니다 (HTTP ${response.status}).`);
      }
      const result = await response.json();
      const usage = result.usage;
      if (usage) {
        const counts = [usage.input_tokens, usage.output_tokens,
          usage.cache_creation_input_tokens ?? 0, usage.cache_read_input_tokens ?? 0];
        if (counts.every((v) => Number.isSafeInteger(v) && v >= 0)) {
          settle(counts.reduce((sum, count) => sum + count, 0));
        }
      }
      const output = result.content?.filter((block) => block.type === 'text').map((block) => block.text).join('');
      if (result.stop_reason !== 'end_turn' || !output?.trim()) throw new Error('Incomplete output');
      return classify ? JSON.parse(output).drafts : output;
    } catch (error) {
      if (error instanceof RequestError) throw error;
      // A timeout or invalid response can still incur charges. Keep the reservation.
      throw new RequestError(502, 'Claude 응답을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  };
}
