# Data quality, provenance and change history

Qaryati documents places whose history is contested and often poorly recorded. Sources disagree about names, dates and population figures. The system therefore never stores "the" value of a fact: it stores **claims**, each with a source, an author and a review state, and publishes one reviewed claim per question while keeping every other one as evidence. This page explains the mechanisms; the data model is in [data-model.md](data-model.md) and the decision in [ADR-003](adr/0003-claims-data-model.md).

## Claims

Every fact about a village (13 kinds: names, name origin, affiliation, location, measures, relations, population, history overview, historical events, landmarks, cultural items, products, facilities) is a row in curation's `claim` table plus one row in a typed fact table.

| A claim records                             | Column                                                    |
| ------------------------------------------- | --------------------------------------------------------- |
| which village and which question it answers | `village_id`, `group_key`                                 |
| a digest of the value                       | `value_hash`                                              |
| where it comes from                         | `source_id`, `source_locator` (page, table)               |
| who wrote it, who reviewed it, when and why | `created_by`, `reviewed_by`, `reviewed_at`, `review_note` |
| its state                                   | `status`, `is_preferred`, `version`                       |
| what it corrects                            | `supersedes_id`                                           |

A **question** (`group_key`) is, for example, "population of village X in 1945, census". Many claims may answer it; **at most one is preferred**, enforced by the unique index `claim_one_preferred`. The preferred claim is the published answer: public reads, the profile and the search projections show preferred claims only.

## Sources

A source (`source` table, curation) is a book, article, census, government dataset, archive, oral history, website or external API, with bibliographic fields and a **reliability** score. Rules:

- **Nothing is verified without a source.** `CHECK (status <> 'VERIFIED' OR source_id IS NOT NULL)` on `claim`, in the database, because it must hold even if the code has a bug.
- **Population, name-origin and historical-event claims need a source from the start** (422 `SOURCE_REQUIRED_ON_SUBMIT` otherwise).
- **The same value from the same source cannot be entered twice** (unique index `claim_no_duplicate`; 409 `DUPLICATE`). The same value from another source is a confirmation and is accepted.
- Every published fact in the profile carries its provenance: `claimId`, `source` (`id`, `title`, `reliability`), `sourceLocator` and `verifiedAt`.
- A location accepted from the geocoder gets an `EXTERNAL_API` source for the provider and the provider's reference as locator ([external-api.md](external-api.md)).

### Example: a dataset from real sources

`npm run db:seed:regions` ([seeds README](../src/seed/README.md#npm-run-dbseedregions-sourced-villages)) shows the model with real sources instead of the dev seed's illustrative ones. It writes the villages of the Qalqilya and Nablus governorates, plus Tammun and Jaba', through the API, and every value comes from a file kept in [`data/`](../data/pcbs/README.md). Each source is one `source` record: the PCBS Palestinian Localities Guidance 2017 (names, governorate), the PCBS census summaries of 2017 and 2007 (population, reliability 5), and OpenStreetMap Nominatim (location, reliability 3). Each claim's locator points to the exact row: `locality code 150765`, `Table 29, locality code 150765`, or the OSM object (`way/265642951`). The author submits and the editor verifies, so every value has been seen by two accounts and is written in the audit log. A value no file gives is simply left out: Khirbet Tana has no row in the 2007 table, so it has a 2017 census claim and no 2007 one. When the two censuses disagree on what a locality code covers, the 2007 figure is dropped instead of reconciled. A location is accepted only when the suggestion's name matches PCBS and its point lies inside the governorate's OSM boundary.

## Review workflow and four eyes

```mermaid
stateDiagram-v2
  [*] --> UNVERIFIED: submit (any user)
  UNVERIFIED --> VERIFIED: verify (editor, not the author, source required)
  UNVERIFIED --> REJECTED: reject (editor, note required)
  UNVERIFIED --> DISPUTED: dispute (editor, note required)
  UNVERIFIED --> WITHDRAWN: withdraw (the author)
  DISPUTED --> VERIFIED: verify
  DISPUTED --> REJECTED: reject
  VERIFIED --> DISPUTED: dispute (the preferred flag is removed)
  REJECTED --> [*]
  WITHDRAWN --> [*]
```

- **Four eyes:** the author of a claim can never verify, reject or dispute it (403 `SELF_VERIFICATION_FORBIDDEN`). Every published fact has therefore been seen by at least two people.
- **Preferred means verified:** `CHECK (NOT is_preferred OR status = 'VERIFIED')`. The first verified claim of a question becomes preferred; an editor can move the flag to another verified claim with `prefer`, in one transaction.
- **Reviewed facts are immutable.** The author may edit or withdraw a claim only while it is `UNVERIFIED`. A later correction is a new claim with `supersedes_id`; the old one stays as history.
- **Notes explain decisions:** reject and dispute require a note, so every resolution has a reason in the record.
- **Concurrency:** two editors preferring different claims of one question at the same time cannot both win; the second gets 409 `VERSION_CONFLICT`. Every review action needs `If-Match`.
- The review queue (`GET /curation/queue`) lists `UNVERIFIED` or `DISPUTED` claims, oldest first.

Rules live in `src/modules/curation/domain` (`Claim.review`, `decidePreference`) with unit tests; the workflow is in [curation README](../src/modules/curation/README.md#claim-review-35).

## Conflicts

A **conflict** is a question whose live claims (`UNVERIFIED`, `VERIFIED`, `DISPUTED`) hold more than one distinct value. It is **computed by one query, never stored**:

```sql
SELECT group_key, count(DISTINCT value_hash) AS distinct_values
FROM claim
WHERE status IN ('UNVERIFIED','VERIFIED','DISPUTED')
GROUP BY group_key
HAVING count(DISTINCT value_hash) > 1;
```

`GET /curation/conflicts` is the editors' inbox. Nothing marks a claim `DISPUTED` automatically: one wrong entry would otherwise unpublish a verified fact, and a stored mark would go stale the moment a claim is withdrawn. An editor resolves a conflict by verifying or preferring the right claim and rejecting or disputing the others, each with a note.

## Completeness

`GET /villages/{id}/completeness` (editors) lists the kinds of fact a village has no preferred claim for yet and a 0–100 score, so editors see what a village still needs before it is published.

## Audit log

Every write use case records an `audit_entry` **in the same transaction** as the change (`AuditRecorder`, [audit README](../src/modules/audit/README.md)): action (`claim.verified`, `village.published`, ...), entity, village, actor, request id, time and allow-listed `before`/`after` snapshots. If the audit insert fails, the change rolls back; if the change rolls back, no entry remains.

- **Append-only:** the app's database role has no `UPDATE`, `DELETE` or `TRUNCATE` on `audit_entry`.
- **No foreign keys:** entries outlive what they describe, including a village an administrator hard-deleted.
- **Readable:** `GET /villages/{id}/history-log` (editors) and `GET /audit` with filters (administrators), keyset-paginated.
- **No personal data:** snapshots keep allow-listed fields only, never an email, password, token or hash.

## Why nothing is silently overwritten

| Situation                                | What happens                                                                                                    |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A second source gives a different number | A new claim; the question now shows up in conflicts; the published value changes only when an editor prefers it |
| Someone corrects a published fact        | A new claim with `supersedes_id`; the old one stays, still verified, until an editor moves the preferred flag   |
| Two people edit the same record at once  | Optimistic locking: the second write gets 412 `VERSION_CONFLICT` and must reload (`If-Match`)                   |
| An editor changes the published answer   | `prefer` moves the flag in one transaction and the audit entry names the previous preferred claim               |
| A fact is wrong                          | Dispute or reject it with a note; the row stays as evidence                                                     |
| Spam or personal data                    | The only real delete: an administrator, audited, with the audit entry surviving the row                         |

There is no soft delete and no `deleted_at`: a status says why something is no longer shown (`ARCHIVED`, `REJECTED`, `WITHDRAWN`, `DISABLED`).
