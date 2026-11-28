import { z } from 'zod';
import { priceBreakdownSchema } from './pricing.js';
import { centsSchema } from './primitives.js';

export const ERROR_CODES = [
  /** Input failed schema or business-rule validation. Not retryable. */
  'VALIDATION_FAILED',
  /** Unknown accommodation, room type, reservation or experiment. */
  'NOT_FOUND',
  /** The room is not available for every night of the stay when checked. */
  'NOT_AVAILABLE',
  /** The write lost a race: inventory was taken between check and commit. */
  'RESERVATION_CONFLICT',
  /**
   * The current total differs from `expectedTotalCents`. Nothing was reserved; `details` carry
   * the new breakdown (`priceChangedDetailsSchema`) so the guest can confirm the new total.
   */
  'PRICE_CHANGED',
  /** The idempotency key was already used with a different payload. */
  'IDEMPOTENCY_KEY_REUSED',
  /** The call exceeded its deadline. Retryable for idempotent operations. */
  'TIMEOUT',
  /** The service (or a dependency) is unavailable. Retryable for idempotent operations. */
  'UNAVAILABLE',
  /** Unexpected failure. */
  'INTERNAL',
] as const;
export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const ERROR_HTTP_STATUS: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 400,
  NOT_FOUND: 404,
  NOT_AVAILABLE: 409,
  RESERVATION_CONFLICT: 409,
  PRICE_CHANGED: 409,
  IDEMPOTENCY_KEY_REUSED: 422,
  TIMEOUT: 504,
  UNAVAILABLE: 503,
  INTERNAL: 500,
};

/**
 * Codes for which a retry can succeed. Only retry idempotent reads, and reservation creation
 * with the same idempotency key. Everything else is a client-side (4xx-class) outcome.
 */
export const RETRYABLE_ERROR_CODES: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'TIMEOUT',
  'UNAVAILABLE',
]);

export const validationIssueSchema = z.strictObject({
  /** Dot-separated field path, empty for form-level issues. */
  path: z.string(),
  message: z.string(),
});
export type ValidationIssue = z.infer<typeof validationIssueSchema>;

/** `details` of a `PRICE_CHANGED` error. */
export const priceChangedDetailsSchema = z.strictObject({
  /** The total the guest was shown and sent. */
  expectedTotalCents: centsSchema,
  /** The current price for the same room, dates and guests. */
  price: priceBreakdownSchema,
});
export type PriceChangedDetails = z.infer<typeof priceChangedDetailsSchema>;

export const errorBodySchema = z.strictObject({
  code: errorCodeSchema,
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
  requestId: z.string().optional(),
});

/** The only error shape either adapter returns: `{ error: { code, message, details?, requestId? } }`. */
export const errorEnvelopeSchema = z.strictObject({ error: errorBodySchema });
export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;

export interface ServiceErrorOptions {
  details?: Record<string, unknown>;
  requestId?: string;
  cause?: unknown;
}

/** Thrown by every service adapter. Carries a stable `code` that callers switch on. */
export class ServiceError extends Error {
  override readonly name = 'ServiceError';
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;
  readonly requestId: string | undefined;

  constructor(code: ErrorCode, message: string, options: ServiceErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.code = code;
    this.details = options.details;
    this.requestId = options.requestId;
  }

  get httpStatus(): number {
    return ERROR_HTTP_STATUS[this.code];
  }

  get retryable(): boolean {
    return RETRYABLE_ERROR_CODES.has(this.code);
  }

  toEnvelope(): ErrorEnvelope {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details === undefined ? {} : { details: this.details }),
        ...(this.requestId === undefined ? {} : { requestId: this.requestId }),
      },
    };
  }

  static fromEnvelope(envelope: ErrorEnvelope): ServiceError {
    const { code, message, details, requestId } = envelope.error;
    return new ServiceError(code, message, {
      ...(details === undefined ? {} : { details }),
      ...(requestId === undefined ? {} : { requestId }),
    });
  }

  /** Builds a `VALIDATION_FAILED` error whose `details.issues` lists each failing field. */
  static validation(issues: readonly ValidationIssue[], message = 'Request validation failed') {
    return new ServiceError('VALIDATION_FAILED', message, { details: { issues: [...issues] } });
  }

  static fromZodError(error: z.ZodError, message?: string): ServiceError {
    return ServiceError.validation(
      error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })),
      message,
    );
  }

  /** Works across bundle boundaries where `instanceof` can fail (duplicate module copies). */
  static is(value: unknown): value is ServiceError {
    return (
      value instanceof ServiceError ||
      (value instanceof Error &&
        value.name === 'ServiceError' &&
        errorCodeSchema.safeParse((value as { code?: unknown }).code).success)
    );
  }
}
