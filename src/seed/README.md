# Seeds (`src/seed`)

Three development tools that fill a local database. All **refuse to run with `NODE_ENV=production`** (`production-guard.ts`), read their settings through `src/config/seed-env.ts` ([configuration.md](../../docs/configuration.md#seeds)), and are idempotent: run them as often as you like.

| Command                   | Writes                                                                                              | How                                                       | Audited                         |
| ------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------- |
| `npm run db:seed`         | 15 well-known villages with every kind of fact, verified and published                              | **through the HTTP API** of the running stack             | yes, by the API itself          |
| `npm run db:seed:regions` | 94 **real** villages of Qalqilya and Nablus, plus Tammun and Jaba', every value from a cited source | **through the HTTP API** of the running stack             | yes, by the API itself          |
| `npm run db:seed:perf`    | 800 synthetic villages (`PERF_SEED_VILLAGES`) for the k6 load tests (docs/performance.md)           | bulk SQL as the owner role (`jsonb_to_recordset` batches) | no: a fixture loader on purpose |

## `npm run db:seed`: sample villages

Needs the stack running (`docker compose up -d`) and `.env` (it reads `SEED_API_URL` and `DATABASE_OWNER_URL`).

**The data is illustrative.** Names and places are the real villages (Beit Furik, Sebastia, Burqin, Arraba, Zababdeh, Battir, Al-Walaja, Beit Ummar, Taybeh, Jifna, Aboud, Bil'in, Kafr Qaddum, Lifta, Deir Yassin). Coordinates are approximate and stored as `APPROXIMATE`. **Every number (population, years) and every name origin is a plausible sample, not a figure from a cited source.** That is why every claim cites one of two seed sources whose titles end in "(illustrative)" and whose notes say so, with reliability 1. Do not quote these values anywhere.

Each village gets: Arabic and English `CURRENT` names, a name origin, its current governorate, a location, 3–4 population records, and depending on the village landmarks, products and facilities. Every claim is submitted by `seed-author@qaryati.test` (a contributor) and verified by `seed-editor@qaryati.test` (a different account: four eyes), which makes it preferred; the editor then publishes the village.

Why through the API: every domain rule, every audit entry (`claim.submitted`, `claim.verified`, `village.published`, ...) and every projection (`display_name_*`, `location`) is the real one, so the seed cannot write data the API would reject.

**The one write the API cannot do** is the first administrator: there is no endpoint that creates one. The seed promotes `seed-admin@qaryati.test` by SQL as the owner role and writes the matching `user_account.role_changed` audit entry (actor `NULL`, a system action) in the same way. That administrator then promotes the editor through `PATCH /users/{id}/role`, audited by the API.

**Rate limiting stays on.** The seed sends everything from one IP; when the API answers 429 it waits the `Retry-After` seconds and sends the request again (`seed-api-client.ts`, at most 10 times in a row per request, unit-tested). A full run is ~400 requests from two accounts, under the per-user limit of 300 per minute in practice, so on a normal machine it never waits.

**Idempotent:** accounts are registered once (409 is fine), sources are found by their unique title, and a village whose slug exists is skipped whole. If a run is interrupted in the middle of a village, that village stays a draft and is skipped later: reset the database (`docker compose down -v`) to seed it again.

The three accounts share the password `qaryati-seed-password` (development only), so you can log in as an author, an editor or an administrator.

## `npm run db:seed:regions`: sourced villages

**Unlike `db:seed`, this data is real.** Every value comes from a file kept in the repository, and every claim cites it with a locator. A value no file gives is left out, never estimated.

Needs the stack running, `npm run db:seed` done first (it reuses its three accounts and says so if they are missing), and the API started with the real geocoder: `GEO_PROVIDER=nominatim` and a generic `GEO_USER_AGENT` ([configuration.md](../../docs/configuration.md#geocoding)), for example `GEO_PROVIDER=nominatim GEO_USER_AGENT='Qaryati/1.0 (university project)' docker compose up -d --build --wait`. With the stub geocoder, villages are still created, but none gets a location. A run takes about **3½ minutes** (one geocoder call per second, plus about 1 500 API requests).

| Fact                                            | Source record (`POST /sources`)                                                                      | Reliability | Locator                          |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------- | -------------------------------- |
| Arabic and English `CURRENT` names, governorate | PCBS, _Palestinian Localities Guidance 2017_ (`GOV_DATASET`, [data/pcbs](../../data/pcbs/README.md)) | 5           | `locality code 150680`           |
| Population 2017, `CENSUS`                       | PCBS, _Census 2017: Census Final Results - Summary (Updated Version)_, 2018 (`CENSUS`), Table 29     | 5           | `Table 29, locality code 150680` |
| Population 2007, `CENSUS`                       | PCBS, _Census 2007: Census Final Results in The West Bank - Summary_, 2008 (`CENSUS`), Table 26      | 5           | `Table 26, locality code 150680` |
| Location, `APPROXIMATE`                         | _OpenStreetMap Nominatim_ (`EXTERNAL_API`), through the app's own geocoding flow                     | 3           | the OSM object, `way/265642951`  |

**What is selected** (`regional-localities.ts`, pure, unit-tested): every locality of the guide in the Qalqilya and Nablus governorates, plus Tammun (50755, Tubas) and Jaba' (10605, Jenin; the guide's other Jaba', 401935, is in the Jerusalem governorate). Not seeded: the cities of Nablus (150920) and Qalqiliya (201040), and the refugee camps the guide lists as camps ('Ein Beit el Ma, 'Askar old and new, Balata). Rows are joined on the PCBS locality code; the readers check females + males = total on every census row. Two codes changed between the censuses, so their 2007 totals are left out: 151220 (2007 "Ar Rajman", 2017 "Ar Rajman and Ad Dawa") and 151311 (2007 "Tall al Khashaba", 2017 "Alttawel and Tall al Khashaba"). Ar Rajman and Ad Dawa has no row in Table 29, and Khirbet Tana and Khirbet Sarra have none in Table 26, so those claims are simply missing. Every village is `INHABITED`: the guide lists only localities where people live (its info page).

**Location:** `seed-admin` asks for suggestions (`POST /villages/{id}/geocode-suggestions`) and accepts one (`.../accept`), and `seed-editor` verifies it. The geocoding endpoints are for editors, so the contributor `seed-author` cannot. A suggestion is accepted only when its own name (the first part of Nominatim's display name) equals the PCBS Arabic or English name under the village module's `normalizeName`, **and** its point lies inside the OpenStreetMap boundary of the village's governorate ([data/osm](../../data/osm/README.md); `geocode-match.ts`, `governorate-boundaries.ts`). OSM tags the Palestinian governorates `boundary=disputed`, so Nominatim's address never names them, and the polygon is the only way to tell the Burqa of Nablus from the one near Ramallah. A 502 from the geocoder (breaker open, busy) is waited out three times, 31 s apart. No match means no location, and the village is listed in the report.

**Who writes what:** `seed-author` submits names, the governorate and population, and `seed-editor` verifies every claim (four eyes) and publishes. The source records are created by `seed-author` with the fields copied from the files. The Nominatim record has the URL the geo module cites (`https://nominatim.openstreetmap.org`), so accepting a suggestion cites it instead of creating one with the default reliability 2. The seed warns if the API cites another record.

**Idempotent:** a village is skipped whole when its slug exists, or when a village of the same governorate has the same Arabic name (`normalizeName`). A second run creates nothing. Slugs come from the PCBS English name (apostrophes dropped, other characters to `-`), so the dev seed's `sebastia` and PCBS's `sabastiya` are the same village, caught by the Arabic name.

**Result on a fresh stack** (2026-12-01): 94 villages created (Nablus 60, Qalqilya 32, Tubas 1, Jenin 1), 68 of them with a location. Skipped as already there: `beit-furik`, `kafr-qaddum` (slug), `sabastiya` (same Arabic name as `sebastia`). Without a location (26), because no suggestion was named exactly as PCBS writes the name (OSM spells it differently, e.g. "Bait Iba", "Jayyous", "ماداما", or only a school or road came back), because the only match lies outside the governorate's OSM polygon (Jalud, Al Lubban ash Sharqiya, 'Ammuriya, Khirbet Sarra are in OSM's Mate Binyamin area), or because nothing was found (Ar Rajman and Ad Dawa, Alttawel and Tall al Khashaba, Arab Al-Khouleh). The run prints each one with the candidates it rejected.

## `npm run db:seed:perf`: synthetic villages

Needs only the database. It writes, for each village (`perf-generator.ts`, fixed random seed `PERF_RANDOM_SEED`, so every run and every machine gets the same data):

- a `PUBLISHED` village with Arabic and English `CURRENT` names built from common name parts ("Beit", "Kafr", "Deir", ... + a second word), so search by partial names is realistic;
- a location near the centre of one of the 16 current governorates, and that governorate as its affiliation;
- 3–5 population records (census years; 1945 is an estimate), 2–4 landmarks with points, 1–2 products;
- every fact as a `VERIFIED`, preferred claim citing one of three sources titled "Synthetic perf dataset: ...", written by `perf-author@qaryati.test` and reviewed by `perf-editor@qaryati.test`.

`group_key` and `value_hash` come from the owning modules' own pure functions (`villageNameClaim`, `populationClaim`, `landmarkClaim`, ...), so the rows are exactly what the API writes: submitting one of the seeded population values again through the API answers 409 `DUPLICATE`. The projections equal their preferred claims (`test/seed/perf-seed.int-spec.ts` checks it). Ids are UUIDv5 of a fixed name, and every insert is `ON CONFLICT DO NOTHING`, so a second run inserts nothing. The run ends with `ANALYZE`, so the planner knows the real table sizes before a measurement, and prints the number of rows per table.

**Why it bypasses the API and the audit trail:** it is a fixture loader for load tests (800 villages, ~10 000 claims in about a second), not a user action; the issue asks for it explicitly. Nothing about it reaches production.

## Code and boundaries

`src/seed` is a development tool next to the composition root, not a module. Like `test/support`, the perf seed reads modules' pure domain functions and seed lists directly (`fact-claims.ts`, `governorates.ts`, ...), so the keys are computed by the code that owns them. dependency-cruiser's module rules apply to `src/modules/**` only; no module imports `src/seed`.

## Tests

- Unit: `production-guard.spec.ts`, `dev/seed-api-client.spec.ts` (429 + `Retry-After`, retry limit, problem details), `regions/pcbs.spec.ts` (the PCBS readers on lines copied from the real files), `regions/regional-localities.spec.ts` (selection, skips, slugs), `regions/geocode-match.spec.ts` and `regions/governorate-boundaries.spec.ts` (name and polygon checks, with the two real Burqas), `perf/perf-generator.spec.ts` (determinism, unique valid slugs, values inside the domain rules, seeded governorates and products).
- Integration: `test/seed/perf-seed.int-spec.ts`: rows per table, a second run inserts nothing, only verified preferred four-eyes claims, projections equal their claims.
- E2E: `test/seed/dev-seed.e2e-spec.ts`: the real app over HTTP, run twice (the second run changes nothing), published profile with sourced facts, audit entries by author and editor.
