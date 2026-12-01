import type { CensusRow, GuideRow } from './pcbs';

/** One village the regional seed writes: every value read from a PCBS file. */
export interface RegionalLocality {
  code: string;
  nameAr: string;
  nameEn: string;
  /** Admin unit code of the governorate (migration 0013), e.g. `nablus`. */
  governorate: string;
  /** Governorate as the PCBS guide writes it in Arabic: used to check geocoder answers. */
  governorateAr: string;
  slug: string;
  /** Census 2017, Table 29, both sexes. Absent when the table has no row for the code. */
  population2017?: number;
  /** Census 2007, Table 26, total. Absent when the table has no row or the locality changed. */
  population2007?: number;
}

/** A PCBS locality of the selected areas that the seed does not write, and why. */
export interface SkippedLocality {
  code: string;
  nameEn: string;
  reason: string;
}

/** The governorates of the PCBS guide (Arabic, as the guide writes them) the seed covers. */
export const GOVERNORATES: Readonly<Record<string, string>> = {
  قلقيلية: 'qalqilya',
  نابلس: 'nablus',
  طوباس: 'tubas',
  جنين: 'jenin',
};

/** Every locality of these governorates is a candidate. */
export const WHOLE_GOVERNORATES = ['قلقيلية', 'نابلس'] as const;

/**
 * Single localities from other governorates, by PCBS code. Jaba' is the one in
 * Jenin (10605); the guide has another Jaba' in Jerusalem (401935), not this one.
 */
export const EXTRA_LOCALITIES: readonly { code: string; nameEn: string }[] = [
  { code: '50755', nameEn: 'Tammun' },
  { code: '10605', nameEn: "Jaba'" },
];

/** The governorate centres: cities, not villages or towns. */
export const SKIPPED_CITIES: Readonly<Record<string, string>> = {
  '150920': 'the city of Nablus, the governorate centre',
  '201040': 'the city of Qalqiliya, the governorate centre',
};

/**
 * Codes whose 2007 row describes a smaller locality than the 2017 one: the 2017
 * guide merged another place into the code, so the 2007 total is not the same
 * village's population and is left out.
 */
export const NOT_COMPARABLE_2007: Readonly<Record<string, string>> = {
  '151220': 'Table 26 (2007) lists the code as "Ar Rajman"; the 2017 guide adds Ad Dawa',
  '151311': 'Table 26 (2007) lists the code as "Tall al Khashaba"; the 2017 guide adds Alttawel',
};

/**
 * Picks the localities to seed from the guide and joins the census counts by
 * PCBS locality code. Pure: the same files always give the same answer.
 *
 * Skipped: governorate cities and refugee camps (the guide names them
 * "... Camp" / "مخيم ..."). A locality missing from a census table simply gets
 * no population for that year; nothing is estimated.
 */
export function selectRegionalLocalities(
  guide: readonly GuideRow[],
  census2017: ReadonlyMap<string, CensusRow>,
  census2007: ReadonlyMap<string, CensusRow>,
): { localities: RegionalLocality[]; skipped: SkippedLocality[] } {
  const byCode = new Map(guide.map((row) => [row.code, row]));
  const extras = EXTRA_LOCALITIES.map(({ code, nameEn }) => {
    const row = byCode.get(code);
    if (row?.nameEn !== nameEn) {
      throw new Error(`The locality guide has no ${nameEn} with code ${code}.`);
    }
    return row;
  });
  const candidates = [
    ...guide.filter((row) => (WHOLE_GOVERNORATES as readonly string[]).includes(row.governorateAr)),
    ...extras,
  ];

  const localities: RegionalLocality[] = [];
  const skipped: SkippedLocality[] = [];
  for (const row of candidates) {
    const city = SKIPPED_CITIES[row.code];
    if (city) {
      skipped.push({ code: row.code, nameEn: row.nameEn, reason: city });
      continue;
    }
    if (isCamp(row)) {
      skipped.push({ code: row.code, nameEn: row.nameEn, reason: 'a refugee camp, not a village' });
      continue;
    }
    const governorate = GOVERNORATES[row.governorateAr];
    if (!governorate) throw new Error(`No admin unit for the governorate ${row.governorateAr}.`);
    const locality: RegionalLocality = {
      code: row.code,
      nameAr: row.nameAr,
      nameEn: row.nameEn,
      governorate,
      governorateAr: row.governorateAr,
      slug: slugFromPcbsName(row.nameEn),
    };
    const in2017 = census2017.get(row.code);
    if (in2017) locality.population2017 = in2017.total;
    const in2007 = census2007.get(row.code);
    if (in2007 && !NOT_COMPARABLE_2007[row.code]) locality.population2007 = in2007.total;
    localities.push(locality);
  }

  const slugs = new Set<string>();
  for (const { slug, code } of localities) {
    if (slugs.has(slug))
      throw new Error(`Two selected localities share the slug ${slug} (${code}).`);
    slugs.add(slug);
  }
  return { localities, skipped };
}

function isCamp(row: GuideRow): boolean {
  return /\bCamp\b/.test(row.nameEn) || row.nameAr.startsWith('مخيم');
}

/**
 * The slug of a village from its PCBS English name, by the convention the dev
 * seed uses (`Bil'in` → `bilin`): apostrophes dropped, every other run of
 * characters outside `a-z0-9` becomes one hyphen. The result passes the
 * village module's `validateSlug` (`^[a-z0-9]+(-[a-z0-9]+)*$`).
 */
export function slugFromPcbsName(nameEn: string): string {
  const slug = nameEn
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['‘’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) throw new Error(`No slug can be made from "${nameEn}".`);
  return slug;
}
