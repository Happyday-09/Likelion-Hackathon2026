const repositoryUrlPattern = /https:\/\/github\.com\/([a-z\d_.-]+\/[a-z\d_.-]+)\/(pull|issues|commit)\/([a-f\d]+)\b/gi;
const numberedReferencePattern = /(?:\b([a-z\d_.-]+\/[a-z\d_.-]+))?#(\d+)\b/gi;
const commitReferencePattern = /\b(?:commit(?:\s+sha)?|sha)\s*[: ]\s*([a-f\d]{7,40})\b/gi;

export function suggestRepositoryLinks(repository, entries) {
  if (!repository) return [];

  const repoName = repository.project.fullName.toLowerCase();
  const activityByType = {
    pull: repository.pulls,
    issues: repository.issues,
    commit: repository.commits,
  };

  return entries.flatMap(({ id: answerId, prompt, answer }) => {
    const text = `${prompt}\n${answer}`;
    const candidates = new Map();

    function add(type, activity) {
      if (!activity) return;
      const { id, title, url } = activity;
      const normalizedType = type === 'issues' ? 'issue' : type;
      candidates.set(`${normalizedType}:${id}`, { type: normalizedType, id, title, url });
    }

    for (const [, name, path, id] of text.matchAll(repositoryUrlPattern)) {
      if (name.toLowerCase() !== repoName) continue;
      const type = path.toLowerCase();
      add(type, activityByType[type].find((activity) => String(activity.id).toLowerCase() === id.toLowerCase()));
    }
    for (const [, name, number] of text.matchAll(numberedReferencePattern)) {
      if (name && name.toLowerCase() !== repoName) continue;
      add('pull', repository.pulls.find(({ id }) => String(id) === number));
      add('issues', repository.issues.find(({ id }) => String(id) === number));
    }
    for (const [, sha] of text.matchAll(commitReferencePattern)) {
      const matching = repository.commits.filter(({ id }) => id.toLowerCase().startsWith(sha.toLowerCase()));
      if (matching.length === 1) add('commit', matching[0]);
    }

    return candidates.size ? [{ answerId, matches: Array.from(candidates.values()) }] : [];
  });
}
