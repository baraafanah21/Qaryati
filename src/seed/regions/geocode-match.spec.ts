import { chooseGeocodeCandidate, type GeocodeCandidate } from './geocode-match';
import type { GovernorateBoundary } from './governorate-boundaries';

const candidate = (
  displayName: string,
  latitude: number,
  longitude: number,
  providerRef = 'node/1',
): GeocodeCandidate => ({ displayName, latitude, longitude, provider: 'nominatim', providerRef });

/** A square from (32.0, 35.0) to (32.5, 35.5): enough to test the rule, not a real boundary. */
const SQUARE: GovernorateBoundary = {
  relationId: 1,
  nameAr: 'محافظة طوباس',
  nameEn: 'Tubas Governorate',
  polygons: [
    [
      [
        [35.0, 32.0],
        [35.5, 32.0],
        [35.5, 32.5],
        [35.0, 32.5],
        [35.0, 32.0],
      ],
    ],
  ],
};
const TAMMUN = { nameAr: 'طمون', nameEn: 'Tammun', boundary: SQUARE };

describe('chooseGeocodeCandidate', () => {
  it('accepts a candidate named like the village inside the governorate boundary', () => {
    const match = chooseGeocodeCandidate(
      [candidate('طمون, منطقة أ, الضفة الغربية, Palestinian Territories', 32.29, 35.38, 'node/7')],
      TAMMUN,
    );
    expect(match.candidate?.providerRef).toBe('node/7');
  });

  it('compares names with the village normalizer (direction marks, English)', () => {
    expect(
      chooseGeocodeCandidate([candidate('‎طمون‎, منطقة أ', 32.3, 35.4)], TAMMUN).candidate,
    ).toBeDefined();
    expect(
      chooseGeocodeCandidate([candidate('Tammun, Area A', 32.3, 35.4)], TAMMUN).candidate,
    ).toBeDefined();
  });

  it('refuses a same-named place outside the boundary', () => {
    const match = chooseGeocodeCandidate([candidate('طمون, منطقة ب', 31.9, 35.25)], TAMMUN);
    expect(match.candidate).toBeUndefined();
    expect(match.reason).toMatch(/lies inside Tubas Governorate \(OSM relation 1\)/);
  });

  it('refuses a candidate whose own name differs, even inside the boundary', () => {
    const match = chooseGeocodeCandidate([candidate('طريق طمون, منطقة أ', 32.3, 35.4)], TAMMUN);
    expect(match.reason).toMatch(/no candidate is named/);
  });

  it('takes the first match inside the boundary, in Nominatim order', () => {
    const match = chooseGeocodeCandidate(
      [
        candidate('طمون, منطقة ب', 31.9, 35.25, 'node/1'),
        candidate('طمون, منطقة أ', 32.3, 35.4, 'node/2'),
        candidate('طمون, منطقة أ', 32.31, 35.41, 'node/3'),
      ],
      TAMMUN,
    );
    expect(match.candidate?.providerRef).toBe('node/2');
  });

  it('explains an empty answer', () => {
    expect(chooseGeocodeCandidate([], TAMMUN).reason).toBe('the geocoder found nothing');
  });
});
