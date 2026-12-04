import { Router } from 'express';
import { RequestError } from '../../shared/request-error.js';
import { parseLog } from '../final-say/log-import.js';
import { createReportDocx } from '../final-say/report-docx.js';
import { buildReport } from '../final-say/report.js';
import { loadRepository } from '../github/github-client.js';
import { buildProjectAnalytics } from './analytics.js';
import { suggestRepositoryLinks } from './link-suggestions.js';
import { createProjectService } from './project-service.js';

function requestBody(req) {
  const body = req.body ?? {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'JSON 객체를 입력해 주세요.');
  }
  return body;
}

function requireRole(role) {
  return (_req, res, next) => {
    const access = res.locals.access;
    if (role === 'member' ? !access.member : access.role !== role) {
      throw new RequestError(403, '이 작업에 필요한 팀 권한이 없습니다.');
    }
    next();
  };
}

function sendDocx(res, filename, buffer) {
  res.attachment(filename);
  res.send(buffer);
}

export function createProjectsRouter({
  generate, githubToken, loadRepo = loadRepository,
  service = createProjectService({ generate, loadRepo, githubToken }), accounts,
} = {}) {
  const router = Router();
  const owner = requireRole('owner');
  const member = requireRole('member');
  const evaluator = requireRole('evaluator');

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.param('projectId', (_req, res, next, projectId) => {
    res.locals.project = service.getProject(projectId);
    next();
  });

  router.post('/', (req, res) => {
    res.status(201).json(service.createProject(requestBody(req)));
  });

  router.post('/:projectId/join', (req, res) => {
    res.status(201).json(service.joinProject(res.locals.project, requestBody(req)));
  });

  router.post('/:projectId/evaluator-access', (req, res) => {
    res.json(service.evaluatorAccess(res.locals.project, requestBody(req)));
  });

  router.use('/:projectId', (req, res, next) => {
    const token = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(req.get('Authorization') ?? '')?.[1];
    res.locals.access = accounts?.projectAccess(res.locals.project, token) ?? service.authorize(res.locals.project, token);
    next();
  });

  router.get('/:projectId', (_req, res) => {
    const { project, access } = res.locals;
    res.json({ project: service.projectView(project, access.role), ...access });
  });

  router.post('/:projectId/invites', owner, (req, res) => {
    res.status(201).json(service.issueInvite(res.locals.project, requestBody(req)));
  });

  router.post('/:projectId/evaluator-codes', owner, (req, res) => {
    res.status(201).json(service.issueEvaluatorCode(res.locals.project, requestBody(req)));
  });

  router.get('/:projectId/evaluator-codes', owner, (_req, res) => {
    res.json({ codes: service.listEvaluatorCodes(res.locals.project) });
  });

  router.delete('/:projectId/evaluator-codes/:codeId', owner, (req, res) => {
    service.revokeEvaluatorCode(res.locals.project, req.params.codeId);
    res.sendStatus(204);
  });

  router.get('/:projectId/repository', (_req, res) => {
    const { project, access } = res.locals;
    const repository = project.repositoryDetails;
    if (!access.member && repository?.project.private !== false) {
      throw new RequestError(403, '평가자는 연결된 공개 저장소만 열람할 수 있습니다.');
    }
    res.json({ repository });
  });

  router.put('/:projectId/repository', owner, async (req, res) => {
    res.json(await service.attachRepository(res.locals.project, requestBody(req)));
  });

  router.post('/:projectId/sessions', member, (req, res) => {
    const { project, access } = res.locals;
    res.status(201).json(service.createSession(project, access.member, requestBody(req)));
  });

  router.post('/:projectId/sessions/import', member, (req, res) => {
    const { project, access } = res.locals;
    const { tool, format, content } = requestBody(req);
    const entries = parseLog({ tool, format, content });
    res.status(201).json(service.createSession(project, access.member, { tool, entries }));
  });

  router.get('/:projectId/sessions', member, (_req, res) => {
    const { project, access } = res.locals;
    res.json({ sessions: service.listOwnSessions(project, access.member) });
  });

  router.use('/:projectId/sessions/:sessionId', member, (req, res, next) => {
    const { project, access } = res.locals;
    res.locals.session = service.getOwnSession(project, access.member, req.params.sessionId);
    next();
  });

  router.get('/:projectId/sessions/:sessionId', (_req, res) => {
    const { project, session } = res.locals;
    res.json(service.ownSessionView(project, session));
  });

  router.delete('/:projectId/sessions/:sessionId', (_req, res) => {
    service.deleteSession(res.locals.project, res.locals.session);
    res.sendStatus(204);
  });

  router.post('/:projectId/sessions/:sessionId/analyze', async (_req, res) => {
    res.json(await service.analyzeSession(res.locals.session));
  });

  router.patch('/:projectId/sessions/:sessionId/answers/:answerId', (req, res) => {
    res.json(service.reviewAnswer(res.locals.session, req.params.answerId, requestBody(req)));
  });

  router.patch('/:projectId/sessions/:sessionId/answers/:answerId/evidence', (req, res) => {
    const { project, session } = res.locals;
    res.json(service.updateEvidence(project, session, req.params.answerId, requestBody(req)));
  });

  router.get('/:projectId/sessions/:sessionId/link-suggestions', (_req, res) => {
    const { project, session } = res.locals;
    res.json({ suggestions: suggestRepositoryLinks(project.repository, session.entries) });
  });

  router.get('/:projectId/sessions/:sessionId/report', (_req, res) => {
    res.json(buildReport(res.locals.session.entries));
  });

  router.get('/:projectId/sessions/:sessionId/report.docx', async (_req, res) => {
    const buffer = await createReportDocx(buildReport(res.locals.session.entries));
    sendDocx(res, 'final-say-report.docx', buffer);
  });

  router.post('/:projectId/sessions/:sessionId/agent', async (req, res) => {
    const reply = await service.coachSession(res.locals.session, requestBody(req));
    res.json({ reply });
  });

  router.post('/:projectId/sessions/:sessionId/interview', async (req, res) => {
    const { entries } = res.locals.session;
    const cases = entries.filter(({ review }) => review).map(({ review }) => review);
    const reply = await service.interview(requestBody(req), buildReport(entries), cases, 'practice');
    res.json({ reply });
  });

  router.put('/:projectId/sessions/:sessionId/publication', (req, res) => {
    const { project, session } = res.locals;
    res.json(service.publishSession(project, session, requestBody(req)));
  });

  router.delete('/:projectId/sessions/:sessionId/publication', (_req, res) => {
    service.unpublishSession(res.locals.project, res.locals.session);
    res.sendStatus(204);
  });

  function analytics(res, memberId) {
    const { project, access } = res.locals;
    const shared = service.publishedData(project, access.role);
    const own = memberId !== undefined && access.member?.id === memberId;
    let { members } = shared.project;
    let sessions = shared.publications;
    if (memberId !== undefined) {
      members = members.filter(({ id }) => id === memberId);
      if (!members.length) throw new RequestError(404, '팀원을 찾을 수 없습니다.');
      sessions = own
        ? service.ownAnalyticsSessions(project, access.member)
        : sessions.filter((session) => session.memberId === memberId);
    }
    const result = buildProjectAnalytics({ project: { ...shared.project, repository: shared.repository }, members, sessions });
    if (!own) result.report.scope.ai = '평가용으로 공유한 확정 판단을 집계합니다.';
    if (memberId !== undefined) {
      const linkedEvents = new Set(result.report.cases.flatMap(({ link }) => link ? [`${link.type}:${link.id}`] : []));
      result.timeline = result.timeline.filter(({ authorId, id }) => authorId === memberId || linkedEvents.has(id));
    }
    result.report.publications = shared.publications
      .filter((publication) => memberId === undefined || publication.memberId === memberId)
      .map(({ id, memberId: authorId, publishedAt, links }) => ({ sessionId: id, memberId: authorId, publishedAt, links }));
    return result;
  }

  router.get('/:projectId/report', (req, res) => {
    res.json(analytics(res, req.query.memberId).report);
  });

  router.get('/:projectId/timeline', (req, res) => {
    res.json({ timeline: analytics(res, req.query.memberId).timeline });
  });

  router.get('/:projectId/report.docx', async (req, res) => {
    const buffer = await createReportDocx(analytics(res, req.query.memberId).report);
    sendDocx(res, 'final-say-team-report.docx', buffer);
  });

  router.post('/:projectId/agent', evaluator, async (req, res) => {
    const { report } = analytics(res);
    res.json({ reply: await service.interview(requestBody(req), report, report.cases) });
  });

  return router;
}
