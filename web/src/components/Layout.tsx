import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { Header } from './Header';

/** Every page: skip link, header, the page, footer. */
export function Layout() {
  return (
    <div className="app">
      <a className="skip-link" href="#main">
        تخطَّ إلى المحتوى
      </a>
      <Header />
      <main id="main" className="app__main" tabIndex={-1}>
        <Suspense
          fallback={
            <div className="container page" aria-busy="true">
              <span className="visually-hidden">جارٍ التحميل…</span>
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>
      <footer className="site-footer">
        <div className="container site-footer__inner">
          <span>قريتي · منصة معرفة مفتوحة عن القرى الفلسطينية</span>
          <span>كل معلومة منشورة لها مصدر ومراجعة</span>
        </div>
      </footer>
    </div>
  );
}
