import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../app.js';

test('팀원이 고른 확정 사례만 평가자가 읽고, 코드 회수 이후 접근할 수 없다', async (t) => {
  const request = globalThis.fetch;
  const privateSlug = 'team/private-capstone';
  const repositoryUrl = `https://github.com/${privateSlug}`;
  const serverCredential = 'ghs_' + 's'.repeat(36);
  const ownerCredential = 'github_pat_' + 'p'.repeat(64);
  const date = '2026-12-01T01:00:00Z';
  const activity = {
    user: { login: 'teammate' }, created_at: date, state: 'closed',
  };
  const githubCalls = [];

  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(url);
    assert.equal(target.origin, 'https://api.github.com');
    const authorization = new Headers(options.headers).get('authorization');
    assert.ok([serverCredential, ownerCredential].some((value) => authorization === `Bearer ${value}`));
    githubCalls.push({ path: target.pathname, personal: authorization === `Bearer ${ownerCredential}` });
    const base = `/repos/${privateSlug}`;
    switch (target.pathname) {
      case base:
        return Response.json({ name: 'private-capstone', full_name: privateSlug,
          description: '팀 프로젝트', html_url: repositoryUrl, default_branch: 'main', private: true });
      case `${base}/readme`:
        return Response.json({ encoding: 'base64', content: Buffer.from('# PRIVATE README').toString('base64') });
      case `${base}/commits`:
        return Response.json([{ sha: 'abcdef0', author: { login: 'teammate' },
          html_url: `${repositoryUrl}/commit/abcdef0`, commit: { message: '버그 수정', author: { date } } }]);
      case `${base}/pulls`:
        return Response.json([{ ...activity, number: 42, title: '재시도 버그 수정', merged_at: date,
          html_url: `${repositoryUrl}/pull/42`, body: 'Fixes #7' }]);
      case `${base}/issues`:
        return Response.json([{ ...activity, number: 7, title: '재시도 버그',
          html_url: `${repositoryUrl}/issues/7`, labels: [{ name: 'bug' }, { name: 'critical' }] }]);
      default:
        assert.fail(`Unexpected GitHub request ${target.pathname}`);
    }
  });

  const generate = async (task, input) => {
    if (task === 'classify') return [{ answerId: input.entries[0].id, decision: '수정', evidence: 'PRIVATE ANSWER' }];
    if (task === 'coach') return '재현 조건을 먼저 적어 보세요.';
    if (task === 'practice') {
      assert.equal(input.report.reviewed, 2);
      assert.equal(input.cases.length, 2);
      assert.doesNotMatch(JSON.stringify(input), /PRIVATE PROMPT|PRIVATE ANSWER/);
      return '테스트의 재현 조건은 무엇이었나요?';
    }
    assert.equal(task, 'interview');
    const data = JSON.stringify(input);
    assert.ok(data.includes('공유하기로 한 판단'));
    for (const value of ['PRIVATE PROMPT', 'PRIVATE ANSWER', 'PRIVATE README', '원본 코드', '공개하지 않은 판단', privateSlug]) {
      assert.ok(!data.includes(value), value);
    }
    return '어떤 재현 조건을 검토했나요?';
  };

  const server = createApp({ generate, githubToken: serverCredential, frontendOrigin: 'http://localhost:5173' })
    .listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function call(path, status, { method = 'GET', token, body } = {}) {
    const response = await request(origin + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    assert.equal(response.status, status, response.status === status ? path : `${path}: ${await response.text()}`);
    if (status === 204) return;
    if (path.endsWith('.docx') && status === 200) return response;
    return response.json();
  }

  const api = '/api/projects';
  const owner = await call(api, 201, { method: 'POST', body: { name: '캡스톤 팀', displayName: '팀장' } });
  const p = `${api}/${owner.project.id}`;
  const invite = await call(`${p}/invites`, 201, { method: 'POST', token: owner.token, body: {} });
  const memberDetails = { code: invite.code, displayName: '팀원', githubLogin: 'teammate' };
  const teammate = await call(`${p}/join`, 201, { method: 'POST', body: memberDetails });
  await call(`${p}/join`, 401, { method: 'POST', body: memberDetails });
  await call(`${p}/evaluator-codes`, 403, { method: 'POST', token: teammate.token, body: {} });

  await call(`/api/github?repo=${privateSlug}`, 404);
  const attach = (status, body) => call(`${p}/repository`, status, { method: 'PUT', token: owner.token, body });
  await attach(404, { repo: privateSlug });
  const malformed = 'invalid-personal-credential';
  const tokenError = await attach(400, { repo: privateSlug, repositoryToken: malformed });
  assert.ok(!JSON.stringify(tokenError).includes(malformed));
  assert.deepEqual(githubCalls, Array.from({ length: 2 }, () => ({ path: `/repos/${privateSlug}`, personal: false })));
  assert.deepEqual(await call(`${p}/repository`, 200, { token: owner.token }), { repository: null });
  const attached = await attach(200, { repo: privateSlug, repositoryToken: ownerCredential });
  assert.ok(!JSON.stringify(attached).includes(ownerCredential));
  assert.deepEqual(githubCalls.slice(2).map((call) => call.personal), Array(5).fill(true));
  await attach(404, { repo: privateSlug });
  assert.deepEqual(githubCalls.slice(7), [{ path: `/repos/${privateSlug}`, personal: false }]);
  const repo = await call(`${p}/repository`, 200, { token: teammate.token });
  assert.ok(!JSON.stringify(repo).includes(ownerCredential));
  assert.match(repo.repository.project.readme, /PRIVATE README/);

  const session = await call(`${p}/sessions/import`, 201, { method: 'POST', token: teammate.token, body: {
    tool: 'codex', format: 'md',
    content: '# Codex conversation\n\n## User\n\nPRIVATE PROMPT와 PR #42\n\n## Assistant\n\nPRIVATE ANSWER\n\n## User\n\n둘째 질문 other/project#7\n\n## Assistant\n\n둘째 답변',
  } });
  const s = `${p}/sessions/${session.id}`;
  const [first, second] = session.entries;
  await call(s, 404, { token: owner.token });
  const { suggestions } = await call(`${s}/link-suggestions`, 200, { token: teammate.token });
  assert.deepEqual(suggestions.map(({ answerId, matches }) => [answerId, matches.map(({ id }) => id)]), [[first.id, [42]]]);
  assert.equal((await call(`${s}/analyze`, 200, { method: 'POST', token: teammate.token }))[0].draft.decision, '수정');
  for (const [answer, reason] of [[first, '공유하기로 한 판단'], [second, '공개하지 않은 판단']]) {
    await call(`${s}/answers/${answer.id}`, 200, { method: 'PATCH', token: teammate.token, body: {
      decision: '수정', category: '디버깅', reason,
      error: { description: '누락된 재시도 조건', evidence: '테스트 실패 재현' },
    } });
  }
  await call(`${s}/answers/${first.id}/evidence`, 200, { method: 'PATCH', token: teammate.token, body: {
    link: { type: 'pull', id: 42 },
    codeComparison: { original: '원본 코드\nkeep', final: '변경한 코드\nkeep' },
    promptComparison: { firstPrompt: '오류 검토', followupPrompt: '오류 검토. 만료 세션에서 재현',
      criteria: [{ type: 'reproduction', evidence: '만료 세션에서 재현' }] },
  } });
  await call(`${s}/publication`, 200, { method: 'PUT', token: teammate.token, body: { answerIds: [first.id] } });
  const practice = await call(`${s}/interview`, 200, { method: 'POST', token: teammate.token, body: { message: '면접을 시작해 주세요.' } });
  assert.match(practice.reply, /재현 조건/);

  const grant = await call(`${p}/evaluator-codes`, 201, { method: 'POST', token: owner.token, body: {} });
  const evaluator = await call(`${p}/evaluator-access`, 200, { method: 'POST', body: { code: grant.code } });
  assert.notEqual(evaluator.token, grant.code);
  const token = evaluator.token;
  await call(`${p}/repository`, 403, { token });
  await call(`${p}/sessions`, 403, { token });
  await call(`${s}/answers/${first.id}`, 403, { method: 'PATCH', token, body: {} });

  const ownReport = await call(`${p}/report`, 200, { token: teammate.token });
  assert.equal(ownReport.members.find(({ id }) => id === teammate.member.id).coreBugs, 1);
  const ownMemberReport = await call(`${p}/report?memberId=${teammate.member.id}`, 200, { token: teammate.token });
  assert.equal(ownMemberReport.reviewed, 2);
  assert.equal(ownReport.metrics.aiRecordedPullPercent, 100);
  const sharedReport = await call(`${p}/report`, 200, { token });
  assert.equal(sharedReport.reviewed, 1);
  assert.equal(sharedReport.cases[0].id, first.id);
  assert.equal(sharedReport.cases[0].link, null);
  assert.equal(sharedReport.metrics.codeChangeRate, 50);
  assert.equal(sharedReport.metrics.promptCriteriaAdded, 1);
  assert.equal(sharedReport.metrics.aiRecordedPullPercent, null);
  assert.equal(sharedReport.project.repository, null);
  assert.ok(!JSON.stringify(sharedReport).includes(privateSlug));
  await call(`${p}/timeline`, 200, { token });
  const sharedMemberReport = await call(`${p}/report?memberId=${teammate.member.id}`, 200, { token });
  assert.equal(sharedMemberReport.reviewed, 1);
  const document = await call(`${p}/report.docx`, 200, { token });
  assert.match(document.headers.get('content-type'), /wordprocessingml\.document/);
  assert.equal(Buffer.from(await document.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  assert.match((await call(`${p}/agent`, 200, { method: 'POST', token, body: { message: '평가 질문을 알려줘' } })).reply, /재현/);

  await call(`${p}/evaluator-codes/${grant.id}`, 204, { method: 'DELETE', token: owner.token });
  await call(`${p}/report`, 401, { token });
  await call(`${p}/evaluator-access`, 401, { method: 'POST', body: { code: grant.code } });
});

test('ChatGPT 붙여넣기를 팀 프로젝트에 등록하고 확정 판단을 평가자 리포트와 Word로 전달한다', async (t) => {
  const server = createApp().listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}/api/projects`;

  async function call(path, { method = 'GET', token, body } = {}, status = 200) {
    const response = await fetch(origin + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.equal(response.status, status, response.status === status ? path : `${path}: ${await response.text()}`);
    if (path.endsWith('.docx')) return response;
    return response.json();
  }

  const { project, token } = await call('', {
    method: 'POST', body: { name: 'ChatGPT 기록', displayName: '팀원' },
  }, 201);
  const path = `/${project.id}`;
  const conversation = await call(`${path}/sessions`, {
    method: 'POST', token, body: { tool: 'chatgpt', entries: [{ prompt: 'PRIVATE_PROMPT', answer: 'PRIVATE_ANSWER' }] },
  }, 201);
  assert.equal(conversation.tool, 'chatgpt');

  const pasted = await call(`${path}/sessions/import`, {
    method: 'POST', token,
    body: { tool: 'chatgpt', format: 'txt', content: '사용자: 오류의 원인은?\nChatGPT: 재시도 조건을 확인하세요.' },
  }, 201);
  assert.equal(pasted.entries[0].prompt, '오류의 원인은?');
  assert.equal(pasted.entries[0].answer, '재시도 조건을 확인하세요.');
  await call(`${path}/sessions/import`, {
    method: 'POST', token, body: { tool: 'chatgpt', format: 'jsonl', content: '{}' },
  }, 400);
  await call(`${path}/sessions`, {
    method: 'POST', token, body: { tool: 'chatgpt', entries: [{ prompt: '질문', answer: ' ' }] },
  }, 400);

  const sessionPath = `${path}/sessions/${conversation.id}`;
  await call(`${sessionPath}/answers/${conversation.entries[0].id}`, {
    method: 'PATCH', token, body: { decision: '수정', category: '디버깅', reason: '확정한 재현 조건을 함께 반영함' },
  });
  const individual = await call(`${sessionPath}/report`, { token });
  assert.equal(individual.decisions.수정, 1);
  await call(`${sessionPath}/publication`, { method: 'PUT', token, body: {} });

  const { code } = await call(`${path}/evaluator-codes`, { method: 'POST', token, body: {} }, 201);
  const evaluator = await call(`${path}/evaluator-access`, { method: 'POST', body: { code } });
  const report = await call(`${path}/report`, { token: evaluator.token });
  assert.equal(report.cases[0].tool, 'chatgpt');
  assert.equal(report.reviewed, 1);
  assert.equal(report.cases[0].review.reason, '확정한 재현 조건을 함께 반영함');
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE_PROMPT|PRIVATE_ANSWER/);
  const word = await call(`${path}/report.docx`, { token: evaluator.token });
  assert.match(word.headers.get('content-type'), /wordprocessingml\.document/);
  assert.equal(Buffer.from(await word.arrayBuffer()).subarray(0, 2).toString(), 'PK');
});

test('공개 저장소는 서버 인증으로 연결하고, 잘못된 서버 인증값은 외부로 전송하지 않는다', async (t) => {
  const request = globalThis.fetch;
  const credential = 'ghp_' + 'r'.repeat(36);
  const visited = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname;
    visited.push(path);
    assert.equal(new Headers(options.headers).get('authorization'), 'Bearer ' + credential);
    if (path === '/repos/team/website') {
      return Response.json({ full_name: 'team/website', name: 'website', private: false, visibility: 'public' });
    }
    if (path.endsWith('/readme')) return new Response(null, { status: 404 });
    return Response.json([]);
  });

  for (const [githubToken, expectedStatus] of [[credential, 200], ['malformed-server-token', 503]]) {
    const server = createApp({ githubToken }).listen(0, '127.0.0.1');
    t.after(() => new Promise((resolve) => server.close(resolve)));
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api/projects`;
    const created = await request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '공개 서비스', displayName: '팀장' }) });
    assert.equal(created.status, 201);
    const { project, token } = await created.json();
    const response = await request(url + '/' + project.id + '/repository', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ repo: 'team/website' }),
    });
    assert.equal(response.status, expectedStatus);
    const result = await response.json();
    assert.ok(!JSON.stringify(result).includes(githubToken));
    if (response.ok) {
      assert.equal(result.project.repository.fullName, 'team/website');
      const projectUrl = url + '/' + project.id;
      const issue = await request(projectUrl + '/evaluator-codes', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
      const { code } = await issue.json();
      const exchange = await request(projectUrl + '/evaluator-access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      const evaluator = await exchange.json();
      const snapshot = await request(projectUrl + '/repository', { headers: { Authorization: 'Bearer ' + evaluator.token } });
      assert.equal(snapshot.status, 200);
      assert.equal((await snapshot.json()).repository.project.fullName, 'team/website');
    }
  }
  assert.equal(visited.length, 5);
});
