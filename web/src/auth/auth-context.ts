import { createContext, useContext } from 'react';
import type { Schemas } from '../api/client';

export type CurrentUser = Schemas['CurrentAccountResponse'];

export interface AuthState {
  /** `loading` while a stored session is being checked with `GET /auth/me`. */
  status: 'loading' | 'anonymous' | 'authenticated';
  user: CurrentUser | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const ME_QUERY_KEY = ['auth', 'me'] as const;

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>');
  return auth;
}

/**
 * True for EDITOR and ADMIN, who see the editor screens. Only hides what the
 * user cannot use: the API checks the role on every request anyway.
 */
export function canReview(user: CurrentUser | null): boolean {
  return user?.role === 'EDITOR' || user?.role === 'ADMIN';
}
