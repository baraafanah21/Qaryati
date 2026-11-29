# ADR-004: Token design

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** the Qaryati team
- **Issue:** #29

## Context

- Qaryati is API-only: its clients (Apidog, scripts, a possible web client) send a credential on every request. There is no server-rendered page and no cookie-based login form.
- Every route is authenticated by default (#10), so the check runs on almost every request. It should not cost a database or Redis read.
- An account can be disabled or change role (#32), and a stolen credential must be stoppable. A credential that never expires cannot be stopped without a lookup.
- Passwords are hashed with Argon2id (#14); tokens must never be stored or logged in clear.

## Decision

**Short-lived signed access tokens, long-lived opaque refresh tokens that rotate.** Details: [iam README](../../src/modules/iam/README.md#sessions-refresh-rotation-logout-and-authme-18).

- **Access token:** a JWT signed with **RS256** (`typ: JWT`, issuer `JWT_ISSUER`, UUID `sub`, one `role`, integer `iat`/`exp`). Lifetime `JWT_ACCESS_TTL`, **15 minutes** by default. Never stored. The guard verifies it with the public key alone and reads no database.
- **Refresh token:** 32 random bytes, base64url. Returned once in clear by login and refresh; **only its SHA-256 hex digest is stored** (`refresh_token.token_hash`, unique), with `user_id`, `family_id`, `expires_at` (`JWT_REFRESH_TTL`, **7 days**), `revoked_at` and `replaced_by_id`.
- **Rotation with families:** login starts a family. Each `POST /auth/refresh` revokes the presented token, links it to its successor and issues a new one in the same family. The decision is the pure function `decideRefresh` (`ROTATE`, `REUSE_DETECTED`, `REJECT_EXPIRED`, `REJECT_UNKNOWN`, `REJECT_USER_INACTIVE`).
- **Reuse detection:** a revoked token presented again revokes the **whole family** (audited `session.reuse_detected`), because the server cannot tell the thief from the real client. The row is read `FOR UPDATE`, so of two concurrent refreshes exactly one wins. The revocation commits before the 401 is thrown.
- **Ending sessions:** logout revokes the token's family and always answers 204. A role or status change by an admin revokes every family of the account. Every rejection is the same 401 `INVALID_CREDENTIALS`.
- **Keys:** an RSA pair of at least 2048 bits, read once at startup from secret files (`JWT_PRIVATE_KEY_FILE`, `JWT_PUBLIC_KEY_FILE`), never from the environment or the repository.

## Alternatives considered

| Option                                        | Pros                                                    | Cons                                                                                                      | Why rejected                                                                       |
| --------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Server-side sessions (session id in a cookie) | Instant revocation; nothing to verify cryptographically | A store read on every request; cookies bring CSRF handling; awkward for non-browser clients of an API     | The per-request lookup is what the guard avoids; the API has no browser login form |
| One long-lived access token, no refresh       | Simplest                                                | A stolen token works until it expires; disabling an account takes effect only then                        | No way to stop a leaked credential                                                 |
| HS256 (shared secret)                         | Faster, one key                                         | Whoever can verify can also sign; the secret must be shared with every verifier (tests, a future service) | RS256 lets verifiers hold only the public key                                      |
| Refresh tokens stored in clear                | Simple lookup                                           | A database leak hands out live sessions                                                                   | A SHA-256 digest is enough for a random 256-bit token and useless to a reader      |
| Refresh tokens as JWTs                        | No lookup to validate                                   | Cannot be revoked or rotated without a store anyway                                                       | Rotation and reuse detection need the row, so the token itself can stay opaque     |
| Rotation without families                     | One row per user                                        | A reused token cannot be traced to the sign-in it belongs to; revoking means logging out every device     | Families end one compromised sign-in and leave the user's other devices signed in  |

## Consequences

- **Positive:** the guard costs no I/O; revocation is real for refresh tokens; a stolen refresh token is detected the first time either party uses an older copy; nothing in the database or the logs can be replayed.
- **Negative:** an access token stays valid until it expires, at most 15 minutes, even after logout, a role change or disabling the account (`/auth/me` reads the database and shows the change at once). Reuse detection also signs out the legitimate client. One row per refresh is written, and rows are not purged yet.
- **Follow-up:** login lockout and rate limits (#25), user administration (#32). A clean-up job for expired `refresh_token` rows is not planned for v1.0.0 ([security.md](../security.md#known-limits)).
