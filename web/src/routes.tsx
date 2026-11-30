import { QueryClient } from '@tanstack/react-query';
import type { RouteObject } from 'react-router';
import { ApiError } from './api/errors';
import { RequireAuth, RequireReviewer } from './auth/guards';
import { Layout } from './components/Layout';
import { NotFoundPage } from './pages/NotFoundPage';
import { SearchPage } from './pages/search/SearchPage';
import {
  ContributePage,
  EditorPage,
  LoginPage,
  SubmittedClaimPage,
  VillagePage,
} from './pages/lazy-pages';

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { index: true, element: <SearchPage /> },
      { path: 'villages/:slug', element: <VillagePage /> },
      {
        path: 'villages/:slug/contribute',
        element: (
          <RequireAuth>
            <ContributePage />
          </RequireAuth>
        ),
      },
      {
        path: 'claims/:claimId',
        element: (
          <RequireAuth>
            <SubmittedClaimPage />
          </RequireAuth>
        ),
      },
      { path: 'login', element: <LoginPage /> },
      {
        path: 'editor',
        element: (
          <RequireReviewer>
            <EditorPage />
          </RequireReviewer>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

/** Client errors (4xx) will not change on retry; one retry for network and 5xx. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        staleTime: 30_000,
        retry: (failureCount, error) =>
          failureCount < 1 &&
          !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  });
}
