import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useId, useRef, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router';
import { api, unwrap, type Schemas } from '../../api/client';
import { CLAIM_TYPE, keysOf } from '../../api/labels';
import { useAuth } from '../../auth/auth-context';
import { ErrorMessage, StatusChip } from '../../components/feedback';
import { describeFact, type ClaimType } from '../../lib/claim-value';
import { formatNumber, formatRelative } from '../../lib/format';
import { ClaimPanel } from './ClaimPanel';
import { useClaim, useFact, useSource, useVillageNames } from './editor-data';
import './editor.css';

type Claim = Schemas['ClaimResponse'];
type Tab = 'queue' | 'conflicts';
const PAGE_SIZE = 10;

function useParam(name: string): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams();
  return [
    params.get(name) ?? '',
    (value) =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (value) next.set(name, value);
          else next.delete(name);
          if (name !== 'claim' && name !== 'page') next.delete('page');
          return next;
        },
        { replace: name === 'claim' },
      ),
  ];
}

function ValueCell({ claim }: { claim: Claim }) {
  const fact = useFact(claim);
  if (fact.data) return <span dir="auto">{describeFact(claim.claimType, fact.data)}</span>;
  if (fact.isPending) return <span className="skeleton" style={{ height: 16, width: 120 }} />;
  return <span className="muted">—</span>;
}

function SourceCell({ id }: { id: string | null }) {
  const source = useSource(id);
  if (!id) return <span className="chip chip--danger">بدون مصدر</span>;
  if (source.data) return <cite dir="auto">{source.data.title}</cite>;
  return <span className="skeleton" style={{ height: 16, width: 100 }} />;
}

function Pager({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="الصفحات" className="pager">
      <span className="small muted">
        صفحة {formatNumber(page + 1)} من {formatNumber(totalPages)}
      </span>
      <span className="row">
        <button
          type="button"
          className="btn btn--outline btn--small"
          disabled={page <= 0}
          onClick={() => onPage(page - 1)}
        >
          السابق
        </button>
        <button
          type="button"
          className="btn btn--outline btn--small"
          disabled={page + 1 >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          التالي
        </button>
      </span>
    </nav>
  );
}

function ClaimTypeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <label htmlFor={id} className="search-results__sort">
      النوع
      <select
        id={id}
        className="select select--compact"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">كل الأنواع</option>
        {keysOf(CLAIM_TYPE).map((t) => (
          <option key={t} value={t}>
            {CLAIM_TYPE[t]}
          </option>
        ))}
      </select>
    </label>
  );
}

function Queue({ selected, onOpen }: { selected: string; onOpen: (id: string) => void }) {
  const statusId = useId();
  const [status, setStatus] = useParam('status');
  const [claimType, setClaimType] = useParam('type');
  const [pageText, setPage] = useParam('page');
  const page = Math.max(0, Number(pageText) || 0);

  const query = {
    page,
    size: PAGE_SIZE,
    status: status === 'DISPUTED' ? ('DISPUTED' as const) : ('UNVERIFIED' as const),
    ...(claimType ? { claimType: claimType as ClaimType } : {}),
  };
  const queue = useQuery({
    queryKey: ['private', 'queue', query],
    placeholderData: keepPreviousData,
    queryFn: () => unwrap(api.GET('/api/v1/curation/queue', { params: { query } })),
  });
  const claims = queue.data?.content ?? [];
  const villages = useVillageNames(claims.map((c) => c.villageId));

  const onRowKey = (event: KeyboardEvent, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(id);
    }
  };

  return (
    <section
      aria-labelledby="queue-title"
      className="stack"
      style={{ ['--gap' as string]: '14px' }}
    >
      <div className="section-head">
        <h1 id="queue-title" className="editor__title">
          معلومات بانتظار المراجعة
        </h1>
        <div className="row">
          <label htmlFor={statusId} className="search-results__sort">
            الحالة
            <select
              id={statusId}
              className="select select--compact"
              value={query.status}
              onChange={(e) => setStatus(e.target.value === 'UNVERIFIED' ? '' : e.target.value)}
            >
              <option value="UNVERIFIED">غير موثّقة</option>
              <option value="DISPUTED">متنازع عليها</option>
            </select>
          </label>
          <ClaimTypeSelect value={claimType} onChange={setClaimType} />
        </div>
      </div>

      {queue.isError ? (
        <ErrorMessage error={queue.error} />
      ) : queue.isPending ? (
        <span className="skeleton" style={{ height: 240 }} aria-busy="true" />
      ) : claims.length === 0 ? (
        <div className="state">
          <h2 className="mini-title">ما في معلومات بانتظار المراجعة هنا</h2>
          <p className="small muted">غيّر الحالة أو النوع، أو ارجع بعدين.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table queue-table">
            <caption className="visually-hidden">
              اختر صفاً لفتح لوحة المراجعة. {formatNumber(queue.data.page.totalElements)} معلومة.
            </caption>
            <thead>
              <tr>
                <th scope="col">النوع</th>
                <th scope="col">القرية</th>
                <th scope="col">القيمة</th>
                <th scope="col">المصدر</th>
                <th scope="col">أضيفت</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((claim) => (
                <tr
                  key={claim.id}
                  className={claim.id === selected ? 'is-selected' : undefined}
                  onClick={() => onOpen(claim.id)}
                >
                  <td>
                    <span className="chip">{CLAIM_TYPE[claim.claimType]}</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="queue-table__open"
                      aria-pressed={claim.id === selected}
                      onKeyDown={(e) => onRowKey(e, claim.id)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(claim.id);
                      }}
                    >
                      {villages.data?.get(claim.villageId)?.displayNameAr ?? '…'}
                    </button>
                  </td>
                  <td>
                    <ValueCell claim={claim} />
                  </td>
                  <td>
                    <SourceCell id={claim.sourceId} />
                  </td>
                  <td className="muted">
                    <time dateTime={claim.createdAt}>{formatRelative(claim.createdAt)}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager
        page={page}
        totalPages={queue.data?.page.totalPages ?? 0}
        onPage={(p) => setPage(p ? String(p) : '')}
      />
    </section>
  );
}

function ConflictClaimCard({
  id,
  selected,
  onOpen,
}: {
  id: string;
  selected: boolean;
  onOpen: (id: string) => void;
}) {
  const claimQuery = useClaim(id);
  const claim = claimQuery.data?.claim;
  const fact = useFact(claim);
  return (
    <li className={`conflict-claim card${selected ? ' conflict-claim--selected' : ''}`}>
      {claimQuery.isError ? (
        <ErrorMessage error={claimQuery.error} />
      ) : !claim ? (
        <span className="skeleton" style={{ height: 80 }} />
      ) : (
        <>
          <p className="conflict-claim__value" dir="auto">
            {fact.data ? describeFact(claim.claimType, fact.data) : '…'}
          </p>
          <div className="row">
            <StatusChip status={claim.status} />
            {claim.isPreferred && <span className="chip chip--verified">المنشورة</span>}
          </div>
          <p className="small">
            <SourceCell id={claim.sourceId} />
          </p>
          <button
            type="button"
            className="btn btn--outline btn--small"
            aria-pressed={selected}
            onClick={() => onOpen(id)}
          >
            راجع هاي القيمة
          </button>
        </>
      )}
    </li>
  );
}

function Conflicts({ selected, onOpen }: { selected: string; onOpen: (id: string) => void }) {
  const [claimType, setClaimType] = useParam('type');
  const [pageText, setPage] = useParam('page');
  const [open, setOpen] = useParam('group');
  const page = Math.max(0, Number(pageText) || 0);
  const query = {
    page,
    size: PAGE_SIZE,
    ...(claimType ? { claimType: claimType as ClaimType } : {}),
  };
  const conflicts = useQuery({
    queryKey: ['private', 'conflicts', query],
    placeholderData: keepPreviousData,
    queryFn: () => unwrap(api.GET('/api/v1/curation/conflicts', { params: { query } })),
  });
  const items = conflicts.data?.content ?? [];
  const villages = useVillageNames(items.map((c) => c.villageId));

  return (
    <section
      aria-labelledby="conflicts-title"
      className="stack"
      style={{ ['--gap' as string]: '14px' }}
    >
      <div className="section-head">
        <h1 id="conflicts-title" className="editor__title">
          خلافات بين المصادر
        </h1>
        <ClaimTypeSelect value={claimType} onChange={setClaimType} />
      </div>
      <p className="muted small">
        أسئلة لها أكثر من قيمة. لا شيء يُحذف: اختر القيمة المنشورة واكتب سبب رفض الأخرى أو الاعتراض
        عليها.
      </p>
      {conflicts.isError ? (
        <ErrorMessage error={conflicts.error} />
      ) : conflicts.isPending ? (
        <span className="skeleton" style={{ height: 160 }} />
      ) : items.length === 0 ? (
        <div className="state">
          <h2 className="mini-title">ما في خلافات مفتوحة</h2>
        </div>
      ) : (
        <ul className="plain-list stack" style={{ ['--gap' as string]: '10px' }}>
          {items.map((c) => {
            const expanded = open === c.groupKey;
            const panelId = `conflict-${c.groupKey.replace(/[^a-zA-Z0-9-]/g, '_')}`;
            return (
              <li key={c.groupKey} className="conflict">
                <div className="conflict__head">
                  <span>
                    <strong>{villages.data?.get(c.villageId)?.displayNameAr ?? '…'}</strong> ·{' '}
                    {CLAIM_TYPE[c.claimType]} · {formatNumber(c.distinctValues)} قيم من{' '}
                    {formatNumber(c.claimCount)} معلومات
                  </span>
                  <button
                    type="button"
                    className="btn btn--green-outline btn--small"
                    aria-expanded={expanded}
                    aria-controls={panelId}
                    onClick={() => setOpen(expanded ? '' : c.groupKey)}
                  >
                    {expanded ? 'إخفاء' : 'حلّ الخلاف'}
                  </button>
                </div>
                {expanded && (
                  <ul id={panelId} className="conflict__claims" aria-label="القيم المتنافسة">
                    {c.claimIds.map((id) => (
                      <ConflictClaimCard
                        key={id}
                        id={id}
                        selected={id === selected}
                        onOpen={onOpen}
                      />
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pager
        page={page}
        totalPages={conflicts.data?.page.totalPages ?? 0}
        onPage={(p) => setPage(p ? String(p) : '')}
      />
    </section>
  );
}

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'queue', label: 'طابور المراجعة' },
  { tab: 'conflicts', label: 'الخلافات' },
];

/** The editor screen (EDITOR and ADMIN): the review queue and the conflicts, with a side panel. */
export function EditorPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'conflicts' ? 'conflicts' : 'queue';
  const [selected, setSelected] = useParam('claim');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Counts for the tab badges.
  const queueCount = useQuery({
    queryKey: ['private', 'queue', 'count'],
    queryFn: () => unwrap(api.GET('/api/v1/curation/queue', { params: { query: { size: 1 } } })),
  });
  const conflictCount = useQuery({
    queryKey: ['private', 'conflicts', 'count'],
    queryFn: () =>
      unwrap(api.GET('/api/v1/curation/conflicts', { params: { query: { size: 1 } } })),
  });

  const switchTab = (t: Tab) => setParams(t === 'queue' ? {} : { tab: t });
  const onTabKey = (event: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next: Tab =
      event.key === 'Home'
        ? 'queue'
        : event.key === 'End'
          ? 'conflicts'
          : tab === 'queue'
            ? 'conflicts'
            : 'queue';
    switchTab(next);
    tabRefs.current[TABS.findIndex((t) => t.tab === next)]?.focus();
  };

  return (
    <div className="container page editor">
      <div className="editor__bar">
        <div role="tablist" aria-label="أقسام التحرير" className="editor__tabs">
          {TABS.map((t, i) => {
            const count =
              t.tab === 'queue'
                ? queueCount.data?.page.totalElements
                : conflictCount.data?.page.totalElements;
            return (
              <button
                key={t.tab}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`editor-tab-${t.tab}`}
                aria-selected={tab === t.tab}
                aria-controls="editor-panel"
                tabIndex={tab === t.tab ? 0 : -1}
                className="editor__tab"
                onClick={() => switchTab(t.tab)}
                onKeyDown={onTabKey}
              >
                {t.label}
                {count !== undefined && (
                  <span
                    className={`editor__count${t.tab === 'conflicts' && count > 0 ? ' editor__count--warn' : ''}`}
                  >
                    {formatNumber(count)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {user && <span className="small muted ltr">{user.email}</span>}
      </div>

      <div className="editor__layout">
        <div
          id="editor-panel"
          role="tabpanel"
          aria-labelledby={`editor-tab-${tab}`}
          className="editor__main"
        >
          {tab === 'queue' ? (
            <Queue selected={selected} onOpen={setSelected} />
          ) : (
            <Conflicts selected={selected} onOpen={setSelected} />
          )}
        </div>
        {selected ? (
          <ClaimPanel key={selected} claimId={selected} onClose={() => setSelected('')} />
        ) : (
          <aside className="claim-panel claim-panel--empty card" aria-label="لوحة المراجعة">
            <p className="muted">
              اختر معلومة من القائمة لتراجعها هنا: قيمتها ومصدرها ومن أضافها وسجلها.
            </p>
            <p className="small muted">
              لا يمكنك مراجعة معلومة أضفتها أنت. كل قرار يُسجَّل في سجل التغييرات.
            </p>
          </aside>
        )}
      </div>
    </div>
  );
}
