import type { Schemas } from '../../api/client';
import { parseNumber } from '../../lib/claim-value';

type Precision = Schemas['ProfileHistoricalEvent']['datePrecision'];

/** The kinds of fact the contribute form offers, as they appear in `?kind=`. */
export const CONTRIBUTE_KINDS = ['population', 'name', 'landmark', 'event', 'product'] as const;
export type ContributeKind = (typeof CONTRIBUTE_KINDS)[number];

export const KIND_LABEL: Record<ContributeKind, string> = {
  population: 'سكان',
  name: 'اسم',
  landmark: 'معلم',
  event: 'حدث تاريخي',
  product: 'منتج',
};

export const KIND_TITLE: Record<ContributeKind, string> = {
  population: 'أضف سجل سكان',
  name: 'أضف اسماً',
  landmark: 'أضف معلماً',
  event: 'أضف حدثاً تاريخياً',
  product: 'أضف منتجاً',
};

/** The claim type each form kind creates (for completeness links). */
export const KIND_OF_CLAIM_TYPE: Partial<
  Record<Schemas['ClaimResponse']['claimType'], ContributeKind>
> = {
  POPULATION: 'population',
  VILLAGE_NAME: 'name',
  LANDMARK: 'landmark',
  HISTORICAL_EVENT: 'event',
  VILLAGE_PRODUCT: 'product',
};

export function isContributeKind(value: string | null): value is ContributeKind {
  return (CONTRIBUTE_KINDS as readonly string[]).includes(value ?? '');
}

/**
 * A calendar date (`YYYY-MM-DD`) from what the form asks for at each
 * precision: a full date, a month, or just a year (the first day of it).
 * The API decides whether the date fits its precision.
 */
export function toEventDate(precision: Precision, value: string): string {
  const v = value.trim();
  if (!v) return '';
  if (precision === 'DAY') return v;
  if (precision === 'MONTH') return `${v}-01`;
  const year = parseNumber(v);
  if (year === null || Number.isNaN(year)) return v;
  return `${String(year).padStart(4, '0')}-01-01`;
}
