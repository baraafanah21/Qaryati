import { useId, useRef, useState, type KeyboardEvent, type SubmitEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { fieldErrors } from '../../api/errors';
import { useAuth } from '../../auth/auth-context';
import { ErrorMessage } from '../../components/feedback';
import { Logo } from '../../components/Logo';
import { safeNext } from './safe-next';
import './login.css';

type Mode = 'login' | 'register';

const TABS: { mode: Mode; label: string }[] = [
  { mode: 'login', label: 'تسجيل الدخول' },
  { mode: 'register', label: 'حساب جديد' },
];

export function LoginPage() {
  const { status, login, register } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const ids = { email: useId(), password: useId(), panel: useId(), error: useId(), hint: useId() };
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  if (status === 'authenticated' && !pending) return <Navigate to={next} replace />;

  const errors = fieldErrors(error);

  const switchTo = (m: Mode) => {
    setMode(m);
    setError(null);
  };

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    // Right/left arrows move between the two tabs (either way round, there are two).
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const nextMode = mode === 'login' ? 'register' : 'login';
    const target = event.key === 'Home' ? 'login' : event.key === 'End' ? 'register' : nextMode;
    switchTo(target);
    tabRefs.current[TABS.findIndex((t) => t.mode === target)]?.focus();
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (mode === 'login') await login(email.trim(), password);
      else await register(email.trim(), password);
      await navigate(next, { replace: true });
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="login">
      <section className="login__intro" aria-labelledby="login-intro-title">
        <svg className="login__pattern" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
          <path d="M200 20l40 40-40 40-40-40z M200 120l40 40-40 40-40-40z M200 220l40 40-40 40-40-40z M100 120l40 40-40 40-40-40z M300 120l40 40-40 40-40-40z M100 220l40 40-40 40-40-40z M300 220l40 40-40 40-40-40z M200 320l40 40-40 40-40-40z" />
        </svg>
        <Logo size={64} inverse />
        <div className="login__intro-text">
          <h1 id="login-intro-title" className="login__title">
            ساهم بما تعرفه عن قريتك
          </h1>
          <p>
            اسم قديم، رقم من تعداد، معلم، حكاية من جدّتك. أضفها مع مصدرها، ومحرر يراجعها قبل ما
            تنشر.
          </p>
        </div>
        <p className="login__note">التصفح مفتوح للجميع بدون حساب.</p>
      </section>

      <section className="login__form-wrap">
        <form className="login__form" onSubmit={submit} noValidate aria-describedby={ids.hint}>
          <div role="tablist" aria-label="نوع النموذج" className="login__tabs">
            {TABS.map((tab, i) => (
              <button
                key={tab.mode}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${ids.panel}-${tab.mode}`}
                aria-selected={mode === tab.mode}
                aria-controls={ids.panel}
                tabIndex={mode === tab.mode ? 0 : -1}
                className="login__tab"
                onClick={() => switchTo(tab.mode)}
                onKeyDown={onTabKey}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            id={ids.panel}
            role="tabpanel"
            aria-labelledby={`${ids.panel}-${mode}`}
            className="stack"
            style={{ ['--gap' as string]: '18px' }}
          >
            <h2 className="login__heading">
              {mode === 'login' ? 'أهلاً من جديد' : 'افتح حساب مساهم'}
            </h2>

            <div className="field">
              <label htmlFor={ids.email}>البريد الإلكتروني</label>
              <input
                id={ids.email}
                className="input ltr login__ltr-input"
                type="email"
                autoComplete={mode === 'login' ? 'username' : 'email'}
                inputMode="email"
                required
                maxLength={254}
                value={email}
                placeholder="name@example.com"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? `${ids.email}-error` : undefined}
                onChange={(e) => setEmail(e.target.value)}
              />
              {errors.email && (
                <span id={`${ids.email}-error`} className="field-error">
                  {errors.email}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor={ids.password}>كلمة السر</label>
              <input
                id={ids.password}
                className="input ltr login__ltr-input"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={mode === 'register' ? 10 : 1}
                maxLength={128}
                value={password}
                aria-invalid={!!errors.password}
                aria-describedby={
                  [
                    mode === 'register' && `${ids.password}-hint`,
                    errors.password && `${ids.password}-error`,
                  ]
                    .filter(Boolean)
                    .join(' ') || undefined
                }
                onChange={(e) => setPassword(e.target.value)}
              />
              {mode === 'register' && (
                <span id={`${ids.password}-hint`} className="hint">
                  من ١٠ إلى ١٢٨ حرفاً.
                </span>
              )}
              {errors.password && (
                <span id={`${ids.password}-error`} className="field-error">
                  {errors.password}
                </span>
              )}
            </div>

            <ErrorMessage
              id={ids.error}
              error={error}
              overrides={{
                DUPLICATE: 'هذا البريد مسجّل من قبل. سجّل الدخول بدلاً من ذلك.',
              }}
            />

            <button type="submit" className="btn btn--primary btn--large" disabled={pending}>
              {pending ? 'لحظة…' : mode === 'login' ? 'دخول' : 'أنشئ الحساب وادخل'}
            </button>
            <p id={ids.hint} className="hint login__hint">
              بعد عشر محاولات خاطئة يُقفل الحساب ربع ساعة لحمايتك.
            </p>
          </div>
        </form>
      </section>
    </div>
  );
}
