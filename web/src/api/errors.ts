import type { components } from './schema';

type Problem = components['schemas']['ProblemDetails'];

/** Every `code` of docs/errors.md, plus two the client raises itself. */
export type ErrorCode = Problem['code'] | 'NETWORK_ERROR' | 'UNKNOWN';
export type FieldErrorCode = NonNullable<Problem['errors']>[number]['code'];

/** One entry of `errors[]` on a VALIDATION_FAILED problem. */
export interface FieldError {
  field: string;
  code: FieldErrorCode;
  message: string;
}

/**
 * A failed API call. Built from the `application/problem+json` body; the
 * client branches on `code` only (docs/errors.md), never on `detail`.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly fieldErrors: FieldError[];
  readonly traceId: string | null;
  /** Seconds from `Retry-After`, sent with every RATE_LIMITED answer. */
  readonly retryAfter: number | null;

  constructor(init: {
    status: number;
    code: ErrorCode;
    fieldErrors?: FieldError[];
    traceId?: string | null;
    retryAfter?: number | null;
    detail?: string;
  }) {
    super(init.detail ?? init.code);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.fieldErrors = init.fieldErrors ?? [];
    this.traceId = init.traceId ?? null;
    this.retryAfter = init.retryAfter ?? null;
  }
}

const KNOWN_CODES = new Set<string>([
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'DUPLICATE',
  'REFERENCE_CONFLICT',
  'CONSTRAINT_VIOLATION',
  'VERSION_CONFLICT',
  'PRECONDITION_REQUIRED',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'FORBIDDEN',
  'SELF_VERIFICATION_FORBIDDEN',
  'SELF_ADMINISTRATION_FORBIDDEN',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'GEOCODING_UNAVAILABLE',
  'GEOCODING_BAD_RESPONSE',
  'INTERNAL_ERROR',
] satisfies Problem['code'][]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Turns an error body and its response into an ApiError. */
export function toApiError(body: unknown, response: Response): ApiError {
  const retryAfterHeader = Number(response.headers.get('Retry-After'));
  const retryAfter =
    Number.isFinite(retryAfterHeader) && retryAfterHeader > 0 ? retryAfterHeader : null;
  const traceId = response.headers.get('X-Request-Id');

  if (isRecord(body) && typeof body.code === 'string' && KNOWN_CODES.has(body.code)) {
    const fieldErrors = Array.isArray(body.errors)
      ? body.errors.filter(
          (e): e is FieldError =>
            isRecord(e) && typeof e.field === 'string' && typeof e.code === 'string',
        )
      : [];
    return new ApiError({
      status: response.status,
      code: body.code as Problem['code'],
      fieldErrors,
      traceId: typeof body.traceId === 'string' ? body.traceId : traceId,
      retryAfter,
      detail: typeof body.detail === 'string' ? body.detail : undefined,
    });
  }
  return new ApiError({ status: response.status, code: 'UNKNOWN', traceId, retryAfter });
}

/** The Arabic message for each code: the one place the UI words API errors. */
const MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_FAILED: 'في معلومات ناقصة أو غير صحيحة. صحّح الحقول المعلَّمة وجرّب مرة ثانية.',
  UNAUTHENTICATED: 'لازم تسجّل الدخول أولاً.',
  INVALID_CREDENTIALS:
    'البريد أو كلمة السر غير صحيحة. إذا أخطأت عشر مرات متتالية يُقفل الحساب ربع ساعة، وخلال القفل ترجع نفس الرسالة.',
  FORBIDDEN: 'ما عندك صلاحية لهذا الإجراء.',
  SELF_VERIFICATION_FORBIDDEN: 'ما بتقدر توثّق معلومة أنت أضفتها. لازم محرر ثاني.',
  SELF_ADMINISTRATION_FORBIDDEN: 'ما بتقدر تغيّر دور أو حالة حسابك بنفسك. اطلب من مدير ثاني.',
  NOT_FOUND: 'ما لقينا المطلوب. يمكن الرابط غلط، أو الصفحة مش منشورة.',
  DUPLICATE: 'هاي المعلومة موجودة من قبل.',
  REFERENCE_CONFLICT: 'ما بنقدر ننفّذ هذا لأنه مرتبط بسجلات ثانية.',
  CONSTRAINT_VIOLATION: 'قواعد المراجعة ما بتسمح بهذا الإجراء على هاي المعلومة.',
  VERSION_CONFLICT: 'حدا عدّل هاي المعلومة قبلك. حدّث الصفحة وجرب مرة ثانية.',
  PRECONDITION_REQUIRED: 'لازم نقرأ آخر نسخة من المعلومة قبل التعديل. حدّث الصفحة وجرب مرة ثانية.',
  RATE_LIMITED: 'طلبات كثيرة بوقت قصير. استنّى شوي وجرّب مرة ثانية.',
  SERVICE_UNAVAILABLE: 'الخدمة مش متاحة هلّأ. جرّب بعد شوي.',
  GEOCODING_UNAVAILABLE: 'خدمة تحديد المواقع مش متاحة هلّأ. جرّب بعد شوي.',
  GEOCODING_BAD_RESPONSE: 'خدمة تحديد المواقع رجّعت جواباً غير صالح. جرّب بعد شوي.',
  INTERNAL_ERROR: 'صار خطأ غير متوقع عندنا.',
  NETWORK_ERROR: 'تعذّر الاتصال بالخادم. تأكد من الاتصال وجرّب مرة ثانية.',
  UNKNOWN: 'صار خطأ. جرّب مرة ثانية.',
};

const FIELD_MESSAGES: Record<FieldErrorCode, string> = {
  REQUIRED: 'هذا الحقل مطلوب.',
  UNKNOWN_FIELD: 'حقل غير معروف.',
  INVALID_TYPE: 'نوع القيمة غير صحيح.',
  NOT_INTEGER: 'لازم يكون رقماً صحيحاً بدون كسور.',
  INVALID_FORMAT: 'الصيغة غير صحيحة.',
  INVALID_VALUE: 'قيمة غير مقبولة.',
  NOT_ALLOWED: 'قيمة غير مسموحة.',
  TOO_SHORT: 'النص أقصر من المسموح.',
  TOO_LONG: 'النص أطول من المسموح.',
  TOO_SMALL: 'الرقم أصغر من المسموح.',
  TOO_LARGE: 'الرقم أكبر من المسموح.',
  TOO_FEW: 'العناصر أقل من المطلوب.',
  TOO_MANY: 'العناصر أكثر من المسموح.',
  MUST_NOT_BE_FUTURE: 'التاريخ لازم ما يكون بالمستقبل.',
};

const arabicDigits = new Intl.NumberFormat('ar-u-nu-arab');

/**
 * The Arabic message for an error. `overrides` lets a screen word a code for
 * its context (DUPLICATE on register means the email is taken).
 */
export function errorMessage(
  error: unknown,
  overrides: Partial<Record<ErrorCode, string>> = {},
): string {
  const apiError = asApiError(error);
  const base = overrides[apiError.code] ?? MESSAGES[apiError.code];
  if (apiError.code === 'RATE_LIMITED' && apiError.retryAfter) {
    return `طلبات كثيرة بوقت قصير. استنّى ${arabicDigits.format(apiError.retryAfter)} ثانية وجرّب مرة ثانية.`;
  }
  if ((apiError.code === 'INTERNAL_ERROR' || apiError.code === 'UNKNOWN') && apiError.traceId) {
    return `${base} إذا تكرر، أرسل لنا هذا الرمز: ${apiError.traceId}`;
  }
  return base;
}

/** The Arabic message for one field error. */
export function fieldErrorMessage(fieldError: FieldError): string {
  return FIELD_MESSAGES[fieldError.code] ?? MESSAGES.VALIDATION_FAILED;
}

/**
 * Field errors keyed by field path (`population`, `location.latitude`), for
 * showing each next to its input. The first error of a field wins.
 */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_FAILED') return {};
  const byField: Record<string, string> = {};
  for (const fe of error.fieldErrors) {
    byField[fe.field] ??= fieldErrorMessage(fe);
  }
  return byField;
}

/** Any thrown value as an ApiError (a failed fetch becomes NETWORK_ERROR). */
export function asApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof TypeError) return new ApiError({ status: 0, code: 'NETWORK_ERROR' });
  return new ApiError({ status: 0, code: 'UNKNOWN' });
}

/** True for an API error with one of `codes`. */
export function hasCode(error: unknown, ...codes: ErrorCode[]): boolean {
  return error instanceof ApiError && codes.includes(error.code);
}
