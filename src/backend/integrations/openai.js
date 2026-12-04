import { RequestError } from '../shared/request-error.js';

import { draftFormat, instructionsByType } from './generation-prompts.js';

export function createOpenAIGenerator({ key, model, provider = 'openai' }) {
  if (!key || !model) return undefined;
  const endpoint = provider === 'timely'
    ? 'https://hello.timelyai.io/api/v2/chat/direct/openai/v1/responses'
    : 'https://api.openai.com/v1/responses';

  return async (type, input) => {
    const classify = type === 'classify';
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          model,
          store: false,
          instructions: instructionsByType[type],
          input: JSON.stringify(input),
          ...(classify && { text: { format: draftFormat(input.decisions) } }),
        }),
      });
      if (!response.ok) throw new Error('Model request failed');
      const result = await response.json();
      const output = result.output?.flatMap((item) => item.content ?? [])
        .filter((item) => item.type === 'output_text').map((item) => item.text).join('');
      if (result.status !== 'completed' || !output?.trim()) throw new Error('Model output incomplete');
      return classify ? JSON.parse(output).drafts : output;
    } catch {
      throw new RequestError(502, 'AI 응답을 받지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  };
}
