import { Link } from 'react-router';
import type { Schemas } from '../api/client';
import { errorMessage, type ErrorCode } from '../api/errors';
import { CLAIM_STATUS, CLAIM_STATUS_TONE } from '../api/labels';
import { formatNumber } from '../lib/format';

/** An API error in Arabic, shown inline next to the form or action that failed. */
export function ErrorMessage({
  error,
  overrides,
  id,
}: {
  error: unknown;
  overrides?: Partial<Record<ErrorCode, string>>;
  id?: string;
}) {
  if (!error) return null;
  return (
    <div id={id} role="alert" className="alert alert--error">
      {errorMessage(error, overrides)}
    </div>
  );
}

/** The review state of a claim: colour plus its label, never colour alone. */
export function StatusChip({ status }: { status: Schemas['ClaimResponse']['status'] }) {
  const tone = CLAIM_STATUS_TONE[status];
  return (
    <span className={`chip${tone === 'neutral' ? '' : ` chip--${tone}`}`}>
      {CLAIM_STATUS[status]}
    </span>
  );
}

/** "المصدر: title · locator · موثّقة": where a published fact comes from. */
export function SourceNote({
  source,
  locator,
  verified = true,
}: {
  source: Schemas['ProfileSource'] | null | undefined;
  locator?: string | null;
  verified?: boolean;
}) {
  if (!source) return <p className="source-note">بدون مصدر</p>;
  return (
    <p className="source-note">
      المصدر:{' '}
      <cite className="source-note__title" dir="auto">
        {source.title}
      </cite>
      {locator ? (
        <>
          {' · '}
          <bdi>{locator}</bdi>
        </>
      ) : null}
      {verified ? ' · موثّقة' : null}
    </p>
  );
}

/** What a page shows for a fact the profile does not have yet. */
export function NoFact({ contributeTo, kind }: { contributeTo?: string; kind?: string }) {
  return (
    <p className="empty-fact">
      ما في معلومة موثّقة بعد.{' '}
      {contributeTo && (
        <Link to={kind ? `${contributeTo}?kind=${kind}` : contributeTo}>
          ساهم بمعلومة مع مصدرها
        </Link>
      )}
    </p>
  );
}

export function Reliability({ value }: { value: number }) {
  return (
    <span>
      الموثوقية {formatNumber(value)} من {formatNumber(5)}
    </span>
  );
}
