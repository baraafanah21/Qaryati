import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryFor,
  containsPoint,
  parseGovernorateBoundaries,
  type GovernorateBoundary,
} from './governorate-boundaries';

// The committed Nominatim answer (data/osm/README.md); no network.
const BOUNDARIES = parseGovernorateBoundaries(
  readFileSync(join(__dirname, '../../../data/osm/governorate-boundaries.json'), 'utf8'),
);

describe('parseGovernorateBoundaries + boundaryFor', () => {
  it('finds the four governorates by the Arabic name the PCBS guide uses', () => {
    expect(
      ['جنين', 'نابلس', 'قلقيلية', 'طوباس'].map((g) => boundaryFor(BOUNDARIES, g).relationId),
    ).toEqual([4733520, 4733523, 4733524, 4733527]);
  });

  it('throws for a governorate without a boundary in the file', () => {
    expect(() => boundaryFor(BOUNDARIES, 'الخليل')).toThrow(/found 0/);
  });
});

describe('containsPoint', () => {
  // The two candidates Nominatim returned for "برقة": Burqa in the Nablus
  // governorate (way/265642951) and Burqa near Ramallah (node/332977221).
  const nablus = () => boundaryFor(BOUNDARIES, 'نابلس');

  it('puts the Nablus Burqa inside the Nablus boundary', () => {
    expect(containsPoint(nablus(), 32.2988882, 35.1952164)).toBe(true);
  });

  it('keeps the Ramallah Burqa out of it', () => {
    expect(containsPoint(nablus(), 31.8952589, 35.2532469)).toBe(false);
  });

  it('excludes a hole of the polygon', () => {
    const ring = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x0, y0],
    ];
    const donut: GovernorateBoundary = {
      relationId: 0,
      nameAr: '',
      nameEn: '',
      polygons: [[ring(0, 0, 10, 10), ring(4, 4, 6, 6)]],
    };
    expect(containsPoint(donut, 2, 2)).toBe(true);
    expect(containsPoint(donut, 5, 5)).toBe(false);
  });
});
