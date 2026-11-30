import type { Schemas } from '../../api/client';

type SettlementStatus = Schemas['VillageSummary']['settlementStatus'];

/** The search as the URL holds it, so a search can be shared. */
export interface SearchState {
  q: string;
  governorate: string;
  status: SettlementStatus | '';
  sort: string;
  page: number;
}

/**
 * Sort options: the API's allow-list (nameAr, nameEn, createdAt, relevance;
 * relevance only with q). The empty value is the API's default:
 * relevance with q, the Arabic name without.
 */
export const SORT_OPTIONS: { value: string; label: string; needsQuery?: boolean }[] = [
  { value: '', label: 'الأقرب للبحث', needsQuery: true },
  { value: 'nameAr,asc', label: 'الاسم العربي' },
  { value: 'nameEn,asc', label: 'الاسم الإنجليزي' },
  { value: 'createdAt,desc', label: 'الأحدث إضافة' },
];

const STATUSES: SettlementStatus[] = ['INHABITED', 'DEPOPULATED', 'MERGED'];
const SORTS = new Set(SORT_OPTIONS.map((o) => o.value));

export function readSearch(params: URLSearchParams): SearchState {
  const status = params.get('status') ?? '';
  const sort = params.get('sort') ?? '';
  const page = Number(params.get('page') ?? '1');
  return {
    q: (params.get('q') ?? '').slice(0, 100),
    governorate: params.get('governorate') ?? '',
    status: (STATUSES as string[]).includes(status) ? (status as SettlementStatus) : '',
    sort: SORTS.has(sort) ? sort : '',
    // One-based in the URL (people read it); the API's page is zero-based.
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

export function writeSearch(state: SearchState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.governorate) params.set('governorate', state.governorate);
  if (state.status) params.set('status', state.status);
  if (state.sort) params.set('sort', state.sort);
  if (state.page > 1) params.set('page', String(state.page));
  return params;
}

export const PAGE_SIZE = 10;

/** The query of `GET /villages` for a search state. */
export function toApiQuery(state: SearchState) {
  return {
    page: state.page - 1,
    size: PAGE_SIZE,
    ...(state.q ? { q: state.q } : {}),
    ...(state.governorate ? { governorate: state.governorate } : {}),
    ...(state.status ? { settlementStatus: state.status } : {}),
    // Without q the API has no relevance; its default (Arabic name) applies.
    ...(state.sort ? { sort: state.sort } : !state.q ? {} : { sort: 'relevance,desc' }),
  };
}
