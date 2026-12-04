import express from 'express';
import { createAccountService } from './features/accounts/account-service.js';
import { createAccountsRouter } from './features/accounts/routes.js';
import { createFinalSayRouter } from './features/final-say/routes.js';
import { createGithubRouter } from './features/github/routes.js';
import { loadRepository } from './features/github/github-client.js';
import { createProjectService } from './features/projects/project-service.js';
import { createProjectsRouter } from './features/projects/routes.js';
import { createCorsMiddleware } from './middleware/cors.js';
import { handleError, handleNotFound } from './middleware/error-handler.js';

export function createApp({ generate, frontendOrigin, githubToken, webRoot } = {}) {
  const app = express();
  const projects = createProjectService({ generate, githubToken, loadRepo: loadRepository });
  const accounts = createAccountService(projects);
  if (frontendOrigin) app.use('/api', createCorsMiddleware(frontendOrigin));

  app.use('/api/github', createGithubRouter({ token: githubToken }));
  app.use('/api/final-say', express.json({ limit: '5mb' }), createFinalSayRouter({ generate }));
  app.use('/api/accounts', express.json({ limit: '192kb' }), createAccountsRouter(accounts));
  app.use('/api/projects', express.json({ limit: '5mb' }), createProjectsRouter({ service: projects, accounts }));

  app.use('/api', handleNotFound);
  if (webRoot) app.use(express.static(webRoot));
  app.use(handleNotFound);
  app.use(handleError);
  return app;
}
