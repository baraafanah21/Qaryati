import { useId, useState, type SubmitEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { canReview, useAuth } from '../auth/auth-context';
import { AccountMenu } from './AccountMenu';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

function HeaderSearch() {
  const id = useId();
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const query = q.trim();
    void navigate(query ? `/?q=${encodeURIComponent(query)}` : '/');
  };

  return (
    <form role="search" className="header-search" onSubmit={submit}>
      <label htmlFor={id} className="visually-hidden">
        ابحث عن قرية
      </label>
      <input
        id={id}
        className="input header-search__input"
        type="search"
        value={q}
        maxLength={100}
        placeholder="ابحث عن قرية…"
        onChange={(event) => setQ(event.target.value)}
      />
      <button type="submit" className="btn btn--outline header-search__button">
        بحث
      </button>
    </form>
  );
}

/** Logo, navigation, a search box (except on the search page itself), theme and account. */
export function Header() {
  const { user } = useAuth();
  const { pathname } = useLocation();

  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <Link to="/" className="site-header__brand" aria-label="قريتي: الصفحة الرئيسية">
          <Logo />
        </Link>
        <nav aria-label="القائمة الرئيسية" className="site-nav">
          <NavLink to="/" end className="site-nav__link">
            استكشف
          </NavLink>
          {canReview(user) && (
            <NavLink to="/editor" className="site-nav__link">
              التحرير
            </NavLink>
          )}
        </nav>
        {pathname !== '/' && <HeaderSearch />}
        <div className="site-header__tools">
          <ThemeToggle />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
