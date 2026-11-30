import type { Schemas } from '../api/client';
import {
  COUNT_TYPE,
  CULTURAL_CATEGORY,
  ERA,
  FACILITY_TYPE,
  LANDMARK_TYPE,
  LOCATION_PRECISION,
  MEASURE_KIND,
  NAME_TYPE,
  RELATION_TYPE,
  SIGNIFICANCE,
} from '../api/labels';
import {
  formatCoordinates,
  formatHistoricalDate,
  formatNumber,
  formatYear,
  shortId,
} from './format';

export type ClaimType = Schemas['ClaimResponse']['claimType'];

/** The fact list item each claim type has (`GET /villages/{id}/<facts>`). */
export interface FactByType {
  VILLAGE_NAME: Schemas['VillageNameResponse'];
  NAME_ORIGIN: Schemas['NameOriginResponse'];
  AFFILIATION: Schemas['AffiliationResponse'];
  LOCATION: Schemas['LocationResponse'];
  MEASURE: Schemas['MeasureResponse'];
  RELATION: Schemas['RelationResponse'];
  POPULATION: Schemas['PopulationRecordResponse'];
  HISTORY_OVERVIEW: Schemas['HistoryOverviewResponse'];
  HISTORICAL_EVENT: Schemas['HistoricalEventResponse'];
  LANDMARK: Schemas['LandmarkResponse'];
  CULTURAL_ITEM: Schemas['CulturalItemResponse'];
  VILLAGE_PRODUCT: Schemas['VillageProductResponse'];
  FACILITY: Schemas['FacilityResponse'];
}

export type AnyFact = FactByType[ClaimType];

/** The read path listing a village's facts of each claim type (with `?includeUnverified=true`). */
export const FACT_PATH = {
  VILLAGE_NAME: '/api/v1/villages/{id}/names',
  NAME_ORIGIN: '/api/v1/villages/{id}/name-origins',
  AFFILIATION: '/api/v1/villages/{id}/affiliations',
  LOCATION: '/api/v1/villages/{id}/location',
  MEASURE: '/api/v1/villages/{id}/measures',
  RELATION: '/api/v1/villages/{id}/relations',
  POPULATION: '/api/v1/villages/{id}/population',
  HISTORY_OVERVIEW: '/api/v1/villages/{id}/history',
  HISTORICAL_EVENT: '/api/v1/villages/{id}/events',
  LANDMARK: '/api/v1/villages/{id}/landmarks',
  CULTURAL_ITEM: '/api/v1/villages/{id}/cultural-items',
  VILLAGE_PRODUCT: '/api/v1/villages/{id}/products',
  FACILITY: '/api/v1/villages/{id}/facilities',
} as const satisfies Record<ClaimType, string>;

/** Names for ids a fact only references (admin units, other villages). */
export interface Lookups {
  adminUnitName?: (id: string) => string | undefined;
  villageName?: (id: string) => string | undefined;
}

function clip(text: string, max = 90): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** A one-line Arabic description of a fact's value, for queues and confirmations. */
export function describeFact(type: ClaimType, fact: AnyFact, lookups: Lookups = {}): string {
  switch (type) {
    case 'VILLAGE_NAME': {
      const f = fact as FactByType['VILLAGE_NAME'];
      return `${f.name} · ${NAME_TYPE[f.nameType]} (${f.lang})`;
    }
    case 'NAME_ORIGIN': {
      const f = fact as FactByType['NAME_ORIGIN'];
      return f.originLanguage ? `${f.meaning} · ${f.originLanguage}` : f.meaning;
    }
    case 'AFFILIATION': {
      const f = fact as FactByType['AFFILIATION'];
      return lookups.adminUnitName?.(f.adminUnitId) ?? `وحدة إدارية ${shortId(f.adminUnitId)}`;
    }
    case 'LOCATION': {
      const f = fact as FactByType['LOCATION'];
      return `${formatCoordinates(f.latitude, f.longitude)} · ${LOCATION_PRECISION[f.precision]}`;
    }
    case 'MEASURE': {
      const f = fact as FactByType['MEASURE'];
      return `${MEASURE_KIND[f.kind].label}: ${formatNumber(f.value)} ${MEASURE_KIND[f.kind].unit}`;
    }
    case 'RELATION': {
      const f = fact as FactByType['RELATION'];
      const name = lookups.villageName?.(f.relatedVillageId) ?? shortId(f.relatedVillageId);
      return `${RELATION_TYPE[f.relationType]} ${name}`;
    }
    case 'POPULATION': {
      const f = fact as FactByType['POPULATION'];
      return `${formatNumber(f.population)} نسمة · ${formatYear(f.referenceYear)} · ${COUNT_TYPE[f.countType]}`;
    }
    case 'HISTORY_OVERVIEW':
      return clip((fact as FactByType['HISTORY_OVERVIEW']).summary);
    case 'HISTORICAL_EVENT': {
      const f = fact as FactByType['HISTORICAL_EVENT'];
      return `${f.title} · ${formatHistoricalDate(f.startDate, f.datePrecision)}`;
    }
    case 'LANDMARK': {
      const f = fact as FactByType['LANDMARK'];
      return `${f.name} · ${LANDMARK_TYPE[f.landmarkType]}${f.era ? ` · ${ERA[f.era]}` : ''}`;
    }
    case 'CULTURAL_ITEM': {
      const f = fact as FactByType['CULTURAL_ITEM'];
      return `${f.name} · ${CULTURAL_CATEGORY[f.category]}`;
    }
    case 'VILLAGE_PRODUCT': {
      const f = fact as FactByType['VILLAGE_PRODUCT'];
      return `${f.product.nameAr} · ${SIGNIFICANCE[f.significance]}`;
    }
    case 'FACILITY': {
      const f = fact as FactByType['FACILITY'];
      return `${f.name} · ${FACILITY_TYPE[f.facilityType]}`;
    }
  }
}

/** Latin digits for numbers typed with Arabic-Indic or Persian digits (٢٤٠٠ → 2400). */
export function toLatinDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫]/g, '.')
    .replace(/[٬,\s]/g, '');
}

/** A typed number, or null for an empty box. Not-a-number stays NaN so the API reports the field. */
export function parseNumber(text: string): number | null {
  const latin = toLatinDigits(text.trim());
  return latin === '' ? null : Number(latin);
}
