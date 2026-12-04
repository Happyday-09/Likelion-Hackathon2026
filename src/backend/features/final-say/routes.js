import { Router } from 'express';
import { createReportDocx } from './report-docx.js';
import { buildReport } from './report.js';
import { createFinalSayService } from './session-service.js';

export function createFinalSayRouter({ generate } = {}) {
  const router = Router();
  const service = createFinalSayService({ generate });

  router.param('sessionId', (_req, res, next, sessionId) => {
    res.locals.finalSaySession = service.getSession(sessionId);
    next();
  });

  router.post('/sessions', (req, res) => {
    res.status(201).json(service.createSession(req.body ?? {}));
  });

  router.post('/sessions/:sessionId/analyze', async (_req, res) => {
    res.json(await service.analyzeSession(res.locals.finalSaySession));
  });

  router.patch('/sessions/:sessionId/answers/:answerId', (req, res) => {
    const entry = service.reviewAnswer(res.locals.finalSaySession, req.params.answerId, req.body ?? {});
    res.json(entry);
  });

  router.get('/sessions/:sessionId/report', (_req, res) => {
    res.json(buildReport(res.locals.finalSaySession.entries));
  });

  router.get('/sessions/:sessionId/report.docx', async (_req, res) => {
    const report = buildReport(res.locals.finalSaySession.entries);
    const document = await createReportDocx(report);
    res.attachment('final-say-report.docx');
    res.set('Cache-Control', 'no-store');
    res.send(document);
  });

  router.post('/sessions/:sessionId/agent', async (req, res) => {
    const reply = await service.coachSession(res.locals.finalSaySession, req.body ?? {});
    res.json({ reply });
  });

  return router;
}
