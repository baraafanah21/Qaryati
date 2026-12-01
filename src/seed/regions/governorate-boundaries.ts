import { normalizeName } from '../../modules/village/domain/name-normalizer';

/** `[longitude, latitude]`, GeoJSON order. */
type Position = [number, number];
/** Outer ring first, then holes. */
type Rings = Position[][];

/** One governorate boundary from OpenStreetMap (data/osm/governorate-boundaries.json). */
export interface GovernorateBoundary {
  relationId: number;
  /** OSM `name:ar`, e.g. `محافظة نابلس`. */
  nameAr: string;
  /** OSM `name:en`, e.g. `Nablus Governorate`. */
  nameEn: string;
  polygons: Rings[];
}

/**
 * Reads a Nominatim `/lookup?...&polygon_geojson=1&namedetails=1` answer: one
 * entry per OSM relation, with a `Polygon` or `MultiPolygon` geometry.
 */
export function parseGovernorateBoundaries(json: string): GovernorateBoundary[] {
  const entries = JSON.parse(json) as {
    osm_type: string;
    osm_id: number;
    namedetails?: Record<string, string>;
    geojson: { type: string; coordinates: unknown };
  }[];
  return entries.map((entry) => {
    if (entry.osm_type !== 'relation') throw new Error(`OSM ${entry.osm_type} is not a relation.`);
    const { type, coordinates } = entry.geojson;
    let polygons: Rings[];
    if (type === 'Polygon') polygons = [coordinates as Rings];
    else if (type === 'MultiPolygon') polygons = coordinates as Rings[];
    else throw new Error(`OSM relation ${entry.osm_id} has a ${type}, not a polygon.`);
    const names = entry.namedetails ?? {};
    return {
      relationId: entry.osm_id,
      nameAr: names['name:ar'] ?? names.name ?? '',
      nameEn: names['name:en'] ?? '',
      polygons,
    };
  });
}

/**
 * The boundary whose Arabic name is "محافظة <governorate>" for the governorate
 * as the PCBS guide writes it (`نابلس`), compared with `normalizeName`, so the
 * invisible direction mark OSM has after `طوباس` does not matter.
 */
export function boundaryFor(
  boundaries: readonly GovernorateBoundary[],
  governorateAr: string,
): GovernorateBoundary {
  const wanted = normalizeName(`محافظة ${governorateAr}`);
  const found = boundaries.filter((b) => normalizeName(b.nameAr) === wanted);
  if (found.length !== 1) {
    throw new Error(
      `Expected one OSM boundary named محافظة ${governorateAr}, found ${found.length}.`,
    );
  }
  return found[0] as GovernorateBoundary;
}

/**
 * Whether the point lies inside the boundary: inside an outer ring and outside
 * its holes (even-odd ray casting). A point exactly on an edge may fall either
 * way; village points are never there in practice.
 */
export function containsPoint(
  boundary: GovernorateBoundary,
  latitude: number,
  longitude: number,
): boolean {
  return boundary.polygons.some((rings) => {
    const [outer, ...holes] = rings;
    if (!outer || !inRing(outer, longitude, latitude)) return false;
    return !holes.some((hole) => inRing(hole, longitude, latitude));
  });
}

function inRing(ring: readonly Position[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i] as Position;
    const [xj, yj] = ring[j] as Position;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
