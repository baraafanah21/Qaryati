import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, unwrapWithResponse } from '../../api/client';
import { hasCode, type ErrorCode } from '../../api/errors';
import { CLAIM_TYPE, SOURCE_TYPE } from '../../api/labels';
import { useAuth } from '../../auth/auth-context';
import { ErrorMessage, Reliability, StatusChip } from '../../components/feedback';
import { describeFact } from '../../lib/claim-value';
import { formatDate, formatRelative, shortId } from '../../lib/format';
import {
  AUDIT_ACTION,
  useClaim,
  useClaimHistory,
  useFact,
  useSource,
  useVillageNames,
} from './editor-data';

type Action = 'verify' | 'dispute' | 'reject' | 'prefer';

const ACTION_PATH = {
  verify: '/api/v1/claims/{id}/verify',
  dispute: '/api/v1/claims/{id}/dispute',
  reject: '/api/v1/claims/{id}/reject',
  prefer: '/api/v1/claims/{id}/prefer',
} as const;

const DONE: Record<Action, string> = {
  verify: 'تم التوثيق.',
  dispute: 'سُجّل الاعتراض.',
  reject: 'رُفضت المعلومة.',
  prefer: 'صارت هاي القيمة المنشورة.',
};

/**
 * One claim: its value, source, author and history, and the review actions.
 * Every action sends `If-Match` with the ETag of the last read; the API
 * decides (four eyes, transitions, a source before verifying) and the panel
 * shows its answer inline.
 */
export function ClaimPanel({ claimId, onClose }: { claimId: string; onClose: () => void }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const ids = { note: useId(), title: useId() };
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [note, setNote] = useState('');
  const [done, setDone] = useState<Action | null>(null);

  const claimQuery = useClaim(claimId);
  const claim = claimQuery.data?.claim;
  const fact = useFact(claim);
  const source = useSource(claim?.sourceId);
  const villages = useVillageNames(claim ? [claim.villageId] : []);
  const history = useClaimHistory(claim);
  const village = claim ? villages.data?.get(claim.villageId) : undefined;

  useEffect(() => {
    headingRef.current?.focus();
  }, [claimId]);

  const review = useMutation({
    mutationFn: async (action: Action) => {
      const etag = claimQuery.data?.etag;
      if (!etag) throw new Error('No ETag read yet');
      const body = note.trim() ? { note: note.trim() } : {};
      return unwrapWithResponse(
        api.POST(ACTION_PATH[action], {
          params: { path: { id: claimId }, header: { 'If-Match': etag } },
          body,
        }),
      );
    },
    onSuccess: ({ data, response }, action) => {
      queryClient.setQueryData(['private', 'claim', claimId], {
        claim: data,
        etag: response.headers.get('ETag') ?? `"${data.version}"`,
      });
      setDone(action);
      setNote('');
      void queryClient.invalidateQueries({ queryKey: ['private', 'queue'] });
      void queryClient.invalidateQueries({ queryKey: ['private', 'conflicts'] });
      void queryClient.invalidateQueries({ queryKey: ['private', 'facts'] });
      void queryClient.invalidateQueries({ queryKey: ['private', 'history-log'] });
      void queryClient.invalidateQueries({ queryKey: ['village-profile'] });
    },
    onError: (error) => {
      // Someone changed the claim: read it again so the next try sends the new ETag.
      if (hasCode(error, 'VERSION_CONFLICT', 'PRECONDITION_REQUIRED')) void claimQuery.refetch();
    },
  });

  const act = (action: Action) => {
    setDone(null);
    review.mutate(action);
  };

  const pendingAction = review.isPending ? review.variables : null;
  const overrides: Partial<Record<ErrorCode, string>> = {};
  if (hasCode(review.error, 'CONSTRAINT_VIOLATION')) {
    const action = review.variables;
    overrides.CONSTRAINT_VIOLATION =
      (action === 'reject' || action === 'dispute') && !note.trim()
        ? 'اكتب سبب القرار في ملاحظة المراجعة، الرفض والاعتراض بحاجة لملاحظة.'
        : action === 'verify' && claim && !claim.sourceId
          ? 'ما بنقدر نوثّق معلومة بدون مصدر.'
          : 'حالة المعلومة ما بتسمح بهذا القرار.';
  }

  return (
    <aside className="claim-panel card" aria-labelledby={ids.title}>
      <div className="claim-panel__top">
        <span className="small muted">
          {claim ? CLAIM_TYPE[claim.claimType] : 'معلومة'}
          {village && <> · {village.displayNameAr}</>}
        </span>
        <button type="button" className="btn btn--ghost btn--small" onClick={onClose}>
          إغلاق<span className="visually-hidden"> لوحة المراجعة</span>
        </button>
      </div>

      <h2 id={ids.title} ref={headingRef} tabIndex={-1} className="claim-panel__value" dir="auto">
        {claim && fact.data
          ? describeFact(claim.claimType, fact.data)
          : fact.isPending || claimQuery.isPending
            ? '…'
            : 'القيمة غير متاحة'}
      </h2>

      {claimQuery.isError && <ErrorMessage error={claimQuery.error} />}

      {claim && (
        <>
          <div className="row">
            <StatusChip status={claim.status} />
            {claim.isPreferred && <span className="chip chip--verified">القيمة المنشورة</span>}
          </div>

          <dl className="facts-grid claim-panel__facts">
            <div>
              <dt>المصدر</dt>
              <dd>
                {claim.sourceId ? (
                  source.data ? (
                    <cite dir="auto">{source.data.title}</cite>
                  ) : (
                    '…'
                  )
                ) : (
                  <span className="chip chip--danger">بدون مصدر</span>
                )}
              </dd>
            </div>
            <div>
              <dt>الموثوقية</dt>
              <dd>
                {source.data ? (
                  <>
                    <Reliability value={source.data.reliability} />
                    <span className="dd-sub">{SOURCE_TYPE[source.data.sourceType]}</span>
                  </>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt>مكان في المصدر</dt>
              <dd dir="auto">{claim.sourceLocator ?? '—'}</dd>
            </div>
            <div>
              <dt>أضافها</dt>
              <dd>
                {claim.createdBy === user?.id ? (
                  'أنت'
                ) : (
                  <>
                    مساهم{' '}
                    <span className="ltr" title={claim.createdBy}>
                      {shortId(claim.createdBy)}
                    </span>
                  </>
                )}
                <span className="dd-sub">{formatRelative(claim.createdAt)}</span>
              </dd>
            </div>
            {claim.reviewNote && (
              <div className="form-grid__wide">
                <dt>آخر ملاحظة مراجعة</dt>
                <dd dir="auto">{claim.reviewNote}</dd>
              </div>
            )}
          </dl>

          {claim.supersedesId && (
            <p className="small muted">
              هاي المعلومة تصحيح لمعلومة سابقة ({shortId(claim.supersedesId)}).
            </p>
          )}
          {claim.createdBy === user?.id && (
            <p className="alert alert--warn">أنت أضفت هاي المعلومة، فلازم يراجعها محرر غيرك.</p>
          )}
          {village && (
            <p className="small">
              <Link to={`/villages/${village.slug}`}>صفحة {village.displayNameAr}</Link>
            </p>
          )}

          <div className="field">
            <label htmlFor={ids.note}>
              ملاحظة المراجعة <span className="hint">(مطلوبة للرفض والاعتراض)</span>
            </label>
            <textarea
              id={ids.note}
              className="textarea"
              rows={3}
              maxLength={2000}
              dir="auto"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="claim-panel__actions">
            <button
              type="button"
              className="btn btn--primary"
              disabled={review.isPending}
              onClick={() => act('verify')}
            >
              {pendingAction === 'verify' ? 'لحظة…' : 'توثيق ونشر'}
            </button>
            <button
              type="button"
              className="btn btn--outline"
              disabled={review.isPending}
              onClick={() => act('dispute')}
            >
              {pendingAction === 'dispute' ? 'لحظة…' : 'اعتراض'}
            </button>
            <button
              type="button"
              className="btn btn--danger-outline"
              disabled={review.isPending}
              onClick={() => act('reject')}
            >
              {pendingAction === 'reject' ? 'لحظة…' : 'رفض'}
            </button>
            {claim.status === 'VERIFIED' && !claim.isPreferred && (
              <button
                type="button"
                className="btn btn--green-outline"
                disabled={review.isPending}
                onClick={() => act('prefer')}
              >
                {pendingAction === 'prefer' ? 'لحظة…' : 'اجعلها القيمة المنشورة'}
              </button>
            )}
          </div>

          <div aria-live="polite">
            <ErrorMessage error={review.error} overrides={overrides} />
            {done && <p className="alert alert--success">{DONE[done]}</p>}
          </div>

          <section aria-label="سجل المعلومة" className="claim-panel__history">
            <h3 className="mini-title">السجل</h3>
            {history.data && history.data.entries.length > 0 ? (
              <ol className="plain-list stack" style={{ ['--gap' as string]: '6px' }}>
                {history.data.entries.map((e) => {
                  const after = e.after as { reviewNote?: string | null } | null;
                  return (
                    <li key={e.id} className="small">
                      <strong>{AUDIT_ACTION[e.action] ?? e.action}</strong>
                      {' · '}
                      {e.actorId === user?.id ? 'أنت' : e.actorId ? shortId(e.actorId) : 'النظام'}
                      {' · '}
                      <time dateTime={e.occurredAt}>{formatDate(e.occurredAt)}</time>
                      {after?.reviewNote && e.action !== 'claim.submitted' && (
                        <span className="dd-sub" dir="auto">
                          «{after.reviewNote}»
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : history.isPending ? (
              <span className="skeleton" style={{ height: 40 }} />
            ) : history.isError ? (
              <ErrorMessage error={history.error} />
            ) : (
              <p className="small muted">ما في سجل ضمن آخر تغييرات القرية.</p>
            )}
            {history.data?.truncated && (
              <p className="tiny muted">يعرض آخر ١٠٠ تغيير على هذه القرية فقط.</p>
            )}
          </section>
        </>
      )}
    </aside>
  );
}
