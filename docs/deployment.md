# Deployment and configuration

How to run Qaryati from a fresh clone, and what to change for a real deployment. Every environment variable is in [configuration.md](configuration.md); day-to-day development (hot reload, every script) is in [development.md](development.md).

## Prerequisites

| Tool                | Version                  | Why                                                      |
| ------------------- | ------------------------ | -------------------------------------------------------- |
| Docker with Compose | Compose v2               | Runs PostgreSQL + PostGIS, Redis, migrations and the API |
| Node.js             | 24 (`.nvmrc`; `nvm use`) | Generates the JWT keys, runs the seed and the tests      |
| Git                 | any recent               | Clone                                                    |

Free host ports 3000 (API), 5432 (PostgreSQL) and 6379 (Redis), or other ports set in `.env` (`API_HOST_PORT`, `DB_HOST_PORT`, `REDIS_HOST_PORT`).

## Run it

```bash
git clone https://github.com/baraafanah21/Qaryati.git && cd Qaryati
nvm use                # Node 24
npm ci                 # exact dependency versions (needed for keys, seed and tests)
cp .env.example .env   # development values; see configuration.md
npm run keys:dev       # RSA key pair for JWTs in secrets/ (git-ignored)
docker compose up -d --build --wait
curl localhost:3000/api/v1/health/ready   # {"status":"ok","checks":{"database":"up","redis":"up"}}
npm run db:seed        # optional: 15 sample villages, three accounts (below)
```

What `docker compose up` starts:

| Service   | What it does                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| `db`      | PostgreSQL 16 + PostGIS. On first start it creates the owner role and the restricted app role `qaryati_app`. |
| `redis`   | Rate-limit counters and the geocoding cache.                                                                 |
| `migrate` | One-shot: applies every pending migration as the owner role, then exits with code 0.                         |
| `api`     | The API on port 3000, connected as `qaryati_app`. Starts only after `migrate` succeeded.                     |

The API contract is [api/openapi.json](api/openapi.json); it is published in Apidog at <https://rjvxq23s60.apidog.io> ([api/apidog.md](api/apidog.md)). The sign-in flow and one request per error code run with `npx --yes newman@6 run docs/api/qaryati.postman_collection.json`. Swagger UI is **off in the Compose stack**, which runs with `NODE_ENV=production`; it is served at <http://localhost:3000/api/docs> when the API runs on the host with `npm run start:dev` ([development.md](development.md)).

### Keys on Linux

The API container runs as the unprivileged `node` user (uid 1000) and reads the private key from a mounted file. If your user is not uid 1000, `npm run keys:dev` prints the fix:

```bash
sudo chown 1000 secrets/jwt-private.pem
```

### Migrations

There is nothing to run by hand: the `migrate` service applies pending migrations on every `docker compose up`. After pulling new code, run `docker compose up -d --build --wait` again. From the host, `npm run db:migrate` does the same (it reads `DATABASE_OWNER_URL` from `.env`). How migrations are written and reviewed: [database.md](database.md#migrations).

### Seed data

`npm run db:seed` fills the running stack **through the API** with 15 villages, every kind of fact, verified and published, and creates three accounts that share the password `qaryati-seed-password`:

| Account                    | Role          |
| -------------------------- | ------------- |
| `seed-author@qaryati.test` | `CONTRIBUTOR` |
| `seed-editor@qaryati.test` | `EDITOR`      |
| `seed-admin@qaryati.test`  | `ADMIN`       |

The values are illustrative, not sourced figures. It is idempotent, and it refuses to run with `NODE_ENV=production`. Details, and the synthetic load-test seed: [src/seed/README.md](../src/seed/README.md).

### Try it

```bash
curl 'localhost:3000/api/v1/villages?q=battir'
curl localhost:3000/api/v1/villages/battir/profile
TOKEN=$(curl -s localhost:3000/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"seed-editor@qaryati.test","password":"qaryati-seed-password"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')
curl localhost:3000/api/v1/curation/queue -H "authorization: Bearer $TOKEN"
```

### Stop and reset

```bash
docker compose down      # stop; data stays in the db-data volume
docker compose down -v   # stop and delete the database (needed after changing POSTGRES_* or APP_DB_PASSWORD)
```

### Run the tests

Docker must be running; integration and e2e tests start their own containers (Testcontainers) and do not touch the Compose database.

```bash
npm run test:unit && npm run test:int && npm run test:e2e
```

## Configuration

All configuration is environment variables, validated at startup with zod; a wrong value stops the process with a message naming the variable. Only `src/config` reads `process.env`. The full list with defaults and meaning: [configuration.md](configuration.md). The groups:

| Group                | Examples                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| API                  | `NODE_ENV`, `PORT`, `LOG_LEVEL`, `DATABASE_URL`, `SWAGGER_ENABLED`, cache TTLs                   |
| Security, operations | `REDIS_URL`, `RATE_LIMIT_*`, `CORS_ORIGINS`, `TRUST_PROXY`, `METRICS_PORT`                       |
| Geocoding            | `GEO_PROVIDER`, `GEO_NOMINATIM_URL`, `GEO_USER_AGENT`, timeouts, breaker, cache TTLs             |
| JWT                  | `JWT_PRIVATE_KEY_FILE`, `JWT_PUBLIC_KEY_FILE`, `JWT_ISSUER`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL` |
| Migrations, seeds    | `DATABASE_OWNER_URL`, `SEED_API_URL`, `PERF_SEED_VILLAGES`                                       |
| Compose              | `POSTGRES_*`, `APP_DB_PASSWORD`, `*_HOST_PORT`                                                   |

## Production notes

The Compose file is a local stack; the image itself is production-shaped (two-stage build, production dependencies only, unprivileged user, `NODE_ENV=production`). For a real deployment:

- **Secrets:** new database passwords; a new RSA key pair (at least 2048 bits) mounted as files, never baked into the image or put in environment variables; `.env` only on the host, never committed.
- **Database roles:** the API gets only `DATABASE_URL` for `qaryati_app`. Migrations run as a separate step with `DATABASE_OWNER_URL`, which the API never receives.
- **Swagger** stays off (`NODE_ENV=production` and no `SWAGGER_ENABLED`).
- **CORS:** set `CORS_ORIGINS` to the real client origins only.
- **Behind a proxy:** set `TRUST_PROXY` to the number of hops (for example `1`), so rate limits count the real client IP.
- **Rate limits** stay on (`RATE_LIMIT_ENABLED` unset or `true`); Redis must be reachable for them to apply.
- **Geocoding:** `GEO_PROVIDER=nominatim` needs `GEO_USER_AGENT` (a project identifier, no email). For more than occasional use, a self-hosted Nominatim via `GEO_NOMINATIM_URL`.
- **TLS** is terminated by the proxy in front of the API; the API speaks plain HTTP inside the network.
- **Observability:** `/api/v1/health/live` and `/api/v1/health/ready` for the orchestrator; Prometheus metrics on the internal `METRICS_PORT` (9464), not exposed publicly; JSON logs on stdout with a `requestId` per request.
- **One API instance** is what was measured ([performance.md](performance.md)). Several instances work for the API itself (state is in PostgreSQL and Redis), but the geocoder's rate limiter and breaker are per process ([ADR-005](adr/0005-geocoding-integration.md)).
- **Backups** of the PostgreSQL volume are the operator's job; nothing in the stack does them.
