import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    logo: <><path d="M4 5.5 12 2l8 3.5v9L12 19l-8-4.5z" /><path d="M8 9h8M8 13h5" /></>,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />,
    folder: <path d="M3 6.5h7l2 2h9v10H3z" />,
    plus: <path d="M12 5v14M5 12h14" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    back: <path d="m15 5-7 7 7 7" />,
    user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.7-4 3.1-6 7-6s6.3 2 7 6" /></>,
    chevron: <path d="m8 10 4 4 4-4" />,
    send: <path d="m3 4 18 8-18 8 3-8zM6 12h15" />,
    menu: <path d="M4 7h16M4 12h16M4 17h16" />,
    github: <><path d="M8 19c-4 1.2-4-2-5-2.5M16 21v-3.2c0-1 .1-1.5-.5-2.1 3-.3 6.1-1.5 6.1-6.7 0-1.5-.5-2.7-1.4-3.7.1-.4.6-1.8-.2-3.6 0 0-1.1-.4-3.8 1.4a13 13 0 0 0-6.8 0C6.8.3 5.6.7 5.6.7c-.7 1.8-.3 3.2-.1 3.6A5.3 5.3 0 0 0 4.1 9c0 5.2 3.1 6.4 6.1 6.7-.4.4-.7 1-.7 2.1V21" /></>,
    more: <><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></>,
    edit: <path d="m4 20 4.5-1 10-10-3.5-3.5-10 10zM13.5 7l3.5 3.5" />,
  };
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function Button({ children, variant = "primary", onClick, disabled, type = "button", className = "" }: {
  children: ReactNode; variant?: "primary" | "secondary" | "ghost"; onClick?: () => void; disabled?: boolean; type?: "button" | "submit"; className?: string;
}) {
  return <button type={type} className={`btn btn-${variant} ${className}`} onClick={onClick} disabled={disabled}>{children}</button>;
}

export function PageTitle({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return <div className="page-title"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="page-actions">{actions}</div>}</div>;
}

export type AccountRole = 'student' | 'manager';
export type Category = 'personal' | 'team';
export type Account = { id: string; name: string; email: string; role: AccountRole; avatar: string | null; bio: string; githubLogin: string | null };
export type Member = { id: string; displayName: string; role: 'owner' | 'member'; githubLogin: string | null };
export type Project = { id: string; name: string; createdAt: string; members: Member[]; repository: { fullName: string } | null };
export type Entry = { project: Project; role: 'owner' | 'member' | 'evaluator'; memberId: string | null; category: Category; favoriteMemberIds: string[]; favorite: boolean; folderId: string | null };
export type Folder = { id: string; name: string };
export type Library = { projects: Entry[]; folders: Folder[] };
export type Page = 'home' | 'personal' | 'team' | 'favorites' | 'settings' | 'folder' | 'project';
export type Route = { page: Page; id?: string };
export type Navigate = (page: Page, id?: string) => void;
export const categoryNames = { personal: '개인', team: '팀' };
export const roleNames = { owner: '팀장', member: '팀원', evaluator: '평가자' };
export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '요청을 처리할 수 없습니다. 다시 시도해 주세요.';
}
export function field(data: FormData, key: string) {
  return String(data.get(key) ?? '').trim();
}
export function useAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  async function run(task: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { working.current = false; setBusy(false); }
  }
  return { run, busy, error };
}
export function Alert({ text }: { text: string }) {
  return text ? <p className="shell-alert" role="alert">{text}</p> : null;
}
export function ModalForm({ title, children, save, close, submitLabel = '저장' }: {
  title: string; children: ReactNode; save: (data: FormData) => Promise<void>; close: () => void; submitLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { busy, error, run } = useAction();
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => save(data));
  }
  return <dialog ref={dialog} className="modal shell-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <div className="modal-head"><h2 id={titleId}>{title}</h2><button type="button" className="icon-btn" disabled={busy} aria-label="닫기" onClick={close}><Icon name="close" /></button></div>
    <form onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy} className="modal-body">{children}<Alert text={error} /></fieldset>
      <div className="modal-actions"><Button variant="ghost" onClick={close} disabled={busy}>취소</Button><Button type="submit" disabled={busy}>{busy ? '처리 중…' : submitLabel}</Button></div>
    </form>
  </dialog>;
}
export function Avatar({ name, photo, size }: { name: string; photo: string | null; size: 'lg' | 'sm' }) {
  return <span className={'avatar avatar-' + size}>
    {photo && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/u.test(photo) ? <img className="shell-avatar-photo" src={photo} alt="" /> : name.slice(0, 1)}
  </span>;
}
export function Header({ account, page, navigate, logout }: { account: Account; page: Page; navigate: Navigate; logout: () => void }) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menus: [Page, string][] = account.role === 'student'
    ? [['favorites', '즐겨찾기'], ['personal', '개인'], ['team', '팀'], ['settings', '설정']]
    : [['favorites', '즐겨찾기'], ['home', '그룹'], ['settings', '설정']];
  function go(next: Page) { setProfileOpen(false); setMobileOpen(false); navigate(next); }
  return <header className="header"><div className="header-inner">
    <button className="logo" onClick={() => go('home')}><span className="logo-mark"><Icon name="logo" /></span>DEVFOLIO</button>
    <nav className={mobileOpen ? 'nav open' : 'nav'} aria-label="주요 메뉴">
      {menus.map(([key, label]) => <button key={key} className={page === key ? 'active' : ''} aria-current={page === key ? 'page' : undefined} onClick={() => go(key)}>{label}</button>)}
    </nav><div className="header-actions">
      <button className="mobile-menu icon-btn" aria-expanded={mobileOpen} aria-label="메뉴" onClick={() => setMobileOpen(!mobileOpen)}><Icon name="menu" /></button>
      <div className="profile-wrap"><button className="profile-button" aria-expanded={profileOpen} aria-label={account.name + ' 계정 메뉴'} onClick={() => setProfileOpen(!profileOpen)}>
        <Avatar name={account.name} photo={account.avatar} size="sm" /><span className="profile-name">{account.name}</span><Icon name="chevron" size={16} />
      </button>{profileOpen && <div className="profile-menu">
        <button onClick={() => go('settings')}><Icon name="edit" size={17} />설정</button>
        <button onClick={logout}><Icon name="back" size={17} />로그아웃</button>
      </div>}</div></div></div></header>;
}
export function Footer() {
  return <footer><strong>DEVFOLIO</strong><span>개발자의 가능성을 기록합니다.</span><small>© DEVFOLIO</small></footer>;
}
