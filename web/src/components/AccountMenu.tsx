import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ROLE } from '../api/labels';
import { canReview, useAuth } from '../auth/auth-context';

/** "Sign in" for visitors; for a signed-in user, a menu with the role, the editor link and logout. */
export function AccountMenu() {
  const { status, user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // Open for one path only, so navigating closes it.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === location.pathname;
  const setOpen = (value: boolean | ((v: boolean) => boolean)) =>
    setOpenAt((typeof value === 'function' ? value(open) : value) ? location.pathname : null);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setOpen only closes
  }, [open]);

  if (status === 'loading') {
    return <span className="account-menu__placeholder skeleton" aria-hidden="true" />;
  }

  if (!user) {
    const from = `${location.pathname}${location.search}`;
    return (
      <Link
        className="btn btn--primary"
        to={location.pathname === '/login' ? '/login' : `/login?next=${encodeURIComponent(from)}`}
      >
        تسجيل الدخول
      </Link>
    );
  }

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="btn btn--outline account-menu__trigger"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="account-menu__avatar" aria-hidden="true">
          {user.email.charAt(0).toUpperCase()}
        </span>
        <span className="account-menu__role">{ROLE[user.role]}</span>
        <span className="visually-hidden">: قائمة الحساب</span>
      </button>
      {open && (
        <div id={menuId} className="account-menu__panel">
          <p className="account-menu__email ltr">{user.email}</p>
          <p className="tiny muted">الدور: {ROLE[user.role]}</p>
          <ul className="account-menu__list">
            {canReview(user) && (
              <li>
                <Link className="account-menu__item" to="/editor">
                  لوحة التحرير
                </Link>
              </li>
            )}
            <li>
              <button
                type="button"
                className="account-menu__item"
                onClick={async () => {
                  setOpen(false);
                  await logout();
                  await navigate('/');
                }}
              >
                تسجيل الخروج
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
