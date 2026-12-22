/** 관리자 화면 틀: ECK 남색 사이드바(모바일은 상단 바)와 밝은 본문. 성과·콘텐츠 작성이 같이 쓴다 */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { btnCls, inputCls } from './ui';
import { NAVY } from './theme';
import { BarChart3, ExternalLink, Loader2, LogOut, PenLine, UserCog, Users } from 'lucide-react';

/** 로고의 빨강을 선택 표시에 쓴다 */
const RED = '#E45C59';

const NAV = [
  { key: 'stats', to: '/admin/stats', label: '성과', short: '성과', icon: BarChart3 },
  { key: 'write', to: '/admin/write', label: '콘텐츠 작성', short: '작성', icon: PenLine },
  { key: 'applications', to: '/admin/applications', label: '컨트리뷰터 지원', short: '지원', icon: Users },
  { key: 'team', to: '/admin/team', label: '멤버 관리', short: '멤버', icon: UserCog },
] as const;
export type AdminPage = (typeof NAV)[number]['key'];

const NavLinks: React.FC<{ active?: AdminPage; compact?: boolean }> = ({ active, compact }) => (
  <>
    {NAV.map(({ key, to, label, short, icon: Icon }) => {
      const on = key === active;
      return (
        <Link
          key={key}
          to={to}
          aria-current={on ? 'page' : undefined}
          aria-label={compact ? label : undefined}
          className={`relative flex shrink-0 items-center whitespace-nowrap rounded-md transition-colors ${compact ? 'min-h-[44px] min-w-[44px] flex-col justify-center gap-0.5 px-2 py-1 text-[11px] leading-tight' : 'gap-2.5 px-3 py-2 text-sm'} ${on ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}
        >
          {on && !compact && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full" style={{ background: RED }} aria-hidden="true" />}
          <Icon size={15} aria-hidden="true" />
          {compact ? short : label}
        </Link>
      );
    })}
  </>
);

/** 본문 최대 폭: 목록류는 좁게, 통계는 와이드 */
const WIDTH = { list: 'max-w-[960px]', default: 'max-w-[1280px]', wide: 'max-w-[1680px]' } as const;

/** 이 브라우저에 남은 관리자 비밀번호·표시를 지운다 */
const clearAdminSession = () => {
  sessionStorage.removeItem('publishKey');
  sessionStorage.removeItem('applicationsKey');
  localStorage.removeItem('isAdmin');
};

const AdminShell: React.FC<{ active?: AdminPage; width?: keyof typeof WIDTH; footnote?: React.ReactNode; children: React.ReactNode }> = ({ active, width = 'default', footnote, children }) => {
  // 페이지 스크롤바·바운스 배경도 밝게. 다른 페이지로 나가면 되돌린다
  useEffect(() => {
    document.documentElement.classList.add('admin-light');
    return () => document.documentElement.classList.remove('admin-light');
  }, []);

  const navigate = useNavigate();
  const logout = () => {
    clearAdminSession();
    navigate('/admin');
  };

  return (
    <div className="admin-light min-h-screen text-sm md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <a href="#admin-main" onClick={(e) => { e.preventDefault(); document.getElementById('admin-main')?.focus(); }} className="sr-only z-50 rounded-md bg-white px-3 py-2 text-sm font-semibold text-zinc-900 focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700">
        본문으로 건너뛰기
      </a>
      <aside className="sticky top-0 hidden h-screen flex-col px-4 py-6 md:flex" style={{ background: NAVY }}>
        <Link to="/" className="mb-1 block px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label="ECK 홈">
          <img src="/assets/eck-lockup-on-dark.svg" alt="ECK" className="h-8 w-auto" />
        </Link>
        <p className="mb-8 px-2 text-[11px] font-medium tracking-wide text-white/65">Admin</p>
        <nav className="space-y-1" aria-label="관리자 메뉴">
          <NavLinks active={active} />
        </nav>
        <div className="mt-auto space-y-4 px-2">
          {footnote && <div className="text-xs leading-relaxed text-white/70">{footnote}</div>}
          <Link to="/" className="flex items-center gap-1.5 text-xs text-white/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <ExternalLink size={12} aria-hidden="true" />
            사이트로 돌아가기
          </Link>
          <button type="button" onClick={logout} className="flex min-h-[32px] items-center gap-1.5 text-xs text-white/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <LogOut size={12} aria-hidden="true" />
            로그아웃
          </button>
        </div>
      </aside>
      <header className="sticky top-0 z-10 flex items-center gap-3 px-4 py-2.5 md:hidden" style={{ background: NAVY }}>
        <Link to="/" aria-label="ECK 홈" className="flex min-h-[44px] shrink-0 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
          <img src="/assets/eck-lockup-on-dark.svg" alt="ECK" className="h-6 w-auto max-w-none shrink-0" />
        </Link>
        <nav className="ml-auto flex min-w-0 gap-1 overflow-x-auto" aria-label="관리자 메뉴">
          <NavLinks active={active} compact />
        </nav>
        <button type="button" onClick={logout} aria-label="로그아웃" className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-white/70 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
          <LogOut size={15} aria-hidden="true" />
        </button>
      </header>
      <main id="admin-main" tabIndex={-1} className={`focus:outline-none mr-auto min-[2200px]:mx-auto w-full ${WIDTH[width]} px-4 pb-20 pt-6 md:px-10 md:pt-8`}>{children}</main>
    </div>
  );
};

export default AdminShell;

/** 관리자 비밀번호 입력. check가 실패하면 throw한 메시지를 보여 준다 */
export const AdminLogin: React.FC<{ title: string; check: (pw: string) => Promise<void>; notice?: string }> = ({ title, check, notice }) => {
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!pw || loading) return;
        setLoading(true);
        setError('');
        check(pw)
          .catch((err: unknown) => setError(err instanceof Error ? err.message : '확인 실패'))
          .finally(() => setLoading(false));
      }}
      className="mx-auto mt-[14vh] w-full max-w-xs"
    >
      <h1 className="mb-1 text-xl font-bold text-theme-text">{title}</h1>
      {notice && (
        <p role="alert" className="mb-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {notice}
        </p>
      )}
      <p className="mb-5 text-sm text-theme-text-muted">관리자 비밀번호를 입력하세요.</p>
      <input
        type="password"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        placeholder="관리자 비밀번호"
        aria-label="관리자 비밀번호"
        autoFocus
        className={`${inputCls} mb-2`}
      />
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={loading} className={`${btnCls('primary')} w-full gap-2 py-2 text-sm`}>
        {loading && <Loader2 className="animate-spin" size={14} />}
        들어가기
      </button>
    </form>
  );
};
