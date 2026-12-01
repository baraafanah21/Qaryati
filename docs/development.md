# Development

How to set up the project, what every script does, and how to run each kind of test.

## Prerequisites

| Tool    | Version                | Why                                                                                           |
| ------- | ---------------------- | --------------------------------------------------------------------------------------------- |
| Node.js | 24 LTS (see `.nvmrc`)  | The runtime of the API, the tooling and the tests. `package.json` `engines` allows only 24.x. |
| npm     | comes with Node 24     | Installs exact versions from `package-lock.json`.                                             |
| Git     | any recent             | Husky hooks run on commit.                                                                    |
| Docker  | any recent, Compose v2 | Runs the database, Redis and the API (`docker compose`), and the Testcontainers tests.        |

With [nvm](https://github.com/nvm-sh/nvm):

```bash
nvm install    # reads .nvmrc
nvm use
```

## Setup

```bash
git clone git@github.com:baraafanah21/Qaryati.git
cd Qaryati
nvm use
npm ci                  # exact versions from package-lock.json; also installs the Git hooks (prepare → husky)
cp .env.example .env    # local configuration, see configuration.md
npm run keys:dev        # writes secrets/jwt-private.pem (600) and secrets/jwt-public.pem
# Linux, if the script asks: grant the container's node user (uid 1000) read access.
sudo chown 1000 secrets/jwt-private.pem
docker compose up -d --build --wait
curl localhost:3000/api/v1/health/live   # {"status":"ok"}
```

That runs everything in containers. To work on the API with hot reload, stop the API container and run it on the host against the same database:

```bash
docker compose stop api
npm run start:dev       # reads .env, connects to the Compose database as qaryati_app
```

`npm ci` runs the `prepare` script, which points Git at `.husky/` for hooks. If the hooks do not run on commit, run `npx husky` once.

## JWT keys

Before the first API startup, generate a local RSA pair with `npm run keys:dev` ([`scripts/generate-dev-jwt-keys.mjs`](../scripts/generate-dev-jwt-keys.mjs)). It uses Node's `crypto`, so no OpenSSL is needed, and writes a 2048-bit PKCS#8 private and SPKI public PEM file. It refuses to overwrite an existing pair; `npm run keys:dev -- --force` replaces it (tokens signed with the old key stop working). `secrets/`, `*.pem` and `*.key` are ignored; never commit them or tokens. Keep the files outside the image and grant read access only to the user that runs the API. For host development, that is your own user; adapt Linux ownership when switching between host and container execution. On Windows, use directory/file ACLs rather than `chown` and `chmod`.

The key paths and expected issuer are documented in [configuration.md](configuration.md#jwt-secret-files). An absent or invalid pair prevents startup. `GET /api/v1/health/live` and `/health/ready` remain explicitly public. #10 provides the authentication boundary; #14 adds public registration and login. See the IAM README for request/response contracts.

## Running with Docker

`docker compose up -d --build --wait` starts four services and returns once they are healthy:

| Service   | Image                                 | What it does                                                                                                              | Host port (`.env`)       |
| --------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `db`      | `postgis/postgis:16-3.5`              | PostgreSQL 16 with PostGIS. On first start it creates the owner role and runs the init script that creates `qaryati_app`. | `DB_HOST_PORT` (5432)    |
| `redis`   | `redis:7.4-alpine`                    | Rate-limit counters (#25); later queues. The API keeps serving without it (limits fail open, `/health/ready` is 503).     | `REDIS_HOST_PORT` (6379) |
| `migrate` | `qaryati-api:local` (this repository) | One-shot: applies pending migrations as the owner role, then exits with code 0.                                           | none                     |
| `api`     | `qaryati-api:local`                   | The API, connected as `qaryati_app`. Starts after `migrate` succeeded and Redis is healthy. Metrics on 9464, unpublished. | `API_HOST_PORT` (3000)   |

Ports are bound to `127.0.0.1` only. If a port is taken, for example by a local PostgreSQL on 5432, change it in `.env` and update the matching URL ([configuration.md](configuration.md#docker-compose)).

```bash
docker compose ps -a                     # db, redis, api healthy; migrate "Exited (0)"
docker compose logs api | grep Database  # Connected to PostgreSQL as qaryati_app
docker compose up -d --build --wait      # after pulling: rebuilds the image and applies new migrations
docker compose down                      # stop; data stays in the db-data volume
docker compose down -v                   # stop and delete the database (needed after changing POSTGRES_* or APP_DB_PASSWORD)
docker compose exec db psql -U qaryati_owner -d qaryati   # SQL shell as the owner
curl localhost:3000/api/v1/health/ready  # {"status":"ok","checks":{"database":"up","redis":"up"}}
docker compose exec api node -e "fetch('http://127.0.0.1:9464/metrics').then(r=>r.text()).then(console.log)"  # metrics (internal port)
```

The `Dockerfile` builds in two stages. The first compiles TypeScript with dev dependencies. The second contains only production dependencies, `dist/` and `migrations/`, and runs as the unprivileged `node` user. Secrets (the JWT keys) are never in the image: Compose mounts them as files under `/run/secrets/` and the API reads them through `JWT_*_KEY_FILE` (#43 checked all of this; nothing needed changing). `.dockerignore` lets in only the files the build needs, so `.env` and Git history never reach the image.

## npm scripts

| Script               | What it does                                                                                                                                                                                          | When to use it                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `start:dev`          | Starts the API with `nest start --watch`; restarts on file changes                                                                                                                                    | Daily development                                    |
| `start:debug`        | Same, with the Node inspector open                                                                                                                                                                    | Debugging in the editor                              |
| `start`              | Compiles and starts once                                                                                                                                                                              | Quick manual check                                   |
| `build`              | Compiles `src/` to `dist/` with `tsconfig.build.json` (tests excluded)                                                                                                                                | Before `start:prod`; in Docker                       |
| `start:prod`         | Runs `dist/main.js` with source maps enabled                                                                                                                                                          | Production-like run after `build`                    |
| `typecheck`          | `tsc --noEmit` over `src/`, `test/` and root config files                                                                                                                                             | Before pushing; in CI                                |
| `lint`               | ESLint with type-aware rules over the repository                                                                                                                                                      | Before pushing; in CI                                |
| `lint:fix`           | ESLint with automatic fixes                                                                                                                                                                           | After a lint failure                                 |
| `format`             | Prettier writes every supported file                                                                                                                                                                  | After a format failure                               |
| `format:check`       | Prettier checks every supported file, changes nothing                                                                                                                                                 | Before pushing; in CI                                |
| `depcruise`          | dependency-cruiser checks module and layer boundaries in `src/` and `test/reference-module` ([architecture.md](architecture.md#enforcement))                                                          | Before pushing; in CI                                |
| `test:unit`          | Jest project `unit`: `src/**/*.spec.ts` and `test/reference-module/**/*.spec.ts`                                                                                                                      | Constantly; in CI                                    |
| `test:int`           | Jest project `integration`: `test/**/*.int-spec.ts`, real PostGIS via Testcontainers                                                                                                                  | Before pushing; in CI                                |
| `test:e2e`           | Jest project `e2e`: `test/**/*.e2e-spec.ts`, the app over HTTP                                                                                                                                        | Before pushing; in CI                                |
| `test:cov`           | Unit tests with a coverage report in `coverage/`                                                                                                                                                      | To find untested code                                |
| `keys:dev`           | Writes the local JWT key pair to `secrets/` with Node's `crypto`; `-- --force` replaces an existing pair ([JWT keys](#jwt-keys))                                                                      | Once, after cloning                                  |
| `db:generate`        | drizzle-kit writes a SQL migration from the modules' `schema.ts` files ([database.md](database.md#migrations))                                                                                        | After changing a `schema.ts`                         |
| `db:generate:custom` | drizzle-kit writes an empty, numbered migration for hand-written SQL: `npm run db:generate:custom -- --name=<table>_cross_module_fks` ([database.md](database.md#writing-a-cross-module-foreign-key)) | A foreign key to another module's table              |
| `db:migrate`         | Applies pending migrations as the owner role (`DATABASE_OWNER_URL`)                                                                                                                                   | After pulling or generating                          |
| `db:check`           | Checks the migration history for conflicts                                                                                                                                                            | After a rebase; in CI                                |
| `db:drift`           | Fails if a `schema.ts` change has no migration ([ci.md](ci.md#quality))                                                                                                                               | Before pushing; in CI                                |
| `db:studio`          | Drizzle Studio, a browser UI for the local database                                                                                                                                                   | Looking at data                                      |
| `db:seed`            | 15 sample villages (illustrative values) through the running API, verified and published; idempotent; refuses production ([seeds](../src/seed/README.md))                                             | After `docker compose up` on an empty database       |
| `db:seed:regions`    | Real villages of Qalqilya and Nablus, Tammun, Jaba': PCBS census and OSM, through the API; idempotent ([seeds](../src/seed/README.md#npm-run-dbseedregions-sourced-villages))                         | After `db:seed`; `GEO_PROVIDER=nominatim`            |
| `db:seed:perf`       | 800 deterministic synthetic villages by bulk SQL for the load tests; idempotent; refuses production ([seeds](../src/seed/README.md))                                                                  | Before a k6 run                                      |
| `perf:up`            | The stack with `docker-compose.perf.yml` (rate limiting off, `pg_stat_statements`, slow-query log) ([performance.md](performance.md))                                                                 | Before a k6 run                                      |
| `perf:read`          | k6 read-heavy scenario in Docker; summary and top statements to `docs/performance/raw/`                                                                                                               | Measuring                                            |
| `perf:write`         | k6 write-heavy scenario in Docker; 412 counted separately                                                                                                                                             | Measuring                                            |
| `perf:ratelimit`     | k6 check that 429 + `Retry-After` appear, on the normal stack                                                                                                                                         | After changing rate limits                           |
| `perf:statements`    | The 10 API statements with the most total time (`pg_stat_statements`)                                                                                                                                 | During or after a run                                |
| `perf:inspect`       | `k6 inspect` of every script (CI runs it)                                                                                                                                                             | After editing `perf/`                                |
| `openapi:generate`   | Writes `docs/api/openapi.json` from the code; needs no database or Redis ([kernel.md](kernel.md#documenting-an-endpoint-swagger))                                                                     | After changing an endpoint, DTO or Swagger decorator |
| `openapi:check`      | Regenerates `docs/api/openapi.json` and fails if it differs from the committed file ([ci.md](ci.md#quality))                                                                                          | Before pushing; in CI                                |
| `prepare`            | Installs the Husky Git hooks; npm runs it automatically after install                                                                                                                                 | Never by hand                                        |

Before every push, run the same checks as CI:

```bash
npm run format:check && npm run lint && npm run typecheck && npm run depcruise && npm run db:check && npm run db:drift && npm run openapi:check && npm run test:unit && npm run test:int && npm run test:e2e
```

Swagger UI runs at <http://localhost:3000/api/docs> during `npm run start:dev`. The Docker image runs with `NODE_ENV=production`, so Swagger is off there.

## Tests

| Type        | Location and name                         | What it may use                                                                                                                             | Speed        |
| ----------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Unit        | Next to the code: `src/**/<name>.spec.ts` | Plain objects only. No Nest testing module, no database, no network.                                                                        | Milliseconds |
| Integration | `test/**/<name>.int-spec.ts`              | Real PostGIS in Docker via Testcontainers, one container per file. Never mocks the database.                                                | Seconds      |
| End-to-end  | `test/**/<name>.e2e-spec.ts`              | The full Nest app, configured with `configureApp()` exactly like `main.ts`, called over HTTP with Supertest. One PostGIS container per run. | Seconds      |

Notes:

- Integration and e2e tests need Docker running. How the test database is built and shared: [database.md](database.md#testing-against-the-database).
- Tests run under `node --experimental-vm-modules`. NestJS 12 is published as ES modules, while this project compiles to CommonJS; the flag lets Jest load those packages. This is what the official Nest 12 project template does. The flag prints an `ExperimentalWarning` line, which is expected.
- [`test/reference-module`](../test/reference-module) is a complete example module with all three kinds of tests next to its code; copy it when you start a feature ([kernel.md](kernel.md#build-a-new-endpoint-in-10-steps)).
- Coverage counts real code only. Nest module classes (`*.module.ts`), `index.ts` files and `main.ts` are wiring and are excluded.

## Git hooks

| Hook         | Runs          | Effect                                                                                                                                                                    |
| ------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pre-commit` | `lint-staged` | Staged `.ts/.js/.cjs/.mjs` files: `eslint --fix` then `prettier --write`. Staged `.json/.md/.yml`: `prettier --write`. The commit stops if ESLint still reports an error. |
| `commit-msg` | `commitlint`  | The message must be a Conventional Commit with an allowed scope (see [workflow.md](workflow.md#commits)).                                                                 |

The hooks give fast feedback; CI repeats every check ([ci.md](ci.md)), so skipping a hook only delays the failure.

## Project layout

```
src/
  main.ts                 starts the app on PORT
  generate-openapi.ts     writes docs/api/openapi.json (npm run openapi:generate), no database needed
  app.module.ts           composition root: imports every module
  config/                 environment schemas (zod); the only code that reads process.env
  platform/
    http/                 configure-app.ts (prefix /api, URI versioning, shutdown hooks, pino logger, Swagger),
                          problem-details filter, validation pipe, pagination/sort schemas, request ID,
                          ETag/If-Match, Swagger helpers (openapi.ts)
    context/              request context (nestjs-cls): request ID, actor ID
    logging/              pino setup (JSON logs, access log, redaction)
    database/             DatabaseModule (shared pool, forFeature handles per module, @Transactional adapter),
                          versioned writes, migrate.ts (migration runner)
    events/               DomainEventPublisher (after-commit delivery), @OnDomainEvent
    kernel/               runtime implementations of kernel ports (SystemClock, UUIDv7 ids)
    health/               GET /api/v1/health/live and /health/ready (#43)
  shared/kernel/          plain TypeScript kernel: errors and codes, Clock, Id, Page<T>, Versioned,
                          DomainEvent, AuditRecorder port (docs/kernel.md)
  modules/<module>/       9 business modules, see architecture.md
    index.ts              public API
    <module>.module.ts    Nest module
    web/ application/ domain/ infrastructure/
    infrastructure/persistence/schema.ts   the module's tables (all but profile)
    README.md             responsibility, data, API, dependencies
  seed/                   development seeds: db:seed and db:seed:regions (API), db:seed:perf (bulk SQL); not a module
test/                     integration and e2e tests; support/ starts the test database and holds test doubles
  reference-module/       the example module to copy (Widget), test-only
docs/api/openapi.json     the generated API contract (committed; CI checks it)
migrations/               SQL migrations generated by drizzle-kit
docker/postgres/init/     database init script (creates qaryati_app)
Dockerfile                API image, also used by the migrate service
docker-compose.yml        db, redis, migrate, api
docker-compose.perf.yml   perf override: rate limiting off, pg_stat_statements, slow-query log
perf/                     k6 load-test scenarios (docs/performance.md)
scripts/perf/             perf:up, run one k6 scenario, dump top statements
drizzle.config.ts         drizzle-kit configuration
```

## TypeScript settings

`tsconfig.json` uses `strict` plus the flags below. Each one turns a class of runtime bugs into compile errors:

| Flag                               | What it catches                                                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `strict`                           | `null`/`undefined` misuse, implicit `any`, unsafe `this`, uninitialised class fields, unchecked `catch` variables            |
| `noUncheckedIndexedAccess`         | `rows[0]` and `map[key]` are typed as possibly `undefined`, so a missing row is handled, not assumed                         |
| `noImplicitOverride`               | A method that overrides a base method must say `override`, so renaming the base method cannot silently leave a dead override |
| `noImplicitReturns`                | Every path of a function with a return type returns a value                                                                  |
| `noFallthroughCasesInSwitch`       | A `case` cannot fall into the next one by accident                                                                           |
| `forceConsistentCasingInFileNames` | `import './Village'` vs `./village` fails on Linux CI. This flag catches it on case-insensitive laptops too.                 |

`emitDecoratorMetadata` and `experimentalDecorators` are required by NestJS dependency injection.

## Credential native dependency (#14)

`argon2@0.45.1` ships native prebuilds and TypeScript declarations. Node 24 and the existing CommonJS/TypeScript 6 setup are retained. The Docker runtime installation keeps `--ignore-scripts` and runs a real Argon2id hash/verify smoke check during the build. Windows x64 and Ubuntu CI run the same credential adapter tests. If no compatible prebuild exists, a source build needs Python, node-gyp and C/C++ build tools (Visual Studio on Windows, compiler/make on Linux); do not add these tools to the runtime image.
