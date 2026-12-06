# Qaryati

Qaryati is a **backend for structured, sourced knowledge about Palestinian villages**: names and their origins, administrative affiliation, location and geography, population history, history and heritage, landmarks, economy and facilities. Researchers and contributors submit facts, editors review them, and anyone can read what has been verified, together with where it comes from. Since v1.1.0 it has a web client in Arabic ([Web client](#web-client)); the API is unchanged since v1.0.0.

## Scope

| In scope (v1.1.0)                                                                                                       | Out of scope                                                                  |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| A versioned REST API (`/api/v1`) with an OpenAPI contract and an Apidog workspace                                       | Email verification, password reset, multi-factor authentication               |
| Villages, 13 kinds of sourced facts, sources, review workflow, conflicts, completeness, village profile, search, nearby | Several API instances and a shared geocoder budget (measured on one instance) |
| Accounts with three roles, JWT access tokens and rotating refresh tokens, rate limits, lockout                          | Bulk import of external datasets                                              |
| An append-only audit trail of every write                                                                               |                                                                               |
| Geocoding suggestions from an external API (Nominatim) behind a resilient port                                          |                                                                               |
| Load tests (k6), one measured optimization, Docker Compose deployment                                                   |                                                                               |
| A web client in Arabic (`web/`, v1.1.0): search with a map, village profiles, contributions, the editor queue (#61–#64) |                                                                               |

**Data quality in one paragraph.** Sources about these villages disagree, so Qaryati never stores a single overwritable value. Every fact is a **claim** with a source, an author and a review state. A claim becomes public only after an editor **other than its author** verifies it (four eyes), and nothing is verified without a source. Each question ("population in 1945, census") can have many claims but at most one **preferred** claim, which is what readers see; the others remain as evidence. Conflicting values are listed by a query, never hidden or resolved automatically, corrections are new claims that point at the old ones, and every write lands in an append-only audit log in the same transaction. Details: [docs/data-quality.md](docs/data-quality.md).

## Architecture

A **modular monolith** (one NestJS process) with nine modules, each a small hexagon (web → application → domain, infrastructure implementing ports), on PostgreSQL 16 + PostGIS + pg_trgm, and Redis. Module boundaries and dependency directions are checked in CI by dependency-cruiser. Why: [ADR-001](docs/adr/0001-modular-monolith-hexagonal-modules.md).

```mermaid
flowchart BT
  iam
  curation --> iam
  village --> iam & curation
  population --> village & curation & iam
  heritage --> village & curation & iam
  economy --> village & curation & iam
  geo --> village & curation & iam
  profile --> village & population & heritage & economy & curation & iam
  audit --> iam
```

An arrow means "may import the public `index.ts` of". Detail: [docs/architecture.md](docs/architecture.md).

## Getting started

Prerequisites: **Docker** with Compose v2, **Node.js 24** and Git. Free ports 3000, 5432 and 6379 (or change them in `.env`). `nvm use` below reads `.nvmrc` and needs [nvm](https://github.com/nvm-sh/nvm); without nvm, skip that line if `node -v` already prints `v24`.

```bash
git clone https://github.com/baraafanah21/Qaryati.git && cd Qaryati
nvm use
npm ci                 # exact dependency versions; also installs the Git hooks
cp .env.example .env   # local configuration (docs/configuration.md)
npm run keys:dev       # local JWT key pair in secrets/ (git-ignored, never commit it)
sudo chown 1000 secrets/jwt-private.pem  # Linux only, if the script asks: the API container reads it
docker compose up -d --build --wait  # PostGIS, Redis, migrations, API
curl localhost:3000/api/v1/health/ready  # {"status":"ok","checks":{"database":"up","redis":"up"}}
npm run db:seed        # 15 sample villages and three accounts (password: qaryati-seed-password)
npm run db:seed:regions  # optional, ~3½ min: 94 real villages from PCBS and OSM (API with GEO_PROVIDER=nominatim)
```

**Port already in use?** If `docker compose up` says `address already in use` (often a local PostgreSQL on 5432), pick another host port in `.env` and use it in the two URLs that point at it, then run `docker compose up` again:

```bash
# .env
DB_HOST_PORT=5433
DATABASE_URL=postgres://qaryati_app:app-dev-password@localhost:5433/qaryati
DATABASE_OWNER_URL=postgres://qaryati_owner:owner-dev-password@localhost:5433/qaryati
```

The same goes for `API_HOST_PORT` (3000, also `SEED_API_URL`) and `REDIS_HOST_PORT` (6379, also `REDIS_URL`).

**A second copy of the repository on the same machine?** The Compose project is named `qaryati`, so every copy shares the same containers and database volume (and `docker compose down -v` in one deletes the other's data). Give the second copy its own name in its `.env`, for example `COMPOSE_PROJECT_NAME=qaryati-2`, and other host ports.

Try it:

```bash
curl 'localhost:3000/api/v1/villages?q=battir'
curl localhost:3000/api/v1/villages/battir/profile
curl localhost:3000/api/v1/products
```

Sign in as `seed-editor@qaryati.test` with `POST /api/v1/auth/login` and send `Authorization: Bearer <accessToken>`. More examples, the accounts and production notes: [docs/deployment.md](docs/deployment.md).

Tests (Docker must be running; they start their own containers):

```bash
npm run test:unit && npm run test:int && npm run test:e2e
```

Every check CI runs, before every push:

```bash
npm run format:check && npm run lint && npm run typecheck && npm run depcruise
npm run db:check && npm run db:drift && npm run openapi:check
npm run test:unit && npm run test:int && npm run test:e2e
```

## Web client

Since v1.1.0, [`web/`](web/README.md) holds the web client: a Vite + React + TypeScript app in Arabic (right to left) with village search on an OpenStreetMap map, the village profile with every fact's source, sign-in, the contribute form and the editor's review queue. It talks to the API over HTTP only, through a client generated from `docs/api/openapi.json`, and is its own npm project with its own CI job (`web`). With the stack running and seeded:

```bash
cd web && npm ci && npm run dev   # http://localhost:5173
```

How to run, configure and test it, the auth trade-off and screenshots: [web/README.md](web/README.md).

## Reports

**Reports:** [final report (PDF)](https://github.com/baraafanah21/Qaryati/blob/main/docs/report/qaryati-final-report.pdf) and [progress report (PDF)](https://github.com/baraafanah21/Qaryati/blob/main/docs/report/qaryati-progress-report.pdf), with their LaTeX sources in [docs/report/](https://github.com/baraafanah21/Qaryati/blob/main/docs/report).

## API documentation

- **OpenAPI contract:** [docs/api/openapi.json](https://github.com/baraafanah21/Qaryati/blob/main/docs/api/openapi.json), generated from the code; CI fails if it is stale.
- **Apidog workspace:** [rjvxq23s60.apidog.io](https://rjvxq23s60.apidog.io) (public, read-only; [how it is built](https://github.com/baraafanah21/Qaryati/blob/main/docs/api/apidog.md)).
- **Postman collection:** [docs/api/qaryati.postman_collection.json](https://github.com/baraafanah21/Qaryati/blob/main/docs/api/qaryati.postman_collection.json), the sign-in flow and one request per error code, with tests. Run it once against the seeded stack: `npx --yes newman@6 run docs/api/qaryati.postman_collection.json`.
- **Swagger UI (local only):** served by the API itself at the path `/api/docs` when it runs on your machine with `npm run start:dev`; off in the Compose stack, which runs as production. It is not published anywhere.

## Documentation

| Topic                                       | Document                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System overview and scope                   | this page                                                                                                                                                                                                                                                                                                                                                                                                   |
| Architecture: modules, layers, kernel       | [docs/architecture.md](docs/architecture.md), [docs/kernel.md](docs/kernel.md)                                                                                                                                                                                                                                                                                                                              |
| ERD and data-modeling decisions, indexes    | [docs/erd.md](docs/erd.md), [docs/data-model.md](docs/data-model.md), [docs/database.md](docs/database.md)                                                                                                                                                                                                                                                                                                  |
| REST conventions and error model            | [docs/api-conventions.md](docs/api-conventions.md), [docs/errors.md](docs/errors.md)                                                                                                                                                                                                                                                                                                                        |
| Authentication, authorization, security     | [docs/security.md](docs/security.md) (flow, permission matrix, OWASP review, known limits)                                                                                                                                                                                                                                                                                                                  |
| Data quality, provenance and change history | [docs/data-quality.md](docs/data-quality.md)                                                                                                                                                                                                                                                                                                                                                                |
| External API integration (geocoding)        | [docs/external-api.md](docs/external-api.md)                                                                                                                                                                                                                                                                                                                                                                |
| Performance: load tests and optimization    | [docs/performance.md](docs/performance.md), [baseline](docs/performance/baseline.md)                                                                                                                                                                                                                                                                                                                        |
| Deployment and configuration                | [docs/deployment.md](docs/deployment.md), [docs/configuration.md](docs/configuration.md)                                                                                                                                                                                                                                                                                                                    |
| Caching, logging, configuration, testing    | [docs/engineering-decisions.md](docs/engineering-decisions.md)                                                                                                                                                                                                                                                                                                                                              |
| Web client                                  | [web/README.md](web/README.md)                                                                                                                                                                                                                                                                                                                                                                              |
| Development, scripts, tests                 | [docs/development.md](docs/development.md)                                                                                                                                                                                                                                                                                                                                                                  |
| Git workflow and CI                         | [docs/workflow.md](docs/workflow.md), [docs/ci.md](docs/ci.md)                                                                                                                                                                                                                                                                                                                                              |
| Technology stack and reasons                | [docs/tech-stack.md](docs/tech-stack.md)                                                                                                                                                                                                                                                                                                                                                                    |
| Module guides                               | [iam](src/modules/iam/README.md), [curation](src/modules/curation/README.md), [audit](src/modules/audit/README.md), [village](src/modules/village/README.md), [population](src/modules/population/README.md), [heritage](src/modules/heritage/README.md), [economy](src/modules/economy/README.md), [geo](src/modules/geo/README.md), [profile](src/modules/profile/README.md), [seeds](src/seed/README.md) |
| Project rules for contributors              | [CONTEXT.md](CONTEXT.md), [documentation index](docs/README.md)                                                                                                                                                                                                                                                                                                                                             |

### Architecture Decision Records

| ADR                                                            | Decision                                |
| -------------------------------------------------------------- | --------------------------------------- |
| [ADR-001](docs/adr/0001-modular-monolith-hexagonal-modules.md) | Modular monolith with hexagonal modules |
| [ADR-002](docs/adr/0002-technology-stack.md)                   | Technology stack                        |
| [ADR-003](docs/adr/0003-claims-data-model.md)                  | Claims data model                       |
| [ADR-004](docs/adr/0004-token-design.md)                       | Token design                            |
| [ADR-005](docs/adr/0005-geocoding-integration.md)              | Geocoding integration                   |

Index and rules: [docs/adr/README.md](docs/adr/README.md).

## Team

| Name  | GitHub                                           | Role                                         | Modules                     |
| ----- | ------------------------------------------------ | -------------------------------------------- | --------------------------- |
| Baraa | [@baraafanah21](https://github.com/baraafanah21) | Repository owner, reviewer, platform lead    | platform, shared            |
| Yahya | [@yahya-ka](https://github.com/yahya-ka)         | Sources and verification, audit, population  | curation, audit, population |
| Hamam | [@hamam-kha25](https://github.com/hamam-kha25)   | IAM, security, economy                       | iam, economy                |
| Ali   | [@AliKhalilDev](https://github.com/AliKhalilDev) | Heritage, geocoding, performance report      | heritage, geo               |
| Momen | [@momenaydi](https://github.com/momenaydi)       | Villages, search, geography, village profile | village, profile            |

Advanced Software Engineering, Dr. Amjad AbuHassan, 2026.
