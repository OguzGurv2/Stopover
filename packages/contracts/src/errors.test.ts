import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ERROR_CODES, errorEnvelopeSchema, ServiceError } from './index.js';

describe('ServiceError', () => {
  it('round-trips through the error envelope', () => {
    const error = new ServiceError('RESERVATION_CONFLICT', 'Last room was just taken', {
      details: { roomTypeId: 'ams-001-r1' },
      requestId: 'req-123',
    });
    const envelope = error.toEnvelope();
    expect(errorEnvelopeSchema.parse(envelope)).toEqual(envelope);
    const restored = ServiceError.fromEnvelope(envelope);
    expect(restored).toBeInstanceOf(ServiceError);
    expect(restored.code).toBe('RESERVATION_CONFLICT');
    expect(restored.requestId).toBe('req-123');
    expect(restored.details).toEqual({ roomTypeId: 'ams-001-r1' });
  });

  it('omits absent optional fields from the envelope', () => {
    expect(new ServiceError('NOT_FOUND', 'No such stay').toEnvelope()).toStrictEqual({
      error: { code: 'NOT_FOUND', message: 'No such stay' },
    });
  });

  it('marks only TIMEOUT and UNAVAILABLE as retryable', () => {
    const retryable = ERROR_CODES.filter((code) => new ServiceError(code, '').retryable);
    expect(retryable).toEqual(['TIMEOUT', 'UNAVAILABLE']);
  });

  it('maps codes to HTTP status classes', () => {
    expect(new ServiceError('VALIDATION_FAILED', '').httpStatus).toBe(400);
    expect(new ServiceError('PRICE_CHANGED', '').httpStatus).toBe(409);
    expect(new ServiceError('IDEMPOTENCY_KEY_REUSED', '').httpStatus).toBe(422);
    expect(new ServiceError('UNAVAILABLE', '').httpStatus).toBe(503);
  });

  it('builds VALIDATION_FAILED from a zod error with field paths', () => {
    const result = z.object({ guests: z.int().min(1) }).safeParse({ guests: 0 });
    expect(result.success).toBe(false);
    const error = ServiceError.fromZodError(result.error!);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.details).toEqual({ issues: [expect.objectContaining({ path: 'guests' })] });
  });

  it('recognises service errors structurally across module copies', () => {
    const foreign = Object.assign(new Error('x'), { name: 'ServiceError', code: 'TIMEOUT' });
    expect(ServiceError.is(foreign)).toBe(true);
    expect(
      ServiceError.is(Object.assign(new Error('x'), { name: 'ServiceError', code: 'NOPE' })),
    ).toBe(false);
    expect(ServiceError.is(new Error('plain'))).toBe(false);
  });
});
