/** Light, dark, or follow the device. Stored in localStorage; storage may be blocked. */
export type ThemePreference = 'light' | 'dark' | 'system';

const KEY = 'qaryati.theme';

export function readTheme(): ThemePreference {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function storeTheme(theme: ThemePreference): void {
  try {
    if (theme === 'system') window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, theme);
  } catch {
    // Blocked storage: the choice lasts until the page is reloaded.
  }
}

/** tokens.css reads `data-theme`; without it the system preference applies. */
export function applyTheme(theme: ThemePreference): void {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
}
