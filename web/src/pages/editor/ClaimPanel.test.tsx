import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { editor, jsonResponse, problem, renderAt } from '../../test/render';
import { ClaimPanel } from './ClaimPanel';

const CLAIM_ID = '01a2132e-0000-7000-8000-0000000000c1';
const VILLAGE_ID = '01a2132e-0000-7000-8000-0000000000a1';

const claim = {
  id: CLAIM_ID,
  claimType: 'POPULATION',
  villageId: VILLAGE_ID,
  groupKey: 'g',
  valueHash: 'h',
  sourceId: null,
  sourceLocator: 'p. 56',
  status: 'UNVERIFIED',
  isPreferred: false,
  supersedesId: null,
  createdBy: editor?.id,
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null,
  version: 3,
  createdAt: '2026-11-30T00:00:00.000Z',
  updatedAt: '2026-11-30T00:00:00.000Z',
};

/** Routes the client's requests; records the review action requests. */
function stubApi(reviewAnswer: () => Response) {
  const reviews: Request[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) => {
      const { pathname } = new URL(request.url);
      if (pathname.endsWith('/verify') || pathname.endsWith('/reject')) {
        reviews.push(request);
        return Promise.resolve(reviewAnswer());
      }
      if (pathname === `/api/v1/claims/${CLAIM_ID}`) {
        return Promise.resolve(jsonResponse(200, claim, { ETag: '"3"' }));
      }
      if (pathname.endsWith('/population')) {
        return Promise.resolve(
          jsonResponse(200, {
            content: [
              {
                ...claim,
                claimId: CLAIM_ID,
                population: 2400,
                referenceYear: 1945,
                countType: 'CENSUS',
              },
            ],
            page: { number: 0, size: 100, totalElements: 1, totalPages: 1 },
          }),
        );
      }
      if (pathname === '/api/v1/villages') {
        return Promise.resolve(
          jsonResponse(200, {
            content: [{ id: VILLAGE_ID, slug: 'lifta', displayNameAr: 'لفتا' }],
            page: { number: 0, size: 1, totalElements: 1, totalPages: 1 },
          }),
        );
      }
      if (pathname.endsWith('/history-log')) {
        return Promise.resolve(jsonResponse(200, { content: [], nextCursor: null }));
      }
      return Promise.resolve(jsonResponse(404, problem(404, 'NOT_FOUND')));
    }),
  );
  return reviews;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ClaimPanel', () => {
  it('shows the value, and the four-eyes message inline when the author verifies', async () => {
    const reviews = stubApi(() => jsonResponse(403, problem(403, 'SELF_VERIFICATION_FORBIDDEN')));
    renderAt(<ClaimPanel claimId={CLAIM_ID} onClose={() => undefined} />, {
      auth: { user: editor },
    });

    expect(await screen.findByRole('heading', { name: /٢٬٤٠٠ نسمة/ })).toBeInTheDocument();
    expect(screen.getByText('أنت أضفت هاي المعلومة، فلازم يراجعها محرر غيرك.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'توثيق ونشر' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ما بتقدر توثّق معلومة أنت أضفتها. لازم محرر ثاني.',
    );
    expect(reviews[0]?.headers.get('If-Match')).toBe('"3"');
  });

  it('shows the version conflict message and reads the claim again', async () => {
    stubApi(() => jsonResponse(412, problem(412, 'VERSION_CONFLICT')));
    renderAt(<ClaimPanel claimId={CLAIM_ID} onClose={() => undefined} />, {
      auth: { user: editor },
    });

    await screen.findByRole('heading', { name: /٢٬٤٠٠ نسمة/ });
    await userEvent.type(screen.getByLabelText(/ملاحظة المراجعة/), 'not in the table');
    await userEvent.click(screen.getByRole('button', { name: 'رفض' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'حدا عدّل هاي المعلومة قبلك. حدّث الصفحة وجرب مرة ثانية.',
    );
    const claimReads = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter(
          ([r]) => new URL((r as Request).url).pathname === `/api/v1/claims/${CLAIM_ID}`,
        ).length;
    // The first read, then the one after the 412, so the next try sends the new ETag.
    await waitFor(() => expect(claimReads()).toBe(2));
  });
});
