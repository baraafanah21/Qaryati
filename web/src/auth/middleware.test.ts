import createClient from 'openapi-fetch';
import { describe, expect, it, vi } from 'vitest';
import type { paths } from '../api/schema';
import { createAuthMiddleware, createRefresher, type RefreshCall } from './middleware';
import { Session, type KeyValueStorage } from './session';

const BASE = 'http://api.test';

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const unauthenticated = () =>
  json(401, {
    type: 'x',
    title: 'Unauthenticated',
    status: 401,
    code: 'UNAUTHENTICATED',
    detail: 'x',
    instance: '/',
    traceId: 't',
    timestamp: '2026-11-30T00:00:00.000Z',
  });

/** A fake API: accepts only `Bearer <valid>`; records every Authorization it saw. */
function fakeApi(valid: () => string) {
  const seen: (string | null)[] = [];
  const handler = vi.fn((request: Request) => {
    const auth = request.headers.get('Authorization');
    seen.push(auth);
    return Promise.resolve(
      auth === `Bearer ${valid()}`
        ? json(200, { id: 'u1', email: 'a@b.c', role: 'EDITOR', status: 'ACTIVE' })
        : unauthenticated(),
    );
  });
  return { handler, seen };
}

function setup(options: { refresh: RefreshCall; access?: string; refreshToken?: string | null }) {
  const storage = memoryStorage();
  const s = new Session(() => storage);
  if (options.refreshToken !== null) {
    s.setTokens({
      accessToken: options.access ?? 'old',
      refreshToken: options.refreshToken ?? 'r1',
    });
  }
  const refresh = vi.fn(options.refresh);
  const refreshOnce = createRefresher(s, refresh);
  let current = 'new';
  const api = fakeApi(() => current);
  const client = createClient<paths>({ baseUrl: BASE, fetch: api.handler });
  client.use(createAuthMiddleware({ session: s, refreshOnce, fetch: api.handler }));
  return {
    session: s,
    refresh,
    api,
    client,
    setValid: (t: string) => (current = t),
  };
}

describe('auth middleware', () => {
  it('sends the access token as a Bearer header', async () => {
    const { client, api, setValid } = setup({ refresh: () => Promise.resolve(null), access: 'a1' });
    setValid('a1');
    const { data } = await client.GET('/api/v1/auth/me');
    expect(data?.role).toBe('EDITOR');
    expect(api.seen).toEqual(['Bearer a1']);
  });

  it('on a 401 refreshes once, stores the rotated tokens and retries with the new token', async () => {
    const { client, api, session, refresh } = setup({
      refresh: () => Promise.resolve({ accessToken: 'new', refreshToken: 'r2' }),
    });
    const { data } = await client.GET('/api/v1/auth/me');
    expect(data?.id).toBe('u1');
    expect(refresh).toHaveBeenCalledWith('r1');
    expect(api.seen).toEqual(['Bearer old', 'Bearer new']);
    expect(session.getAccessToken()).toBe('new');
    expect(session.getRefreshToken()).toBe('r2');
  });

  it('shares one refresh between requests that fail at the same time', async () => {
    let resolve!: (t: { accessToken: string; refreshToken: string }) => void;
    const { client, refresh } = setup({
      refresh: () => new Promise((r) => (resolve = r)),
    });
    const calls = Promise.all([
      client.GET('/api/v1/auth/me'),
      client.GET('/api/v1/auth/me'),
      client.GET('/api/v1/auth/me'),
    ]);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    resolve({ accessToken: 'new', refreshToken: 'r2' });
    const results = await calls;
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.response.status === 200)).toBe(true);
  });

  it('logs out when the refresh fails, and returns the original 401', async () => {
    const { client, session } = setup({ refresh: () => Promise.resolve(null) });
    const listener = vi.fn();
    session.subscribe(listener);
    const { response } = await client.GET('/api/v1/auth/me');
    expect(response.status).toBe(401);
    expect(session.getAccessToken()).toBeNull();
    expect(session.getRefreshToken()).toBeNull();
    expect(listener).toHaveBeenCalled();
  });

  it('does not refresh without a refresh token', async () => {
    const { client, refresh } = setup({ refresh: () => Promise.resolve(null), refreshToken: null });
    const { response } = await client.GET('/api/v1/auth/me');
    expect(response.status).toBe(401);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('never refreshes on a failed login (401 there means wrong credentials)', async () => {
    const { client, refresh } = setup({ refresh: () => Promise.resolve(null) });
    const { response } = await client.POST('/api/v1/auth/login', {
      body: { email: 'a@b.c', password: 'wrong' },
    });
    expect(response.status).toBe(401);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('retries a request with a body using an unsent copy', async () => {
    const bodies: string[] = [];
    const storage = memoryStorage();
    const s = new Session(() => storage);
    s.setTokens({ accessToken: 'old', refreshToken: 'r1' });
    const handler = vi.fn(async (request: Request) => {
      bodies.push(await request.text());
      return request.headers.get('Authorization') === 'Bearer new'
        ? json(201, { ok: true })
        : unauthenticated();
    });
    const client = createClient<paths>({ baseUrl: BASE, fetch: handler });
    client.use(
      createAuthMiddleware({
        session: s,
        refreshOnce: createRefresher(s, () =>
          Promise.resolve({ accessToken: 'new', refreshToken: 'r2' }),
        ),
        fetch: handler,
      }),
    );
    const { response } = await client.POST('/api/v1/claims/{id}/verify', {
      params: { path: { id: 'c1' }, header: { 'If-Match': '"1"' } },
      body: { note: 'ok' },
    });
    expect(response.status).toBe(201);
    expect(bodies).toEqual(['{"note":"ok"}', '{"note":"ok"}']);
  });
});

describe('Session', () => {
  it('keeps the access token in memory and the refresh token in storage', () => {
    const storage = memoryStorage();
    const session = new Session(() => storage);
    session.setTokens({ accessToken: 'a', refreshToken: 'r' });
    expect(storage.getItem('qaryati.refreshToken')).toBe('r');
    expect(JSON.stringify(storage)).not.toContain('"a"');
    const reloaded = new Session(() => storage);
    expect(reloaded.getAccessToken()).toBeNull();
    expect(reloaded.getRefreshToken()).toBe('r');
    expect(reloaded.hasSession()).toBe(true);
  });

  it('survives storage that throws (blocked or private mode)', () => {
    const throwing: KeyValueStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    const session = new Session(() => throwing);
    expect(() => session.setTokens({ accessToken: 'a', refreshToken: 'r' })).not.toThrow();
    expect(session.getAccessToken()).toBe('a');
    expect(session.getRefreshToken()).toBeNull();
    expect(() => session.clear()).not.toThrow();
  });
});
