import createClient from 'openapi-fetch';
import { createAuthMiddleware, createRefresher } from '../auth/middleware';
import { session } from '../auth/session';
import { toApiError } from './errors';
import type { components, paths } from './schema';

/** Base URL of the API (without `/api/v1`, which every path in schema.d.ts carries). */
export const API_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ??
  'http://localhost:3000';

export type Schemas = components['schemas'];

const fetchImpl = (request: Request) => globalThis.fetch(request);

/** A client without the auth middleware, for `POST /auth/refresh` itself. */
const plainClient = createClient<paths>({ baseUrl: API_URL, fetch: fetchImpl });

const refreshOnce = createRefresher(session, async (refreshToken) => {
  const { data } = await plainClient.POST('/api/v1/auth/refresh', { body: { refreshToken } });
  return data ? { accessToken: data.accessToken, refreshToken: data.refreshToken } : null;
});

/** The typed API client every screen uses (generated from docs/api/openapi.json). */
export const api = createClient<paths>({ baseUrl: API_URL, fetch: fetchImpl });
api.use(createAuthMiddleware({ session, refreshOnce, fetch: fetchImpl }));

/** What openapi-fetch resolves to, for any operation. */
interface FetchResult<D> {
  data?: D;
  error?: unknown;
  response: Response;
}

/** Awaits an API call: the body on success, an ApiError (with the Arabic-mappable code) otherwise. */
export async function unwrap<D>(call: Promise<FetchResult<D>>): Promise<D> {
  return (await unwrapWithResponse(call)).data;
}

/** Like {@link unwrap}, and also returns the response (to read `ETag`). */
export async function unwrapWithResponse<D>(
  call: Promise<FetchResult<D>>,
): Promise<{ data: D; response: Response }> {
  const { data, error, response } = await call;
  if (!response.ok || error !== undefined) throw toApiError(error, response);
  return { data: data as D, response };
}
