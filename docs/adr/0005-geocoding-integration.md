# ADR-005: Geocoding integration

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** the Qaryati team
- **Issue:** #46

## Context

- Editors need coordinates for villages. An external geocoder (Nominatim, the OpenStreetMap geocoder) can suggest them; a human still decides (four eyes).
- Nominatim's public usage policy allows **at most one request per second** and requires a `User-Agent` that identifies the application. A client that ignores it gets blocked.
- An external service is slow or down at times. Its failure must never break the rest of the API (search, profile).
- Tests and CI have no internet and must not depend on a third party.
- Many villages were depopulated in 1948 and lie inside today's Israel, so the search area is `ps,il`.

## Decision

**A port with swappable adapters, wrapped in three decorators, called synchronously by editors.** Details: [geo README](../../src/modules/geo/README.md) and [external-api.md](../external-api.md).

- **Port:** `GeocodingPort.search({ name, nameAlt?, limit? })` returns candidates or throws one of two errors, `GEOCODING_UNAVAILABLE` (with `transient`) or `GEOCODING_BAD_RESPONSE`, both 502. The provider's body never reaches the client.
- **Adapters:** `NominatimGeocodingAdapter` (Node `fetch`, zod-validated answer, `countrycodes=ps,il`, `accept-language=ar,en`, `User-Agent` from `GEO_USER_AGENT`, which may not contain `@`) and `StubGeocodingAdapter` (fixtures for six villages, the default for development, tests, CI and k6). `GEO_PROVIDER` picks one.
- **Decorator chain**, outermost first: `CachedGeocoder` → `ResilientGeocoder` → `RateLimitedGeocoder` → adapter. The cache sits outside, so a hit costs no rate-limit or breaker budget; the rate limiter sits inside, so every retry waits its turn. The stub skips the rate limiter.
- **Resilience (cockatiel):** timeout `GEO_TIMEOUT_MS` = 5000 ms per attempt (the `fetch` is aborted); at most **2 retries** with exponential backoff and jitter from `GEO_RETRY_BASE_MS` = 200 ms, **only for transient failures** (timeouts, network errors, 502/503/504), never for 429, other 4xx, 500 or a bad body; a circuit breaker that opens after `GEO_BREAKER_THRESHOLD` = 5 consecutive failed calls and lets one trial through after `GEO_BREAKER_HALF_OPEN_MS` = 30 s.
- **Rate limit:** one call at a time, `GEO_MIN_INTERVAL_MS` = 1000 ms between starts; a caller that would wait more than `GEO_QUEUE_TIMEOUT_MS` = 5000 ms gets a non-transient 502 instead of hanging.
- **Cache (Redis, cache-aside):** key `geo:v1:` + SHA-256 of the provider, the normalized names and the limit; results for `GEO_CACHE_TTL_SECONDS` = **30 days**, empty results for `GEO_CACHE_EMPTY_TTL_SECONDS` = **24 hours**; errors are never cached; a Redis failure falls through to the provider.
- **No queue, no stored suggestions.** `POST /villages/{id}/geocode-suggestions` answers 200 with candidates; `POST .../accept` turns one into an `UNVERIFIED` `LOCATION` claim with an `EXTERNAL_API` source, which another editor must verify.

## Alternatives considered

| Option                                                       | Pros                                    | Cons                                                                                                    | Why rejected                                                                                                       |
| ------------------------------------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Call Nominatim directly from the use case                    | Fewest files                            | Policies mixed with HTTP code; no stub for tests; swapping the provider touches the use cases           | The port keeps the provider replaceable and each policy testable on its own                                        |
| BullMQ worker that geocodes in the background (the #41 plan) | Survives slow providers; bulk geocoding | A queue, a worker, a stored suggestion list and `202` + polling for a rare, editor-triggered call       | Rate limiter, breaker and cache already give one request per second and no hammering; a synchronous 200 is simpler |
| Retry every failure                                          | Fewer visible errors                    | Retrying a 429 makes the rate limit worse and can get the client blocked; a 4xx or bad body never heals | Only transient failures are retried                                                                                |
| No cache                                                     | Always fresh                            | Every repeat costs a second of rate-limit budget                                                        | Places do not move; a 30-day cache is safe and empty answers expire after a day                                    |
| Store the coordinates directly on the village                | One step for editors                    | Bypasses sources and review; a wrong match would be published silently                                  | An accepted candidate is a claim like any other fact                                                               |

## Consequences

- **Positive:** the rest of the API never depends on the provider (an e2e test proves that `GET /villages` and the profile answer 200 with the breaker open); the usage policy is respected by construction; CI runs without network; a new provider is one adapter.
- **Negative:** the rate limiter and breaker are per process: with several API instances each would allow one request per second. An editor waits for the call (up to about three attempts of 5 s in the worst case).
- **Follow-up:** a shared limiter in Redis or a queue if the API runs on several instances or bulk geocoding is needed. Not planned for v1.0.0.
