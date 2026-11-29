import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { OpenAPIObject } from '@nestjs/swagger';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/platform/http/configure-app';
import { buildOpenApiDocument } from '../src/platform/http/openapi';
import { registeredRequestExamples } from '../src/platform/http/request-examples';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/**
 * The OpenAPI request examples are what Apidog (#58) saves per endpoint, so
 * every request body has one and none of them is invalid.
 */
describe('OpenAPI request examples (e2e)', () => {
  let app: INestApplication;
  let document: OpenAPIObject;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    document = buildOpenApiDocument(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives every request body an example', () => {
    const missing: string[] = [];
    for (const [path, item] of Object.entries(document.paths)) {
      for (const method of METHODS) {
        const body = item[method]?.requestBody;
        if (!body || !('content' in body)) continue;
        type Schema = Record<string, unknown>;
        let schema = (body.content['application/json']?.schema ?? {}) as Schema;
        if (typeof schema.$ref === 'string') {
          const name = schema.$ref.split('/').pop() ?? '';
          schema = (document.components?.schemas?.[name] ?? {}) as Schema;
        }
        if (schema.example === undefined && schema.examples === undefined) {
          missing.push(`${method.toUpperCase()} ${path}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('registers only examples that their schema accepts', () => {
    const examples = registeredRequestExamples();
    expect(examples.length).toBeGreaterThan(25);
    const invalid = examples
      .map(({ schema, example }) => ({ example, result: schema.safeParse(example) }))
      .filter(({ result }) => !result.success)
      .map(({ example, result }) => ({ example, issues: result.error?.issues }));
    expect(invalid).toEqual([]);
  });
});
