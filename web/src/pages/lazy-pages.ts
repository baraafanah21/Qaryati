import { lazy } from 'react';

// Every page but search loads on first visit, so the home page does not download the editor.
export const VillagePage = lazy(() =>
  import('./village/VillagePage').then((m) => ({ default: m.VillagePage })),
);
export const LoginPage = lazy(() =>
  import('./login/LoginPage').then((m) => ({ default: m.LoginPage })),
);
export const ContributePage = lazy(() =>
  import('./contribute/ContributePage').then((m) => ({ default: m.ContributePage })),
);
export const SubmittedClaimPage = lazy(() =>
  import('./contribute/SubmittedClaimPage').then((m) => ({ default: m.SubmittedClaimPage })),
);
export const EditorPage = lazy(() =>
  import('./editor/EditorPage').then((m) => ({ default: m.EditorPage })),
);
