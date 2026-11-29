# External API integration: geocoding

Qaryati calls one external API: a **geocoder** that suggests coordinates for a village from its name. The default real provider is **Nominatim** (OpenStreetMap). The decision record is [ADR-005](adr/0005-geocoding-integration.md); the code and its tests are described in the [geo README](../src/modules/geo/README.md); every setting is in [configuration.md](configuration.md#geocoding).

## What it is used for

| Endpoint (editors only)                                 | What happens                                                                                                                                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/villages/{id}/geocode-suggestions`        | Searches the village's preferred Arabic name, then its English name; answers `200 { candidates }`. Nothing is stored.                                                                                   |
| `POST /api/v1/villages/{id}/geocode-suggestions/accept` | Turns one candidate into an `UNVERIFIED` `LOCATION` claim (precision `APPROXIMATE`) citing an `EXTERNAL_API` source for the provider. Another editor must verify it before it is published (four eyes). |

The geocoder never writes data on its own, and a suggestion is a claim like any other ([data-quality.md](data-quality.md)).

## Port and adapters

```mermaid
flowchart LR
  uc["use cases<br/>(suggest, accept)"] --> port["GeocodingPort"]
  port --> cache["CachedGeocoder<br/>Redis, cache-aside"]
  cache -- miss --> res["ResilientGeocoder<br/>breaker → retry → timeout"]
  res --> rl["RateLimitedGeocoder<br/>1 call at a time, ≥ 1 s apart"]
  rl --> ad["adapter: Nominatim or stub"]
  ad -- HTTPS --> osm[("Nominatim")]
```

- **`GeocodingPort`** (`src/modules/geo/application/geocoding.port.ts`): `search({ name, nameAlt?, limit? })` returns candidates `{ displayName, latitude, longitude, provider, providerRef }`, or throws `GEOCODING_UNAVAILABLE` (with a `transient` flag) or `GEOCODING_BAD_RESPONSE`. Both are 502 for the client ([errors.md](errors.md#geocoding-unavailable)).
- **`NominatimGeocodingAdapter`:** `GET {GEO_NOMINATIM_URL}/search?q=&format=jsonv2&limit=&countrycodes=ps,il&accept-language=ar,en` with `User-Agent: {GEO_USER_AGENT}`. The answer is validated with zod and the coordinates are range-checked. `ps,il` because many depopulated villages lie inside today's Israel.
- **`StubGeocodingAdapter`:** fixed answers for six villages, no network. The default (`GEO_PROVIDER=stub`) for development, tests, CI and load tests.

## Resilience policy and why

| Policy          | Value (default)                                                                      | Why                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Timeout         | 5 s per attempt (`GEO_TIMEOUT_MS`); the `fetch` is aborted                           | A geocoder that takes longer is effectively down                                                                                    |
| Retry           | at most 2 retries, exponential backoff with jitter from 200 ms (`GEO_RETRY_BASE_MS`) | Only **transient** failures (timeouts, network errors, 502/503/504) usually pass a moment later; jitter avoids synchronized retries |
| No retry        | 429, other 4xx, 500, a malformed body                                                | Retrying a rate limit makes it worse; a 4xx or bad body will not fix itself                                                         |
| Circuit breaker | opens after 5 consecutive failed calls; one trial call after 30 s                    | While the provider is down, failing at once is kinder to editors and to the provider than repeated 5 s timeouts                     |
| Rate limit      | one call at a time, ≥ 1000 ms between starts; wait at most 5 s for a turn            | Nominatim's usage policy allows one request per second; a caller that would wait longer gets a 502 instead of hanging               |
| Cache           | 30 days for results, 24 hours for empty results; errors never cached                 | Places do not move; an empty answer may change when OpenStreetMap is edited                                                         |

The policies are built with **cockatiel** ([tech-stack.md](tech-stack.md)). Order matters: the cache is outermost (a hit costs no rate-limit or breaker budget), the rate limiter innermost (every retry waits its turn too). The stub skips the rate limiter so tests are not throttled.

## Usage policy

- One request per second, enforced in code (above).
- An identifying `User-Agent` is required: `GEO_USER_AGENT` is mandatory with `GEO_PROVIDER=nominatim`, and a value containing `@` is refused, so no personal email is sent.
- Results are cached for 30 days, so repeated lookups do not reach the provider.
- For heavy use, point `GEO_NOMINATIM_URL` at a self-hosted Nominatim.

## Failure behaviour

| Failure                     | What the client gets                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Provider slow, down, or 5xx | 502 `GEOCODING_UNAVAILABLE` after the retries; after 5 failed calls, an immediate 502 until the breaker closes |
| Provider answers garbage    | 502 `GEOCODING_BAD_RESPONSE`, no retry; the provider's body is never forwarded                                 |
| Too many editors at once    | 502 `GEOCODING_UNAVAILABLE` ("busy") after 5 s in the queue                                                    |
| Redis down                  | The call goes to the provider; caching is skipped and logged at `warn`                                         |
| Nothing found               | `200 { candidates: [] }`, cached for 24 hours                                                                  |

**The rest of the API never depends on the provider.** Only the suggestions endpoint calls it. With the provider down and the breaker open, `GET /villages` and the profile keep answering 200; `test/geo/geocode-suggestions.e2e-spec.ts` proves it.

## How to swap the provider

1. Write an adapter that implements `GeocodingPort` and maps its failures to the two geo errors, with `transient` set honestly.
2. Add its name to `GEOCODING_PROVIDERS`, `GEO_PROVIDERS` and `geocodingSources()`, and choose it in `createGeocoder` (`geo.module.ts`).
3. Add its settings to the config schema, `.env.example` and [configuration.md](configuration.md).

The decorators, the cache key (it includes the provider), the endpoints and the tests of the policies do not change.

## Tests

All HTTP tests use nock with `disableNetConnect()`, so CI needs no internet: the adapter (success, empty, fallback, malformed, 429/500/503, timeout, network error), the resilience layer (retry only transient, breaker opens and half-opens), the rate limiter (fake timers), the cache against a real Redis (Testcontainers), and the endpoints end to end with the stub. List: [geo README](../src/modules/geo/README.md#tests).
