import { Router } from 'express';
import { RequestError } from '../../shared/request-error.js';

export function createAccountsRouter(service) {
  const router = Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.body ??= {};
    if (typeof req.body !== 'object' || Array.isArray(req.body)) throw new RequestError(400, 'JSON 객체를 입력해 주세요.');
    next();
  });

  router.post('/signup', async (req, res) => res.status(201).json(await service.signup(req.body)));
  router.post('/login', async (req, res) => res.json(await service.login(req.body)));
  router.use((req, res, next) => {
    const token = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(req.get('Authorization') ?? '')?.[1];
    res.locals.account = service.requireAccount(token);
    res.locals.token = token;
    next();
  });

  router.get('/me', (_req, res) => res.json({ account: res.locals.account.profile }));
  router.patch('/me', (req, res) => res.json({ account: service.updateProfile(res.locals.account, req.body) }));
  router.post('/logout', (_req, res) => {
    service.logout(res.locals.token);
    res.sendStatus(204);
  });
  router.get('/workspace', (_req, res) => res.json(service.workspace(res.locals.account)));
  router.put('/projects/:projectId', (req, res) => {
    res.json({ entry: service.saveProject(res.locals.account, req.params.projectId, req.body, true) });
  });
  router.patch('/projects/:projectId', (req, res) => {
    res.json({ entry: service.saveProject(res.locals.account, req.params.projectId, req.body, false) });
  });
  router.put('/projects/:projectId/members/:memberId/favorite', (req, res) => {
    res.json({ entry: service.setFavoriteMember(res.locals.account, req.params.projectId, req.params.memberId, req.body) });
  });

  router.post('/folders', (req, res) => res.status(201).json({ folder: service.saveFolder(res.locals.account, req.body) }));
  router.patch('/folders/:id', (req, res) => res.json({ folder: service.saveFolder(res.locals.account, req.body, req.params.id) }));
  router.delete('/folders/:id', (req, res) => {
    service.removeFolder(res.locals.account, req.params.id);
    res.sendStatus(204);
  });
  return router;
}
