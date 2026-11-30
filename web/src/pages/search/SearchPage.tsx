import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState, type SubmitEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, unwrap, type Schemas } from '../../api/client';
import { SETTLEMENT_STATUS } from '../../api/labels';
import { ErrorMessage } from '../../components/feedback';
import { PinMap, type Pin } from '../../components/PinMap';
import { formatNumber } from '../../lib/format';
import { useDebounced } from '../../lib/use-debounced';
import {
  readSearch,
  SORT_OPTIONS,
  toApiQuery,
  writeSearch,
  type SearchState,
} from './search-params';
import '../../styles/map.css';
import './search.css';

type Village = Schemas['VillageSummary'];

const STATUS_FILTERS: { value: SearchState['status']; label: string }[] = [
  { value: '', label: 'الكل' },
  { value: 'INHABITED', label: SETTLEMENT_STATUS.INHABITED },
  { value: 'DEPOPULATED', label: SETTLEMENT_STATUS.DEPOPULATED },
  { value: 'MERGED', label: SETTLEMENT_STATUS.MERGED },
];

function pinVariant(village: Village): Pin['variant'] {
  return village.settlementStatus === 'INHABITED' ? 'filled' : 'hollow';
}

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const state = readSearch(params);
  const ids = { q: useId(), gov: useId(), sort: useId() };

  // The box is local while typing; the URL follows after a pause.
  const [draft, setDraft] = useState(state.q);
  const debounced = useDebounced(draft.trim());
  const lastUrlQ = useRef(state.q);

  const update = (patch: Partial<SearchState>, replace = false) => {
    const next = { ...state, page: 1, ...patch };
    setParams(writeSearch(next), { replace });
  };

  useEffect(() => {
    if (debounced !== state.q && debounced !== lastUrlQ.current) {
      lastUrlQ.current = debounced;
      update({ q: debounced }, true);
    }
    // Only the debounced text drives this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  // Back/forward or a header search changes the URL: show its query in the box.
  useEffect(() => {
    if (state.q !== lastUrlQ.current) {
      lastUrlQ.current = state.q;
      setDraft(state.q);
    }
  }, [state.q]);

  const governorates = useQuery({
    queryKey: ['admin-units', 'GOVERNORATE', 'CURRENT'],
    staleTime: Infinity,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin-units', {
          params: { query: { type: 'GOVERNORATE', era: 'CURRENT' } },
        }),
      ),
  });

  const apiQuery = toApiQuery(state);
  const results = useQuery({
    queryKey: ['villages', apiQuery],
    placeholderData: keepPreviousData,
    queryFn: () => unwrap(api.GET('/api/v1/villages', { params: { query: apiQuery } })),
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLLIElement>());

  const villages = useMemo(() => results.data?.content ?? [], [results.data]);
  const pins = useMemo<Pin[]>(
    () =>
      villages.flatMap((v) =>
        v.location
          ? [
              {
                id: v.id,
                latitude: v.location.latitude,
                longitude: v.location.longitude,
                label: v.displayNameAr,
                variant: pinVariant(v),
              },
            ]
          : [],
      ),
    [villages],
  );

  const selectFromMap = (id: string | null) => {
    setSelectedId(id);
    if (id) cardRefs.current.get(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    lastUrlQ.current = draft.trim();
    update({ q: draft.trim() });
  };

  const page = results.data?.page;
  const totalPages = page?.totalPages ?? 0;
  const sortOptions = SORT_OPTIONS.filter((o) => !o.needsQuery || state.q);
  const sortValue = !state.q && state.sort === '' ? 'nameAr,asc' : state.sort;

  return (
    <div className="search-page">
      <section className="container search-hero">
        <h1 className="page-title">ذاكرة القرى الفلسطينية، موثّقة بمصادرها</h1>
        <p className="search-hero__lead">
          ابحث عن قرية بأي اسم عرفته به، وشاهد موقعها وتاريخها وسكانها وتراثها. كل معلومة مرتبطة
          بمصدرها، وراجعها محرر قبل نشرها.
        </p>
      </section>

      <div className="container search-layout">
        <section aria-label="البحث والنتائج" className="search-results">
          <form role="search" className="card search-form" onSubmit={submit}>
            <label htmlFor={ids.q} className="label">
              ابحث باسم القرية
            </label>
            <div className="search-form__row">
              <input
                id={ids.q}
                className="input"
                type="search"
                value={draft}
                maxLength={100}
                placeholder="مثلاً: لفتا، Lifta، بتير"
                onChange={(event) => setDraft(event.target.value)}
              />
              <button type="submit" className="btn btn--primary">
                بحث
              </button>
            </div>
            <p className="hint">البحث يتسامح مع اختلاف التهجئة والأسماء التاريخية.</p>
            <div className="search-form__filters">
              <label htmlFor={ids.gov} className="visually-hidden">
                المحافظة
              </label>
              <select
                id={ids.gov}
                className="select search-form__gov"
                value={state.governorate}
                onChange={(event) => update({ governorate: event.target.value })}
              >
                <option value="">كل المحافظات</option>
                {governorates.data?.map((unit) => (
                  <option key={unit.id} value={unit.code}>
                    {unit.nameAr}
                  </option>
                ))}
              </select>
              <div role="group" aria-label="حالة القرية" className="row">
                {STATUS_FILTERS.map((filter) => (
                  <button
                    key={filter.value || 'all'}
                    type="button"
                    className="toggle"
                    aria-pressed={state.status === filter.value}
                    onClick={() => update({ status: filter.value })}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
          </form>

          <div className="search-results__head">
            <h2 className="search-results__title">
              النتائج
              {page && (
                <span className="search-results__count" aria-live="polite">
                  {' '}
                  · {formatNumber(page.totalElements)} قرية
                </span>
              )}
            </h2>
            <label htmlFor={ids.sort} className="search-results__sort">
              ترتيب
              <select
                id={ids.sort}
                className="select select--compact"
                value={sortValue}
                onChange={(event) => update({ sort: event.target.value })}
              >
                {sortOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {results.isPending ? (
            <ul className="village-list" aria-busy="true" aria-label="جارٍ التحميل">
              {Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="village-card village-card--skeleton">
                  <span className="skeleton village-card__avatar" />
                  <span className="stack" style={{ flex: 1, ['--gap' as string]: '8px' }}>
                    <span className="skeleton" style={{ height: 18, width: '55%' }} />
                    <span className="skeleton" style={{ height: 14, width: '35%' }} />
                  </span>
                </li>
              ))}
            </ul>
          ) : results.isError ? (
            <div className="state">
              <ErrorMessage error={results.error} />
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => void results.refetch()}
              >
                حاول مرة ثانية
              </button>
            </div>
          ) : villages.length === 0 ? (
            <div className="state">
              <h3>ما لقينا قرى بهذا البحث</h3>
              <p className="muted small">
                جرّب اسماً آخر أو تهجئة ثانية، أو احذف الفلاتر. الأسماء التاريخية والإنجليزية بتنفع
                كمان.
              </p>
              {(state.q || state.governorate || state.status) && (
                <button
                  type="button"
                  className="btn btn--outline"
                  onClick={() => {
                    setDraft('');
                    lastUrlQ.current = '';
                    setParams(new URLSearchParams());
                  }}
                >
                  امسح البحث والفلاتر
                </button>
              )}
            </div>
          ) : (
            <ul className="village-list" aria-busy={results.isFetching}>
              {villages.map((village) => {
                const active = village.id === selectedId || village.id === hoverId;
                return (
                  <li
                    key={village.id}
                    ref={(el) => {
                      if (el) cardRefs.current.set(village.id, el);
                      else cardRefs.current.delete(village.id);
                    }}
                    className={`village-card${active ? ' village-card--active' : ''}`}
                    onMouseEnter={() => setHoverId(village.id)}
                    onMouseLeave={() => setHoverId(null)}
                  >
                    <span
                      className={`village-card__avatar village-card__avatar--${pinVariant(village)}`}
                      aria-hidden="true"
                    >
                      {village.displayNameAr.charAt(0)}
                    </span>
                    <span className="village-card__body">
                      <Link
                        className="village-card__link"
                        to={`/villages/${village.slug}`}
                        onFocus={() => setHoverId(village.id)}
                        onBlur={() => setHoverId(null)}
                      >
                        <span className="village-card__name">{village.displayNameAr}</span>
                        {village.displayNameEn && (
                          <span className="village-card__en" lang="en" dir="ltr">
                            {village.displayNameEn}
                          </span>
                        )}
                      </Link>
                      <span className="village-card__meta">
                        {village.location ? 'على الخريطة' : 'بدون موقع منشور'}
                        {village.publicationStatus !== 'PUBLISHED' && ' · غير منشورة'}
                      </span>
                    </span>
                    <span
                      className={`chip ${village.settlementStatus === 'INHABITED' ? 'chip--verified' : 'chip--outline'}`}
                    >
                      {SETTLEMENT_STATUS[village.settlementStatus]}
                    </span>
                    {village.location && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--icon village-card__locate"
                        aria-pressed={village.id === selectedId}
                        aria-label={`أظهر ${village.displayNameAr} على الخريطة`}
                        onClick={() => setSelectedId(village.id === selectedId ? null : village.id)}
                      >
                        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                          <path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
                        </svg>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {totalPages > 1 && (
            <nav aria-label="الصفحات" className="pager">
              <span className="small muted">
                صفحة {formatNumber(state.page)} من {formatNumber(totalPages)}
              </span>
              <span className="row">
                <button
                  type="button"
                  className="btn btn--outline btn--small"
                  disabled={state.page <= 1}
                  onClick={() => update({ page: state.page - 1 })}
                >
                  السابق
                </button>
                <button
                  type="button"
                  className="btn btn--green-outline btn--small"
                  disabled={state.page >= totalPages}
                  onClick={() => update({ page: state.page + 1 })}
                >
                  التالي
                </button>
              </span>
            </nav>
          )}
        </section>

        <section aria-label="الخريطة" className="search-map">
          <PinMap
            label="خريطة نتائج البحث"
            pins={pins}
            selectedId={selectedId ?? hoverId}
            onSelect={selectFromMap}
            renderPopup={(pin) => {
              const village = villages.find((v) => v.id === pin.id);
              if (!village) return null;
              return (
                <div className="map-popup">
                  <strong className="map-popup__title">{village.displayNameAr}</strong>
                  {village.displayNameEn && (
                    <span className="muted" lang="en" dir="ltr">
                      {village.displayNameEn}
                    </span>
                  )}
                  <span className="small">{SETTLEMENT_STATUS[village.settlementStatus]}</span>
                  <Link className="btn btn--primary btn--small" to={`/villages/${village.slug}`}>
                    افتح صفحة القرية
                  </Link>
                </div>
              );
            }}
          />
          <div className="map-legend" aria-label="مفتاح الخريطة">
            <span className="map-legend__item">
              <span className="map-legend__swatch" aria-hidden="true" />
              قرية مأهولة
            </span>
            <span className="map-legend__item">
              <span className="map-legend__swatch map-legend__swatch--hollow" aria-hidden="true" />
              قرية مهجّرة أو مدمجة
            </span>
            {villages.length > pins.length && (
              <span>
                {formatNumber(villages.length - pins.length)} من نتائج هذه الصفحة بدون موقع منشور
              </span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
