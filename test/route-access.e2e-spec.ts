import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/platform/http/configure-app';
import { buildOpenApiDocument } from '../src/platform/http/openapi';

/**
 * The only public routes that are not a GET: signing in and out cannot need a
 * token. Anything else marked @Public() on a write is a security bug.
 */
const PUBLIC_WRITES = new Set([
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/logout',
]);

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const SOME_ID = '00000000-0000-7000-8000-00000000aaaa';

interface Route {
  method: (typeof METHODS)[number];
  path: string;
  /** Anonymous callers are allowed (`security` is `[]` or starts with `{}`). */
  isPublic: boolean;
}

/**
 * Walks every operation of the app's own OpenAPI document (built from the
 * running Nest app, so it lists every routed controller method) and calls it
 * without a token (#52). Path parameters get a well-formed id: the guard runs
 * before validation, so a protected route must answer 401 whatever the input.
 */
describe('route access for anonymous callers (e2e)', () => {
  let app: INestApplication<App>;
  let routes: Route[];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const document = buildOpenApiDocument(app);
    routes = Object.entries(document.paths).flatMap(([path, item]) =>
      METHODS.filter((method) => item[method]).map((method) => {
        const security = item[method]?.security ?? [];
        const isPublic =
          security.length === 0 || Object.keys(security[0] ?? { bearer: [] }).length === 0;
        return { method, path, isPublic };
      }),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const label = (r: Route) => `${r.method.toUpperCase()} ${r.path}`;
  const call = (r: Route) =>
    request(app.getHttpServer())[r.method](r.path.replace(/\{[^}]+\}/g, SOME_ID));

  it('finds the routes of every module', () => {
    expect(routes.length).toBeGreaterThan(70);
  });

  it('answers 401 to every protected route', async () => {
    const wrong: string[] = [];
    for (const route of routes.filter((r) => !r.isPublic)) {
      const res = await call(route);
      if (res.status !== 401) wrong.push(`${label(route)} -> ${res.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it('makes only GETs public, apart from the sign-in routes', () => {
    const publicWrites = routes
      .filter((r) => r.isPublic && r.method !== 'get')
      .map(label)
      .sort();
    expect(publicWrites).toEqual([...PUBLIC_WRITES].sort());
  });

  it('lets anonymous callers reach every public GET', async () => {
    const wrong: string[] = [];
    for (const route of routes.filter((r) => r.isPublic && r.method === 'get')) {
      const res = await call(route);
      if (res.status === 401 || res.status === 403) wrong.push(`${label(route)} -> ${res.status}`);
    }
    expect(wrong).toEqual([]);
  });
});
