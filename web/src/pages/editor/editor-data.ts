import { useQuery } from '@tanstack/react-query';
import { api, unwrap, unwrapWithResponse, type Schemas } from '../../api/client';
import { FACT_PATH, type AnyFact, type ClaimType } from '../../lib/claim-value';

type Claim = Schemas['ClaimResponse'];

const FACT_PAGE = 100;
/** A village rarely has more claims of one type; past this the value shows as unknown. */
const FACT_PAGES_MAX = 5;

/**
 * Every claim (any review state) of one type for one village, from the fact
 * list with `includeUnverified=true` (EDITOR+). The review queue returns
 * claims without their value; this is where the value comes from. One request
 * per village and type, shared by every row that needs it.
 */
export function useVillageFacts(type: ClaimType | undefined, villageId: string | undefined) {
  return useQuery({
    queryKey: ['private', 'facts', type, villageId],
    enabled: !!type && !!villageId,
    staleTime: 60_000,
    queryFn: async () => {
      const path = FACT_PATH[type as ClaimType] as '/api/v1/villages/{id}/names';
      const all: AnyFact[] = [];
      for (let page = 0; page < FACT_PAGES_MAX; page += 1) {
        const data = await unwrap(
          api.GET(path, {
            params: {
              path: { id: villageId ?? '' },
              query: { includeUnverified: 'true', page, size: FACT_PAGE },
            },
          }),
        );
        all.push(...(data.content as AnyFact[]));
        if (page + 1 >= data.page.totalPages) break;
      }
      return new Map(all.map((f) => [f.claimId, f]));
    },
  });
}

export function useFact(claim: Pick<Claim, 'id' | 'claimType' | 'villageId'> | undefined) {
  const facts = useVillageFacts(claim?.claimType, claim?.villageId);
  return { ...facts, data: claim ? facts.data?.get(claim.id) : undefined };
}

/** Village names for a page of claims: one `GET /villages?ids=` (editors see drafts too). */
export function useVillageNames(ids: string[]) {
  const unique = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ['private', 'village-names', unique],
    enabled: unique.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const page = await unwrap(
        api.GET('/api/v1/villages', {
          params: { query: { ids: unique.join(','), size: Math.min(100, unique.length) } },
        }),
      );
      return new Map(page.content.map((v) => [v.id, v]));
    },
  });
}

/** One source, cached for the session (sources change rarely). */
export function useSource(id: string | null | undefined) {
  return useQuery({
    queryKey: ['private', 'source', id],
    enabled: !!id,
    staleTime: Infinity,
    queryFn: () => unwrap(api.GET('/api/v1/sources/{id}', { params: { path: { id: id ?? '' } } })),
  });
}

/** The claim with the `ETag` its review actions must send back as `If-Match`. */
export function useClaim(id: string | null | undefined) {
  return useQuery({
    queryKey: ['private', 'claim', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, response } = await unwrapWithResponse(
        api.GET('/api/v1/claims/{id}', { params: { path: { id: id ?? '' } } }),
      );
      return { claim: data, etag: response.headers.get('ETag') ?? `"${data.version}"` };
    },
  });
}

/** Audit entries of one claim, from the latest page of its village's change history. */
export function useClaimHistory(claim: Pick<Claim, 'id' | 'villageId'> | undefined) {
  return useQuery({
    queryKey: ['private', 'history-log', claim?.villageId],
    enabled: !!claim,
    staleTime: 10_000,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/villages/{id}/history-log', {
          params: { path: { id: claim?.villageId ?? '' }, query: { limit: 100 } },
        }),
      ),
    select: (page) => ({
      entries: page.content.filter((e) => e.entityId === claim?.id),
      truncated: page.nextCursor !== null,
    }),
  });
}

export const AUDIT_ACTION: Record<string, string> = {
  'claim.submitted': 'أُضيفت',
  'claim.edited': 'عُدّلت',
  'claim.withdrawn': 'سُحبت',
  'claim.verified': 'وُثّقت',
  'claim.disputed': 'اعتُرض عليها',
  'claim.rejected': 'رُفضت',
  'claim.preferred': 'اختيرت قيمة منشورة',
};
