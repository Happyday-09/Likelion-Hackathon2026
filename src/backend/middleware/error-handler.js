import { RequestError } from '../shared/request-error.js';

export function handleNotFound(_req, res) {
  return res.status(404).json({ error: '요청한 API를 찾을 수 없습니다.' });
}

export function handleError(error, _req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON 형식을 확인해 주세요.' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: '전송한 데이터가 너무 큽니다.' });
  return res.status(500).json({ error: '요청을 처리하지 못했습니다.' });
}
