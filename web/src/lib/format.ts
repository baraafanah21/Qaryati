import type { Schemas } from '../api/client';
import { DATE_PRECISION } from '../api/labels';

/** Arabic-Indic digits, as the mockups write numbers. */
const numberFormat = new Intl.NumberFormat('ar-u-nu-arab');
const yearFormat = new Intl.NumberFormat('ar-u-nu-arab', { useGrouping: false });
const percentFormat = new Intl.NumberFormat('ar-u-nu-arab', { maximumFractionDigits: 1 });
const relativeFormat = new Intl.RelativeTimeFormat('ar-u-nu-arab', { numeric: 'auto' });
const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', { dateStyle: 'medium' });
const monthFormat = new Intl.DateTimeFormat('ar-u-nu-arab', { year: 'numeric', month: 'long' });

export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

export function formatYear(year: number): string {
  return year < 0 ? `${yearFormat.format(-year)} ق.م` : yearFormat.format(year);
}

export function formatPercent(value: number): string {
  return `${percentFormat.format(value)}٪`;
}

/** A date-time as "قبل ساعتين", "أمس", "قبل ٣ أيام". */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const seconds = (new Date(iso).getTime() - now.getTime()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relativeFormat.format(Math.round(seconds / size), unit);
  }
  return relativeFormat.format(0, 'minute');
}

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

/**
 * A calendar date (`YYYY-MM-DD`) at the precision the source gives: a year,
 * "the 1940s", "the 16th century", never more exact than the source.
 */
export function formatHistoricalDate(
  date: string,
  precision: Schemas['ProfileHistoricalEvent']['datePrecision'],
): string {
  const [yearText = '0', month = '1', day = '1'] = date.split('-');
  const year = Number(yearText);
  switch (precision) {
    case 'CENTURY':
      return `القرن ${yearFormat.format(Math.floor((year - 1) / 100) + 1)}`;
    case 'DECADE':
      return `عقد ${formatYear(Math.floor(year / 10) * 10)}`;
    case 'YEAR':
      return formatYear(year);
    case 'MONTH':
      return monthFormat.format(new Date(Date.UTC(year, Number(month) - 1, 1)));
    case 'DAY':
      return dateFormat.format(new Date(Date.UTC(year, Number(month) - 1, Number(day))));
  }
}

export function precisionLabel(
  precision: Schemas['ProfileHistoricalEvent']['datePrecision'],
): string {
  return `دقة: ${DATE_PRECISION[precision]}`;
}

/** Coordinates as written on maps: Latin digits, left to right, five decimals at most. */
export function formatCoordinates(latitude: number, longitude: number): string {
  return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
}

export function formatDistance(meters: number): string {
  return meters >= 1000
    ? `${numberFormat.format(Math.round(meters / 100) / 10)} كم`
    : `${numberFormat.format(Math.round(meters))} م`;
}

/** The first eight characters of a UUID, for showing an id people can compare. */
export function shortId(id: string): string {
  return id.slice(0, 8);
}
