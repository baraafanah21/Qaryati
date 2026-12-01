import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSeedEnv } from '../../config/seed-env';
import { SeedApiClient } from '../dev/seed-api-client';
import { assertNotProduction } from '../production-guard';
import { parseGovernorateBoundaries } from './governorate-boundaries';
import { parseCensus2007Table26, parseCensus2017Table29, parseLocalityGuide } from './pcbs';
import { selectRegionalLocalities } from './regional-localities';
import { seedRegions } from './regions-seed';

/** The PCBS files and their text extractions (data/pcbs/README.md). */
const DATA = join(__dirname, '..', '..', '..', 'data', 'pcbs');
/** The OSM governorate boundaries (data/osm/README.md). */
const BOUNDARIES = join(__dirname, '..', '..', '..', 'data', 'osm', 'governorate-boundaries.json');

/** `npm run db:seed:regions`: sourced villages, through the running API (src/seed/README.md). */
async function main(): Promise<void> {
  const env = loadSeedEnv();
  assertNotProduction(env.NODE_ENV, 'db:seed:regions');
  const read = (file: string) => readFileSync(join(DATA, file), 'utf8');
  const selection = selectRegionalLocalities(
    parseLocalityGuide(read('localities-2017-class.csv')),
    parseCensus2017Table29(read('census-2017-table-29.txt')),
    parseCensus2007Table26(read('census-2007-table-26.txt')),
  );
  console.log(
    `Seeding ${selection.localities.length} PCBS localities through ${env.SEED_API_URL} ` +
      '(one geocoder call per second: this takes a few minutes) ...',
  );
  const boundaries = parseGovernorateBoundaries(readFileSync(BOUNDARIES, 'utf8'));
  const report = await seedRegions(new SeedApiClient(env.SEED_API_URL), selection, boundaries);

  const perGovernorate = new Map<string, number>();
  for (const { governorate } of report.created) {
    perGovernorate.set(governorate, (perGovernorate.get(governorate) ?? 0) + 1);
  }
  const lines = [
    `Done: ${report.created.length} villages created ` +
      `(${[...perGovernorate].map(([g, n]) => `${g} ${n}`).join(', ') || 'none'}), ` +
      `${report.skippedExisting.length} already there.`,
    ...report.skippedExisting.map((s) => `  skipped ${s.slug}: ${s.reason}`),
    ...report.skippedSelection.map((s) => `  not seeded ${s.code} ${s.nameEn}: ${s.reason}`),
    ...report.withoutLocation.map((s) => `  no location for ${s.slug}: ${s.reason}`),
    ...report.withoutPopulation2017.map((s) => `  no 2017 census row for ${s}`),
    ...report.warnings.map((w) => `  warning: ${w}`),
  ];
  console.log(lines.join('\n'));
  if (report.created.length > 0 && report.created.every((c) => !c.located)) {
    console.log(
      'No village got a location. Is the API running with GEO_PROVIDER=nominatim ' +
        '(docs/configuration.md#geocoding)? The stub knows only six fixture villages.',
    );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
