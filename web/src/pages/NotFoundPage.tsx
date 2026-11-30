import { Link } from 'react-router';

export function NotFoundPage({ title = 'الصفحة مش موجودة' }: { title?: string }) {
  return (
    <div className="container page not-found stack" style={{ ['--gap' as string]: '16px' }}>
      <p className="muted num" aria-hidden="true">
        ٤٠٤
      </p>
      <h1 className="page-title">{title}</h1>
      <p className="muted">يمكن الرابط غلط، أو الصفحة انتقلت. ابدأ من البحث عن قرية.</p>
      <p>
        <Link className="btn btn--primary" to="/">
          ارجع للبحث
        </Link>
      </p>
    </div>
  );
}
