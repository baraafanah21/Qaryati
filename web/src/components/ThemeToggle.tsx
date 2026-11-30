import { useEffect, useId, useState } from 'react';
import { applyTheme, readTheme, storeTheme, type ThemePreference } from '../lib/theme';

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'حسب الجهاز' },
  { value: 'light', label: 'فاتح' },
  { value: 'dark', label: 'داكن' },
];

/** Light, dark or system theme, remembered in localStorage. */
export function ThemeToggle() {
  const id = useId();
  const [theme, setTheme] = useState<ThemePreference>(readTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  return (
    <div className="theme-toggle">
      <label htmlFor={id} className="visually-hidden">
        المظهر
      </label>
      <svg className="theme-toggle__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="8.5" fill="none" strokeWidth="1.8" />
        <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" />
      </svg>
      <select
        id={id}
        className="select select--compact theme-toggle__select"
        value={theme}
        onChange={(event) => {
          const next = event.target.value as ThemePreference;
          storeTheme(next);
          setTheme(next);
        }}
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
