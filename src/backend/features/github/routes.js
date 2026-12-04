import { Router } from 'express';
import { loadRepository, repositoryCredential } from './github-client.js';
import { analyze } from './stats.js';

export function createGithubRouter({ token } = {}) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(analyze(await loadRepository(req.query.repo, { token: repositoryCredential(token) })));
  });

  return router;
}
