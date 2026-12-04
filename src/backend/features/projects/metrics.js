import { RequestError } from '../../shared/request-error.js';

const maxSnapshotLength = 12_000;
const maxCodeLines = 500;
const maxEvidenceLength = 500;
const promptCriteria = ['reproduction', 'constraints', 'testCriteria'];

function codeLines(snapshot) {
  if (typeof snapshot !== 'string' || snapshot.length > maxSnapshotLength) {
    throw new RequestError(400, '원본·최종 코드를 각각 12,000자 이내로 입력해 주세요.');
  }
  const normalized = snapshot.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const lines = normalized === '' ? [] : normalized.split('\n');
  if (lines.length > maxCodeLines) {
    throw new RequestError(400, '원본·최종 코드를 각각 500줄 이내로 입력해 주세요.');
  }
  return lines;
}

function countEdits(original, final) {
  let previous = Array.from({ length: final.length + 1 }, (_, inserted) => ({
    changedLines: inserted, inserted, deleted: 0, replaced: 0,
  }));
  for (let row = 1; row <= original.length; row += 1) {
    const current = [{ changedLines: row, inserted: 0, deleted: row, replaced: 0 }];
    for (let column = 1; column <= final.length; column += 1) {
      const diagonal = previous[column - 1];
      if (original[row - 1] === final[column - 1]) {
        current[column] = diagonal;
        continue;
      }

      const above = previous[column];
      const left = current[column - 1];
      // For equal costs, prefer a replacement, then a deletion, then an insertion.
      let source = diagonal;
      let operation = 'replaced';
      if (above.changedLines < source.changedLines) {
        source = above;
        operation = 'deleted';
      }
      if (left.changedLines < source.changedLines) {
        source = left;
        operation = 'inserted';
      }
      current[column] = {
        ...source,
        changedLines: source.changedLines + 1,
        [operation]: source[operation] + 1,
      };
    }
    previous = current;
  }
  return previous[final.length];
}

export function calculateCodeChange(input) {
  if (input == null) return null;
  const original = codeLines(input.original);
  const final = codeLines(input.final);
  const denominator = Math.max(original.length, final.length);
  if (denominator === 0) return null;

  const edits = countEdits(original, final);
  return {
    originalLines: original.length,
    finalLines: final.length,
    ...edits,
    percent: Math.round(edits.changedLines / denominator * 1_000) / 10,
  };
}

function normalizeEvidence(text) {
  return text.trim().replace(/\s+/g, ' ');
}

function promptSnapshot(text) {
  if (typeof text !== 'string' || text.length > maxSnapshotLength || !text.trim()) {
    throw new RequestError(400, '최초·후속 질문을 각각 12,000자 이내로 입력해 주세요.');
  }
  return normalizeEvidence(text);
}

export function calculatePromptImprovement(input) {
  if (input == null) return null;
  const first = promptSnapshot(input.firstPrompt);
  const followup = promptSnapshot(input.followupPrompt);
  if (!Array.isArray(input.criteria) || input.criteria.length > promptCriteria.length) {
    throw new RequestError(400, '추가된 질문 기준과 근거를 확인해 주세요.');
  }

  const confirmed = new Set();
  for (const criterion of input.criteria) {
    const { type, evidence } = criterion ?? {};
    if (!promptCriteria.includes(type) || confirmed.has(type)
        || typeof evidence !== 'string' || evidence.length > maxEvidenceLength) {
      throw new RequestError(400, '재현 조건, 제약 조건, 테스트 기준별 근거를 하나씩 500자 이내로 입력해 주세요.');
    }
    const excerpt = normalizeEvidence(evidence);
    if (!excerpt || first.includes(excerpt) || !followup.includes(excerpt)) {
      throw new RequestError(400, '최초 질문에 없고 후속 질문에 추가된 문구를 근거로 입력해 주세요.');
    }
    confirmed.add(type);
  }
  return { addedCount: confirmed.size, criteria: promptCriteria.filter((type) => confirmed.has(type)) };
}
