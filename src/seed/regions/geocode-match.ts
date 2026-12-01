import { normalizeName } from '../../modules/village/domain/name-normalizer';
import type { GovernorateBoundary } from './governorate-boundaries';
import { containsPoint } from './governorate-boundaries';

/** One candidate as `POST /villages/{id}/geocode-suggestions` returns it. */
export interface GeocodeCandidate {
  displayName: string;
  latitude: number;
  longitude: number;
  provider: string;
  providerRef: string;
}

/** What the seed knows about the village it geocodes: PCBS names and the OSM boundary. */
export interface GeocodeTarget {
  nameAr: string;
  nameEn: string;
  /** The OSM boundary of the village's governorate (data/osm). */
  boundary: GovernorateBoundary;
}

/** The candidate to accept, or why none was. */
export type GeocodeMatch =
  { candidate: GeocodeCandidate; reason?: undefined } | { candidate?: undefined; reason: string };

/**
 * Chooses the suggestion to accept for a village, or none.
 *
 * The API returns Nominatim's `display_name`: the place's own name first, then
 * its enclosing areas. A candidate is accepted only when
 * - its first part is the village's Arabic or English PCBS name (compared with
 *   the village module's `normalizeName`, so hamza, ta marbuta, invisible marks
 *   and spacing variants count as equal), and
 * - its point lies inside the OpenStreetMap boundary of the village's
 *   governorate. OSM tags the Palestinian governorates `boundary=disputed`, so
 *   they never appear in a West Bank address ("برقة, منطقة ب, الضفة الغربية"):
 *   the address cannot tell two same-named villages apart, the polygon can.
 *
 * Several matches: the first, which is Nominatim's own ranking. Nothing else
 * (distance, place type) is guessed.
 */
export function chooseGeocodeCandidate(
  candidates: readonly GeocodeCandidate[],
  target: GeocodeTarget,
): GeocodeMatch {
  if (candidates.length === 0) return { reason: 'the geocoder found nothing' };
  const names = new Set([normalizeName(target.nameAr), normalizeName(target.nameEn)]);

  const named = candidates.filter((c) => names.has(normalizeName(firstPart(c.displayName))));
  if (named.length === 0) {
    return {
      reason: `no candidate is named ${target.nameAr} / ${target.nameEn}: ${list(candidates)}`,
    };
  }
  const inside = named.find((c) => containsPoint(target.boundary, c.latitude, c.longitude));
  if (!inside) {
    return {
      reason:
        `no candidate named ${target.nameAr} lies inside ${target.boundary.nameEn} ` +
        `(OSM relation ${target.boundary.relationId}): ${list(named)}`,
    };
  }
  return { candidate: inside };
}

function firstPart(displayName: string): string {
  return displayName.split(/[,،]/)[0]?.trim() ?? '';
}

function list(candidates: readonly GeocodeCandidate[]): string {
  return candidates
    .map((c) => `"${c.displayName}" (${c.providerRef}, ${c.latitude}, ${c.longitude})`)
    .join('; ');
}
