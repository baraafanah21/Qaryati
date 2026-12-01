#!/usr/bin/env node
// Prints the first sheet of an .xlsx file as CSV (RFC 4180, UTF-8), with every
// cell exactly as stored. Used once to turn PCBS's locality guide into a text
// file the seed reads and a reviewer can diff (data/pcbs/README.md).
//
// No dependency on purpose: an .xlsx is a zip of XML files, and Node's zlib
// inflates zip entries. Only what the PCBS workbook uses is supported: shared
// strings, inline strings and numbers, no formulas.
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/pcbs/xlsx-to-csv.mjs <file.xlsx>');
  process.exit(2);
}
const zip = readFileSync(file);

/** The zip entries by name, read from the central directory. */
function entries(buffer) {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('not a zip file');
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  const map = new Map();
  for (let i = 0; i < count; i += 1) {
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    map.set(name, { method, size, local });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return map;
}

const files = entries(zip);
function read(name) {
  const entry = files.get(name);
  if (!entry) return undefined;
  const start =
    entry.local + 30 + zip.readUInt16LE(entry.local + 26) + zip.readUInt16LE(entry.local + 28);
  const data = zip.subarray(start, start + entry.size);
  return (entry.method === 0 ? data : inflateRawSync(data)).toString('utf8');
}

const xmlText = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
const texts = (xml) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => xmlText(m[1]));

const shared = [...(read('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
  (m) => texts(m[1]).join(''),
);
const sheet = read('xl/worksheets/sheet1.xml');
if (!sheet) throw new Error('xl/worksheets/sheet1.xml is missing');

const column = (ref) =>
  [...ref.replace(/\d+$/, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const csvCell = (value) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

for (const row of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
  const cells = [];
  for (const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const ref = /\br="([A-Z]+\d+)"/.exec(cell[1])?.[1];
    if (!ref) continue;
    const type = /\bt="([^"]+)"/.exec(cell[1])?.[1];
    const body = cell[2] ?? '';
    const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
    let value = '';
    if (type === 's' && raw !== undefined) value = shared[Number(raw)];
    else if (type === 'inlineStr') value = texts(body).join('');
    else if (raw !== undefined) value = xmlText(raw);
    cells[column(ref)] = value;
  }
  if (cells.length > 0) {
    process.stdout.write(`${Array.from(cells, (v) => csvCell(v ?? '')).join(',')}\n`);
  }
}
