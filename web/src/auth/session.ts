/**
 * Where the tokens live in the browser.
 *
 * The access token stays in memory only: a page reload forgets it, and the
 * refresh token gets a new one. The refresh token is in sessionStorage, so it
 * survives a reload of the tab but not closing it, and other tabs do not see it.
 * Script on the page can read sessionStorage, so an XSS bug could steal it;
 * an httpOnly cookie would avoid that but needs the API to set and read the
 * cookie, a backend change outside this client (web/README.md, "Auth").
 */

const REFRESH_KEY = 'qaryati.refreshToken';

/** The two tokens `POST /auth/login` and `POST /auth/refresh` return. */
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

type Listener = () => void;

/** Minimal Storage surface, so tests can pass a fake or a throwing one. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Holds the tokens and tells subscribers when the session starts or ends. */
export class Session {
  private accessToken: string | null = null;
  private readonly listeners = new Set<Listener>();
  private version = 0;

  constructor(private readonly storage: () => KeyValueStorage | undefined) {}

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getRefreshToken(): string | null {
    try {
      return this.storage()?.getItem(REFRESH_KEY) ?? null;
    } catch {
      return null;
    }
  }

  /** True when a request could be authenticated (now, or after a refresh). */
  hasSession(): boolean {
    return this.accessToken !== null || this.getRefreshToken() !== null;
  }

  setTokens(tokens: TokenPair): void {
    this.accessToken = tokens.accessToken;
    try {
      this.storage()?.setItem(REFRESH_KEY, tokens.refreshToken);
    } catch {
      // Storage blocked (private mode, quota): the session lasts until a reload.
    }
    this.emit();
  }

  clear(): void {
    const had = this.hasSession();
    this.accessToken = null;
    try {
      this.storage()?.removeItem(REFRESH_KEY);
    } catch {
      // Nothing stored, nothing to remove.
    }
    if (had) this.emit();
  }

  /** For useSyncExternalStore: changes whenever the session starts, rotates or ends. */
  snapshot = (): number => this.version;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
}

function browserSessionStorage(): KeyValueStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** The app's one session. */
export const session = new Session(browserSessionStorage);
