import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthContext, type AuthState } from '../auth/auth-context';

export const editor: AuthState['user'] = {
  id: '01a2132e-0000-7000-8000-000000000001',
  email: 'editor@example.test',
  role: 'EDITOR',
  status: 'ACTIVE',
};

/** Renders `ui` at `path` with a fresh query client, a router and a fake auth state. */
export function renderAt(
  ui: ReactElement,
  { path = '/', auth = {} }: { path?: string; auth?: Partial<AuthState> } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const state: AuthState = {
    status: auth.user ? 'authenticated' : 'anonymous',
    user: null,
    login: () => Promise.resolve(),
    register: () => Promise.resolve(),
    logout: () => Promise.resolve(),
    ...auth,
  };
  const router = createMemoryRouter(
    [
      { path: '*', element: ui },
      { path: '/done', element: <p>done page</p> },
    ],
    { initialEntries: [path] },
  );
  return {
    router,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={state}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </QueryClientProvider>,
    ),
  };
}

/** A JSON response like the API's, with optional headers. */
export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': status >= 400 ? 'application/problem+json' : 'application/json',
      ...headers,
    },
  });
}

export function problem(status: number, code: string, extra: Record<string, unknown> = {}) {
  return {
    type: 'https://example.test',
    title: 't',
    status,
    code,
    detail: 'English',
    instance: '/x',
    traceId: 'trace',
    timestamp: '2026-11-30T00:00:00.000Z',
    ...extra,
  };
}
