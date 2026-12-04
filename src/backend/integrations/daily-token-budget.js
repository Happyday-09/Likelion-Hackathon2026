import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RequestError } from '../shared/request-error.js';

const defaultFile = fileURLToPath(new URL('../.usage/claude-tokens.json', import.meta.url));
const kstDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

export function createDailyTokenBudget(limit, file = defaultFile) {
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new Error('CHAT_DAILY_TOKEN_BUDGET에 0 이상의 정수를 설정해 주세요.');
  }

  // This backend runs as one process. Synchronous updates keep parallel requests serialized.
  function read() {
    try {
      const usage = JSON.parse(readFileSync(file, 'utf8'));
      if (typeof usage.day !== 'string' || !Number.isSafeInteger(usage.tokens) || usage.tokens < 0) {
        throw new Error('Invalid token ledger');
      }
      return usage;
    } catch (error) {
      if (error.code === 'ENOENT') return { day: '', tokens: 0 };
      throw new RequestError(503, 'AI 토큰 사용량을 확인하지 못했습니다.');
    }
  }

  function save(usage) {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file + '.tmp', JSON.stringify(usage), { mode: 0o600 });
      renameSync(file + '.tmp', file);
    } catch {
      throw new RequestError(503, 'AI 토큰 사용량을 저장하지 못했습니다.');
    }
  }

  return function reserve(tokens) {
    const day = kstDate.format(new Date());
    const usage = read();
    const spent = usage.day === day ? usage.tokens : 0;
    if (spent + tokens > limit) {
      throw new RequestError(429, '이 요청에 필요한 일일 AI 토큰 예산이 부족합니다.');
    }
    save({ day, tokens: spent + tokens });
    return function settle(actual) {
      const current = read();
      if (current.day === day) save({ day, tokens: current.tokens - tokens + actual });
    };
  };
}
