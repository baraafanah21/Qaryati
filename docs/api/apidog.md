# Apidog workspace (#58)

The Apidog project is the team's and the instructor's interactive view of the API: every endpoint, a saved example for each, the sign-in flow and the error catalogue. It is built from [openapi.json](openapi.json), which is generated from the code, so Apidog never becomes a second source of truth.

- **Share link:** see the README ("API documentation").
- **Exported project:** [qaryati.apidog.json](qaryati.apidog.json) (Apidog → Project settings → Export → Apidog format).

## What the OpenAPI file already gives Apidog

- 82 operations in 9 tags (one per module), each with a summary, parameters, response schemas and its problem responses.
- **A request example for every request body** (`requestExample(...)` in each module's `web/*.schemas.ts`; `test/openapi-examples.e2e-spec.ts` fails if a body has none or if an example does not match its schema). Ids in the examples are placeholders: replace them with ids from your environment.
- The `bearer` security scheme on protected operations; `security: []` on public ones.
- The `ProblemDetails` schema and the `ErrorCode` list in `components.schemas`.

## Build or refresh the project

1. **Import:** Apidog → New project "Qaryati" → Import → OpenAPI → file `docs/api/openapi.json` (or the raw GitHub URL of the file on `main`). On a refresh choose "merge, overwrite endpoints with the same method and path", so saved examples and scripts stay.
2. **Environment "Local":** base URL `http://localhost:3000/api/v1`. Variables: `accessToken`, `refreshToken`, `villageId`, `claimId`, `sourceId` (empty at first).
3. **Auth for the whole project:** Auth type Bearer Token, token `{{accessToken}}`. Public endpoints keep "No auth".
4. **Auth flow** (a folder "0 · Sign in", run in order):
   - `POST /auth/register` with the saved example (409 the second time is fine).
   - `POST /auth/login` as `seed-editor@qaryati.test` / `qaryati-seed-password` (needs `npm run db:seed`). Post-processor → Extract variable: `accessToken` = `$.accessToken`, `refreshToken` = `$.refreshToken`.
   - `GET /auth/me` → 200 with role `EDITOR`.
   - `POST /auth/refresh` with body `{ "refreshToken": "{{refreshToken}}" }`; extract both tokens again.
   - `POST /auth/logout` with the current refresh token → 204.
5. **One saved example per endpoint:** for each endpoint, send it once against the seeded stack and "Save as example" for the success response. Use `villageId` from `GET /villages?q=battir` (extract `$.content[0].id`). For writes that need `If-Match`, send the `ETag` of the previous `GET` (`"1"` for a fresh claim).
6. **Error catalogue:** a folder "Errors" with one request per code that is easy to trigger, each with its saved response:

   | Code                              | Request                                                         |
   | --------------------------------- | --------------------------------------------------------------- |
   | `VALIDATION_FAILED` 400           | `GET /villages?size=500`                                        |
   | `UNAUTHENTICATED` 401             | `GET /auth/me` without a token                                  |
   | `INVALID_CREDENTIALS` 401         | `POST /auth/login` with a wrong password                        |
   | `FORBIDDEN` 403                   | `GET /audit` as the editor                                      |
   | `NOT_FOUND` 404                   | `GET /villages/no-such-village`                                 |
   | `DUPLICATE` 409                   | `POST /villages` with slug `battir`                             |
   | `PRECONDITION_REQUIRED` 428       | `PATCH /villages/{{villageId}}` without `If-Match`              |
   | `VERSION_CONFLICT` 412            | the same with `If-Match: "999"`                                 |
   | `SELF_VERIFICATION_FORBIDDEN` 403 | submit a claim as the editor, then verify it as the same editor |

   Every other code is described in [errors.md](../errors.md); link that page in the folder's description.

7. **Export** the project (Apidog format) to `docs/api/qaryati.apidog.json`, and commit it.
8. **Share:** Project settings → Share → public read-only link; put it in the README and send it to the instructor and the team.
