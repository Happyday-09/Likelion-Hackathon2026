import { type FormEvent, useRef, useState } from 'react';
import { api } from './api';
import { resizeProfilePhoto } from './profilePhoto';
import { type Account, type AccountRole, Alert, Avatar, Button, Icon, PageTitle, field, useAction } from './ShellUI';

export type AuthResult = { account: Account; token: string };

function AuthForm({ signup, authenticate, switchMode, role, setRole }: {
  signup: boolean; authenticate: (result: AuthResult) => void; switchMode: () => void;
  role: AccountRole; setRole: (role: AccountRole) => void;
}) {
  const { error, busy, run } = useAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password'));
    void run(async () => {
      if (signup && password !== data.get('confirmation')) throw new Error('비밀번호 확인이 일치하지 않습니다.');
      const body = { email: field(data, 'email'), password, role, ...(signup ? { name: field(data, 'name') } : {}) };
      authenticate(await api<AuthResult>('/api/accounts/' + (signup ? 'signup' : 'login'), { method: 'POST', body }));
    });
  }
  return <form onSubmit={submit} className={'auth-card' + (signup ? ' signup-card' : '')} aria-busy={busy}>
    {!signup && <div className="eyebrow">개발자의 성장을 기록하는 곳</div>}
    <h1>{signup ? '회원가입' : '다시 만나 반가워요'}</h1>
    <p className="subtext">{signup ? '나만의 개발 포트폴리오를 시작해 보세요.' : '프로젝트 기여도를 한눈에 확인하고 관리하세요.'}</p>
    <div className="role-toggle" aria-label="계정 유형">
      {(['student', 'manager'] as const).map(r => <button key={r} disabled={busy} type="button" className={r === role ? 'selected' : ''} aria-pressed={r === role} onClick={() => setRole(r)}>{r === 'student' ? '팀원' : '기업 또는 교수'}</button>)}
    </div>
    <fieldset disabled={busy} className={signup ? 'form-grid' : 'shell-fields'}>
      {signup && <label>이름<input name="name" autoComplete="name" required maxLength={80} placeholder="이름을 입력해 주세요" /></label>}
      <label>이메일<input name="email" type="email" autoComplete="username" required placeholder="example@email.com" /></label>
      <label>비밀번호<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 8 : undefined} placeholder={signup ? '8자 이상 입력해 주세요' : '비밀번호를 입력해 주세요'} /></label>
      {signup && <label>비밀번호 확인<input name="confirmation" type="password" autoComplete="new-password" required placeholder="한 번 더 입력해 주세요" /></label>}
    </fieldset>
    <Alert text={error} /><Button className="full" type="submit" disabled={busy}>{busy ? '처리 중…' : signup ? '가입하기' : '로그인'}</Button>
    <p className="auth-link">{signup ? '이미 계정이 있나요?' : '아직 계정이 없나요?'} <button type="button" disabled={busy} onClick={switchMode}>{signup ? '로그인' : '회원가입'}</button></p>
  </form>;
}
export function AuthScreen({ authenticate }: { authenticate: (result: AuthResult) => void }) {
  const [signup, setSignup] = useState(false);
  const [role, setRole] = useState<AccountRole>('student');
  return <main className="auth-page">
    <div className="auth-brand"><span className="logo-mark"><Icon name="logo" /></span><strong>DEVFOLIO</strong></div>
    <AuthForm key={String(signup)} signup={signup} role={role} setRole={setRole} authenticate={authenticate} switchMode={() => setSignup(!signup)} />
    <p className="auth-copy">© DEVFOLIO</p>
  </main>;
}
export function Settings({ account, token, saved }: { account: Account; token: string; saved: (account: Account) => void }) {
  const { error, busy, run } = useAction();
  const student = account.role === 'student';
  const [success, setSuccess] = useState(false);
  const [photo, setPhoto] = useState<string | null>(account.avatar);
  const photoInput = useRef<HTMLInputElement>(null);
  const changePhoto = useAction();
  function selectPhoto(file?: File) {
    if (!file) return;
    setSuccess(false);
    void changePhoto.run(async () => setPhoto(await resizeProfilePhoto(file)));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSuccess(false);
    void run(async () => {
      const body = { ...(photo !== account.avatar && { avatar: photo }), name: field(data, 'name'), email: field(data, 'email'), bio: field(data, 'bio'), ...(student && { githubLogin: field(data, 'githubLogin') || null }) };
      const result = await api<{account: Account}>('/api/accounts/me', { method: 'PATCH', token, body });
      saved(result.account);
      setSuccess(true);
    });
  }
  return <><PageTitle eyebrow="SETTINGS" title="설정" description={student ? "프로필과 GitHub 사용자명을 관리하세요." : "프로필 정보를 관리하세요."} />
    <form className={student ? "settings-grid" : "settings-grid profile-only"} onSubmit={submit} onChange={() => setSuccess(false)}>
      <section className="settings-card"><h2>프로필 수정</h2><p>서비스에 표시되는 기본 정보입니다.</p>
        <div className="photo-edit"><Avatar name={account.name} photo={photo} size="lg" /><div className="shell-photo-controls">
          <span className="badge">{account.role === 'student' ? '팀원' : '평가자'}</span><div>
            <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label="프로필 사진 파일" onChange={event => { selectPhoto(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
            <Button variant="secondary" disabled={busy || changePhoto.busy} onClick={() => photoInput.current?.click()}>{changePhoto.busy ? '사진 처리 중…' : '사진 변경'}</Button>
            {photo && <Button variant="ghost" disabled={busy || changePhoto.busy} onClick={() => { setPhoto(null); setSuccess(false); }}>사진 삭제</Button>}
          </div><Alert text={changePhoto.error} /></div></div>
        <div className="form-grid"><label>이름<input name="name" required maxLength={80} defaultValue={account.name} /></label><label>이메일<input name="email" type="email" required defaultValue={account.email} /></label></div>
        <label>소개<textarea name="bio" defaultValue={account.bio} /></label>
      </section>{student && <section className="settings-card"><div className="github-title"><span><Icon name="github" size={25} /></span><div><h2>GitHub 계정</h2><p>새 프로젝트에 참여할 때 기록할 사용자명입니다.</p></div></div>
        <label>GitHub 사용자명<input name="githubLogin" defaultValue={account.githubLogin || ''} maxLength={39} placeholder="octocat" autoCapitalize="none" /></label>
      </section>}<div className="shell-settings-actions"><Alert text={error} />{success && <p role="status">프로필을 저장했습니다.</p>}<Button disabled={busy || changePhoto.busy} type="submit">{busy ? '저장 중…' : '변경사항 저장'}</Button></div>
    </form></>;
}
