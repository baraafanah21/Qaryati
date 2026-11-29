# Authentication, authorization and security

How callers prove who they are, what each role may do, and the defences around the API. Decision record for the tokens: [ADR-004](adr/0004-token-design.md). Implementation detail: [iam README](../src/modules/iam/README.md). Error codes: [errors.md](errors.md).

## Authentication flow

Every route needs a valid access token unless it is marked `@Public()` (health, register, login, refresh, logout, admin units, the product list) or `@Public({ optionalUser: true })` (the public reads of villages and their facts, which answer anonymous callers and also accept a token). `test/route-access.e2e-spec.ts` walks every operation of the OpenAPI document and proves it: each protected route answers 401 without a token, and the only public routes that are not a `GET` are the four sign-in routes below.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant A as API (iam)
  participant D as PostgreSQL

  C->>A: POST /api/v1/auth/register { email, password }
  A->>D: INSERT user_account (Argon2id hash, CONTRIBUTOR, ACTIVE); audit
  A-->>C: 201 { id, email, role, status, ... }

  C->>A: POST /api/v1/auth/login { email, password }
  A->>D: SELECT account FOR UPDATE; verify Argon2id; lockout rules
  A->>D: INSERT refresh_token (SHA-256 digest, new family); audit
  A-->>C: 200 { accessToken (RS256, 15 min), refreshToken, tokenType, expiresIn: 900 }

  C->>A: GET /api/v1/... Authorization: Bearer <accessToken>
  Note over A: signature, issuer, lifetime, role checked with the public key; no database read
  A-->>C: 200

  C->>A: POST /api/v1/auth/refresh { refreshToken }
  A->>D: SELECT by digest FOR UPDATE; decideRefresh()
  A->>D: revoke old, INSERT new (same family)
  A-->>C: 200 { new accessToken, new refreshToken }

  C->>A: POST /api/v1/auth/logout { refreshToken }
  A->>D: revoke every active token of the family; audit
  A-->>C: 204 (also for an unknown token)
```

## Tokens, lifetimes and rotation

| Credential    | Form                                               | Lifetime                     | Stored                                   |
| ------------- | -------------------------------------------------- | ---------------------------- | ---------------------------------------- |
| Access token  | JWT, RS256, `iss`, `sub`, one `role`, `iat`, `exp` | `JWT_ACCESS_TTL`, 15 minutes | never                                    |
| Refresh token | 32 random bytes, base64url, opaque                 | `JWT_REFRESH_TTL`, 7 days    | SHA-256 hex digest only, with its family |

- **Rotation:** each refresh revokes the presented token and issues a new one in the same family (one sign-in on one device).
- **Reuse detection:** a revoked token presented again revokes the whole family; both the thief and the real client must sign in again. Concurrent refreshes with one token: exactly one wins (`SELECT ... FOR UPDATE`).
- **Ending sessions:** logout revokes the family. An administrator's role or status change revokes every family of that account in the same transaction.
- **Same answer for every failure:** an unknown, expired, revoked or reused refresh token, a wrong password, a locked or disabled account all get 401 `INVALID_CREDENTIALS`.
- Details and the decision table: [iam README](../src/modules/iam/README.md#sessions-refresh-rotation-logout-and-authme-18), [ADR-004](adr/0004-token-design.md).

## Passwords

- **Argon2id**, m = 19456 KiB, t = 2, p = 1. Passwords are 10–128 characters, not trimmed or normalized.
- An unknown email is verified against a fixed dummy hash with the same cost, so login timing does not reveal whether an account exists.
- Hashes never leave iam: not in responses, logs or the audit trail.

## Roles and permissions

Three roles, ordered: `CONTRIBUTOR` ≤ `EDITOR` ≤ `ADMIN`. A higher role can do everything a lower one can. Registration always creates a `CONTRIBUTOR`; only an administrator changes a role. Route-level checks are `@Roles(...)`; ownership and workflow rules (author only, four eyes, draft only) are domain code that answers 403 or 422.

### Permission matrix

"Any user" means any signed-in account. "Read" is what an anonymous caller sees; signed-in users see drafts too, and editors add `?includeUnverified=true` to see every claim.

| Information                                                                   | Read (anonymous)                   | Create                                 | Edit                                                                     | Verify / reject / dispute / prefer  | Remove                                             |
| ----------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------- | -------------------------------------------------- |
| Village record (identity, slug, statuses)                                     | published villages only            | any user (as `DRAFT`)                  | `EDITOR`+; the creator while `DRAFT`                                     | publish / archive: `EDITOR`+        | archive: `EDITOR`+; hard delete: `ADMIN` (audited) |
| Village facts: names, name origin, affiliation, location, measures, relations | preferred claims of published ones | any user (`UNVERIFIED` claim)          | names: the author while `UNVERIFIED`; the others: a new correcting claim | `EDITOR`+, never the claim's author | names: the author withdraws while `UNVERIFIED`     |
| Population records                                                            | preferred claims, statistics       | any user, with a source                | the author while `UNVERIFIED`                                            | `EDITOR`+, never the author         | the author withdraws while `UNVERIFIED`            |
| Heritage: history, events, landmarks, cultural items                          | preferred claims                   | any user                               | the author while `UNVERIFIED`                                            | `EDITOR`+, never the author         | the author withdraws while `UNVERIFIED`            |
| Economy: products of a village, facilities                                    | preferred claims                   | any user                               | the author while `UNVERIFIED`                                            | `EDITOR`+, never the author         | the author withdraws while `UNVERIFIED`            |
| Location suggestions from the geocoder                                        | no                                 | accept: `EDITOR`+ (`UNVERIFIED` claim) | no                                                                       | another `EDITOR`+ (four eyes)       | no                                                 |
| Sources                                                                       | no (any user reads)                | any user                               | the creator, or `EDITOR`+                                                | not reviewed (a reliability score)  | no                                                 |
| Review queue and conflicts                                                    | no                                 | n/a                                    | n/a                                                                      | `EDITOR`+                           | n/a                                                |
| Administrative units, products (reference data)                               | yes                                | migrations and the seed                | migrations                                                               | n/a                                 | migrations                                         |
| User accounts                                                                 | own account: `GET /auth/me`        | self-registration                      | role and status: `ADMIN`, never their own account                        | n/a                                 | no delete: an account is `DISABLED`                |
| Audit trail                                                                   | no                                 | written by every write                 | never (append-only)                                                      | n/a                                 | never                                              |
| Village change history (`/villages/{id}/history-log`), completeness           | no                                 | n/a                                    | n/a                                                                      | `EDITOR`+                           | n/a                                                |

Proofs: `test/route-access.e2e-spec.ts` (every route without a token), `test/curation/claims.e2e-spec.ts` (403 for a contributor, `SELF_VERIFICATION_FORBIDDEN`), `test/population/population.e2e-spec.ts` ("answers 403 to someone else's record"), `test/iam-users.e2e-spec.ts` (administrators only, 422 on their own account), `test/village/villages.e2e-spec.ts` (creator while draft).

## Rate limits and lockout

| Limit              | Value (default)                                         | Key                          |
| ------------------ | ------------------------------------------------------- | ---------------------------- |
| Anonymous requests | 120 per minute (`RATE_LIMIT_ANONYMOUS_PER_MINUTE`)      | client IP                    |
| Signed-in requests | 300 per minute (`RATE_LIMIT_USER_PER_MINUTE`)           | user id                      |
| Login attempts     | 5 per minute (`RATE_LIMIT_LOGIN_PER_MINUTE`), on top    | client IP + lowercased email |
| Account lockout    | 10 consecutive failures lock the account for 15 minutes | account                      |

Over a limit: 429 `RATE_LIMITED` with `Retry-After`. Counters live in Redis; if Redis is down the limits fail open and `/health/ready` answers 503. A locked account answers exactly like a wrong password, and failures during a lock neither count nor extend it, so nobody can lock an account for longer than 15 minutes at a time. Details: [iam README](../src/modules/iam/README.md#login-lockout-and-rate-limits-25), [configuration.md](configuration.md#security-and-operations).

## HTTP hardening

- **helmet** sets the standard security headers; `X-Powered-By` is removed.
- **CORS** allows only the origins in `CORS_ORIGINS` (empty by default).
- **Body limit** 1 MB (413 above it). **Statement timeout** 5 s for the app's database role. **Page size** at most 100.
- **Strict input:** every body, query and path parameter is a `z.strictObject` zod schema; an unknown field is a 400, so a client cannot set `role`, `status`, `createdBy` or `version` by adding it to a body.
- **Errors** are problem details without stack traces, SQL or constraint names ([errors.md](errors.md)).
- **Swagger UI** is off when `NODE_ENV=production` unless explicitly enabled.
- **`TRUST_PROXY=true` is refused**, so a client cannot choose its own IP through `X-Forwarded-For` to dodge rate limits.
- **Least-privilege database role:** the API connects as `qaryati_app` (DML only, no `UPDATE`/`DELETE` on `audit_entry`); only migrations use the owner role, and the API never receives its URL ([database.md](database.md#roles)).
- Metrics are served on a separate internal port that Compose does not publish.

## Secrets

- The JWT key pair is read from files (`JWT_PRIVATE_KEY_FILE`, `JWT_PUBLIC_KEY_FILE`), mounted by Compose as secrets under `/run/secrets/`. Locally `npm run keys:dev` writes them to `secrets/`, which is git-ignored. Startup rejects missing, mismatched or short (< 2048 bit) keys.
- `.env` is git-ignored; `.env.example` holds development values only.
- **gitleaks** scans the whole Git history in CI (`secrets` job) with a pinned, checksum-verified binary.
- `GEO_USER_AGENT` may not contain `@`, so nobody's email ends up in requests to a third party.

## Logging of sensitive data

- Keys named `password`, `token`, `accessToken`, `refreshToken`, `secret` (and anything ending in them) are replaced by `[REDACTED]` at any depth, and so are the `authorization` and `cookie` headers.
- Request bodies are never logged outside `development`.
- The audit trail keeps only allow-listed fields and drops any key matching `password|token|secret|hash`; it never stores an email.
- `test/logging-secrets.e2e-spec.ts` registers, logs in and refreshes, then asserts no password, token, hash or full email appears in the logs.

## Security review (#52)

### OWASP API Security Top 10 (2023)

| Risk                                                 | How it is handled                                                                                                                                                          | Evidence                                                                                                                        |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| API1 Broken object level authorization               | Ownership is checked in the domain: only the author edits or withdraws a claim, only the creator edits a draft village or their source; anonymous callers never see drafts | `test/population/population.e2e-spec.ts` ("403 to someone else's record"), `test/village/village-facts.e2e-spec.ts`             |
| API2 Broken authentication                           | RS256 access tokens, hashed rotating refresh tokens with reuse detection, Argon2id, lockout, login rate limit, one 401 for every failure                                   | `test/iam-auth.e2e-spec.ts`, `test/iam-sessions.e2e-spec.ts`, `test/security.e2e-spec.ts` ([ADR-004](adr/0004-token-design.md)) |
| API3 Broken object property level authorization      | `z.strictObject` bodies reject extra properties (no mass assignment); responses use explicit schemas and never carry a hash or token; the audit snapshot allow-list        | `test/problem-details.e2e-spec.ts`, `test/iam-users.e2e-spec.ts` ("without credentials"), `snapshot-policy.spec.ts`             |
| API4 Unrestricted resource consumption               | Rate limits per IP, user and login; page size ≤ 100; 1 MB body limit; 5 s statement timeout; geocoder queue timeout                                                        | `test/security.e2e-spec.ts`, `migrations/0025_app_role_statement_timeout.sql`, [performance.md](performance.md)                 |
| API5 Broken function level authorization             | Authenticated by default (global guard); `@Roles` on every write and editor/admin route; public writes limited to sign-in                                                  | `test/route-access.e2e-spec.ts`, `test/curation/claims.e2e-spec.ts`, `test/iam-users.e2e-spec.ts`                               |
| API6 Unrestricted access to sensitive business flows | Four eyes (no self-verification), an admin cannot change their own account, the claim duplicate index, login lockout                                                       | `test/curation/claims.e2e-spec.ts` (`SELF_VERIFICATION_FORBIDDEN`), `test/iam-users.e2e-spec.ts` (422)                          |
| API7 Server-side request forgery                     | The only outbound call is the geocoder; its URL comes from configuration, never from a client; a client sends only a village id                                            | `src/modules/geo/infrastructure/nominatim-geocoding.adapter.ts`, [external-api.md](external-api.md)                             |
| API8 Security misconfiguration                       | helmet, CORS allow-list, Swagger off in production, `TRUST_PROXY=true` refused, no stack traces, least-privilege DB role, config validated at startup                      | `test/security.e2e-spec.ts` ("helmet headers", "CORS"), `test/problem-details.e2e-spec.ts`, `test/database-roles.int-spec.ts`   |
| API9 Improper inventory management                   | One versioned prefix `/api/v1`; `docs/api/openapi.json` is generated from the code and CI fails when it is stale; no undocumented routes                                   | `npm run openapi:check` (CI `quality` job), `test/route-access.e2e-spec.ts`                                                     |
| API10 Unsafe consumption of APIs                     | The geocoder's answer is validated with zod and range-checked; its body never reaches the client; timeouts, retries only on transient errors, a circuit breaker            | `nominatim-geocoding.adapter.spec.ts`, `resilient-geocoder.spec.ts`                                                             |

### Dependency and secret scans

- `npm audit --omit=dev`: **0** vulnerabilities in runtime dependencies. `npm audit --audit-level=high`: no high or critical issue (the one high, `undici` under `testcontainers`, was fixed in the lockfile in this review). The remaining moderate findings are in development tools only (drizzle-kit's esbuild, Jest's glob/minimatch); Dependabot tracks them ([ci.md](ci.md)).
- gitleaks: clean in CI on every push.

## Known limits

- **An access token cannot be revoked before it expires** (at most 15 minutes) after logout, a role change or disabling the account. `GET /auth/me` reads the database and shows the change at once.
- **Registration reveals whether an email is registered** (409 `DUPLICATE`); the rate limits are the mitigation. Login does not reveal it.
- **No email verification, password reset or multi-factor authentication** in v1.0.0.
- **No admin endpoint to hard-delete a single claim** (spam or personal data); an editor rejects it, and an administrator can hard-delete the whole village. Removing one claim is a database operation as the owner role.
- Expired and revoked `refresh_token` rows are not purged yet.
- The geocoder's rate limiter and circuit breaker are per process ([ADR-005](adr/0005-geocoding-integration.md)).
- Rate limits fail open when Redis is down (the API keeps answering, `/health/ready` reports 503).
