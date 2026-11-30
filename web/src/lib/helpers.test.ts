import { describe, expect, it } from 'vitest';
import { toEventDate } from '../pages/contribute/kinds';
import { safeNext } from '../pages/login/safe-next';
import { readSearch, toApiQuery, writeSearch } from '../pages/search/search-params';
import { parseNumber, toLatinDigits } from './claim-value';
import { formatHistoricalDate, formatNumber } from './format';

describe('search URL state', () => {
  it('round-trips through the URL, page one-based there and zero-based for the API', () => {
    const state = readSearch(
      new URLSearchParams('q=بيت&governorate=nablus&status=DEPOPULATED&page=3'),
    );
    expect(state).toEqual({
      q: 'بيت',
      governorate: 'nablus',
      status: 'DEPOPULATED',
      sort: '',
      page: 3,
    });
    expect(writeSearch(state).toString()).toBe(
      new URLSearchParams('q=بيت&governorate=nablus&status=DEPOPULATED&page=3').toString(),
    );
    expect(toApiQuery(state)).toMatchObject({
      page: 2,
      q: 'بيت',
      settlementStatus: 'DEPOPULATED',
      sort: 'relevance,desc',
    });
  });

  it('ignores values the API would reject', () => {
    const state = readSearch(new URLSearchParams('status=GONE&sort=id,desc&page=-2'));
    expect(state.status).toBe('');
    expect(state.sort).toBe('');
    expect(state.page).toBe(1);
  });

  it('never sends relevance without q', () => {
    expect(toApiQuery(readSearch(new URLSearchParams(''))).sort).toBeUndefined();
  });
});

describe('safeNext', () => {
  it.each([
    ['/villages/lifta/contribute', '/villages/lifta/contribute'],
    [null, '/'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['/login?next=/x', '/'],
  ])('%s -> %s', (next, expected) => {
    expect(safeNext(next)).toBe(expected);
  });
});

describe('numbers typed in Arabic', () => {
  it('reads Arabic-Indic digits', () => {
    expect(toLatinDigits('٢٤٠٠')).toBe('2400');
    expect(parseNumber('١٩٤٥')).toBe(1945);
    expect(parseNumber('  ')).toBeNull();
    expect(parseNumber('abc')).toBeNaN();
  });

  it('formats with Arabic-Indic digits', () => {
    expect(formatNumber(1945)).toBe('١٬٩٤٥');
  });
});

describe('event dates', () => {
  it('builds the first day of the period from what the form asks', () => {
    expect(toEventDate('YEAR', '١٩٤٨')).toBe('1948-01-01');
    expect(toEventDate('DECADE', '1940')).toBe('1940-01-01');
    expect(toEventDate('MONTH', '1948-05')).toBe('1948-05-01');
    expect(toEventDate('DAY', '1948-05-15')).toBe('1948-05-15');
    expect(toEventDate('YEAR', '')).toBe('');
  });

  it('shows a date no more exactly than its precision', () => {
    expect(formatHistoricalDate('1900-01-01', 'CENTURY')).toBe('القرن ١٩');
    expect(formatHistoricalDate('1940-01-01', 'DECADE')).toBe('عقد ١٩٤٠');
  });
});
