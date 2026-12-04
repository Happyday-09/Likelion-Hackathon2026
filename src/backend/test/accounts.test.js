import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../app.js';

async function client(t) {
  const server = createApp().listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}/api`;
  return async (method, path, status, token, body) => {
    const response = await fetch(origin + path, { method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body) });
    const payload = response.status === 204 ? null : await response.json();
    assert.equal(response.status, status, JSON.stringify(payload));
    return payload;
  };
}

const student = { name: '팀원', email: 'member@example.test', password: 'member-test-password', role: 'student' };
const manager = { name: '평가자', email: 'reviewer@example.test', password: 'review-test-password', role: 'manager' };

test('계정 가입, 프로필 원자적 수정, 로그인 및 세션별 로그아웃', async (t) => {
  const call = await client(t);
  const signup = (details) => call('POST', '/accounts/signup', 201, null, details);
  const { account, token } = await signup(student);
  assert.deepEqual(Object.keys(account).sort(), ['avatar', 'bio', 'email', 'githubLogin', 'id', 'name', 'role'].sort());
  assert.equal(account.avatar, null);
  await signup(manager);
  await call('POST', '/accounts/signup', 409, null, { ...student, email: student.email.toUpperCase() });
  await call('POST', '/accounts/login', 401, null, { ...student, role: 'manager' });
  await call('POST', '/accounts/login', 401, null, { ...student, password: 'incorrect-password' });
  await call('PATCH', '/accounts/me', 409, token, { email: manager.email, name: '등록 실패' });
  await call('PATCH', '/accounts/me', 400, token, { email: 'next@example.test', githubLogin: 'a/b' });
  assert.deepEqual((await call('GET', '/accounts/me', 200, token)).account, account);
  const profile = { ...account, name: '새 이름', bio: '소개', email: 'next@example.test', githubLogin: 'my-login' };
  assert.deepEqual((await call('PATCH', '/accounts/me', 200, token, profile)).account, profile);
  await call('POST', '/accounts/login', 401, null, student);
  const signedIn = await call('POST', '/accounts/login', 200, null, { email: profile.email, password: student.password });
  await call('POST', '/accounts/logout', 204, token);
  await call('GET', '/accounts/me', 401, token);
  assert.deepEqual((await call('GET', '/accounts/me', 200, signedIn.token)).account, profile);
});

test('계정별 프로젝트 코드 등록, 열람 범위, 분류 및 즐겨찾기', async (t) => {
  const call = await client(t);
  const signup = async (details) => (await call('POST', '/accounts/signup', 201, null, details)).token;
  const owner = await signup(student);
  const evaluator = await signup(manager);
  const stranger = await signup({ ...student, email: 'other@example.test' });
  const project = await call('POST', '/projects', 201, null, { name: '서비스', displayName: '개발자' });
  const id = project.project.id;
  const path = '/projects/' + id;
  const entryPath = '/accounts' + path;
  const ownFolder = (await call('POST', '/accounts/folders', 201, owner, { name: '개인 작업' })).folder;
  const otherFolder = (await call('POST', '/accounts/folders', 201, stranger, { name: '기타' })).folder;

  await call('GET', path, 401, owner);
  await call('PUT', entryPath, 401, owner, { projectToken: owner });
  await call('PUT', entryPath, 403, evaluator, { projectToken: project.token });
  await call('PUT', entryPath, 404, owner, { projectToken: project.token, folderId: otherFolder.id });
  const { entry } = await call('PUT', entryPath, 200, owner, { projectToken: project.token, category: 'personal', folderId: ownFolder.id });
  assert.equal(entry.memberId, project.member.id);
  assert.equal(entry.category, 'personal');
  assert.equal(entry.folderId, ownFolder.id);
  assert.equal((await call('GET', path, 200, owner)).role, 'owner');
  assert.deepEqual(await call('GET', '/accounts/workspace', 200, stranger), { projects: [], folders: [otherFolder] });
  await call('GET', path, 401, stranger);
  await call('PATCH', entryPath, 404, stranger, { favorite: true });
  await call('PATCH', '/accounts/folders/' + ownFolder.id, 404, stranger, { name: '다른 이름' });
  const favorite = await call('PATCH', entryPath, 200, owner, { favorite: true });
  assert.equal(favorite.entry.favorite, true);
  await call('PATCH', entryPath, 400, owner, { favorite: false, category: 'wrong' });
  await call('PATCH', '/accounts/folders/' + ownFolder.id, 200, owner, { name: '수정' });
  await call('DELETE', '/accounts/folders/' + ownFolder.id, 204, owner);
  const workspace = await call('GET', '/accounts/workspace', 200, owner);
  assert.deepEqual(workspace, { projects: [{ ...entry, folderId: null, favorite: true }], folders: [] });

  await call('GET', path + '/report', 401, evaluator);
  await call('PUT', entryPath, 401, null, {});
  await call('PUT', entryPath, 401, stranger, { role: 'evaluator' });
  await call('PUT', '/accounts/projects/missing', 404, evaluator, {});
  await call('POST', path + '/join', 401, null, { code: id, displayName: '팀원' });
  const registered = await call('PUT', entryPath, 200, evaluator, { role: 'owner' });
  assert.equal(registered.entry.role, 'evaluator');
  assert.equal(registered.entry.memberId, null);
  const memberFavorite = entryPath + '/members/' + project.member.id + '/favorite';
  await call('PUT', memberFavorite, 403, owner, { favorite: true });
  await call('PUT', entryPath + '/members/unknown/favorite', 404, evaluator, { favorite: true });
  await call('PUT', memberFavorite, 400, evaluator, { favorite: 'yes' });
  const otherManager = await signup({ ...manager, email: 'second-reviewer@example.test' });
  await call('PUT', memberFavorite, 404, otherManager, { favorite: true });
  await call('PUT', entryPath, 200, otherManager, {});
  for (const favorite of [true, true, false, true]) {
    const saved = await call('PUT', memberFavorite, 200, evaluator, { favorite });
    assert.deepEqual(saved.entry.favoriteMemberIds, favorite ? [project.member.id] : []);
    assert.equal(saved.entry.favorite, false);
  }
  assert.deepEqual((await call('GET', '/accounts/workspace', 200, evaluator)).projects[0].favoriteMemberIds, [project.member.id]);
  assert.deepEqual((await call('GET', '/accounts/workspace', 200, otherManager)).projects[0].favoriteMemberIds, []);
  await call('GET', path + '/report', 200, evaluator);
  await call('POST', path + '/invites', 403, evaluator, {});
  await call('GET', path + '/sessions', 403, evaluator);
  const repeat = await call('PUT', entryPath, 200, evaluator, {});
  assert.deepEqual(repeat.entry.favoriteMemberIds, [project.member.id]);
  await call('POST', '/accounts/logout', 204, evaluator);
  await call('GET', path + '/report', 401, evaluator);
  const reviewLogin = await call('POST', '/accounts/login', 200, null, manager);
  assert.deepEqual((await call('GET', '/accounts/workspace', 200, reviewLogin.token)).projects, [repeat.entry]);
  await call('GET', path + '/report', 200, reviewLogin.token);
  await call('POST', '/accounts/logout', 204, owner);
  await call('GET', path, 401, owner);
  const login = await call('POST', '/accounts/login', 200, null, student);
  assert.deepEqual(await call('GET', '/accounts/workspace', 200, login.token), workspace);
});

test('프로필 사진은 이미지 서명과 크기를 검증하고 삭제할 수 있다', async (t) => {
  const call = await client(t);
  const { token } = await call('POST', '/accounts/signup', 201, null, student);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+xJokAAAAASUVORK5CYII=';
  const webp = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
  for (const avatar of [webp, png]) {
    assert.equal((await call('PATCH', '/accounts/me', 200, token, { avatar })).account.avatar, avatar);
  }
  for (const avatar of [png.replace('/png', '/jpeg'), 'https://host/photo.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', true]) {
    await call('PATCH', '/accounts/me', 400, token, { avatar });
  }
  const tooLarge = 'data:image/png;base64,' + Buffer.alloc(128 * 1024 + 1).toString('base64');
  await call('PATCH', '/accounts/me', 413, token, { avatar: tooLarge });
  assert.equal((await call('GET', '/accounts/me', 200, token)).account.avatar, png);
  assert.equal((await call('PATCH', '/accounts/me', 200, token, { avatar: null })).account.avatar, null);
});
