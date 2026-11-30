import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router';
import { api, unwrap, type Schemas } from '../../api/client';
import { CLAIM_TYPE } from '../../api/labels';
import { canReview, useAuth } from '../../auth/auth-context';
import { ErrorMessage, Reliability, StatusChip } from '../../components/feedback';
import { formatRelative, shortId } from '../../lib/format';
import { KIND_LABEL, isContributeKind } from './kinds';

/** What the contribute page hands over in the link's state (history state survives a reload). */
interface SubmittedState {
  kind?: string;
  villageSlug?: string;
  villageName?: string;
  source?: Schemas['SourceResponse'] | null;
}

/**
 * The contributor's pending claim. `GET /claims/{id}` is for editors only, so
 * a contributor sees what they just sent; an editor also sees the live state.
 */
export function SubmittedClaimPage() {
  const { claimId = '' } = useParams();
  const { user } = useAuth();
  const state = (useLocation().state ?? {}) as SubmittedState;
  const reviewer = canReview(user);

  const claim = useQuery({
    queryKey: ['private', 'claim', claimId],
    enabled: reviewer,
    queryFn: () => unwrap(api.GET('/api/v1/claims/{id}', { params: { path: { id: claimId } } })),
  });

  return (
    <div className="container page contribute-done">
      <article className="card stack" style={{ ['--gap' as string]: '14px' }}>
        <p className="small muted">
          {state.villageSlug ? (
            <Link to={`/villages/${state.villageSlug}`}>
              {state.villageName ?? state.villageSlug}
            </Link>
          ) : (
            'معلومة مرسلة'
          )}
        </p>
        <h1 className="page-title">معلومتك بانتظار المراجعة</h1>
        <dl className="facts-grid">
          <div>
            <dt>النوع</dt>
            <dd>
              {claim.data
                ? CLAIM_TYPE[claim.data.claimType]
                : isContributeKind(state.kind ?? null)
                  ? KIND_LABEL[state.kind as keyof typeof KIND_LABEL]
                  : '—'}
            </dd>
          </div>
          <div>
            <dt>الحالة</dt>
            <dd>
              {claim.data ? (
                <StatusChip status={claim.data.status} />
              ) : (
                <StatusChip status="UNVERIFIED" />
              )}
            </dd>
          </div>
          <div>
            <dt>رقم المعلومة</dt>
            <dd className="ltr" title={claimId}>
              {shortId(claimId)}
            </dd>
          </div>
          {claim.data && (
            <div>
              <dt>أضيفت</dt>
              <dd>{formatRelative(claim.data.createdAt)}</dd>
            </div>
          )}
          {state.source && (
            <div className="form-grid__wide">
              <dt>المصدر</dt>
              <dd>
                <cite dir="auto">{state.source.title}</cite>
                <span className="dd-sub">
                  <Reliability value={state.source.reliability} />
                </span>
              </dd>
            </div>
          )}
        </dl>
        {claim.data?.reviewNote && (
          <p className="alert alert--warn">ملاحظة المراجعة: {claim.data.reviewNote}</p>
        )}
        <ErrorMessage error={claim.error} />
        <p className="muted small">
          محرر غيرك رح يراجعها مع المصدر. إذا توثّقت، بتظهر على صفحة القرية مع اسم مصدرها.
        </p>
        {state.villageSlug && (
          <p>
            <Link className="btn btn--outline" to={`/villages/${state.villageSlug}`}>
              ارجع لصفحة القرية
            </Link>
          </p>
        )}
      </article>
    </div>
  );
}
