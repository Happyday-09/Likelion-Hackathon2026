import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createClaudeGenerator } from '../integrations/claude.js';

async function ledger(t) {
  const folder = await mkdtemp(join(tmpdir(), 'final-say-budget-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return join(folder, 'usage.json');
}

function message(text, stop_reason = 'end_turn') {
  return Response.json({
    content: [{ type: 'thinking', thinking: 'ignored' }, { type: 'text', text }],
    stop_reason,
    usage: { input_tokens: 69, output_tokens: 11 },
  });
}

test('Claude uses the Timely Messages contract and parses structured classification', async (t) => {
  const budgetFile = await ledger(t);
  const generate = createClaudeGenerator({ key: 'test', budgetFile });
  t.mock.method(globalThis, 'fetch', (url, init) => {
    assert.equal(url, 'https://hello.timelyai.io/api/v2/chat/direct/anthropic/v1/messages');
    assert.equal(init.headers['x-api-key'], 'test');
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'claude-haiku-5-5');
    assert.equal(body.output_config.effort, 'low');
    const fields = body.output_config.format.schema.properties.drafts.items.properties;
    assert.deepEqual(fields.decision.anyOf, [{ type: 'string', enum: ['사용'] }, { type: 'null' }]);
    assert.deepEqual(fields.evidence.anyOf, [{ type: 'string' }, { type: 'null' }]);
    return message('{"drafts":[{"answerId":"a","decision":null,"evidence":null}]}');
  });
  assert.deepEqual(await generate('classify', { decisions: ['사용'], entries: [] }), [
    { answerId: 'a', decision: null, evidence: null },
  ]);
  assert.equal(JSON.parse(await readFile(budgetFile)).tokens, 80);
});

test('reserves concurrent tokens, persists usage, and releases rejected requests', async (t) => {
  const budgetFile = await ledger(t);
  const options = { key: 'test', budgetFile, dailyTokenBudget: 4500 };
  const generate = createClaudeGenerator(options);
  const pending = Promise.withResolvers();
  const provider = t.mock.method(globalThis, 'fetch', () => pending.promise);
  const first = generate('coach', {});
  await assert.rejects(generate('coach', {}), { status: 429 });
  assert.equal(provider.mock.callCount(), 1);
  pending.resolve(message('완료'));
  assert.equal(await first, '완료');

  const afterRestart = createClaudeGenerator(options);
  provider.mock.mockImplementation(() => new Response(null, { status: 400 }));
  await assert.rejects(afterRestart('coach', {}), { status: 502 });
  assert.equal(JSON.parse(await readFile(budgetFile)).tokens, 80);

  provider.mock.mockImplementation(() => message('부분', 'max_tokens'));
  await assert.rejects(afterRestart('interview', {}), { status: 502 });
  assert.equal(JSON.parse(await readFile(budgetFile)).tokens, 160);
});
