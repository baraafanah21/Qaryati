import { describe, expect, it } from 'vitest';
import { ApiError, errorMessage, fieldErrors, toApiError } from './errors';

function problem(code: string, extra: Record<string, unknown> = {}) {
  return {
    type: 'https://example.test',
    title: 't',
    status: 400,
    code,
    detail: 'English detail the UI must not show',
    instance: '/api/v1/x',
    traceId: 'trace-1',
    timestamp: '2026-11-30T00:00:00.000Z',
    ...extra,
  };
}

const response = (status: number, headers: Record<string, string> = {}) =>
  new Response(null, { status, headers });

describe('toApiError', () => {
  it('reads code, field errors and trace id from problem details', () => {
    const error = toApiError(
      problem('VALIDATION_FAILED', {
        errors: [{ field: 'population', code: 'TOO_SMALL', message: 'x' }],
      }),
      response(400),
    );
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.fieldErrors).toHaveLength(1);
    expect(error.traceId).toBe('trace-1');
  });

  it('reads Retry-After on RATE_LIMITED', () => {
    const error = toApiError(problem('RATE_LIMITED'), response(429, { 'Retry-After': '12' }));
    expect(error.retryAfter).toBe(12);
    expect(errorMessage(error)).toBe('طلبات كثيرة بوقت قصير. استنّى ١٢ ثانية وجرّب مرة ثانية.');
  });

  it('falls back to UNKNOWN for a body that is not problem details', () => {
    expect(toApiError('<html>', response(502)).code).toBe('UNKNOWN');
    expect(toApiError(problem('SOMETHING_NEW'), response(400)).code).toBe('UNKNOWN');
  });
});

describe('errorMessage', () => {
  it.each([
    ['VERSION_CONFLICT', 'حدا عدّل هاي المعلومة قبلك. حدّث الصفحة وجرب مرة ثانية.'],
    ['SELF_VERIFICATION_FORBIDDEN', 'ما بتقدر توثّق معلومة أنت أضفتها. لازم محرر ثاني.'],
    ['FORBIDDEN', 'ما عندك صلاحية لهذا الإجراء.'],
    ['UNAUTHENTICATED', 'لازم تسجّل الدخول أولاً.'],
  ] as const)('maps %s to Arabic, never the English detail', (code, text) => {
    const error = new ApiError({ status: 400, code, detail: 'English' });
    expect(errorMessage(error)).toBe(text);
  });

  it('words a locked account the same as wrong credentials, with the lockout rule', () => {
    const message = errorMessage(new ApiError({ status: 401, code: 'INVALID_CREDENTIALS' }));
    expect(message).toContain('البريد أو كلمة السر غير صحيحة');
    expect(message).toContain('ربع ساعة');
  });

  it('lets a screen override one code', () => {
    const error = new ApiError({ status: 409, code: 'DUPLICATE' });
    expect(errorMessage(error, { DUPLICATE: 'مسجّل من قبل' })).toBe('مسجّل من قبل');
  });

  it('quotes the trace id for unexpected errors', () => {
    const error = new ApiError({ status: 500, code: 'INTERNAL_ERROR', traceId: 'abc' });
    expect(errorMessage(error)).toContain('abc');
  });

  it('maps a failed fetch to a connection message', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toContain('تعذّر الاتصال');
  });
});

describe('fieldErrors', () => {
  it('keys Arabic messages by field path, first error per field', () => {
    const error = new ApiError({
      status: 400,
      code: 'VALIDATION_FAILED',
      fieldErrors: [
        { field: 'location.latitude', code: 'TOO_LARGE', message: 'x' },
        { field: 'name', code: 'REQUIRED', message: 'x' },
        { field: 'name', code: 'TOO_LONG', message: 'x' },
      ],
    });
    expect(fieldErrors(error)).toEqual({
      'location.latitude': 'الرقم أكبر من المسموح.',
      name: 'هذا الحقل مطلوب.',
    });
  });

  it('is empty for other codes', () => {
    expect(fieldErrors(new ApiError({ status: 409, code: 'DUPLICATE' }))).toEqual({});
  });
});
