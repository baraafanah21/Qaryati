import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { api, unwrap, type Schemas } from '../../api/client';
import { fieldErrors } from '../../api/errors';
import { SOURCE_TYPE, keysOf } from '../../api/labels';
import { ErrorMessage, Reliability } from '../../components/feedback';
import { parseNumber } from '../../lib/claim-value';
import { formatNumber } from '../../lib/format';
import { useDebounced } from '../../lib/use-debounced';

type Source = Schemas['SourceResponse'];
type SourceType = Source['sourceType'];

function NewSourceForm({
  onCreated,
  onCancel,
}: {
  onCreated: (s: Source) => void;
  onCancel: () => void;
}) {
  const ids = {
    type: useId(),
    title: useId(),
    author: useId(),
    year: useId(),
    url: useId(),
    rel: useId(),
  };
  const [sourceType, setSourceType] = useState<SourceType>('BOOK');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [year, setYear] = useState('');
  const [url, setUrl] = useState('');
  const [reliability, setReliability] = useState('3');

  const create = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/sources', {
          body: {
            sourceType,
            title: title.trim(),
            author: author.trim() || null,
            publishedYear: parseNumber(year),
            url: url.trim() || null,
            reliability: Number(reliability),
          },
        }),
      ),
    onSuccess: onCreated,
  });
  const errors = fieldErrors(create.error);

  return (
    <div className="new-source" role="group" aria-labelledby={`${ids.type}-legend`}>
      <p id={`${ids.type}-legend`} className="label">
        مصدر جديد
      </p>
      <div className="form-grid">
        <div className="field">
          <label htmlFor={ids.type}>نوع المصدر</label>
          <select
            id={ids.type}
            className="select"
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value as SourceType)}
          >
            {keysOf(SOURCE_TYPE).map((t) => (
              <option key={t} value={t}>
                {SOURCE_TYPE[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="field form-grid__wide">
          <label htmlFor={ids.title}>العنوان</label>
          <input
            id={ids.title}
            className="input"
            dir="auto"
            value={title}
            maxLength={300}
            aria-invalid={!!errors.title}
            onChange={(e) => setTitle(e.target.value)}
          />
          {errors.title && <span className="field-error">{errors.title}</span>}
        </div>
        <div className="field">
          <label htmlFor={ids.author}>
            المؤلف <span className="hint">(اختياري)</span>
          </label>
          <input
            id={ids.author}
            className="input"
            dir="auto"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={ids.year}>
            سنة النشر <span className="hint">(اختياري)</span>
          </label>
          <input
            id={ids.year}
            className="input"
            inputMode="numeric"
            value={year}
            aria-invalid={!!errors.publishedYear}
            onChange={(e) => setYear(e.target.value)}
          />
          {errors.publishedYear && <span className="field-error">{errors.publishedYear}</span>}
        </div>
        <div className="field">
          <label htmlFor={ids.url}>
            الرابط <span className="hint">(اختياري)</span>
          </label>
          <input
            id={ids.url}
            className="input ltr"
            type="url"
            value={url}
            aria-invalid={!!errors.url}
            onChange={(e) => setUrl(e.target.value)}
          />
          {errors.url && <span className="field-error">{errors.url}</span>}
        </div>
        <div className="field">
          <label htmlFor={ids.rel}>الموثوقية (١ إلى ٥)</label>
          <select
            id={ids.rel}
            className="select"
            value={reliability}
            onChange={(e) => setReliability(e.target.value)}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {formatNumber(n)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <ErrorMessage error={create.error} />
      <div className="row">
        <button
          type="button"
          className="btn btn--primary"
          disabled={create.isPending}
          onClick={() => create.mutate()}
        >
          {create.isPending ? 'لحظة…' : 'أضف المصدر واختره'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </div>
  );
}

/**
 * Pick the source of a fact: search the existing ones (`GET /sources?q=`) or
 * create one (`POST /sources`), then say where in it (`sourceLocator`).
 */
export function SourcePicker({
  selected,
  onSelect,
  locator,
  onLocator,
  required,
  errors,
}: {
  selected: Source | null;
  onSelect: (source: Source | null) => void;
  locator: string;
  onLocator: (value: string) => void;
  required: boolean;
  errors: Record<string, string>;
}) {
  const ids = { search: useId(), locator: useId(), results: useId() };
  // The button that chose (or cleared) a source disappears: keep keyboard focus nearby.
  const selectedRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (selected ? selectedRef.current : searchRef.current)?.focus();
  }, [selected]);
  const choose = (source: Source | null) => {
    moveFocus.current = true;
    onSelect(source);
  };
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const query = useDebounced(q.trim());

  const results = useQuery({
    queryKey: ['private', 'sources', query],
    enabled: query.length > 0 && !selected,
    queryFn: () => unwrap(api.GET('/api/v1/sources', { params: { query: { q: query, size: 6 } } })),
  });

  return (
    <fieldset
      className="source-picker"
      aria-describedby={errors.sourceId ? `${ids.search}-error` : undefined}
    >
      <legend>
        المصدر{' '}
        <span className={required ? 'source-picker__required' : 'hint'}>
          {required ? '(مطلوب لسجلات السكان)' : '(مطلوب قبل ما تتوثّق المعلومة)'}
        </span>
      </legend>

      {selected ? (
        <div
          ref={selectedRef}
          tabIndex={-1}
          className="source-option source-option--selected"
          aria-label={`المصدر المختار: ${selected.title}`}
        >
          <span className="stack" style={{ ['--gap' as string]: '0' }}>
            <strong dir="auto">{selected.title}</strong>
            <span className="tiny muted">
              {SOURCE_TYPE[selected.sourceType]} · <Reliability value={selected.reliability} />
            </span>
          </span>
          <span className="row">
            <span className="chip chip--verified">مختار</span>
            <button
              type="button"
              className="btn btn--ghost btn--small"
              onClick={() => choose(null)}
            >
              غيّر المصدر
            </button>
          </span>
        </div>
      ) : creating ? (
        <NewSourceForm
          onCreated={(s) => {
            choose(s);
            setCreating(false);
          }}
          onCancel={() => setCreating(false)}
        />
      ) : (
        <>
          <div className="field">
            <label htmlFor={ids.search}>ابحث عن مصدر موجود</label>
            <input
              id={ids.search}
              ref={searchRef}
              className="input"
              type="search"
              dir="auto"
              value={q}
              maxLength={200}
              aria-controls={ids.results}
              aria-invalid={!!errors.sourceId}
              onChange={(e) => setQ(e.target.value)}
            />
            {errors.sourceId && (
              <span id={`${ids.search}-error`} className="field-error">
                {errors.sourceId}
              </span>
            )}
          </div>
          <div id={ids.results} aria-live="polite">
            {results.isFetching && <span className="small muted">جارٍ البحث…</span>}
            <ErrorMessage error={results.error} />
            {results.data && results.data.content.length === 0 && (
              <p className="small muted">ما في مصدر بهذا الاسم.</p>
            )}
            {results.data && results.data.content.length > 0 && (
              <ul className="plain-list stack" style={{ ['--gap' as string]: '8px' }}>
                {results.data.content.map((s) => (
                  <li key={s.id} className="source-option">
                    <span className="stack" style={{ ['--gap' as string]: '0' }}>
                      <strong dir="auto">{s.title}</strong>
                      <span className="tiny muted">
                        {SOURCE_TYPE[s.sourceType]}
                        {s.publishedYear !== null && ` · ${s.publishedYear}`} ·{' '}
                        <Reliability value={s.reliability} />
                      </span>
                    </span>
                    <button
                      type="button"
                      className="btn btn--green-outline btn--small"
                      onClick={() => choose(s)}
                    >
                      اختر<span className="visually-hidden"> {s.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p>
            <button
              type="button"
              className="btn btn--ghost btn--small link-button"
              onClick={() => setCreating(true)}
            >
              المصدر غير موجود؟ أضف مصدراً جديداً
            </button>
          </p>
        </>
      )}

      <div className="field">
        <label htmlFor={ids.locator}>
          أين في المصدر؟ <span className="hint">(صفحة، جدول، دقيقة في التسجيل)</span>
        </label>
        <input
          id={ids.locator}
          className="input"
          dir="auto"
          value={locator}
          maxLength={500}
          placeholder="مثلاً: ص. ٥٦، جدول ٢"
          aria-invalid={!!errors.sourceLocator}
          onChange={(e) => onLocator(e.target.value)}
        />
        {errors.sourceLocator && <span className="field-error">{errors.sourceLocator}</span>}
      </div>
    </fieldset>
  );
}
