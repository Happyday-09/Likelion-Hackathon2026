import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { RequestError } from '../../shared/request-error.js';
import { credentialKey, newCredential } from '../projects/project-service.js';
import { profileAvatar } from './avatar.js';

const derivePassword = promisify(scrypt);
const sessionLifetime = 30 * 24 * 60 * 60 * 1000;

function text(value, limit, label, allowEmpty = false) {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim()) || value.length > limit) {
    throw new RequestError(400, `${label} 입력을 확인해 주세요. 최대 ${limit}자입니다.`);
  }
  return value.trim();
}

function emailAddress(value) {
  const email = text(value, 254, '이메일').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    throw new RequestError(400, '이메일 주소를 확인해 주세요.');
  }
  return email;
}

function passwordInput(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 256) {
    throw new RequestError(400, '비밀번호는 8~256자로 입력해 주세요.');
  }
  return value;
}

function githubLogin(value) {
  if (value === null || value === '') return null;
  const login = text(value, 39, 'GitHub 사용자명');
  if (!/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(login)) {
    throw new RequestError(400, 'GitHub 사용자명을 확인해 주세요.');
  }
  return login;
}

function projectSettings(account, input) {
  const settings = {};
  if (input.category !== undefined) {
    if (!['personal', 'team'].includes(input.category)) throw new RequestError(400, '프로젝트 분류를 확인해 주세요.');
    settings.category = input.category;
  }
  if (input.favorite !== undefined) {
    if (typeof input.favorite !== 'boolean') throw new RequestError(400, '즐겨찾기 값을 확인해 주세요.');
    settings.favorite = input.favorite;
  }
  if (input.folderId !== undefined) {
    if (input.folderId !== null && !account.folders.has(input.folderId)) throw new RequestError(404, '폴더를 찾을 수 없습니다.');
    settings.folderId = input.folderId;
  }
  return settings;
}

export function createAccountService(projects) {
  const byEmail = new Map();
  const sessions = new Map();
  const dummySalt = randomBytes(16);

  function startSession(account) {
    const token = newCredential();
    sessions.set(credentialKey(token), { account, expiresAt: Date.now() + sessionLifetime });
    return { token, account: account.profile };
  }

  async function signup({ name, email, password, role }) {
    if (!['student', 'manager'].includes(role)) throw new RequestError(400, '계정 유형을 확인해 주세요.');
    const profile = { id: randomUUID(), name: text(name, 80, '이름'), email: emailAddress(email), role, bio: '', githubLogin: null, avatar: null };
    const salt = randomBytes(16);
    const hash = await derivePassword(passwordInput(password), salt, 64);
    if (byEmail.has(profile.email)) throw new RequestError(409, '이미 가입한 이메일입니다.');
    const account = { profile, salt, hash, folders: new Map(), entries: new Map() };
    byEmail.set(profile.email, account);
    return startSession(account);
  }

  async function login({ email, password, role }) {
    const account = byEmail.get(emailAddress(email));
    const hash = await derivePassword(passwordInput(password), account?.salt ?? dummySalt, 64);
    if (!account || !timingSafeEqual(account.hash, hash) || (role !== undefined && role !== account.profile.role)) {
      throw new RequestError(401, '이메일, 비밀번호 또는 계정 유형을 확인해 주세요.');
    }
    return startSession(account);
  }

  function sessionAccount(token) {
    const key = credentialKey(token);
    const session = sessions.get(key);
    if (session && session.expiresAt <= Date.now()) {
      sessions.delete(key);
      return null;
    }
    return session?.account;
  }

  function requireAccount(token) {
    const account = sessionAccount(token);
    if (!account) throw new RequestError(401, '로그인이 필요합니다.');
    return account;
  }

  function updateProfile(account, input) {
    const profile = { ...account.profile };
    if (input.name !== undefined) profile.name = text(input.name, 80, '이름');
    if (input.bio !== undefined) profile.bio = text(input.bio, 2000, '소개', true);
    if (input.githubLogin !== undefined) profile.githubLogin = githubLogin(input.githubLogin);
    if (input.avatar !== undefined) profile.avatar = profileAvatar(input.avatar);
    if (input.email !== undefined) profile.email = emailAddress(input.email);
    if (profile.email !== account.profile.email) {
      if (byEmail.has(profile.email)) throw new RequestError(409, '이미 가입한 이메일입니다.');
      byEmail.delete(account.profile.email);
      byEmail.set(profile.email, account);
    }
    account.profile = profile;
    return profile;
  }

  function projectAccess(project, token) {
    const account = sessionAccount(token);
    if (!account) return null;
    const entry = account.entries.get(project.id);
    return projects.authorizeKey(project, entry?.key);
  }

  function entryView(project, access, { category, favorite, folderId, favoriteMemberIds }) {
    return { project: projects.projectView(project, access.role), role: access.role, memberId: access.member?.id ?? null,
      category, favorite, folderId, favoriteMemberIds: [...favoriteMemberIds] };
  }

  function saveProject(account, id, input, register) {
    const project = projects.getProject(id);
    const existing = account.entries.get(id);
    if (!register && !existing) throw new RequestError(404, '등록된 프로젝트를 찾을 수 없습니다.');
    const key = register ? credentialKey(input.projectToken) : existing.key;
    const access = projects.authorizeKey(project, key);
    if ((access.role === 'evaluator') !== (account.profile.role === 'manager')) {
      throw new RequestError(403, '프로젝트 접근 권한과 계정 유형이 일치하지 않습니다.');
    }
    const entry = { category: 'team', favorite: false, folderId: null, favoriteMemberIds: new Set(),
      ...existing, ...projectSettings(account, input), key };
    account.entries.set(id, entry);
    return entryView(project, access, entry);
  }

  function setFavoriteMember(account, projectId, memberId, { favorite }) {
    if (account.profile.role !== 'manager') throw new RequestError(403, '평가자 계정이 필요합니다.');
    const entry = account.entries.get(projectId);
    if (!entry) throw new RequestError(404, '등록된 프로젝트를 찾을 수 없습니다.');
    const project = projects.getProject(projectId);
    const access = projects.authorizeKey(project, entry.key);
    if (access.role !== 'evaluator') throw new RequestError(403, '프로젝트 평가 권한이 필요합니다.');
    if (!project.members.has(memberId)) throw new RequestError(404, '프로젝트 팀원을 찾을 수 없습니다.');
    if (typeof favorite !== 'boolean') throw new RequestError(400, '즐겨찾기 값을 확인해 주세요.');
    if (favorite) entry.favoriteMemberIds.add(memberId);
    else entry.favoriteMemberIds.delete(memberId);
    return entryView(project, access, entry);
  }

  function workspace(account) {
    const visible = [];
    for (const [id, entry] of account.entries) {
      const project = projects.getProject(id);
      try {
        visible.push(entryView(project, projects.authorizeKey(project, entry.key), entry));
      } catch (error) {
        if (!(error instanceof RequestError) || error.status !== 401) throw error;
        account.entries.delete(id);
      }
    }
    return { projects: visible, folders: [...account.folders.values()] };
  }

  function getFolder(account, id) {
    const folder = account.folders.get(id);
    if (!folder) throw new RequestError(404, '폴더를 찾을 수 없습니다.');
    return folder;
  }

  function saveFolder(account, input, id) {
    const folder = id === undefined ? { id: randomUUID() } : getFolder(account, id);
    folder.name = text(input.name, 80, '폴더 이름');
    account.folders.set(folder.id, folder);
    return folder;
  }

  function removeFolder(account, id) {
    getFolder(account, id);
    account.folders.delete(id);
    for (const entry of account.entries.values()) {
      if (entry.folderId === id) entry.folderId = null;
    }
  }

  return { signup, login, requireAccount, updateProfile, logout: (token) => sessions.delete(credentialKey(token)),
    projectAccess, workspace, saveProject, setFavoriteMember, saveFolder, removeFolder };
}
