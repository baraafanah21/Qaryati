import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, unwrap, type Schemas } from '../../api/client';
import { hasCode } from '../../api/errors';
import {
  CLAIM_TYPE,
  COUNT_TYPE,
  CULTURAL_CATEGORY,
  ERA,
  ERA_OF_UNIT,
  FACILITY_TYPE,
  LANDMARK_TYPE,
  LOCATION_PRECISION,
  MEASURE_KIND,
  NAME_TYPE,
  RELATION_TYPE,
  SETTLEMENT_STATUS,
  SIGNIFICANCE,
  UNIT_TYPE,
  keysOf,
} from '../../api/labels';
import { canReview, useAuth } from '../../auth/auth-context';
import { ErrorMessage, NoFact, Reliability, SourceNote } from '../../components/feedback';
import { PinMap, type Pin } from '../../components/PinMap';
import {
  formatCoordinates,
  formatDistance,
  formatHistoricalDate,
  formatNumber,
  formatPercent,
  formatYear,
  precisionLabel,
} from '../../lib/format';
import { NotFoundPage } from '../NotFoundPage';
import { KIND_OF_CLAIM_TYPE } from '../contribute/kinds';
import { PopulationChart } from './PopulationChart';
import '../../styles/map.css';
import './village.css';

type Profile = Schemas['VillageProfileResponse'];
type ProfileSource = Schemas['ProfileSource'];

/** Every source a profile cites, once, with how many facts use it. */
function collectSources(profile: Profile): { source: ProfileSource; facts: number }[] {
  const facts: { source: ProfileSource }[] = [
    ...profile.names,
    ...(profile.origin ? [profile.origin] : []),
    ...profile.affiliations,
    ...(profile.location ? [profile.location] : []),
    ...profile.measures,
    ...profile.relations,
    ...profile.population.history,
    ...(profile.heritage.history ? [profile.heritage.history] : []),
    ...profile.heritage.events,
    ...profile.heritage.landmarks,
    ...profile.heritage.culturalItems,
    ...profile.economy.products,
    ...profile.economy.facilities,
  ];
  const byId = new Map<string, { source: ProfileSource; facts: number }>();
  for (const { source } of facts) {
    const entry = byId.get(source.id) ?? { source, facts: 0 };
    entry.facts += 1;
    byId.set(source.id, entry);
  }
  return [...byId.values()].sort((a, b) => b.source.reliability - a.source.reliability);
}

function currentGovernorate(profile: Profile) {
  return profile.affiliations.find(
    (a) => a.adminUnit.unitType === 'GOVERNORATE' && a.adminUnit.era === 'CURRENT',
  )?.adminUnit;
}

const SECTIONS = [
  { id: 'population', label: 'السكان' },
  { id: 'history', label: 'التاريخ' },
  { id: 'landmarks', label: 'المعالم' },
  { id: 'culture', label: 'التراث' },
  { id: 'economy', label: 'الاقتصاد' },
  { id: 'nearby', label: 'القرى القريبة' },
  { id: 'sources', label: 'المصادر' },
];

export function VillagePage() {
  const { slug = '' } = useParams();
  const { user } = useAuth();
  const reviewer = canReview(user);
  const [showAllPopulation, setShowAllPopulation] = useState(false);
  const [showAllSources, setShowAllSources] = useState(false);

  const profileQuery = useQuery({
    queryKey: ['village-profile', slug],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/villages/{idOrSlug}/profile', { params: { path: { idOrSlug: slug } } }),
      ),
  });
  const villageId = profileQuery.data?.village.id;

  const nearby = useQuery({
    queryKey: ['village-nearby', villageId],
    enabled: !!villageId && !!profileQuery.data?.village.location,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/villages/{id}/nearby', {
          params: { path: { id: villageId ?? '' }, query: { limit: 8 } },
        }),
      ),
  });

  const stats = useQuery({
    queryKey: ['population-stats', villageId],
    enabled: !!villageId,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/villages/{id}/population/stats', {
          params: { path: { id: villageId ?? '' } },
        }),
      ),
  });

  // EDITOR and ADMIN only: the API answers 403 to everyone else.
  const completeness = useQuery({
    queryKey: ['private', 'completeness', villageId],
    enabled: !!villageId && reviewer,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/villages/{id}/completeness', {
          params: { path: { id: villageId ?? '' } },
        }),
      ),
  });

  if (profileQuery.isPending) return <ProfileSkeleton />;
  if (profileQuery.isError) {
    if (hasCode(profileQuery.error, 'NOT_FOUND')) return <NotFoundPage title="القرية مش موجودة" />;
    return (
      <div className="container page state">
        <ErrorMessage error={profileQuery.error} />
        <button
          type="button"
          className="btn btn--outline"
          onClick={() => void profileQuery.refetch()}
        >
          حاول مرة ثانية
        </button>
      </div>
    );
  }

  const profile = profileQuery.data;
  const { village } = profile;
  const contributeTo = `/villages/${village.slug}/contribute`;
  const governorate = currentGovernorate(profile);
  const otherNames = profile.names.filter(
    (n) =>
      !(
        n.nameType === 'CURRENT' &&
        (n.name === village.displayNameAr || n.name === village.displayNameEn)
      ),
  );
  const nameSources = new Map(profile.names.map((n) => [n.source.id, n]));
  const location = profile.location ?? null;
  const sources = collectSources(profile);

  const pins: Pin[] = [
    ...(location
      ? [
          {
            id: village.id,
            latitude: location.latitude,
            longitude: location.longitude,
            label: village.displayNameAr,
            variant:
              village.settlementStatus === 'INHABITED' ? ('filled' as const) : ('hollow' as const),
          },
        ]
      : []),
    ...(nearby.data?.content ?? []).map((n) => ({
      id: n.id,
      latitude: n.location.latitude,
      longitude: n.location.longitude,
      label: n.displayNameAr,
      variant: 'secondary' as const,
    })),
  ];

  return (
    <div className="village-page">
      <nav aria-label="مسار التنقل" className="container breadcrumb">
        <Link to="/">استكشف</Link>
        {governorate && (
          <>
            <span aria-hidden="true"> / </span>
            <Link to={`/?governorate=${encodeURIComponent(governorate.code)}`}>
              محافظة {governorate.nameAr}
            </Link>
          </>
        )}
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{village.displayNameAr}</span>
      </nav>

      <section className="container village-hero">
        <div className="village-hero__main">
          <div className="row">
            <span
              className={`chip ${village.settlementStatus === 'INHABITED' ? 'chip--verified' : 'chip--danger'}`}
            >
              قرية {SETTLEMENT_STATUS[village.settlementStatus]}
            </span>
            {governorate && <span className="chip chip--outline">محافظة {governorate.nameAr}</span>}
            {village.publicationStatus !== 'PUBLISHED' && (
              <span className="chip chip--warn">غير منشورة بعد</span>
            )}
          </div>
          <h1 className="village-hero__title">{village.displayNameAr}</h1>
          {village.displayNameEn && (
            <p className="village-hero__en" lang="en" dir="ltr">
              {village.displayNameEn}
            </p>
          )}

          {otherNames.length > 0 && (
            <div className="stack" style={{ ['--gap' as string]: '6px' }}>
              <div className="row">
                <span className="small muted">عُرفت أيضاً بـ</span>
                {otherNames.map((n) => (
                  <span key={n.claimId} className="name-chip">
                    <bdi lang={n.lang}>{n.name}</bdi>{' '}
                    <span className="muted">
                      · {NAME_TYPE[n.nameType]}
                      {n.periodFromYear !== null &&
                        ` (${formatYear(n.periodFromYear)}${n.periodToYear !== null ? `–${formatYear(n.periodToYear)}` : ''})`}
                    </span>
                  </span>
                ))}
              </div>
              <p className="source-note">
                مصادر الأسماء:{' '}
                {[...nameSources.values()].map((n, i) => (
                  <span key={n.source.id}>
                    {i > 0 && '؛ '}
                    <cite dir="auto">{n.source.title}</cite>
                    {n.sourceLocator && ` (${n.sourceLocator})`}
                  </span>
                ))}
              </p>
            </div>
          )}

          <div className="village-hero__origin">
            <h2 className="mini-title">أصل التسمية</h2>
            {profile.origin ? (
              <>
                <p>
                  <bdi>{profile.origin.meaning}</bdi>
                  {profile.origin.originLanguage && (
                    <span className="muted">
                      {' '}
                      · من <bdi>{profile.origin.originLanguage}</bdi>
                    </span>
                  )}
                </p>
                {profile.origin.explanation && (
                  <p className="muted" dir="auto">
                    {profile.origin.explanation}
                  </p>
                )}
                <SourceNote source={profile.origin.source} locator={profile.origin.sourceLocator} />
              </>
            ) : (
              <NoFact contributeTo={contributeTo} />
            )}
          </div>

          <div className="village-hero__summary">
            <h2 className="mini-title">لمحة تاريخية</h2>
            {profile.heritage.history ? (
              <>
                <p className="village-hero__lead" dir="auto">
                  {profile.heritage.history.summary}
                </p>
                <SourceNote
                  source={profile.heritage.history.source}
                  locator={profile.heritage.history.sourceLocator}
                />
              </>
            ) : (
              <NoFact contributeTo={contributeTo} />
            )}
          </div>

          <p>
            <Link className="btn btn--accent btn--large" to={contributeTo}>
              ساهم بمعلومة
            </Link>
          </p>
        </div>

        <aside aria-label="الموقع والبيانات الأساسية" className="village-aside">
          <div className="village-aside__map">
            {pins.length > 0 ? (
              <PinMap
                label={`موقع ${village.displayNameAr} والقرى القريبة على الخريطة`}
                pins={pins}
                selectedId={location ? village.id : null}
                maxZoom={12}
              />
            ) : (
              <div className="village-aside__nomap">
                <NoFact contributeTo={contributeTo} />
              </div>
            )}
          </div>
          {pins.length > 1 && (
            <div className="map-legend village-aside__legend">
              <span className="map-legend__item">
                <span
                  className={`map-legend__swatch${village.settlementStatus === 'INHABITED' ? '' : ' map-legend__swatch--hollow'}`}
                  aria-hidden="true"
                />
                {village.displayNameAr}
              </span>
              <span className="map-legend__item">
                <span
                  className="map-legend__swatch map-legend__swatch--secondary"
                  aria-hidden="true"
                />
                القرى القريبة
              </span>
            </div>
          )}
          <dl className="facts-grid">
            <div>
              <dt>
                الإحداثيات
                {location && ` (${LOCATION_PRECISION[location.precision]})`}
              </dt>
              <dd>
                {location ? (
                  <>
                    <span className="ltr">
                      {formatCoordinates(location.latitude, location.longitude)}
                    </span>
                    {location.description && (
                      <span className="dd-sub" dir="auto">
                        {location.description}
                      </span>
                    )}
                    <SourceNote source={location.source} locator={location.sourceLocator} />
                  </>
                ) : (
                  <NoFact contributeTo={contributeTo} />
                )}
              </dd>
            </div>
            <div>
              <dt>التبعية الإدارية</dt>
              <dd>
                {profile.affiliations.length > 0 ? (
                  <ul className="plain-list">
                    {profile.affiliations.map((a) => (
                      <li key={a.claimId}>
                        {UNIT_TYPE[a.adminUnit.unitType]} {a.adminUnit.nameAr}
                        {a.adminUnit.era !== 'CURRENT' && (
                          <span className="dd-sub">{ERA_OF_UNIT[a.adminUnit.era]}</span>
                        )}
                        <SourceNote source={a.source} locator={a.sourceLocator} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <NoFact contributeTo={contributeTo} />
                )}
              </dd>
            </div>
            {keysOf(MEASURE_KIND).map((kind) => {
              const measure = profile.measures.find((m) => m.kind === kind);
              return (
                <div key={kind}>
                  <dt>{MEASURE_KIND[kind].label}</dt>
                  <dd>
                    {measure ? (
                      <>
                        {formatNumber(measure.value)} {MEASURE_KIND[kind].unit}
                        <SourceNote source={measure.source} locator={measure.sourceLocator} />
                      </>
                    ) : (
                      <NoFact />
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          <a className="btn btn--outline village-aside__nearby" href="#nearby">
            القرى القريبة
          </a>
          {reviewer && completeness.data && (
            <Completeness data={completeness.data} contributeTo={contributeTo} />
          )}
        </aside>
      </section>

      <nav aria-label="أقسام الصفحة" className="section-nav">
        <div className="container section-nav__inner">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="section-nav__link">
              {s.label}
            </a>
          ))}
        </div>
      </nav>

      <div className="container village-sections">
        <section id="population" aria-labelledby="population-title" className="card population">
          <div className="population__chart">
            <div className="section-head">
              <h2 id="population-title" className="section-title">
                السكان عبر السنين
              </h2>
              <span className="tiny muted">كل نقطة سجل منشور من مصدر</span>
            </div>
            {profile.population.history.length > 0 ? (
              <>
                <PopulationChart records={profile.population.history} />
                <div className="table-wrap">
                  <table className="table">
                    <caption className="visually-hidden">سجلات السكان المنشورة</caption>
                    <thead>
                      <tr>
                        <th scope="col">السنة</th>
                        <th scope="col">عدد السكان</th>
                        <th scope="col">نوع العد</th>
                        <th scope="col">المصدر</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...profile.population.history]
                        .sort((a, b) => b.referenceYear - a.referenceYear)
                        .slice(0, showAllPopulation ? undefined : LIST_LIMIT)
                        .map((r) => (
                          <tr key={r.claimId}>
                            <td>{formatYear(r.referenceYear)}</td>
                            <td>{formatNumber(r.population)}</td>
                            <td>{COUNT_TYPE[r.countType]}</td>
                            <td>
                              <cite dir="auto">{r.source.title}</cite>
                              {r.sourceLocator && <span className="dd-sub">{r.sourceLocator}</span>}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                <ShowAll
                  total={profile.population.history.length}
                  shown={showAllPopulation}
                  onToggle={() => setShowAllPopulation((v) => !v)}
                  noun="سجلات السكان"
                />
              </>
            ) : (
              <NoFact contributeTo={contributeTo} kind="population" />
            )}
          </div>
          {profile.population.latest && (
            <dl className="population__stats">
              <div className="stat">
                <dt>آخر سجل منشور</dt>
                <dd>
                  {formatNumber(profile.population.latest.population)} نسمة
                  <span className="dd-sub">
                    {formatYear(profile.population.latest.referenceYear)} ·{' '}
                    {COUNT_TYPE[profile.population.latest.countType]}
                  </span>
                </dd>
              </div>
              <GrowthStat stats={stats.data} />
            </dl>
          )}
        </section>

        <section id="history" aria-labelledby="history-title" className="stack village-section">
          <h2 id="history-title" className="section-title">
            أحداث تاريخية
          </h2>
          {profile.heritage.events.length > 0 ? (
            <ol className="timeline">
              {[...profile.heritage.events]
                .sort((a, b) => a.startDate.localeCompare(b.startDate))
                .map((e) => (
                  <li key={e.claimId} className="timeline__item">
                    <p className="small muted">
                      {formatHistoricalDate(e.startDate, e.datePrecision)}
                      {e.endDate && ` – ${formatHistoricalDate(e.endDate, e.datePrecision)}`} ·{' '}
                      {precisionLabel(e.datePrecision)}
                    </p>
                    <h3 className="timeline__title" dir="auto">
                      {e.title}
                    </h3>
                    <p className="timeline__text" dir="auto">
                      {e.description}
                    </p>
                    <SourceNote source={e.source} locator={e.sourceLocator} />
                  </li>
                ))}
            </ol>
          ) : (
            <NoFact contributeTo={contributeTo} kind="event" />
          )}
        </section>

        <Landmarks landmarks={profile.heritage.landmarks} contributeTo={contributeTo} />

        <div className="two-col">
          <section id="culture" aria-labelledby="culture-title" className="card stack">
            <h2 id="culture-title" className="section-title section-title--small">
              التراث والثقافة
            </h2>
            {profile.heritage.culturalItems.length > 0 ? (
              <ul className="plain-list stack">
                {profile.heritage.culturalItems.map((c) => (
                  <li key={c.claimId} className="culture-item">
                    <span className="chip">{CULTURAL_CATEGORY[c.category]}</span>
                    <div>
                      <strong dir="auto">{c.name}</strong>
                      <p className="culture-item__text" dir="auto">
                        {c.description}
                      </p>
                      <SourceNote source={c.source} locator={c.sourceLocator} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <NoFact contributeTo={contributeTo} />
            )}
          </section>

          <section id="economy" aria-labelledby="economy-title" className="card stack">
            <h2 id="economy-title" className="section-title section-title--small">
              الاقتصاد والمرافق
            </h2>
            <h3 className="mini-title">المنتجات</h3>
            {profile.economy.products.length > 0 ? (
              <ul className="plain-list stack" style={{ ['--gap' as string]: '10px' }}>
                {profile.economy.products.map((p) => (
                  <li key={p.claimId}>
                    <span
                      className={`chip${p.significance === 'PRIMARY' ? ' chip--verified' : ''}`}
                    >
                      {p.product.nameAr} · {SIGNIFICANCE[p.significance]}
                    </span>
                    <SourceNote source={p.source} locator={p.sourceLocator} />
                  </li>
                ))}
              </ul>
            ) : (
              <NoFact contributeTo={contributeTo} kind="product" />
            )}
            <h3 className="mini-title">المرافق</h3>
            {profile.economy.facilities.length > 0 ? (
              <ul className="plain-list stack" style={{ ['--gap' as string]: '10px' }}>
                {profile.economy.facilities.map((f) => (
                  <li key={f.claimId}>
                    <bdi className="strong">{f.name}</bdi>{' '}
                    <span className="muted small">
                      · {FACILITY_TYPE[f.facilityType]}
                      {f.establishedYear !== null && ` · تأسست ${formatYear(f.establishedYear)}`}
                    </span>
                    <SourceNote source={f.source} locator={f.sourceLocator} />
                  </li>
                ))}
              </ul>
            ) : (
              <NoFact contributeTo={contributeTo} />
            )}
          </section>
        </div>

        <section id="nearby" aria-labelledby="nearby-title" className="card stack">
          <h2 id="nearby-title" className="section-title section-title--small">
            القرى القريبة والمرتبطة
          </h2>
          {profile.relations.length > 0 && (
            <ul className="plain-list stack" style={{ ['--gap' as string]: '8px' }}>
              {profile.relations.map((r) => (
                <li key={r.claimId}>
                  {RELATION_TYPE[r.relationType]}{' '}
                  <Link to={`/villages/${r.relatedVillage.slug}`}>
                    {r.relatedVillage.displayNameAr}
                  </Link>
                  <SourceNote source={r.source} locator={r.sourceLocator} />
                </li>
              ))}
            </ul>
          )}
          {nearby.data && nearby.data.content.length > 0 ? (
            <ul className="nearby-list">
              {nearby.data.content.map((n) => (
                <li key={n.id}>
                  <Link to={`/villages/${n.slug}`} className="nearby-list__link">
                    <span>{n.displayNameAr}</span>
                    <span className="muted small">{formatDistance(n.distanceMeters)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : nearby.isError ? (
            <ErrorMessage error={nearby.error} />
          ) : location ? (
            nearby.isPending ? (
              <span className="skeleton" style={{ height: 44 }} />
            ) : (
              <p className="empty-fact">ما في قرى منشورة قريبة.</p>
            )
          ) : (
            <p className="empty-fact">القرى القريبة بتظهر بعد ما يتوثّق موقع القرية.</p>
          )}
          {nearby.data && nearby.data.content.length > 0 && (
            <p className="tiny muted">
              المسافات من موقع القرية المنشور. القرى القريبة ظاهرة على الخريطة فوق.
            </p>
          )}
        </section>

        <section id="sources" aria-labelledby="sources-title" className="card stack">
          <h2 id="sources-title" className="section-title section-title--small">
            المصادر المستخدمة في هذه الصفحة
          </h2>
          {sources.length > 0 ? (
            <ul className="sources-grid">
              {sources
                .slice(0, showAllSources ? undefined : LIST_LIMIT)
                .map(({ source, facts }) => (
                  <li key={source.id} className="source-card">
                    <strong dir="auto">{source.title}</strong>
                    <span className="tiny">
                      <Reliability value={source.reliability} />
                    </span>
                    <span className="tiny muted">
                      {formatNumber(facts)} {facts === 1 ? 'معلومة' : 'معلومات'} في هذه الصفحة
                    </span>
                  </li>
                ))}
            </ul>
          ) : (
            <NoFact contributeTo={contributeTo} />
          )}
          <ShowAll
            total={sources.length}
            shown={showAllSources}
            onToggle={() => setShowAllSources((v) => !v)}
            noun="المصادر"
          />
        </section>
      </div>
    </div>
  );
}

/** Long lists show the first {@link LIST_LIMIT} items until the reader asks for all. */
const LIST_LIMIT = 8;

function ShowAll({
  total,
  shown,
  onToggle,
  noun,
}: {
  total: number;
  shown: boolean;
  onToggle: () => void;
  noun: string;
}) {
  if (total <= LIST_LIMIT) return null;
  return (
    <p>
      <button
        type="button"
        className="btn btn--outline btn--small"
        aria-expanded={shown}
        onClick={onToggle}
      >
        {shown
          ? `اعرض أول ${formatNumber(LIST_LIMIT)} فقط`
          : `اعرض كل ${noun} (${formatNumber(total)})`}
      </button>
    </p>
  );
}

function GrowthStat({ stats }: { stats: Schemas['PopulationStatsResponse'] | undefined }) {
  const last = stats?.series.at(-1);
  if (!last || last.averageYearlyGrowthPercent === null || last.previousYear === null) {
    return null;
  }
  return (
    <div className="stat">
      <dt>متوسط النمو السنوي</dt>
      <dd>
        <span className="ltr">{formatPercent(last.averageYearlyGrowthPercent)}</span>
        <span className="dd-sub">
          بين {formatYear(last.previousYear)} و{formatYear(last.referenceYear)}
        </span>
      </dd>
    </div>
  );
}

function Landmarks({
  landmarks,
  contributeTo,
}: {
  landmarks: Schemas['ProfileLandmark'][];
  contributeTo: string;
}) {
  const id = useId();
  const [type, setType] = useState('');
  const types = useMemo(() => [...new Set(landmarks.map((l) => l.landmarkType))], [landmarks]);
  const shown = type ? landmarks.filter((l) => l.landmarkType === type) : landmarks;

  return (
    <section id="landmarks" aria-labelledby="landmarks-title" className="stack village-section">
      <div className="section-head">
        <h2 id="landmarks-title" className="section-title">
          المعالم
        </h2>
        {types.length > 1 && (
          <label htmlFor={id} className="search-results__sort">
            النوع
            <select
              id={id}
              className="select select--compact"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">كل الأنواع</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {LANDMARK_TYPE[t]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {landmarks.length > 0 ? (
        <ul className="landmark-grid">
          {shown.map((l) => (
            <li key={l.claimId} className="card landmark">
              <span className="chip">{LANDMARK_TYPE[l.landmarkType]}</span>
              <h3 className="landmark__title" dir="auto">
                {l.name}
              </h3>
              {l.description && (
                <p className="landmark__text" dir="auto">
                  {l.description}
                </p>
              )}
              <p className="tiny muted">
                {[l.era && `الحقبة: ${ERA[l.era]}`, l.location && 'له موقع محدد']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <SourceNote source={l.source} locator={l.sourceLocator} />
            </li>
          ))}
        </ul>
      ) : (
        <NoFact contributeTo={contributeTo} kind="landmark" />
      )}
    </section>
  );
}

function Completeness({
  data,
  contributeTo,
}: {
  data: Schemas['VillageCompletenessResponse'];
  contributeTo: string;
}) {
  return (
    <section aria-labelledby="completeness-title" className="completeness">
      <h2 id="completeness-title" className="mini-title">
        اكتمال الصفحة <span className="tiny muted">(يظهر للمحررين)</span>
      </h2>
      <div
        className="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={data.score}
        aria-label="نسبة اكتمال معلومات القرية"
      >
        <span className="progress__bar" style={{ width: `${data.score}%` }} />
      </div>
      <p className="small">
        <span className="ltr">{formatPercent(data.score)}</span> ·{' '}
        {formatNumber(data.present.length)} من{' '}
        {formatNumber(data.present.length + data.missing.length)} أنواع
      </p>
      {data.missing.length > 0 && (
        <>
          <p className="small muted">ناقص:</p>
          <ul className="row plain-list">
            {data.missing.map((type) => {
              const kind = KIND_OF_CLAIM_TYPE[type];
              return (
                <li key={type}>
                  <Link
                    className="chip chip--warn"
                    to={kind ? `${contributeTo}?kind=${kind}` : contributeTo}
                  >
                    {CLAIM_TYPE[type]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function ProfileSkeleton() {
  return (
    <div className="container page" aria-busy="true">
      <span className="visually-hidden">جارٍ تحميل صفحة القرية…</span>
      <div className="village-hero">
        <div className="village-hero__main">
          <span className="skeleton" style={{ height: 28, width: 160 }} />
          <span className="skeleton" style={{ height: 64, width: '50%' }} />
          <span className="skeleton" style={{ height: 22, width: '30%' }} />
          <span className="skeleton" style={{ height: 90, width: '90%' }} />
        </div>
        <div className="village-aside">
          <span className="skeleton" style={{ height: 240 }} />
        </div>
      </div>
    </div>
  );
}
