import { Router } from 'express';
import { loadRepository } from './github-client.js';
import { analyze } from './stats.js';

export const githubRouter = Router();

githubRouter.get('/', async (req, res) => {
  res.json(analyze(await loadRepository(req.query.repo)));
});
