import express from 'express';
import { createFinalSayRouter } from './features/final-say/routes.js';
import { githubRouter } from './features/github/routes.js';
import { createCorsMiddleware } from './middleware/cors.js';
import { handleError, handleNotFound } from './middleware/error-handler.js';

export function createApp({ generate, frontendOrigin } = {}) {
  const app = express();
  if (frontendOrigin) app.use('/api', createCorsMiddleware(frontendOrigin));

  app.use('/api/github', githubRouter);
  app.use('/api/final-say', express.json({ limit: '5mb' }), createFinalSayRouter({ generate }));

  app.use(handleNotFound);
  app.use(handleError);
  return app;
}
