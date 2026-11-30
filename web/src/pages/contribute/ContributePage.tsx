import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState, type ReactNode, type SubmitEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, unwrap, type Schemas } from '../../api/client';
import { fieldErrors, hasCode } from '../../api/errors';
import {
  COUNT_TYPE,
  DATE_PRECISION,
  ERA,
  LANDMARK_TYPE,
  NAME_TYPE,
  PRODUCT_CATEGORY,
  ROLE,
  SIGNIFICANCE,
  keysOf,
} from '../../api/labels';
import { useAuth } from '../../auth/auth-context';
import { ErrorMessage } from '../../components/feedback';
import { parseNumber } from '../../lib/claim-value';
import { formatNumber, formatYear } from '../../lib/format';
import { NotFoundPage } from '../NotFoundPage';
import {
  CONTRIBUTE_KINDS,
  KIND_LABEL,
  KIND_TITLE,
  isContributeKind,
  toEventDate,
  type ContributeKind,
} from './kinds';
import { SourcePicker } from './SourcePicker';
import './contribute.css';

type Profile = Schemas['VillageProfileResponse'];
type Source = Schemas['SourceResponse'];
type Precision = Schemas['ProfileHistoricalEvent']['datePrecision'];

/** What the form keeps for every kind: the text of each box, by API field name. */
type Values = Record<string, string>;

const INITIAL: Record<ContributeKind, Values> = {
  population: { population: '', referenceYear: '', countType: 'CENSUS' },
  name: { name: '', lang: 'ar', nameType: 'HISTORICAL', periodFromYear: '', periodToYear: '' },
  landmark: {
    name: '',
    landmarkType: 'SPRING',
    description: '',
    era: '',
    latitude: '',
    longitude: '',
  },
  event: { title: '', description: '', datePrecision: 'YEAR', start: '', end: '' },
  product: { productId: '', significance: 'PRIMARY' },
};

const LANGS: { value: string; label: string }[] = [
  { value: 'ar', label: 'العربية' },
  { value: 'en', label: 'الإنجليزية' },
  { value: 'he', label: 'العبرية' },
  { value: 'tr', label: 'التركية' },
  { value: 'la', label: 'اللاتينية' },
];

function textOrNull(value: string | undefined): string | null {
  const v = (value ?? '').trim();
  return v === '' ? null : v;
}

/** POST the claim of `kind`. Returns the new claim's id. */
async function submitClaim(
  kind: ContributeKind,
  villageId: string,
  v: Values,
  source: { sourceId: string | null; sourceLocator: string | null },
): Promise<{ claimId: string; warnings: string[] }> {
  const path = { params: { path: { id: villageId } } };
  switch (kind) {
    case 'population': {
      const r = await unwrap(
        api.POST('/api/v1/villages/{id}/population', {
          ...path,
          body: {
            population: parseNumber(v.population ?? '') as number,
            referenceYear: parseNumber(v.referenceYear ?? '') as number,
            countType: v.countType as Schemas['ProfilePopulation']['countType'],
            ...source,
          },
        }),
      );
      return { claimId: r.claimId, warnings: r.warnings };
    }
    case 'name': {
      const r = await unwrap(
        api.POST('/api/v1/villages/{id}/names', {
          ...path,
          body: {
            name: (v.name ?? '').trim(),
            lang: v.lang ?? 'ar',
            nameType: v.nameType as Schemas['ProfileName']['nameType'],
            periodFromYear: parseNumber(v.periodFromYear ?? ''),
            periodToYear: parseNumber(v.periodToYear ?? ''),
            ...source,
          },
        }),
      );
      return { claimId: r.claimId, warnings: [] };
    }
    case 'landmark': {
      const lat = parseNumber(v.latitude ?? '');
      const lng = parseNumber(v.longitude ?? '');
      const r = await unwrap(
        api.POST('/api/v1/villages/{id}/landmarks', {
          ...path,
          body: {
            name: (v.name ?? '').trim(),
            landmarkType: v.landmarkType as Schemas['ProfileLandmark']['landmarkType'],
            description: textOrNull(v.description),
            era: (textOrNull(v.era) as Schemas['ProfileLandmark']['era']) ?? null,
            location:
              lat === null && lng === null
                ? null
                : { latitude: lat as number, longitude: lng as number },
            ...source,
          },
        }),
      );
      return { claimId: r.claimId, warnings: [] };
    }
    case 'event': {
      const precision = v.datePrecision as Precision;
      const r = await unwrap(
        api.POST('/api/v1/villages/{id}/events', {
          ...path,
          body: {
            title: (v.title ?? '').trim(),
            description: (v.description ?? '').trim(),
            startDate: toEventDate(precision, v.start ?? ''),
            endDate: textOrNull(toEventDate(precision, v.end ?? '')),
            datePrecision: precision,
            ...source,
          },
        }),
      );
      return { claimId: r.claimId, warnings: [] };
    }
    case 'product': {
      const r = await unwrap(
        api.POST('/api/v1/villages/{id}/products', {
          ...path,
          body: {
            productId: v.productId ?? '',
            significance: v.significance as Schemas['ProfileProduct']['significance'],
            ...source,
          },
        }),
      );
      return { claimId: r.claimId, warnings: [] };
    }
  }
}

/** The published value for the same question, if the profile has one (the yellow box). */
function publishedFor(kind: ContributeKind, v: Values, profile: Profile): ReactNode {
  if (kind === 'population') {
    const year = parseNumber(v.referenceYear ?? '');
    if (year === null) return null;
    const match = profile.population.history.find(
      (r) => r.referenceYear === year && r.countType === v.countType,
    );
    if (!match) return null;
    return (
      <>
        <strong>
          منشور حالياً لسنة {formatYear(year)} ({COUNT_TYPE[match.countType]}):
        </strong>{' '}
        {formatNumber(match.population)} من <cite dir="auto">{match.source.title}</cite>. إذا رقمك
        مختلف، بيظهر للمحررين كخلاف بين المصادر.
      </>
    );
  }
  if (kind === 'name') {
    const matches = profile.names.filter((n) => n.lang === v.lang && n.nameType === v.nameType);
    if (matches.length === 0) return null;
    return (
      <>
        <strong>منشور حالياً ({NAME_TYPE[v.nameType as keyof typeof NAME_TYPE]}):</strong>{' '}
        {matches.map((n, i) => (
          <span key={n.claimId}>
            {i > 0 && '، '}
            <bdi>{n.name}</bdi>
          </span>
        ))}
        . إذا عندك اسم ثاني، أضفه: ما في إشي بينمسح.
      </>
    );
  }
  if (kind === 'product') {
    const match = profile.economy.products.find((p) => p.product.id === v.productId);
    if (!match) return null;
    return (
      <>
        <strong>منشور حالياً:</strong> {match.product.nameAr} · {SIGNIFICANCE[match.significance]}،
        من <cite dir="auto">{match.source.title}</cite>.
      </>
    );
  }
  return null;
}

function Field({
  id,
  label,
  hint,
  error,
  children,
  wide,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={`field${wide ? ' form-grid__wide' : ''}`}>
      <label htmlFor={id}>
        {label} {hint && <span className="hint">{hint}</span>}
      </label>
      {children}
      {error && (
        <span id={`${id}-error`} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
}

export function ContributePage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const kindParam = params.get('kind');
  const kind: ContributeKind = isContributeKind(kindParam) ? kindParam : 'population';
  const idBase = useId();
  const id = (name: string) => `${idBase}-${name}`;

  const [valuesByKind, setValuesByKind] = useState(INITIAL);
  const values = valuesByKind[kind];
  const set = (name: string, value: string) =>
    setValuesByKind((all) => ({ ...all, [kind]: { ...all[kind], [name]: value } }));
  const [source, setSource] = useState<Source | null>(null);
  const [locator, setLocator] = useState('');

  const profileQuery = useQuery({
    queryKey: ['village-profile', slug],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/villages/{idOrSlug}/profile', { params: { path: { idOrSlug: slug } } }),
      ),
  });

  const products = useQuery({
    queryKey: ['products'],
    staleTime: Infinity,
    enabled: kind === 'product',
    queryFn: () => unwrap(api.GET('/api/v1/products')),
  });

  const submit = useMutation({
    mutationFn: () =>
      submitClaim(kind, profileQuery.data?.village.id ?? '', values, {
        sourceId: source?.id ?? null,
        sourceLocator: textOrNull(locator),
      }),
  });

  if (profileQuery.isPending) {
    return (
      <div className="container page" aria-busy="true">
        <span className="skeleton" style={{ height: 300 }} />
      </div>
    );
  }
  if (profileQuery.isError) {
    if (hasCode(profileQuery.error, 'NOT_FOUND')) return <NotFoundPage title="القرية مش موجودة" />;
    return (
      <div className="container page">
        <ErrorMessage error={profileQuery.error} />
      </div>
    );
  }

  const profile = profileQuery.data;
  const village = profile.village;
  const errors = fieldErrors(submit.error);
  const describedBy = (name: string) => (errors[name] ? `${id(name)}-error` : undefined);
  const inputProps = (name: string) => ({
    id: id(name),
    value: values[name] ?? '',
    'aria-invalid': !!errors[name],
    'aria-describedby': describedBy(name),
    onChange: (e: { target: { value: string } }) => set(name, e.target.value),
  });

  if (submit.isSuccess) {
    const { claimId, warnings } = submit.data;
    return (
      <div className="container page contribute-done">
        <div className="card stack" role="status" style={{ ['--gap' as string]: '14px' }}>
          <span className="chip chip--warn" style={{ alignSelf: 'flex-start' }}>
            غير موثّقة
          </span>
          <h1
            className="page-title"
            tabIndex={-1}
            ref={(el) => el?.focus()}
            style={{ outline: 'none' }}
          >
            أُرسلت للمراجعة
          </h1>
          <p>
            شكراً. معلومتك عن {village.displayNameAr} محفوظة مع مصدرها، ومحرر غيرك رح يراجعها قبل ما
            تظهر على صفحة القرية.
          </p>
          {warnings.includes('ANOMALY_SUSPECTED') && (
            <p className="alert alert--warn">
              تنبيه: الرقم بعيد كثير عن السجلات المنشورة القريبة منه. المحرر رح يدقق فيه مع المصدر.
            </p>
          )}
          <div className="row">
            <Link
              className="btn btn--primary"
              to={`/claims/${claimId}`}
              state={{
                kind,
                villageSlug: village.slug,
                villageName: village.displayNameAr,
                values,
                source,
              }}
            >
              شوف معلومتك المعلّقة
            </Link>
            <button
              type="button"
              className="btn btn--outline"
              onClick={() => {
                submit.reset();
                setValuesByKind(INITIAL);
              }}
            >
              أضف معلومة ثانية
            </button>
            <Link className="btn btn--ghost" to={`/villages/${village.slug}`}>
              ارجع لصفحة القرية
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    submit.mutate();
  };

  const published = publishedFor(kind, values, profile);
  const precision = (values.datePrecision ?? 'YEAR') as Precision;
  const dateInput = (name: 'start' | 'end') => {
    const common = inputProps(name);
    const apiName = name === 'start' ? 'startDate' : 'endDate';
    const props = {
      ...common,
      'aria-invalid': !!errors[apiName],
      'aria-describedby': errors[apiName] ? `${id(name)}-error` : undefined,
    };
    if (precision === 'DAY') return <input className="input" type="date" {...props} />;
    if (precision === 'MONTH') return <input className="input" type="month" {...props} />;
    return <input className="input" inputMode="numeric" placeholder="مثلاً ١٩٤٨" {...props} />;
  };

  return (
    <div className="container page contribute">
      <form className="card contribute__form" onSubmit={onSubmit} noValidate>
        <div className="stack" style={{ ['--gap' as string]: '6px' }}>
          <p className="small muted">
            <Link to={`/villages/${village.slug}`}>{village.displayNameAr}</Link>
          </p>
          <h1 className="contribute__title">{KIND_TITLE[kind]}</h1>
          <p className="muted">
            معلومتك تظهر للناس بعد ما يراجعها محرر. إذا عندك قيمة مختلفة عن المنشور، أضفها: ما في
            إشي بينمسح.
          </p>
        </div>

        <fieldset className="fieldset">
          <legend>نوع المعلومة</legend>
          <div className="row">
            {CONTRIBUTE_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                className="toggle"
                aria-pressed={k === kind}
                onClick={() => {
                  submit.reset();
                  setParams({ kind: k }, { replace: true });
                }}
              >
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="form-grid">
          {kind === 'population' && (
            <>
              <Field id={id('population')} label="عدد السكان" error={errors.population}>
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder="مثلاً ٢٤٠٠"
                  {...inputProps('population')}
                />
              </Field>
              <Field id={id('referenceYear')} label="السنة" error={errors.referenceYear}>
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder="مثلاً ١٩٤٥"
                  {...inputProps('referenceYear')}
                />
              </Field>
              <Field id={id('countType')} label="نوع العد" error={errors.countType}>
                <select className="select" {...inputProps('countType')}>
                  {keysOf(COUNT_TYPE).map((t) => (
                    <option key={t} value={t}>
                      {COUNT_TYPE[t]}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}

          {kind === 'name' && (
            <>
              <Field id={id('name')} label="الاسم" error={errors.name} wide>
                <input className="input" dir="auto" maxLength={200} {...inputProps('name')} />
              </Field>
              <Field id={id('lang')} label="اللغة" error={errors.lang}>
                <select className="select" {...inputProps('lang')}>
                  {LANGS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={id('nameType')} label="نوع الاسم" error={errors.nameType}>
                <select className="select" {...inputProps('nameType')}>
                  {keysOf(NAME_TYPE).map((t) => (
                    <option key={t} value={t}>
                      {NAME_TYPE[t]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                id={id('periodFromYear')}
                label="من سنة"
                hint="(اختياري)"
                error={errors.periodFromYear}
              >
                <input className="input" inputMode="numeric" {...inputProps('periodFromYear')} />
              </Field>
              <Field
                id={id('periodToYear')}
                label="إلى سنة"
                hint="(اختياري)"
                error={errors.periodToYear}
              >
                <input className="input" inputMode="numeric" {...inputProps('periodToYear')} />
              </Field>
            </>
          )}

          {kind === 'landmark' && (
            <>
              <Field id={id('name')} label="اسم المعلم" error={errors.name} wide>
                <input className="input" dir="auto" maxLength={400} {...inputProps('name')} />
              </Field>
              <Field id={id('landmarkType')} label="النوع" error={errors.landmarkType}>
                <select className="select" {...inputProps('landmarkType')}>
                  {keysOf(LANDMARK_TYPE).map((t) => (
                    <option key={t} value={t}>
                      {LANDMARK_TYPE[t]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={id('era')} label="الحقبة" hint="(اختياري)" error={errors.era}>
                <select className="select" {...inputProps('era')}>
                  <option value="">غير معروفة</option>
                  {keysOf(ERA).map((t) => (
                    <option key={t} value={t}>
                      {ERA[t]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                id={id('description')}
                label="الوصف"
                hint="(اختياري)"
                error={errors.description}
                wide
              >
                <textarea
                  className="textarea"
                  dir="auto"
                  maxLength={10000}
                  {...inputProps('description')}
                />
              </Field>
              <Field
                id={id('latitude')}
                label="خط العرض"
                hint="(اختياري)"
                error={errors['location.latitude'] ?? errors.location}
              >
                <input
                  className="input ltr"
                  inputMode="decimal"
                  placeholder="31.79"
                  {...inputProps('latitude')}
                />
              </Field>
              <Field
                id={id('longitude')}
                label="خط الطول"
                hint="(اختياري)"
                error={errors['location.longitude']}
              >
                <input
                  className="input ltr"
                  inputMode="decimal"
                  placeholder="35.20"
                  {...inputProps('longitude')}
                />
              </Field>
            </>
          )}

          {kind === 'event' && (
            <>
              <Field id={id('title')} label="عنوان الحدث" error={errors.title} wide>
                <input className="input" dir="auto" maxLength={400} {...inputProps('title')} />
              </Field>
              <Field id={id('datePrecision')} label="دقة التاريخ" error={errors.datePrecision}>
                <select className="select" {...inputProps('datePrecision')}>
                  {keysOf(DATE_PRECISION).map((t) => (
                    <option key={t} value={t}>
                      {DATE_PRECISION[t]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                id={id('start')}
                label="البداية"
                hint={
                  precision === 'DECADE'
                    ? '(أول سنة في العقد، مثلاً ١٩٤٠)'
                    : precision === 'CENTURY'
                      ? '(أول سنة في القرن، مثلاً ١٩٠٠)'
                      : undefined
                }
                error={errors.startDate}
              >
                {dateInput('start')}
              </Field>
              <Field id={id('end')} label="النهاية" hint="(اختياري)" error={errors.endDate}>
                {dateInput('end')}
              </Field>
              <Field id={id('description')} label="الوصف" error={errors.description} wide>
                <textarea
                  className="textarea"
                  dir="auto"
                  maxLength={10000}
                  {...inputProps('description')}
                />
              </Field>
            </>
          )}

          {kind === 'product' && (
            <>
              <Field id={id('productId')} label="المنتج" error={errors.productId} wide>
                <select className="select" {...inputProps('productId')}>
                  <option value="">اختر منتجاً</option>
                  {keysOf(PRODUCT_CATEGORY).map((category) => {
                    const items = products.data?.filter((p) => p.category === category) ?? [];
                    return items.length > 0 ? (
                      <optgroup key={category} label={PRODUCT_CATEGORY[category]}>
                        {items.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nameAr}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </select>
              </Field>
              <Field id={id('significance')} label="الأهمية" error={errors.significance}>
                <select className="select" {...inputProps('significance')}>
                  {keysOf(SIGNIFICANCE).map((t) => (
                    <option key={t} value={t}>
                      {SIGNIFICANCE[t]}
                    </option>
                  ))}
                </select>
              </Field>
              <ErrorMessage error={products.error} />
            </>
          )}
        </div>

        <SourcePicker
          selected={source}
          onSelect={setSource}
          locator={locator}
          onLocator={setLocator}
          required={kind === 'population'}
          errors={errors}
        />

        <ErrorMessage
          error={submit.error}
          overrides={{
            DUPLICATE: 'نفس المعلومة من نفس المصدر موجودة من قبل.',
            CONSTRAINT_VIOLATION:
              kind === 'population'
                ? 'سجلات السكان لازم يكون إلها مصدر. اختر مصدراً أو أضف واحداً.'
                : undefined,
          }}
        />

        <div className="row">
          <button type="submit" className="btn btn--primary btn--large" disabled={submit.isPending}>
            {submit.isPending ? 'جارٍ الإرسال…' : 'أرسل للمراجعة'}
          </button>
          <Link className="btn btn--ghost" to={`/villages/${village.slug}`}>
            إلغاء
          </Link>
        </div>
      </form>

      <aside className="contribute__aside">
        <section className="card stack" aria-labelledby={id('next-title')}>
          <h2 id={id('next-title')} className="mini-title contribute__aside-title">
            شو بيصير بعد الإرسال؟
          </h2>
          <ol className="steps">
            <li>
              تُحفظ معلومتك «غير موثّقة» مع مصدرها، باسم حسابك
              {user && ` (${ROLE[user.role]})`}.
            </li>
            <li>محرر غيرك يراجعها مع المصدر.</li>
            <li>إذا توثّقت، بتظهر على صفحة القرية مع اسم مصدرها.</li>
          </ol>
        </section>
        {published && (
          <section className="alert alert--warn contribute__published" aria-live="polite">
            {published}
          </section>
        )}
      </aside>
    </div>
  );
}
