# Qaryati web client (v1.1.0)

The web client of Qaryati: search villages on a map, read a village's sourced profile, sign in, contribute a fact with its source, and review claims as an editor. The interface is in Arabic and right to left. It talks to the API over HTTP only, through a typed client generated from [`docs/api/openapi.json`](../docs/api/openapi.json), and never imports from `src/` ([ADR-001](../docs/adr/0001-modular-monolith-hexagonal-modules.md)). Business rules stay in the API: the client shows what the API returns and maps its error codes.

| Search (`/`)                                                  | Village profile (`/villages/:slug`)                             |
| ------------------------------------------------------------- | --------------------------------------------------------------- |
| ![Search, desktop](docs/screenshots/search-desktop-light.png) | ![Village, desktop](docs/screenshots/village-desktop-light.png) |

| Contribute (`/villages/:slug/contribute`)                             | Editor queue (`/editor`)                                      |
| --------------------------------------------------------------------- | ------------------------------------------------------------- |
| ![Contribute, desktop](docs/screenshots/contribute-desktop-light.png) | ![Editor, desktop](docs/screenshots/editor-desktop-light.png) |

| Login (`/login`)                                            | Village, dark theme                                         | Mobile (390 px): search, village, contribute, editor                                                                                                                                                                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Login, desktop](docs/screenshots/login-desktop-light.png) | ![Village, dark](docs/screenshots/village-desktop-dark.png) | ![Search, mobile](docs/screenshots/search-mobile-light.png) ![Village, mobile](docs/screenshots/village-mobile-light.png) ![Contribute, mobile](docs/screenshots/contribute-mobile-light.png) ![Editor, mobile](docs/screenshots/editor-mobile-light.png) |

Screenshots are taken with Playwright at 1440 px and 390 px against the dev seed (`npm run screenshots`). The editor dark view is [editor-desktop-dark.png](docs/screenshots/editor-desktop-dark.png).

### With the sourced villages (`npm run db:seed:regions`)

The same screens with the real PCBS and OpenStreetMap data of the regional seed ([src/seed/README.md](../src/seed/README.md#npm-run-dbseedregions-sourced-villages)): 1440 px at device scale factor 2, full page, in [`docs/screens/`](docs/screens/). Regenerate them with `npx playwright test --project=regions-screens` after `npm run db:seed` and `npm run db:seed:regions`.

| Search filtered to Qalqilya (`/?governorate=qalqilya`)                        | Search filtered to Nablus (`/?governorate=nablus`)                        |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Search, Qalqilya governorate](docs/screens/search-governorate-qalqilya.png) | ![Search, Nablus governorate](docs/screens/search-governorate-nablus.png) |

| Tammun (`/villages/tammun`)                        | Jaba', Jenin governorate (`/villages/jaba`)     |
| -------------------------------------------------- | ----------------------------------------------- |
| ![Village Tammun](docs/screens/village-tammun.png) | ![Village Jaba'](docs/screens/village-jaba.png) |

The map of a search shows the pins of the current page of results only (10 villages), so a governorate's pins are spread over its result pages.

## Run it

Prerequisites: the backend's (Docker with Compose v2, Node.js 24). At the repository root, start the API and load the sample data ([root README](../README.md#getting-started)):

```bash
docker compose up -d --wait && npm run db:seed
```

`.env` must contain `CORS_ORIGINS=http://localhost:5173` (it is in `.env.example`); without it the browser may not read the API's answers. After changing it, run `docker compose up -d --wait` again so the API picks it up.

Then:

```bash
cd web && npm ci && npm run dev
```

Open http://localhost:5173. Sign in with a seed account (password `qaryati-seed-password`): `seed-author@qaryati.test` (contributor) or `seed-editor@qaryati.test` (editor). Development only.

## Configuration

| Variable       | Default                 | Meaning                                                                                                                            |
| -------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL` | `http://localhost:3000` | Base URL of the API, without `/api/v1`. Read at build time (Vite); put it in `web/.env.local` or the shell, never commit a `.env`. |

The dev server always runs on port 5173 (`strictPort`), the origin the API's `CORS_ORIGINS` allows.

## Scripts

| Script                              | What it does                                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                       | Vite dev server on http://localhost:5173                                                                                        |
| `npm run build` / `npm run preview` | Production build into `dist/`, and a local server for it                                                                        |
| `npm run api:generate`              | Regenerates `src/api/schema.d.ts` from `../docs/api/openapi.json` (openapi-typescript), formatted with Prettier                 |
| `npm run api:check`                 | Fails when `src/api/schema.d.ts` is stale: the twin of the backend's `openapi:check`. Run `api:generate` after every API change |
| `npm run lint` / `lint:fix`         | ESLint: the backend's rules (type-checked typescript-eslint) plus React hooks and fast-refresh rules                            |
| `npm run format` / `format:check`   | Prettier with the repository's `.prettierrc.json`                                                                               |
| `npm run typecheck`                 | `tsc --noEmit`, strict with `noUncheckedIndexedAccess`                                                                          |
| `npm test` / `npm run test:watch`   | Vitest + Testing Library: the auth middleware, error mapping, URL state and form helpers, the login form and the review panel   |
| `npm run e2e`                       | Playwright smoke test against the real API (see below)                                                                          |
| `npm run screenshots`               | Regenerates `docs/screenshots/` with Playwright (light at 1440 px and 390 px, two dark views)                                   |

CI runs the job `web` ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)): `npm ci`, `api:check`, `lint`, `format:check`, `typecheck`, `npm test`, `build`. The Playwright tests need the Compose stack and run locally only.

## End-to-end test

```bash
# root: the stack and the dev seed
docker compose up -d --wait && npm run db:seed
# web: once per machine, then the test
cd web && npx playwright install chromium
npm run e2e
```

`e2e/smoke.spec.ts` searches for «بتير», opens the village, follows «ساهم بمعلومة» to the login page, signs in as the seed author, comes back to the form, submits a population record with a source and opens the pending claim. A second test submits a claim as the seed editor and checks that verifying it shows the four-eyes message (`SELF_VERIFICATION_FORBIDDEN`). Each run adds claims with random values to the local database.

## How it is built

```
src/
  api/        schema.d.ts (generated), client.ts (openapi-fetch + unwrap), errors.ts (code -> Arabic), labels.ts (enum -> Arabic)
  auth/       session.ts (where tokens live), middleware.ts (Bearer, refresh, retry), AuthProvider, route guards
  components/ layout, header, logo, theme toggle, account menu, PinMap (Leaflet), feedback (errors, chips, source lines)
  pages/      search, village, login, contribute, editor, 404 (each with its own CSS)
  lib/        formatting (Arabic-Indic digits), claim values, theme, debounce
  styles/     tokens.css (the palette), base.css, layout.css, map.css
```

- **Stack:** Vite, React 19, TypeScript (strict), React Router, TanStack Query for server state, openapi-fetch with types from openapi-typescript, Leaflet and react-leaflet with OpenStreetMap tiles. Versions are pinned exactly, each at least two weeks old when added. Reasons and alternatives: [docs/tech-stack.md](../docs/tech-stack.md#web-client).
- **Visual identity:** colours only through the tokens in [`src/styles/tokens.css`](src/styles/tokens.css) (light and dark; system, light or dark chosen in the header and kept in `localStorage`). The font is Readex Pro. Two tokens are added to the palette so text stays at 4.5:1 in both themes: `--on-accent` (dark text on the red button in the dark theme) and `--danger-ink` (lighter red for text on `--danger-soft` in the dark theme). Green text uses `--green-ink`; `--green` is for fills. The logo is an inline SVG traced from the project's logo artwork, coloured with `currentColor`.
- **Review states** are a chip with colour and label together: verified green, unverified and disputed amber, rejected red.
- **Accessibility:** visible focus ring, a label on every input, field errors linked with `aria-describedby`, keyboard-operable tabs (arrow keys), a skip link, `prefers-reduced-motion`, no horizontal scroll at 390 px. Map pins are not keyboard targets; every pin's village is also a link in the list next to the map.
- **Maps:** tiles from `tile.openstreetmap.org` with the attribution «© OpenStreetMap contributors», loaded only for the visible area, no prefetching ([OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/)). In the dark theme the same tiles are inverted with a CSS filter instead of loading a second tile set.
- **Population chart:** a hand-written SVG line chart (time runs right to left), with the same numbers in a table under it.

## Auth

- `POST /auth/login` returns an access token (15 minutes) and a refresh token. The **access token is kept in memory only**; the **refresh token is kept in `sessionStorage`** (read and written inside `try/catch`, so blocked storage only shortens the session). A reload loses the access token and the refresh token gets a new one.
- One fetch middleware ([`src/auth/middleware.ts`](src/auth/middleware.ts)) adds `Authorization: Bearer`. On a 401 it calls `POST /auth/refresh` once (one refresh in flight, shared by every request that failed meanwhile), stores the rotated pair, and retries the request with an unsent copy of it. If the refresh fails, the session ends (logout) and the caller gets the 401. Login, register, refresh and logout themselves are never retried.
- Logout calls `POST /auth/logout` with the refresh token, then clears both tokens and the cached private data.
- The role comes from `GET /auth/me`. Editor screens are shown to `EDITOR` and `ADMIN` only; the API checks the role on every request anyway.

**Trade-off.** `sessionStorage` can be read by any script on the page, so an XSS bug could steal the refresh token; it stays per tab and is gone when the tab closes, and the access token never touches storage. An `httpOnly`, `Secure`, `SameSite` cookie would keep the refresh token away from scripts, but the API would have to set that cookie on login and refresh, read it on refresh and logout, and handle CSRF for those routes: a backend change outside the web client's scope (v1.1.0 does not change the API). Moving to a cookie later changes only `session.ts` and the refresh call.

## Errors

Every API error is `application/problem+json` with a `code` ([docs/errors.md](../docs/errors.md)). [`src/api/errors.ts`](src/api/errors.ts) holds the one mapping from `code` to an Arabic message, and the screens show it inline, next to the form or action that failed (`role="alert"`). `VALIDATION_FAILED` puts each field error next to its input. A locked account answers exactly like a wrong password (`INVALID_CREDENTIALS`, by design), so that message also says when the lock applies. `RATE_LIMITED` shows the seconds from `Retry-After`; unexpected errors quote the `traceId`. Review actions send `If-Match` with the `ETag` of the last read of the claim; after a `VERSION_CONFLICT` the panel reads the claim again.

## What the API decides about the screens

The client uses the API as it is (v1.1.0 changes no endpoint). Some screens follow from that:

- **Search** shows name, English name and settlement status per result: `GET /villages` returns no governorate or profile line per village. It does return coordinates, so the map shows the current page's villages without extra requests.
- **Completeness** (`GET /villages/{id}/completeness`) is `EDITOR`+ only, so the progress bar on the profile is shown to editors.
- **The contributor's pending claim:** `GET /claims/{id}` is `EDITOR`+ only, so after submitting, the claim page shows what the contributor sent (kept in the browser's history state); editors also see its live review state.
- **The editor queue** returns claims without their values. Each value comes from the village's fact list of that claim type with `?includeUnverified=true`: one request per village and type, shared by the rows that need it. Village names come from one `GET /villages?ids=` per page; sources from `GET /sources/{id}`, cached. A claim's history is the part of the village's change log (`/history-log`, last 100 entries) about that claim. The author shows as «أنت» or a short id: there is no endpoint that resolves another user's name for an editor.
- **Published value for the same question** on the contribute form: matched on the profile's published claims (same year and count type for population, same language and name type for names, same product).
