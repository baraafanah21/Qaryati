# REST conventions and error model

The rules every endpoint follows. The contract itself is [api/openapi.json](api/openapi.json), generated from the code (`npm run openapi:generate`; CI fails if it is stale). Swagger UI runs at `/api/docs` outside production. How to build an endpoint that follows these rules: [kernel.md](kernel.md#build-a-new-endpoint-in-10-steps).

## URIs

- **One prefix, one version:** every route starts with `/api/v1`. A breaking change would get `/api/v2` next to it; additive changes (a new optional field, a new endpoint) stay in v1.
- **Plural nouns, kebab-case:** `/villages`, `/admin-units`, `/cultural-items`, `/geocode-suggestions`.
- **Facts are sub-resources of their village:** `/villages/{id}/population`, `/villages/{id}/landmarks/{claimId}`.
- **Identifiers:** UUIDv7 ids. Where a natural key exists, the same path accepts either: `/villages/{idOrSlug}`, `/admin-units/{idOrCode}`, `/products/{idOrCode}/villages`. A slug can never look like a UUID, so the two cannot be confused.
- **Actions that are not CRUD are verbs under the resource,** always `POST`: `/claims/{id}/verify`, `/claims/{id}/prefer`, `/villages/{id}/publish`, `/villages/{id}/archive`.
- JSON field names are camelCase; dates are ISO 8601 (`2026-11-29T10:00:00.000Z`, or `YYYY-MM-DD` for calendar dates).

## Methods

| Method   | Meaning here                                                                            | Typical success                            |
| -------- | --------------------------------------------------------------------------------------- | ------------------------------------------ |
| `GET`    | Read; safe and cacheable                                                                | 200                                        |
| `POST`   | Create (a village, a source, a claim) or run an action                                  | 201 + `Location` + `ETag`; 200 for actions |
| `PUT`    | Submit the single-valued fact of a village (`/location`, `/history`)                    | 201 (a new claim)                          |
| `PATCH`  | Change some fields of a versioned resource; needs `If-Match`                            | 200 + new `ETag`                           |
| `DELETE` | Withdraw your own unverified claim, or an admin's audited hard delete; needs `If-Match` | 204                                        |

A fact is never changed in place once reviewed: `PUT` on `/location` adds a new claim instead of replacing the old one ([data-quality.md](data-quality.md)).

## Status codes

| Status | When                                                                                     |
| ------ | ---------------------------------------------------------------------------------------- |
| 200    | Read, update or action done                                                              |
| 201    | Created; `Location` points at the new resource, `ETag` carries its version               |
| 204    | Done, no body (withdraw, logout, delete)                                                 |
| 400    | The request does not match its schema (body, query, path, header)                        |
| 401    | No token, an invalid or expired token, or wrong credentials                              |
| 403    | Signed in, but the role or ownership rule forbids it                                     |
| 404    | Unknown resource, or one the caller may not see (a draft for an anonymous caller)        |
| 409    | Duplicate (taken slug, same claim from the same source) or a referenced row still in use |
| 412    | `If-Match` is stale: someone changed the resource                                        |
| 413    | Body over 1 MB                                                                           |
| 422    | Well-formed, but a business rule says no (a source is required, an illegal transition)   |
| 428    | `If-Match` missing on a versioned write                                                  |
| 429    | Rate limit; wait `Retry-After` seconds                                                   |
| 502    | The external geocoder failed                                                             |
| 503    | Not ready (`/health/ready` with PostgreSQL or Redis down)                                |
| 500    | Unexpected; quote the `traceId`                                                          |

## Pagination, sorting and filtering

- **Page numbers** on every list: `?page=` (zero-based, default 0) and `?size=` (1–100, default 20; `size=500` is a 400, not silently 100).
- **Response shape:** `{ "content": [...], "page": { "number", "size", "totalElements", "totalPages" } }`.
- **Sorting:** `?sort=name,desc&sort=createdAt` (direction defaults to `asc`). Each endpoint has an allow-list of fields backed by an index; any other field is a 400 with field code `NOT_ALLOWED`. The id is always the last sort key, so pages are stable.
- **Filters** are plain query parameters named after the field: `GET /villages?q=بيت&governorate=nablus&settlementStatus=DEPOPULATED&ids=...`, `GET /curation/queue?status=DISPUTED&claimType=POPULATION`, `GET /users?role=EDITOR&status=ACTIVE`. Unknown parameters are a 400.
- **Exception, the audit trail:** `GET /audit` and `GET /villages/{id}/history-log` use a keyset cursor (`?cursor=&limit=`, answer `{ content, nextCursor }`), because the table is append-only and grows fast, and keyset pages cost the same at any depth ([audit README](../src/modules/audit/README.md#read-apis-44)).

## Optimistic concurrency: `ETag` and `If-Match`

Every resource a client can change has a `version`.

1. A `GET`, `POST` or `PATCH` answers with `ETag: "3"`.
2. A `PATCH`, `DELETE` or review action sends it back: `If-Match: "3"`.
3. If someone changed the resource in between, the answer is **412** `VERSION_CONFLICT`; without `If-Match` it is **428** `PRECONDITION_REQUIRED`. The client reloads and tries again.

No lock is held between requests, and no update is lost. Details: [kernel.md](kernel.md#optimistic-locking-version-etag-and-if-match).

## Authentication

`Authorization: Bearer <accessToken>` on every route except the public ones. Public reads also accept a token and then show more (drafts for signed-in users, unverified claims for editors with `?includeUnverified=true`). Flow and roles: [security.md](security.md).

## Errors: problem details

Every error is [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem details, media type `application/problem+json`:

```json
{
  "type": "https://github.com/baraafanah21/Qaryati/blob/main/docs/errors.md#version-conflict",
  "title": "Version conflict",
  "status": 412,
  "code": "VERSION_CONFLICT",
  "detail": "The resource was changed by someone else. Reload it and try again.",
  "instance": "/api/v1/villages/0192f0c4-8e1a-7c3b-9d2e-5f6a7b8c9d0e",
  "traceId": "0192f0c4-8e1a-7c3b-9d2e-5f6a7b8c9d0f",
  "timestamp": "2026-11-29T10:00:00.000Z"
}
```

Clients branch on `code` only. `traceId` equals the `X-Request-Id` response header and appears in every log line of the request. Validation failures add `errors: [{ field, code, message }]`. No stack trace, SQL or constraint name is ever returned.

### Error code catalogue

Full descriptions (meaning, when, what the client should do): [errors.md](errors.md).

| Code                            | Status   | Short meaning                                                   |
| ------------------------------- | -------- | --------------------------------------------------------------- |
| `VALIDATION_FAILED`             | 400, 422 | The request or a value is invalid                               |
| `UNAUTHENTICATED`               | 401      | No valid access token                                           |
| `INVALID_CREDENTIALS`           | 401      | Wrong email or password, locked account, or a bad refresh token |
| `FORBIDDEN`                     | 403      | The role or ownership rule forbids it                           |
| `SELF_VERIFICATION_FORBIDDEN`   | 403      | An author tried to review their own claim (four eyes)           |
| `NOT_FOUND`                     | 404      | No such resource, or not visible to this caller                 |
| `DUPLICATE`                     | 409      | Already exists (slug, email, the same claim from one source)    |
| `REFERENCE_CONFLICT`            | 409      | Referenced row missing, or still referenced                     |
| `VERSION_CONFLICT`              | 412, 409 | Changed since the client read it                                |
| `CONSTRAINT_VIOLATION`          | 422      | A business rule forbids it                                      |
| `SELF_ADMINISTRATION_FORBIDDEN` | 422      | An administrator tried to change their own role or status       |
| `PRECONDITION_REQUIRED`         | 428      | `If-Match` missing                                              |
| `RATE_LIMITED`                  | 429      | Too many requests; see `Retry-After`                            |
| `INTERNAL_ERROR`                | 500      | Unexpected server error                                         |
| `GEOCODING_UNAVAILABLE`         | 502      | The geocoder failed, timed out or is temporarily disabled       |
| `GEOCODING_BAD_RESPONSE`        | 502      | The geocoder answered something unusable                        |
| `SERVICE_UNAVAILABLE`           | 503      | A dependency is down                                            |
