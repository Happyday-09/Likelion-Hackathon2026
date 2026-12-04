import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import { AuthScreen, Settings, type AuthResult } from './AccountForms';
import { LibraryDialog, type LibraryDialogType, type Pending } from './LibraryDialog';
import { Portfolio } from './Portfolio';
import ProjectWorkspace from './ProjectWorkspace';
import { type Account, type Entry, type Folder, type Library, type Page, type Route, Alert, Button, Footer, Header, errorMessage, useAction } from './ShellUI';
import './shell.css';

const sessionKey = 'devfolio.account-session';
const pages: Page[] = ['home', 'personal', 'team', 'favorites', 'settings', 'folder', 'project'];
type ShellRoute = Route & { memberId?: string };
function readRoute(): ShellRoute {
  const [page, id, memberId] = location.hash.slice(1).split('/');
  if (!pages.includes(page as Page) || (['folder', 'project'].includes(page) && !id)) return { page: 'home' };
  return { page: page as Page, id, memberId };
}
function hashFor({ page, id, memberId }: ShellRoute) {
  return '#' + [page, id, memberId].filter(Boolean).join('/');
}
function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const sync = () => { setRoute(readRoute()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return { route, go: (route: ShellRoute) => { location.hash = hashFor(route); } };
}
function storedPending(key: string): Pending | null {
  try { return JSON.parse(sessionStorage.getItem(key) ?? 'null') as Pending | null; }
  catch { return null; }
}
function AccountArea({ account, token, setAccount, signedOut }: { account: Account; token: string; setAccount: (account: Account) => void; signedOut: () => void }) {
  const { route, go } = useRoute();
  const [library, setLibrary] = useState<Library | null>(null);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [dialog, openDialog] = useState<LibraryDialogType | null>(null);
  const pendingKey = 'devfolio.pending.' + account.id;
  const [pending, updatePending] = useState<Pending | null>(() => storedPending(pendingKey));
  const lastList = useRef<ShellRoute>({ page: 'home' });
  const { run, error: logoutError } = useAction();
  const inProject = route.page === 'project';
  useEffect(() => {
    if (inProject) return;
    let active = true;
    setLoadError('');
    setLibrary(null);
    api<Library>('/api/accounts/workspace', { token }).then(data => {
      if (active) setLibrary(data);
    }).catch(error => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) signedOut();
      else setLoadError(errorMessage(error));
    });
    return () => { active = false; };
  }, [token, reload, inProject, signedOut]);
  function setPending(record: Pending | null) {
    updatePending(record);
    if (record) sessionStorage.setItem(pendingKey, JSON.stringify(record));
    else sessionStorage.removeItem(pendingKey);
  }
  function navigate(page: Page, id?: string) {
    openDialog(null);
    go({ page, id });
  }
  function view(entry: Entry, memberId?: string) {
    lastList.current = route;
    go({ page: 'project', id: entry.project.id, memberId });
  }
  function saveEntry(entry: Entry) {
    setLibrary(current => current && { ...current, projects: current.projects.some(p => p.project.id === entry.project.id)
      ? current.projects.map(p => p.project.id === entry.project.id ? entry : p) : [...current.projects, entry] });
  }
  function updateEntry(id: string, update: (current: Entry) => Entry) {
    setLibrary(current => current && { ...current, projects: current.projects.map(item => item.project.id === id ? update(item) : item) });
  }
  async function favorite(entry: Entry) {
    const response = await api<{ entry: Entry }>('/api/accounts/projects/' + entry.project.id, { token, method: 'PATCH', body: { favorite: !entry.favorite } });
    updateEntry(entry.project.id, item => ({ ...item, favorite: response.entry.favorite }));
  }
  async function favoriteMember(entry: Entry, memberId: string) {
    const response = await api<{ entry: Entry }>('/api/accounts/projects/' + entry.project.id + '/members/' + memberId + '/favorite', {
      token, method: 'PUT', body: { favorite: !entry.favoriteMemberIds.includes(memberId) },
    });
    const added = response.entry.favoriteMemberIds.includes(memberId);
    updateEntry(entry.project.id, item => {
      const ids = new Set(item.favoriteMemberIds);
      if (added) ids.add(memberId);
      else ids.delete(memberId);
      return { ...item, favoriteMemberIds: [...ids] };
    });
  }
  function saveFolder(folder: Folder) {
    setLibrary(current => current && { ...current, folders: current.folders.some(f => f.id === folder.id)
      ? current.folders.map(f => f.id === folder.id ? folder : f) : [...current.folders, folder] });
  }
  function removeFolder(id: string) {
    setLibrary(current => current && { folders: current.folders.filter(f => f.id !== id),
      projects: current.projects.map(entry => entry.folderId === id ? { ...entry, folderId: null } : entry) });
    if (route.page === 'folder' && route.id === id) navigate('home');
  }
  async function logout() {
    try { await api('/api/accounts/logout', { method: 'POST', token }); }
    catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
    signedOut();
  }
  return <div className="app"><Header account={account} page={route.page} navigate={navigate} logout={() => void run(logout)} />
    <div className="workspace"><main className="content">
      <Alert text={logoutError} />
      {inProject && route.id ? <ProjectWorkspace key={route.id + (route.memberId ?? '')} projectId={route.id} token={token} initialMemberId={route.memberId} onBack={() => go(lastList.current)} />
        : route.page === 'settings' ? <Settings account={account} token={token} saved={setAccount} />
        : library ? <>
          {pending && <div className="shell-recover"><p>‘{pending.name}’ 프로젝트 등록을 마무리해 주세요.</p><Button onClick={() => openDialog({ kind: 'recover' })}>등록 마무리</Button><Button variant="ghost" onClick={() => setPending(null)}>등록 취소</Button></div>}
          <Portfolio account={account} library={library} route={route} navigate={navigate} openDialog={d => openDialog(pending && ['create', 'join', 'register'].includes(d.kind) ? { kind: 'recover' } : d)} view={view} favorite={favorite} favoriteMember={favoriteMember} />
        </> : <div className="shell-empty">{loadError ? <><Alert text={loadError} /><Button variant="secondary" onClick={() => setReload(r => r + 1)}>다시 시도</Button></> : <p role="status">프로젝트를 불러오는 중입니다.</p>}</div>}
      <Footer />
    </main></div>
    {dialog && library && <LibraryDialog dialog={dialog} library={library} pending={pending} account={account} token={token} setPending={setPending} saveEntry={saveEntry} saveFolder={saveFolder} removeFolder={removeFolder} view={view} close={() => openDialog(null)} />}
  </div>;
}
export default function App() {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(sessionKey));
  const [account, setAccount] = useState<Account | null>(null);
  const [sessionError, setSessionError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const signedOut = useCallback(() => {
    sessionStorage.removeItem(sessionKey);
    history.replaceState(null, '', location.pathname + location.search);
    setAccount(null);
    setToken(null);
    setSessionError('');
  }, []);
  useEffect(() => {
    if (!token || account) return;
    let active = true;
    setSessionError('');
    api<{ account: Account }>('/api/accounts/me', { token }).then(result => {
      if (active) setAccount(result.account);
    }).catch(error => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) signedOut();
      else setSessionError(errorMessage(error));
    });
    return () => { active = false; };
  }, [token, account, attempt, signedOut]);
  function authenticate(session: AuthResult) {
    sessionStorage.setItem(sessionKey, session.token);
    setToken(session.token);
    setAccount(session.account);
  }
  if (!token) return <AuthScreen authenticate={authenticate} />;
  if (!account) return <main className="auth-page"><section className="auth-card"><h1>DEVFOLIO</h1>
    {sessionError ? <><Alert text={sessionError} /><Button onClick={() => setAttempt(n => n + 1)}>다시 시도</Button></> : <p role="status">계정을 확인하는 중입니다.</p>}</section></main>;
  return <AccountArea key={account.id} account={account} token={token} setAccount={setAccount} signedOut={signedOut} />;
}
