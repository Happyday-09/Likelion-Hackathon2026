export async function isDevfolioApi(origin) {
  const options = { redirect: 'error', signal: AbortSignal.timeout(2000) };
  async function matches(path, status, message) {
    const response = await fetch(origin + path, options);
    return response.status === status && (await response.json()).error === message;
  }
  try {
    const results = await Promise.all([
      matches('/api/final-say/sessions/devfolio-start-check/report', 404, 'Final Say 세션을 찾을 수 없습니다.'),
      matches('/api/accounts/me', 401, '로그인이 필요합니다.'),
    ]);
    return results.every(Boolean);
  } catch {
    return false;
  }
}
