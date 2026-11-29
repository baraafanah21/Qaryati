# Entity-relationship diagram and modeling decisions

The diagram below shows **every table** of the migrated database (21 tables; PostGIS's `spatial_ref_sys` and Drizzle's migration journal are left out). It was generated from the real schema (`information_schema` and `pg_constraint` of a database built by `docker compose up`), not drawn by hand. `PK` primary key, `FK` foreign key, `UK` unique. `(cascade)` marks the only `ON DELETE CASCADE` keys; every other foreign key is `ON DELETE RESTRICT`.

The ideas behind it are in [data-model.md](data-model.md) (the claims model, column by column) and [ADR-003](adr/0003-claims-data-model.md) (why). Roles, migrations and cross-module keys: [database.md](database.md).

```mermaid
erDiagram
  admin_unit {
    uuid id PK
    text code UK
    uuid parent_id FK "nullable"
    text unit_type
    text authority_type "nullable"
    text era
    text name_ar
    text name_en "nullable"
    int4 version
    timestamptz created_at
    timestamptz updated_at
  }
  audit_entry {
    uuid id PK
    text action
    text entity_type
    text entity_id
    uuid village_id "nullable"
    uuid actor_id "nullable"
    text request_id "nullable"
    timestamptz occurred_at
    jsonb before "nullable"
    jsonb after "nullable"
  }
  claim {
    uuid id PK
    text claim_type
    uuid village_id FK
    text group_key
    text value_hash
    uuid source_id FK "nullable"
    text source_locator "nullable"
    text status
    bool is_preferred
    uuid supersedes_id FK "nullable"
    uuid created_by FK
    uuid reviewed_by FK "nullable"
    timestamptz reviewed_at "nullable"
    text review_note "nullable"
    int4 version
    timestamptz created_at
    timestamptz updated_at
  }
  cultural_item {
    uuid claim_id PK,FK
    text claim_type FK
    text category
    text name
    text description
  }
  facility {
    uuid claim_id PK,FK
    text claim_type FK
    text facility_type
    text name
    geography location "nullable"
    int2 established_year "nullable"
  }
  historical_event {
    uuid claim_id PK,FK
    text claim_type FK
    text title
    text description
    date start_date
    date end_date "nullable"
    text date_precision
  }
  history_overview {
    uuid claim_id PK,FK
    text claim_type FK
    text summary
  }
  landmark {
    uuid claim_id PK,FK
    text claim_type FK
    text name
    text landmark_type
    text description "nullable"
    geography location "nullable"
    text era "nullable"
  }
  name_origin {
    uuid claim_id PK,FK
    text claim_type FK
    text meaning
    text origin_language "nullable"
    text explanation "nullable"
  }
  population_record {
    uuid claim_id PK,FK
    text claim_type FK
    int4 population
    int2 reference_year
    text count_type
  }
  product {
    uuid id PK
    text code UK
    text category
    text name_ar
    text name_en
    int4 version
    timestamptz created_at
    timestamptz updated_at
  }
  refresh_token {
    uuid id PK
    uuid user_id FK
    text token_hash UK
    uuid family_id
    timestamptz expires_at
    timestamptz created_at
    timestamptz revoked_at "nullable"
    uuid replaced_by_id FK "nullable"
  }
  source {
    uuid id PK
    text source_type
    text title
    text author "nullable"
    text publisher "nullable"
    int2 published_year "nullable"
    text url UK "nullable"
    text isbn UK "nullable"
    int2 reliability
    text notes "nullable"
    uuid created_by FK
    int4 version
    timestamptz created_at
    timestamptz updated_at
  }
  user_account {
    uuid id PK
    citext email UK
    text password_hash
    text role
    text status
    int4 version
    timestamptz created_at
    timestamptz updated_at
    int4 failed_login_count
    timestamptz locked_until "nullable"
  }
  village {
    uuid id PK
    text slug UK
    text settlement_status
    text publication_status
    text display_name_ar
    text display_name_en "nullable"
    geography location "nullable"
    uuid created_by FK
    int4 version
    timestamptz created_at
    timestamptz updated_at
  }
  village_affiliation {
    uuid claim_id PK,FK
    text claim_type FK
    uuid admin_unit_id FK
    date valid_from "nullable"
    date valid_to "nullable"
  }
  village_location {
    uuid claim_id PK,FK
    text claim_type FK
    geography point
    text precision
    text description "nullable"
  }
  village_measure {
    uuid claim_id PK,FK
    text claim_type FK
    text kind
    numeric value
  }
  village_name {
    uuid claim_id PK,FK
    text claim_type FK
    text name
    text name_normalized
    text lang
    text name_type
    int2 period_from_year "nullable"
    int2 period_to_year "nullable"
  }
  village_product {
    uuid claim_id PK,FK
    text claim_type FK
    uuid product_id FK
    text significance
  }
  village_relation {
    uuid claim_id PK,FK
    text claim_type FK
    uuid related_village_id FK
    text relation_type
  }
  refresh_token |o--o{ refresh_token : "replaced_by_id"
  user_account ||--o{ refresh_token : "user_id"
  admin_unit |o--o{ admin_unit : "parent_id"
  user_account ||--o{ village : "created_by"
  user_account ||--o{ source : "created_by"
  user_account ||--o{ claim : "created_by"
  user_account |o--o{ claim : "reviewed_by"
  village ||--o{ claim : "village_id"
  source |o--o{ claim : "source_id"
  claim |o--o{ claim : "supersedes_id"
  claim ||--o| name_origin : "claim_id,claim_type (cascade)"
  admin_unit ||--o{ village_affiliation : "admin_unit_id"
  claim ||--o| village_affiliation : "claim_id,claim_type (cascade)"
  claim ||--o| village_location : "claim_id,claim_type (cascade)"
  claim ||--o| village_measure : "claim_id,claim_type (cascade)"
  claim ||--o| village_name : "claim_id,claim_type (cascade)"
  village ||--o{ village_relation : "related_village_id"
  claim ||--o| village_relation : "claim_id,claim_type (cascade)"
  claim ||--o| population_record : "claim_id,claim_type (cascade)"
  claim ||--o| cultural_item : "claim_id,claim_type (cascade)"
  claim ||--o| historical_event : "claim_id,claim_type (cascade)"
  claim ||--o| history_overview : "claim_id,claim_type (cascade)"
  claim ||--o| landmark : "claim_id,claim_type (cascade)"
  claim ||--o| facility : "claim_id,claim_type (cascade)"
  claim ||--o| village_product : "claim_id,claim_type (cascade)"
  product ||--o{ village_product : "product_id"
```

## How to read it

- **`village` is identity, not facts.** It holds the slug, the two statuses, and three projections (`display_name_ar`, `display_name_en`, `location`) of preferred claims, kept so lists, sorting and nearby search never join through claims.
- **`claim` (curation) holds provenance and review for every fact**: village, question (`group_key`), value digest (`value_hash`), source, status, preferred flag, author, reviewer, version.
- **13 fact tables hold only the typed value** of one claim each. Their primary key is `claim_id`, and the composite key `(claim_id, claim_type) → claim (id, claim_type)` makes it impossible to attach, say, a population row to a name claim. A hard-deleted claim takes its value with it (cascade).
- **`audit_entry` has no foreign keys on purpose**: the trail must outlive the rows it describes ([audit README](../src/modules/audit/README.md#no-foreign-keys-and-why)).
- **Reference data** (`admin_unit`, `product`) is not a claim: it is seeded and changed by migration or administrators.
- **Accounts** (`user_account`, `refresh_token`) belong to iam; refresh tokens are stored as SHA-256 digests ([ADR-004](adr/0004-token-design.md)).

## Modeling decisions

| Decision                                                              | Why                                                                                                                     | Where                                                                                |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Every fact is a claim; shared `claim` + typed fact tables             | Provenance, review, conflicts and the queue in one place instead of 13 copies; sources may disagree without overwriting | [ADR-003](adr/0003-claims-data-model.md), [data-model.md](data-model.md)             |
| The database enforces shape and integrity only                        | Business rules change without migrations; allowed values are `as const` arrays in `domain/`, unit-tested                | [data-model.md](data-model.md#what-the-database-enforces-and-what-the-code-enforces) |
| Two constant rules as `CHECK` on `claim`                              | "Preferred means verified" and "verified means sourced" never change and must hold under any code bug                   | [data-model.md](data-model.md#rules-the-database-enforces-only-these)                |
| `claim_one_preferred`, `claim_no_duplicate` unique indexes            | One published answer per question, and no duplicate entry from one source, even under concurrent writes                 | [data-model.md](data-model.md#indexes)                                               |
| Conflicts are computed, never stored                                  | No background job and no stale flag; one `GROUP BY group_key` query                                                     | [data-quality.md](data-quality.md#conflicts)                                         |
| No soft delete; archive with a status; admin removal is a hard delete | `deleted_at` would leak into every unique index and query; statuses already say why a row is gone                       | [ADR-003](adr/0003-claims-data-model.md)                                             |
| Optimistic locking (`version`) on every mutable aggregate             | No lost updates without holding locks between requests; exposed as `ETag` / `If-Match`                                  | [kernel.md](kernel.md#optimistic-locking-version-etag-and-if-match)                  |
| UUIDv7 primary keys                                                   | Generated in code (`IdGenerator`), time-ordered so b-tree inserts stay local                                            | [kernel.md](kernel.md#current-time-and-new-ids)                                      |
| `geography(Point,4326)` for locations                                 | Distances in metres on the sphere with `ST_DWithin` / `<->` and a GiST index                                            | [database.md](database.md#extensions)                                                |
| `citext` email                                                        | Case-insensitive uniqueness enforced by the database                                                                    | [database.md](database.md#iam-credential-tables-14)                                  |
| Cross-module foreign keys in raw SQL migrations                       | The database keeps integrity across modules while code never imports another module's tables                            | [database.md](database.md#cross-module-foreign-keys)                                 |
| Append-only audit trail (`UPDATE`/`DELETE` revoked from the app role) | A trail the API can edit proves nothing                                                                                 | [audit README](../src/modules/audit/README.md#append-only-and-why)                   |

## Indexing strategy

Every foreign key has an index (or is the leading column of one). Each other index exists for a known query:

| Index                                                                                                                                | Query it serves                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `village_slug_key` (unique)                                                                                                          | `GET /villages/{idOrSlug}` by slug; slug uniqueness                                                        |
| `village_display_name_ar_trgm_idx`, `village_display_name_en_trgm_idx`, `village_name_name_normalized_trgm_idx` (GIN `gin_trgm_ops`) | `GET /villages?q=`: typo-tolerant search over Arabic, English and alternative names                        |
| `village_publication_display_name_ar_idx`, `_display_name_en_idx`, `_created_at_idx` (btree)                                         | `GET /villages` filtered by publication status and sorted by name or creation date                         |
| `village_location_gist` (GiST)                                                                                                       | `GET /villages/{id}/nearby`: `ST_DWithin` filter and `<->` KNN order                                       |
| `landmark_location_gist`, `facility_location_gist` (GiST)                                                                            | Spatial reads of landmarks and facilities                                                                  |
| `claim_village_published` (partial: `is_preferred`)                                                                                  | Public fact lists, the profile and completeness: preferred claims of one village by type                   |
| `claim_review_queue` (partial: `UNVERIFIED`, `DISPUTED`)                                                                             | `GET /curation/queue`, oldest first                                                                        |
| `claim_group`                                                                                                                        | `GET /curation/conflicts` and "does this question have a preferred claim"                                  |
| `claim_one_preferred` (unique partial)                                                                                               | Integrity: one preferred claim per question; also finds the current preferred claim when another is chosen |
| `claim_no_duplicate` (unique partial, `NULLS NOT DISTINCT`)                                                                          | Integrity: the same value from the same source is a 409, not a second row                                  |
| `claim_id_type_unique`                                                                                                               | Target of the fact tables' composite foreign keys                                                          |
| `claim_village_id_idx`, `claim_source_id_idx`, `claim_created_by_idx`, `claim_reviewed_by_idx`, `claim_supersedes_id_idx`            | Foreign keys: `RESTRICT` checks on delete, and reads by village, source or author                          |
| `audit_entry_village_idx`, `_actor_idx`, `_entity_idx`, `_occurred_idx` (all ending `occurred_at DESC, id DESC`)                     | Keyset pages of `GET /villages/{id}/history-log` and `GET /audit` by each filter                           |
| `source_title_trgm_idx` (GIN), `source_type_idx`, `source_created_by_idx`                                                            | `GET /sources?q=&type=` and the creator foreign key                                                        |
| `source_url_key`, `source_isbn_key` (unique)                                                                                         | One source per URL or ISBN; `findOrCreateExternalApiSource` (geo accept)                                   |
| `user_account_email_key` (unique, citext)                                                                                            | Login by email; email uniqueness                                                                           |
| `refresh_token_token_hash_key` (unique), `_family_id_idx`, `_user_id_idx`, `_replaced_by_id_idx`                                     | Refresh by digest; revoke a family; revoke every session of a user; the replacement chain foreign key      |
| `admin_unit_code_key`, `admin_unit_parent_id_idx`, `admin_unit_unit_type_era_idx`                                                    | `GET /admin-units/{idOrCode}`, the parent foreign key, lists by type and era                               |
| `product_code_key`, `product_category_idx`, `village_product_product_id_idx`                                                         | `GET /products/{idOrCode}/villages`, lists by category, the product foreign key                            |
| `village_affiliation_admin_unit_id_idx`, `village_relation_related_village_id_idx`                                                   | Foreign keys of affiliations and relations                                                                 |

How the search indexes perform under load, and why the planner prefers sequential scans on today's 815 villages: [performance.md](performance.md#read-path-50-the-search-ran-its-matching-twice).
