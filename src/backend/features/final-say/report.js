export function buildReport(entries) {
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
