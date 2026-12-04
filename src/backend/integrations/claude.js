import { RequestError } from '../shared/request-error.js';
import { createDailyTokenBudget } from './daily-token-budget.js';
import { draftFormat, instructionsByType } from './generation-prompts.js';

const endpoint = 'https://hello.timelyai.io/api/v2/chat/direct/anthropic/v1/messages';

const providerErrors = new Set([
  'invalid_request_error', 'authentication_error', 'permission_error', 'not_found_error',
  'request_too_large', 'rate_limit_error', 'api_error', 'overloaded_error', 'billing_error',
]);

async function logUpstreamError(response) {
  const { headers, status } = response;
  const media = headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const contentType = ['application/json', 'application/problem+json', 'text/html', 'text/plain'].includes(media)
    ? media : 'other';
  let detail = '';
  try {
    const chunks = [];
    let remaining = 16_384;
    for await (const chunk of response.body ?? []) {
      chunks.push(chunk.subarray(0, remaining));
      remaining -= chunk.byteLength;
      if (remaining <= 0) break;
    }
    detail = Buffer.concat(chunks).toString('utf8');
  } catch { /* Log the available headers if the error body was interrupted. */ }
  let payload;
  try { payload = JSON.parse(detail); } catch { /* Gateways also send HTML or plain text. */ }
  const providerType = payload?.error?.type;
  const requestId = headers.get('request-id') || headers.get('x-request-id') || payload?.request_id;
  const ray = headers.get('cf-ray');
  const code = detail.match(/(?:error(?:\s+code)?|cf-error-code)["':\s>]+(100[5-9]|101[025]|1020|1106)\b/i)?.[1];
  let category = 'upstream_http_error';
  if (status === 403) {
    category = 'forbidden_unspecified';
    if (code === '1009' || /(?:unsupported|restricted|blocked|banned)[ _-](?:country|region)|(?:country|region)[ _-](?:is )?(?:blocked|not supported)|(?:지역|국가).{0,30}(?:제한|차단)/i.test(detail)) {
      category = 'region_restriction_indicated';
    } else if (['1006', '1007', '1008', '1106'].includes(code) || /\bip\b.{0,80}(?:allow|block|restrict|denied|접근|제한|차단|허용)|(?:허용|차단|제한).{0,30}\bip\b/i.test(detail)) {
      category = 'ip_restriction_indicated';
    } else if (code || headers.get('cf-mitigated') === 'challenge' || /sorry, you have been blocked|web application firewall/i.test(detail)) {
      category = 'edge_block_indicated';
    }
  }
  console.warn('timely_claude_upstream_error', {
    status, category, contentType, edgeCode: code ?? null,
    providerErrorType: providerErrors.has(providerType) ? providerType : null,
    requestId: typeof requestId === 'string' && /^(?:req_[a-zA-Z0-9]{16,48}|[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(requestId) ? requestId : null,
    rayId: ray && /^[a-f\d]{16}(?:-[A-Z]{3})?$/i.test(ray) ? ray : null,
  });
}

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
        await logUpstreamError(response);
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
