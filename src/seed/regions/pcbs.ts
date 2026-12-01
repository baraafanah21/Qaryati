/**
 * Pure readers of the PCBS files in `data/pcbs/` (see its README for where each
 * file comes from). They take the text of a file and return rows; nothing here
 * touches the disk or the network, so the unit tests feed them lines copied
 * from the real files.
 */

/** One row of the Palestinian Localities Guidance 2017 (`localities-2017-class.csv`). */
export interface GuideRow {
  /** PCBS locality code, e.g. `50755`. */
  code: string;
  /** Governorate as PCBS writes it in Arabic, e.g. `طوباس`. */
  governorateAr: string;
  nameAr: string;
  nameEn: string;
}

/** One locality of a census table: the "both sexes" total and its two parts. */
export interface CensusRow {
  code: string;
  /** The English name as printed in the table (only for the report). */
  nameEn: string;
  total: number;
  males: number;
  females: number;
}

/**
 * Reads the locality guide CSV. Columns: serial number, governorate, Arabic
 * name, locality code, English name, notes. Names are trimmed and inner runs of
 * spaces collapsed (the workbook has stray spaces); the spelling is kept.
 */
export function parseLocalityGuide(csv: string): GuideRow[] {
  const rows = parseCsv(csv);
  const header = rows.shift();
  if (header?.[3] !== 'رمز التجمع' || header[4] !== 'Locality Name') {
    throw new Error('The locality guide CSV does not have the expected header.');
  }
  return rows
    .filter((row) => /^\d+$/.test((row[3] ?? '').trim()))
    .map((row) => ({
      code: (row[3] ?? '').trim(),
      governorateAr: clean(row[1]),
      nameAr: clean(row[2]),
      nameEn: clean(row[4]),
    }));
}

const COUNT = String.raw`(\d{1,3}(?:,\d{3})*|-)`;

/**
 * Reads Table 29 of the 2017 census summary ("Population in Palestine by
 * Locality and Sex, 2017"), as `pdftotext -layout` prints it. Columns, left to
 * right: locality name, females, males, both sexes, locality code, Arabic name.
 *
 * The layout splits some rows: the name alone on one line, or the name and the
 * code on one line and the three counts on the next. Governorate subtotals
 * have no code and are ignored. Every row must satisfy females + males = total.
 */
export function parseCensus2017Table29(text: string): Map<string, CensusRow> {
  const full = new RegExp(String.raw`^\s*(.*?)\s*${COUNT}\s+${COUNT}\s+${COUNT}\s+(\d{4,6})\W*$`);
  const countsOnly = new RegExp(String.raw`^\s*${COUNT}\s+${COUNT}\s+${COUNT}\s*$`);
  const nameAndCode = /^\s*(.*?)\s+(\d{4,6})\W*$/;
  const rows = new Map<string, CensusRow>();
  let pendingName = '';
  let pendingCode: string | undefined;

  for (const line of text.split('\n').map(latinPart)) {
    if (!line.trim() || /Table|PCBS|Locality|Both Sexes|Note|Includes/.test(line)) continue;
    let m = full.exec(line);
    if (m) {
      add(rows, g(m, 5), g(m, 1).trim() || pendingName, g(m, 4), g(m, 2), g(m, 3));
      pendingName = '';
      pendingCode = undefined;
      continue;
    }
    m = countsOnly.exec(line);
    if (m) {
      if (pendingCode) add(rows, pendingCode, pendingName, g(m, 3), g(m, 1), g(m, 2));
      pendingName = '';
      pendingCode = undefined;
      continue;
    }
    m = nameAndCode.exec(line);
    if (m && /[A-Za-z]/.test(g(m, 1))) {
      pendingName = g(m, 1).trim();
      pendingCode = g(m, 2);
      continue;
    }
    if (/^\s*[A-Za-z'‘’]/.test(line)) pendingName = line.trim();
  }
  return rows;
}

/**
 * Reads Table 26 of the 2007 West Bank census summary ("Localities in the West
 * Bank by Selected Indicators, 2007"). Each locality is one line: name, housing
 * units, buildings, establishments, average household size, households,
 * population total, then the two sexes, then the locality code.
 */
export function parseCensus2007Table26(text: string): Map<string, CensusRow> {
  const row = new RegExp(
    String.raw`^\s*(\S.*?)\s+${COUNT}\s+${COUNT}\s+${COUNT}\s+([\d.]+|-)\s+${COUNT}` +
      String.raw`\s+${COUNT}\s+${COUNT}\s+${COUNT}\s+(\d{4,6})\b`,
  );
  const rows = new Map<string, CensusRow>();
  for (const line of text.split('\n').map(latinPart)) {
    const m = row.exec(line);
    // The table prints the sexes as "Female, Male"; only the total is used.
    if (m) add(rows, g(m, 10), g(m, 1).trim(), g(m, 7), g(m, 8), g(m, 9));
  }
  return rows;
}

function add(
  rows: Map<string, CensusRow>,
  code: string,
  nameEn: string,
  total: string,
  first: string,
  second: string,
): void {
  const row = { code, nameEn, total: count(total), females: count(first), males: count(second) };
  if (row.females + row.males !== row.total) {
    throw new Error(
      `Locality ${code} (${nameEn}): ${row.females} + ${row.males} is not ${row.total}; ` +
        'the table was not read correctly.',
    );
  }
  if (rows.has(code)) throw new Error(`Locality ${code} appears twice in the table.`);
  rows.set(code, row);
}

/** Group `i` of a match; the patterns above always set the groups they read. */
function g(m: RegExpExecArray, i: number): string {
  return m[i] ?? '';
}

/** `"1,234"` → 1234; PCBS prints `-` for zero. */
function count(text: string): number {
  return text === '-' ? 0 : Number(text.replace(/,/g, ''));
}

/** The line with every non-Latin character (the Arabic column) turned into a space. */
function latinPart(line: string): string {
  return line.replace(/[^\x20-\x7e‘’]/g, ' ').trimEnd();
}

function clean(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

/** RFC 4180 CSV: quoted fields may hold commas, quotes (doubled) and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
