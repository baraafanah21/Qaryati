# Engineering decisions: caching, logging, configuration, testing

Four internal decisions the brief asks about, one section each, with a link to where the detail lives. The larger decisions have their own ADRs ([index](adr/README.md)).

## Caching

**Cache only what measurements or the data's nature justify, and keep the database the source of truth.**

| What                 | Where                        | Lifetime                                 | Why                                                                                                                                                                                   |
| -------------------- | ---------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Administrative units | in-process, per API instance | `ADMIN_UNITS_CACHE_TTL_SECONDS` (1 hour) | Reference data that almost never changes, read by every search and profile                                                                                                            |
| Products             | in-process, per API instance | `PRODUCTS_CACHE_TTL_SECONDS` (1 hour)    | Reference data changed only by migration                                                                                                                                              |
| Geocoding results    | Redis, cache-aside           | 30 days (results), 24 hours (empty)      | Places do not move, and each provider call costs a second of Nominatim's rate limit ([external-api.md](external-api.md))                                                              |
| Rate-limit counters  | Redis                        | the limit's window                       | Shared by every API instance; not a cache of data                                                                                                                                     |
| Village profile      | **not cached**               |                                          | Measured: its 17 statements take about 0.5 ms of database time; a cache would add eviction for no gain ([performance.md](performance.md#45-redis-cache-of-the-profile-not-justified)) |

Village facts are never cached: they change with every review, and a stale published fact is worse than a few milliseconds. A Redis failure never fails a request: the geocoding cache falls through to the provider, and the rate limits fail open.

## Logging

**Structured JSON logs (pino), one request id through everything, nothing sensitive.**

- One JSON line per log call and one access line per request (method, route, status, duration, `requestId`, `userId`). Pretty-printed only with `NODE_ENV=development`.
- The request id comes from a safe incoming `X-Request-Id` or a new UUIDv7. It is returned in the `X-Request-Id` header, is the `traceId` of every error response, and is stored in each audit entry, so one id links the client's error, the logs and the audit trail.
- Passwords, tokens, secrets, `authorization` and `cookie` headers are redacted at any depth; request bodies are not logged outside development; a test checks it ([security.md](security.md#logging-of-sensitive-data)).
- Expected errors (4xx) are not logged as errors; the access line shows the status. Unexpected ones are logged once, with the stack, by the exception filter.
- Database errors log safe metadata (SQLSTATE, constraint, table) without SQL text or parameters.
- Detail: [kernel.md](kernel.md#logging).

## Configuration

**Environment variables only, validated at startup, read in one place.**

- Every variable is in a zod schema under `src/config` (one per process: API, migrations, seeds, OpenAPI generation). An invalid or missing value stops the process at startup with the variable's name, not at the first request.
- Only `src/config` reads `process.env` (a project rule checked in review), so the rest of the code receives typed values.
- The API and the migration runner have separate schemas, so the API cannot read the owner database URL even by mistake.
- Secrets are files (JWT keys mounted under `/run/secrets/`), not environment variables. `.env` is git-ignored; `.env.example` lists every variable with development values.
- A few safety values are fixed in code and tested rather than configurable: the 1 MB body limit, the lockout rule (10 failures, 15 minutes), the 5 s statement timeout.
- Detail: [configuration.md](configuration.md), [deployment.md](deployment.md).

## Testing strategy

**Test business rules fast without a framework, and test everything that touches PostgreSQL or Redis against the real thing.**

| Level       | Where                         | What it uses                                                                                                     | Count (v1.0.0) |
| ----------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------- |
| Unit        | next to the code, `*.spec.ts` | Plain objects; domain rules, pure functions, decorators with fakes (`FixedClock`, `SequentialIdGenerator`)       | 1046           |
| Integration | `test/**/*.int-spec.ts`       | Real PostGIS and Redis in Docker (Testcontainers), migrated with the real migrations, connected as `qaryati_app` | 229            |
| End to end  | `test/**/*.e2e-spec.ts`       | The whole Nest app over HTTP with Supertest, configured exactly like `main.ts`                                   | 297            |
| Load        | `perf/*.js` (k6)              | The Compose stack with seeded data ([performance.md](performance.md))                                            | 3 scenarios    |

- **The database is never mocked.** Constraints, partial unique indexes, transactions, `FOR UPDATE` and statement counts are only meaningful against PostgreSQL.
- **Time and ids are injected** (`Clock`, `IdGenerator`), so lockout, token expiry and ordering are tested without waiting.
- **External calls are stubbed at the network** (nock with `disableNetConnect()`), so CI needs no internet.
- **Every bug fix comes with a test that fails before the fix**; for important rules a test was made to fail on purpose by breaking the code, then restored.
- **CI** runs format, lint, typecheck, dependency rules, migration and OpenAPI drift checks, the three suites and a secret scan on every pull request ([ci.md](ci.md)).
- Detail: [development.md](development.md#tests), [database.md](database.md#testing-against-the-database).
