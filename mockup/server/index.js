import { pathToFileURL } from 'node:url';
import express from 'express';
import { analyze, demoData } from './data.js';
import { createFinalSayRouter } from './final-say.js';
import { loadRepository, RequestError } from './github.js';
import { createOpenAIGenerator } from './openai.js';

export function createApp({ generate } = {}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/demo', (_req, res) => res.json(analyze(demoData)));
  app.get('/api/github', async (req, res) => res.json(analyze(await loadRepository(req.query.repo))));
  app.post('/api/analyze', (req, res) => res.json(analyze(req.body?.data, req.body?.aiRecords)));
  app.use('/api/final-say', createFinalSayRouter({ generate }));

  app.use((_req, res) => res.status(404).json({ error: '요청한 API를 찾을 수 없습니다.' }));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON 형식을 확인해 주세요.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: '전송한 데이터가 너무 큽니다.' });
    return res.status(500).json({ error: '요청을 처리하지 못했습니다.' });
  });

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787);
  const generate = createOpenAIGenerator({ key: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL });
  createApp({ generate }).listen(port, '127.0.0.1', () => {
    console.log(`Final Say API http://127.0.0.1:${port}/api/final-say`);
  });
}
