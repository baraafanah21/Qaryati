import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { api, unwrap } from '../api/client';
import { ApiError } from '../api/errors';
import { AuthContext, ME_QUERY_KEY, type AuthState } from './auth-context';
import { session } from './session';

/**
 * Signs in and out, and reads the role from `GET /auth/me` (the database's
 * view, so a role change shows at once). A stored refresh token restores the
 * session after a reload: the first `GET /auth/me` answers 401, the
 * middleware refreshes and retries.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  useSyncExternalStore(session.subscribe, session.snapshot);
  const hasSession = session.hasSession();

  const me = useQuery({
    queryKey: ME_QUERY_KEY,
    enabled: hasSession,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      try {
        return await unwrap(api.GET('/api/v1/auth/me'));
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
  });

  // Session ended elsewhere (refresh failed, logout): forget private data.
  useEffect(() => {
    if (!hasSession) {
      queryClient.setQueryData(ME_QUERY_KEY, null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] === 'private' });
    }
  }, [hasSession, queryClient]);

  const login = useCallback(
    async (email: string, password: string) => {
      const tokens = await unwrap(api.POST('/api/v1/auth/login', { body: { email, password } }));
      session.setTokens({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
      queryClient.setQueryData(ME_QUERY_KEY, await unwrap(api.GET('/api/v1/auth/me')));
    },
    [queryClient],
  );

  const register = useCallback(
    async (email: string, password: string) => {
      await unwrap(api.POST('/api/v1/auth/register', { body: { email, password } }));
      await login(email, password);
    },
    [login],
  );

  const logout = useCallback(async () => {
    const refreshToken = session.getRefreshToken();
    try {
      if (refreshToken) await api.POST('/api/v1/auth/logout', { body: { refreshToken } });
    } finally {
      session.clear();
      queryClient.setQueryData(ME_QUERY_KEY, null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] === 'private' });
    }
  }, [queryClient]);

  const value = useMemo<AuthState>(() => {
    const user = hasSession ? (me.data ?? null) : null;
    const status = !hasSession
      ? 'anonymous'
      : me.isPending
        ? 'loading'
        : user
          ? 'authenticated'
          : 'anonymous';
    return { status, user, login, register, logout };
  }, [hasSession, me.data, me.isPending, login, register, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
