const corsMethods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'];

export function createCorsMiddleware(frontendOrigin) {
  const url = URL.canParse(frontendOrigin) ? new URL(frontendOrigin) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.href !== `${url.origin}/`) {
    throw new Error('FRONTEND_ORIGIN에는 HTTP 또는 HTTPS 오리진 하나를 입력해 주세요.');
  }
  const allowedOrigin = url.origin;

  return (req, res, next) => {
    res.vary('Origin');
    if (req.get('Origin') !== allowedOrigin) return next();

    res.set('Access-Control-Allow-Origin', allowedOrigin);
    if (req.method === 'OPTIONS' && corsMethods.includes(req.get('Access-Control-Request-Method'))) {
      res.set('Access-Control-Allow-Methods', corsMethods.join(', '));
      res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      return res.sendStatus(204);
    }
    return next();
  };
}
