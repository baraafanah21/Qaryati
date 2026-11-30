import type { Middleware } from 'openapi-fetch';
import type { Session, TokenPair } from './session';

/** Calls `POST /auth/refresh`; resolves to the new pair, or null when the API refuses. */
export type RefreshCall = (refreshToken: string) => Promise<TokenPair | null>;

/** Routes that answer 401 for wrong input, not for an expired token: never refresh on them. */
const AUTH_ROUTES = /\/auth\/(login|register|refresh|logout)$/;

/**
 * Returns a function that refreshes the session at most once at a time: every
 * request that gets a 401 while a refresh is running waits for the same one.
 * A failed refresh ends the session (logout).
 */
export function createRefresher(session: Session, refresh: RefreshCall): () => Promise<boolean> {
  let inFlight: Promise<boolean> | null = null;

  return () => {
    inFlight ??= (async () => {
      const refreshToken = session.getRefreshToken();
      if (!refreshToken) {
        session.clear();
        return false;
      }
      try {
        const tokens = await refresh(refreshToken);
        if (!tokens) {
          session.clear();
          return false;
        }
        session.setTokens(tokens);
        return true;
      } catch {
        // Network failure: keep the refresh token, the next request tries again.
        return false;
      }
    })().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}

/**
 * The one fetch middleware of the API client: adds `Authorization: Bearer`,
 * and on a 401 refreshes once (shared by all requests) and retries the request
 * with the new token. If the refresh fails, the session is cleared and the
 * caller gets the original 401.
 */
export function createAuthMiddleware(options: {
  session: Session;
  refreshOnce: () => Promise<boolean>;
  fetch: (request: Request) => Promise<Response>;
}): Middleware {
  const { session, refreshOnce } = options;
  // The body of a sent request is consumed; keep an unsent copy for the retry.
  const copies = new WeakMap<Request, Request>();

  return {
    onRequest({ request }) {
      const token = session.getAccessToken();
      if (token) request.headers.set('Authorization', `Bearer ${token}`);
      if (!AUTH_ROUTES.test(new URL(request.url).pathname)) copies.set(request, request.clone());
      return request;
    },

    async onResponse({ request, response }) {
      if (response.status !== 401) return response;
      const copy = copies.get(request);
      if (!copy || session.getRefreshToken() === null) {
        if (session.getAccessToken() !== null) session.clear();
        return response;
      }
      if (!(await refreshOnce())) return response;

      const token = session.getAccessToken();
      if (token) copy.headers.set('Authorization', `Bearer ${token}`);
      return options.fetch(copy);
    },
  };
}
