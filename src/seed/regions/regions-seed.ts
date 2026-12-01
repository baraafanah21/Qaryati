import { normalizeName } from '../../modules/village/domain/name-normalizer';
import { DEV_SEED_PASSWORD, DEV_SEED_USERS } from '../dev/dev-seed';
import type { ApiResponse, SeedApiClient } from '../dev/seed-api-client';
import { chooseGeocodeCandidate, type GeocodeCandidate } from './geocode-match';
import { boundaryFor, type GovernorateBoundary } from './governorate-boundaries';
import type { RegionalLocality, SkippedLocality } from './regional-localities';

/** The four sources the regional seed cites, created through `POST /sources`. */
export type RegionSourceKey = 'guide' | 'census2017' | 'census2007' | 'osm';

interface SourceBody {
  sourceType: 'GOV_DATASET' | 'CENSUS' | 'EXTERNAL_API';
  title: string;
  publisher: string;
  publishedYear: number | null;
  url: string;
  reliability: number;
  notes: string;
}

const PCBS = 'Palestinian Central Bureau of Statistics (PCBS)';

/**
 * Every field is copied from the file itself (title page, info page) or is its
 * download URL; data/pcbs/README.md lists where each one was read.
 */
export const REGION_SOURCES: Readonly<Record<RegionSourceKey, SourceBody>> = {
  guide: {
    sourceType: 'GOV_DATASET',
    title: 'Palestinian Localities Guidance 2017',
    publisher: PCBS,
    publishedYear: 2017,
    url: 'https://www.pcbs.gov.ps/Portals/_PCBS/Class/English/Geography/localities-2017-class.xlsx',
    reliability: 5,
    notes:
      'PCBS classification of the 613 localities of the 2017 census: governorate, Arabic and ' +
      'English name and locality code of every locality where people live. Copy: ' +
      'data/pcbs/localities-2017-class.xlsx in the Qaryati repository.',
  },
  census2017: {
    sourceType: 'CENSUS',
    title:
      'Population, Housing and Establishments Census 2017: Census Final Results - Summary ' +
      '(Updated Version)',
    publisher: PCBS,
    publishedYear: 2018,
    url: 'https://www.pcbs.gov.ps/Downloads/book2383.pdf',
    reliability: 5,
    notes:
      'Table 29, "Population in Palestine by Locality and Sex, 2017", column "Both Sexes". Per ' +
      "the table's note it includes the population actually counted and estimates of the " +
      'uncounted population from the post-enumeration survey. Copy: ' +
      'data/pcbs/census-2017-final-results-summary.pdf.',
  },
  census2007: {
    sourceType: 'CENSUS',
    title:
      'Population, Housing and Establishment Census 2007: Census Final Results in The West ' +
      'Bank - Summary (Population and Housing)',
    publisher: PCBS,
    publishedYear: 2008,
    url: 'https://www.pcbs.gov.ps/Downloads/book1487.pdf',
    reliability: 5,
    notes:
      'Table 26, "Localities in the West Bank by Selected Indicators, 2007", column "Total". ' +
      'Copy: data/pcbs/census-2007-west-bank-summary.pdf.',
  },
  osm: {
    sourceType: 'EXTERNAL_API',
    // The geo module's own title and URL for Nominatim, so accepting a
    // suggestion cites this record instead of creating another one.
    title: 'OpenStreetMap Nominatim',
    publisher: 'OpenStreetMap contributors',
    publishedYear: null,
    url: 'https://nominatim.openstreetmap.org',
    reliability: 3,
    notes:
      'Village locations accepted from Nominatim suggestions through the geocoding flow. The ' +
      'locator of each claim is the OpenStreetMap object (type/id). A suggestion was accepted ' +
      'only when it is named like the village and lies inside the OSM boundary relation of its ' +
      'governorate (data/osm/governorate-boundaries.json). A live database: no publication year.',
  },
};

/** What one run did: the console prints it and the PR report is built from it. */
export interface RegionsSeedReport {
  created: { slug: string; governorate: string; located: boolean }[];
  skippedExisting: { slug: string; reason: string }[];
  skippedSelection: SkippedLocality[];
  withoutLocation: { slug: string; reason: string }[];
  withoutPopulation2017: string[];
  warnings: string[];
}

interface Session {
  token: string;
}

interface VillageSummary {
  slug: string;
  displayNameAr: string;
}

/** How long to wait, and how often, when the geocoder answers 502 (breaker open, busy). */
export const GEOCODE_RETRY = { attempts: 3, waitMs: 31_000 } as const;

/**
 * `npm run db:seed:regions`: real villages from PCBS files, through the HTTP API.
 *
 * - Needs the accounts of `npm run db:seed`; stops with a clear message without them.
 * - `seed-author` submits names, governorate and population; `seed-editor`
 *   verifies every claim (four eyes) and publishes. The location comes from
 *   the app's geocoding flow, which is for editors: `seed-admin` asks for the
 *   suggestions and accepts the one named like the village whose point lies
 *   inside the OSM boundary of its governorate; `seed-editor` verifies it.
 * - Idempotent: a village whose slug exists, or whose Arabic name already
 *   belongs to a village of the same governorate, is skipped whole.
 */
export async function seedRegions(
  api: SeedApiClient,
  selection: { localities: RegionalLocality[]; skipped: SkippedLocality[] },
  boundaries: readonly GovernorateBoundary[],
  deps: { log?: (line: string) => void; sleep?: (ms: number) => Promise<void> } = {},
): Promise<RegionsSeedReport> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  const author = await login(api, DEV_SEED_USERS.author);
  const editor = await login(api, DEV_SEED_USERS.editor);
  const admin = await login(api, DEV_SEED_USERS.admin);

  const sources = {
    guide: await ensureSource(api, author, 'guide'),
    census2017: await ensureSource(api, author, 'census2017'),
    census2007: await ensureSource(api, author, 'census2007'),
    osm: await ensureSource(api, author, 'osm'),
  };
  const governorates = new Map<string, { id: string; nameEn: string }>();
  for (const code of new Set(selection.localities.map((l) => l.governorate))) {
    const unit = await api.request<{ id: string; nameEn: string }>('GET', `/admin-units/${code}`);
    governorates.set(code, unit.body);
  }

  const report: RegionsSeedReport = {
    created: [],
    skippedExisting: [],
    skippedSelection: selection.skipped,
    withoutLocation: [],
    withoutPopulation2017: [],
    warnings: [],
  };
  // Fails before any write when a governorate has no OSM boundary.
  for (const l of selection.localities) boundaryFor(boundaries, l.governorateAr);
  const ctx = { api, author, editor, admin, sources, governorates, boundaries, report, log, sleep };

  for (const locality of selection.localities) {
    const existing = await findExisting(ctx, locality);
    if (existing) {
      report.skippedExisting.push({ slug: locality.slug, reason: existing });
      continue;
    }
    const located = await seedVillage(ctx, locality);
    report.created.push({ slug: locality.slug, governorate: locality.governorate, located });
    if (locality.population2017 === undefined) report.withoutPopulation2017.push(locality.slug);
    log(`  ${locality.slug} (${locality.code}): published${located ? '' : ', no location'}`);
  }
  return report;
}

type Ctx = {
  api: SeedApiClient;
  author: Session;
  editor: Session;
  admin: Session;
  sources: Record<RegionSourceKey, string>;
  governorates: Map<string, { id: string; nameEn: string }>;
  boundaries: readonly GovernorateBoundary[];
  report: RegionsSeedReport;
  log: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
};

async function login(api: SeedApiClient, email: string): Promise<Session> {
  const response = await api.request<{ accessToken: string }>('POST', '/auth/login', {
    body: { email, password: DEV_SEED_PASSWORD },
    expect: [200, 401],
  });
  if (response.status !== 200) {
    throw new Error(
      `Cannot log in as ${email}. Run "npm run db:seed" first: it creates the seed accounts ` +
        'that db:seed:regions uses.',
    );
  }
  return { token: response.body.accessToken };
}

/**
 * Finds the source by its title, or creates it. The Nominatim record may
 * already exist if someone accepted a suggestion before: then that one is
 * used, whatever its reliability, because its URL is unique.
 */
async function ensureSource(api: SeedApiClient, author: Session, key: RegionSourceKey) {
  const source = REGION_SOURCES[key];
  type Found = { id: string; title: string; url: string | null };
  const find = async () => {
    const found = await api.request<{ content: Found[] }>(
      'GET',
      `/sources?q=${encodeURIComponent(source.title)}&size=100`,
      { token: author.token },
    );
    return found.body.content.find((s) => s.title === source.title || s.url === source.url);
  };
  const existing = await find();
  if (existing) return existing.id;
  const created = await api.request<{ id: string }>('POST', '/sources', {
    token: author.token,
    body: source,
    expect: [201, 409],
  });
  if (created.status === 201) return created.body.id;
  const again = await find();
  if (!again) throw new Error(`The source "${source.title}" exists but cannot be found by title.`);
  return again.id;
}

/** Why the village must not be written again, or undefined when it is new. */
async function findExisting(ctx: Ctx, locality: RegionalLocality): Promise<string | undefined> {
  const bySlug = await ctx.api.request('GET', `/villages/${locality.slug}`, {
    token: ctx.editor.token,
    expect: [200, 404],
  });
  if (bySlug.status === 200) return 'the slug exists';
  const query = `q=${encodeURIComponent(locality.nameAr)}&governorate=${locality.governorate}`;
  const same = await ctx.api.request<{ content: VillageSummary[] }>(
    'GET',
    `/villages?${query}&size=20`,
    { token: ctx.editor.token },
  );
  const twin = same.body.content.find(
    (v) => normalizeName(v.displayNameAr) === normalizeName(locality.nameAr),
  );
  return twin ? `the same Arabic name exists in this governorate as ${twin.slug}` : undefined;
}

/** Creates one village with its sourced facts, verifies them, publishes. Returns whether it got a location. */
async function seedVillage(ctx: Ctx, l: RegionalLocality): Promise<boolean> {
  const { api, author, editor, sources } = ctx;
  const created = await api.request<{ id: string }>('POST', '/villages', {
    token: author.token,
    body: {
      slug: l.slug,
      // The guide lists only localities where people live (its info page).
      settlementStatus: 'INHABITED',
      displayNameAr: l.nameAr,
      displayNameEn: l.nameEn,
    },
  });
  const id = created.body.id;
  const governorate = ctx.governorates.get(l.governorate);
  if (!governorate) throw new Error(`Governorate ${l.governorate} was not loaded.`);
  const guide = { sourceId: sources.guide, sourceLocator: `locality code ${l.code}` };

  const submissions: [string, Record<string, unknown>][] = [
    ['names', { name: l.nameAr, lang: 'ar', nameType: 'CURRENT', ...guide }],
    ['names', { name: l.nameEn, lang: 'en', nameType: 'CURRENT', ...guide }],
    ['affiliations', { adminUnitId: governorate.id, ...guide }],
  ];
  if (l.population2007 !== undefined) {
    submissions.push([
      'population',
      {
        population: l.population2007,
        referenceYear: 2007,
        countType: 'CENSUS',
        sourceId: sources.census2007,
        sourceLocator: `Table 26, locality code ${l.code}`,
      },
    ]);
  }
  if (l.population2017 !== undefined) {
    submissions.push([
      'population',
      {
        population: l.population2017,
        referenceYear: 2017,
        countType: 'CENSUS',
        sourceId: sources.census2017,
        sourceLocator: `Table 29, locality code ${l.code}`,
      },
    ]);
  }

  for (const [collection, body] of submissions) {
    const claim = await api.request<{ claimId: string; warnings?: string[] }>(
      'POST',
      `/villages/${id}/${collection}`,
      { token: author.token, body },
    );
    if (claim.body.warnings?.length) {
      ctx.report.warnings.push(`${l.slug} ${collection}: ${claim.body.warnings.join(', ')}`);
    }
    await verify(ctx, claim, `Checked against ${String(body.sourceLocator)} in the PCBS file.`);
  }

  const located = await locate(ctx, id, l);

  // Verifying names and location moved the projections, so read the current version.
  const current = await api.request('GET', `/villages/${id}`, { token: editor.token });
  await api.request('POST', `/villages/${id}/publish`, {
    token: editor.token,
    ifMatch: current.etag,
  });
  return located;
}

async function verify(ctx: Ctx, claim: ApiResponse<{ claimId: string }>, note: string) {
  await ctx.api.request('POST', `/claims/${claim.body.claimId}/verify`, {
    token: ctx.editor.token,
    ifMatch: claim.etag,
    body: { note },
  });
}

/**
 * The app's own geocoding flow: suggestions (one Nominatim call, rate limited
 * and cached by the API), the matching candidate accepted by the admin, and
 * verified by the editor. No match, or a geocoder that stays unavailable: the
 * village is published without a location and listed in the report.
 */
async function locate(ctx: Ctx, id: string, l: RegionalLocality): Promise<boolean> {
  const { api, admin, report } = ctx;
  let candidates: GeocodeCandidate[] | undefined;
  for (let attempt = 1; attempt <= GEOCODE_RETRY.attempts; attempt += 1) {
    const answer = await api.request<{ candidates: GeocodeCandidate[] }>(
      'POST',
      `/villages/${id}/geocode-suggestions`,
      { token: admin.token, expect: [200, 502] },
    );
    if (answer.status === 200) {
      candidates = answer.body.candidates;
      break;
    }
    if (attempt < GEOCODE_RETRY.attempts) {
      ctx.log(`  geocoder unavailable for ${l.slug}; waiting ${GEOCODE_RETRY.waitMs / 1000}s`);
      await ctx.sleep(GEOCODE_RETRY.waitMs);
    }
  }
  if (!candidates) {
    report.withoutLocation.push({ slug: l.slug, reason: 'the geocoder stayed unavailable (502)' });
    return false;
  }

  const boundary = boundaryFor(ctx.boundaries, l.governorateAr);
  const match = chooseGeocodeCandidate(candidates, {
    nameAr: l.nameAr,
    nameEn: l.nameEn,
    boundary,
  });
  if (!match.candidate) {
    report.withoutLocation.push({ slug: l.slug, reason: match.reason });
    return false;
  }
  const accepted = await api.request<{ claimId: string; sourceId: string | null }>(
    'POST',
    `/villages/${id}/geocode-suggestions/accept`,
    { token: admin.token, body: match.candidate },
  );
  if (accepted.body.sourceId !== ctx.sources.osm) {
    report.warnings.push(
      `${l.slug}: the accepted location cites source ${String(accepted.body.sourceId)}, not the ` +
        `seed's "${REGION_SOURCES.osm.title}" (is the API's GEO_NOMINATIM_URL ` +
        `${REGION_SOURCES.osm.url}, and GEO_PROVIDER nominatim?)`,
    );
  }
  await verify(
    ctx,
    accepted,
    `Nominatim candidate ${match.candidate.providerRef}: named as in the PCBS guide, inside ` +
      `${boundary.nameEn} (OSM relation ${boundary.relationId}).`,
  );
  return true;
}
