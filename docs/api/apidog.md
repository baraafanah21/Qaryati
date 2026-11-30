# Apidog workspace (#58)

The Apidog project is the team's and the instructor's interactive view of the API: every endpoint with its request example, the sign-in flow and the error catalogue. It is built from [openapi.json](openapi.json), which is generated from the code, and from the Postman collection [qaryati.postman_collection.json](qaryati.postman_collection.json), so Apidog never becomes a second source of truth.

- **Share link (public, read-only):** https://rjvxq23s60.apidog.io
- **Exported project:** [qaryati.apidog.json](qaryati.apidog.json) (Apidog format). It holds no environment and no token values; after importing it, create the environment below.
- **Environment:** `local`, base URL `http://localhost:3000`. The paths in openapi.json already start with `/api/v1`, so the base URL has no path.

## What is in the project

- **Every endpoint** from openapi.json: 82 operations in 9 tags (one per module), each with a summary, parameters, response schemas and its problem responses.
- **A request example for every request body.** They come from `requestExample(...)` in each module's `web/*.schemas.ts`; `test/openapi-examples.e2e-spec.ts` fails if a body has none or if an example does not match its schema. Ids in the examples are placeholders: replace them with ids from your stack (for example `{{villageId}}`).
- **Auth:** the `bearer` security scheme on protected operations and `security: []` on public ones. The collection sets Bearer `{{accessToken}}` for the whole project; public requests use "No auth".
- **The sign-in flow** and **the error catalogue**, from the Postman collection (below). Each request has test scripts that check the status, and the sign-in requests save the tokens and ids in collection variables (`accessToken`, `refreshToken`, `villageId`, `claimId`).

The project has no saved response examples; the response schemas come from openapi.json, and running a request shows the real response.

## How it was built

1. **Import OpenAPI:** Apidog → New project "Qaryati" → Import → OpenAPI → `docs/api/openapi.json`.
2. **Environment `local`:** base URL `http://localhost:3000`.
3. **Import the Postman collection** into the same project: Import → Postman → `docs/api/qaryati.postman_collection.json`. This adds the folders "0 · Sign in" and "Errors", the "Log out" request, their scripts and the collection variables.
4. **Publish:** Share → public read-only documentation at https://rjvxq23s60.apidog.io.
5. **Export:** Project settings → Export → Apidog format → `docs/api/qaryati.apidog.json`.

To refresh after an API change, run `npm run openapi:generate`, import openapi.json again with "merge, overwrite endpoints with the same method and path", publish and export again.

## Running requests

All requests need a seeded local stack:

```bash
docker compose up -d --build --wait && npm run db:seed
```

The Apidog **web app** cannot call `http://localhost:3000`: the browser blocks the request (CORS), because the API sends CORS headers only to the origins in `CORS_ORIGINS` ([security.md](../security.md)) and Apidog's origin is not one of them. That is the intended API behaviour and is not changed for Apidog. Use one of these instead:

- the **Apidog desktop app**, which sends requests outside the browser;
- the **Apidog browser extension**, then in the web app: Request Proxy → Browser Extension;
- the **Postman collection with newman**, no install needed:

  ```bash
  npx --yes newman@6 run docs/api/qaryati.postman_collection.json
  ```

Run the collection once, in order: it logs in twice (once with a wrong password) and the login limit is 5 attempts per minute per IP and email. To point it at another port, add `--env-var baseUrl=http://localhost:3001`.

## Sign-in flow ("0 · Sign in")

| #   | Request                                                                           | Checks and saves                             |
| --- | --------------------------------------------------------------------------------- | -------------------------------------------- |
| 1   | `POST /api/v1/auth/register` with a fresh email built from the time               | 201, role `CONTRIBUTOR`                      |
| 2   | `POST /api/v1/auth/login` as `seed-editor@qaryati.test` / `qaryati-seed-password` | 200; saves `accessToken`, `refreshToken`     |
| 3   | `GET /api/v1/auth/me`                                                             | 200, role `EDITOR`                           |
| 4   | `POST /api/v1/auth/refresh` with `{ "refreshToken": "{{refreshToken}}" }`         | 200; saves both new tokens                   |
| 5   | `GET /api/v1/villages?q=battir`                                                   | 200; saves `villageId` from the first result |

The last request of the collection, **Log out** (`POST /api/v1/auth/logout` with the current refresh token), answers 204 and ends the session.

## Error catalogue ("Errors")

Every response is `application/problem+json`; each test checks the HTTP status and the `code` field.

| Code                              | Request in the collection                                                                                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VALIDATION_FAILED` 400           | "VALIDATION_FAILED: page size above 100": `GET /api/v1/villages?size=500`                                                                                                                                    |
| `UNAUTHENTICATED` 401             | "UNAUTHENTICATED: /auth/me without a token": `GET /api/v1/auth/me`                                                                                                                                           |
| `INVALID_CREDENTIALS` 401         | "INVALID_CREDENTIALS: wrong password": `POST /api/v1/auth/login` for the account from step 1 (so the seed editor is never locked)                                                                            |
| `FORBIDDEN` 403                   | "FORBIDDEN: audit log as the editor": `GET /api/v1/audit`                                                                                                                                                    |
| `NOT_FOUND` 404                   | "NOT_FOUND: unknown village slug": `GET /api/v1/villages/no-such-village`                                                                                                                                    |
| `DUPLICATE` 409                   | "DUPLICATE: village slug already taken": `POST /api/v1/villages` with slug `battir`                                                                                                                          |
| `PRECONDITION_REQUIRED` 428       | "PRECONDITION_REQUIRED: PATCH without If-Match": `PATCH /api/v1/villages/{{villageId}}`                                                                                                                      |
| `VERSION_CONFLICT` 412            | "VERSION_CONFLICT: PATCH with a stale If-Match": the same with `If-Match: "999"`                                                                                                                             |
| `SELF_VERIFICATION_FORBIDDEN` 403 | "Submit a name claim as the editor" (`POST /api/v1/villages/{{villageId}}/names`), then "SELF_VERIFICATION_FORBIDDEN: verify your own claim" (`POST /api/v1/claims/{{claimId}}/verify` with `If-Match: "1"`) |

"Withdraw the name claim (cleanup)" then removes the test claim again (`DELETE /api/v1/villages/{{villageId}}/names/{{claimId}}`, 204). Every other code is described in [errors.md](../errors.md).
