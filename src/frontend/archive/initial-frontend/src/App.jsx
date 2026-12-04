import { useState } from 'react';

function DevfolioLogo() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2v-4M9 21H5a2 2 0 01-2-2v-4m0-4v4m18-4v4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function App() {
  const [tab, setTab] = useState('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError('이메일과 비밀번호를 입력해 주세요.');
      return;
    }
    setBusy(true);
    setError('');

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password, role: tab }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || '로그인에 실패했습니다.');
      }

      const data = await response.json();
      // TODO: 로그인 성공 후 라우팅
      console.log('로그인 성공:', data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="logo-area">
        <div className="logo-icon">
          <DevfolioLogo />
        </div>
        <span className="logo-text">DEVFOLIO</span>
      </div>

      <div className="login-card">
        <p className="subtitle">개발자의 성장을 기록하는 곳</p>
        <h1>다시 만나 반가워요</h1>
        <p className="description">
          프로젝트 기여도를 한눈에 확인하고 관리하세요.
        </p>

        <div className="tab-switcher">
          <button
            type="button"
            className={tab === 'student' ? 'active' : ''}
            onClick={() => setTab('student')}
          >
            학생
          </button>
          <button
            type="button"
            className={tab === 'company' ? 'active' : ''}
            onClick={() => setTab('company')}
          >
            기업·교수
          </button>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="email">이메일</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="minjun@devfolio.kr"
              autoComplete="email"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">비밀번호</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호를 입력하세요"
              autoComplete="current-password"
              required
            />
          </div>

          {error && <p className="error-message">{error}</p>}

          <button type="submit" className="login-button" disabled={busy}>
            {busy ? '로그인 중…' : '로그인'}
          </button>
        </form>

        <p className="signup-link">
          아직 계정이 없나요? <a href="/signup">회원가입</a>
        </p>
      </div>

      <p className="login-footer">© 2025 DEVFOLIO. All rights reserved.</p>
    </div>
  );
}
