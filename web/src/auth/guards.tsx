import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { canReview, useAuth } from './auth-context';

function LoadingSession() {
  return (
    <div className="container page" aria-busy="true">
      <span className="skeleton" style={{ height: 40, width: 280 }} />
      <span className="visually-hidden">جارٍ التحقق من الحساب…</span>
    </div>
  );
}

/** Sends visitors to /login and back here afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <LoadingSession />;
  if (status === 'anonymous') {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  return children;
}

/**
 * Editor screens for EDITOR and ADMIN. Hides the screen from others; the API
 * still refuses their requests with 403 whatever the client shows.
 */
export function RequireReviewer({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <ReviewerOnly>{children}</ReviewerOnly>
    </RequireAuth>
  );
}

function ReviewerOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!canReview(user)) {
    return (
      <div className="container page not-found">
        <h1 className="page-title">هاي الصفحة للمحررين</h1>
        <p className="muted">
          لوحة المراجعة متاحة لحسابات المحررين والمدراء فقط. حسابك مساهم، فبتقدر تضيف معلومات ومحرر
          ثاني بيراجعها.
        </p>
      </div>
    );
  }
  return children;
}
