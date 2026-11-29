import { ERROR_CODES, type ErrorCode } from '@stopover/contracts';
import { describe, expect, it } from 'vitest';
import { BAD_EVENT_CODES, classifyOutcome } from './outcomes.js';
import {
  availabilityCounts,
  burnRate,
  DAY_MS,
  errorBudget,
  evaluateSlo,
  latencyCounts,
  sliRatio,
} from './slo.js';

describe('classifyOutcome (owner rules, Phase 3)', () => {
  it('counts only UNAVAILABLE, INTERNAL and TIMEOUT as bad', () => {
    const bad = ERROR_CODES.filter((code) => classifyOutcome('error', code) === 'bad');
    expect(bad.sort()).toEqual(['INTERNAL', 'TIMEOUT', 'UNAVAILABLE']);
    expect([...BAD_EVENT_CODES].sort()).toEqual(['INTERNAL', 'TIMEOUT', 'UNAVAILABLE']);
  });

  it('treats correct answers such as sold out or a lost race as good events', () => {
    const correct: ErrorCode[] = [
      'NOT_AVAILABLE',
      'RESERVATION_CONFLICT',
      'PRICE_CHANGED',
      'VALIDATION_FAILED',
      'IDEMPOTENCY_KEY_REUSED',
      'NOT_FOUND',
    ];
    for (const code of correct) expect(classifyOutcome('error', code)).toBe('good');
    expect(classifyOutcome('ok', null)).toBe('good');
  });

  it('excludes calls the caller aborted from the valid events', () => {
    expect(classifyOutcome('aborted', null)).toBe('excluded');
  });
});

describe('SLIs', () => {
  it('is good over valid, and undefined without valid events', () => {
    expect(sliRatio({ good: 995, valid: 1000 })).toBe(0.995);
    expect(sliRatio({ good: 0, valid: 0 })).toBeNull();
  });

  it('measures latency over good requests only', () => {
    const metrics = { good: 200, valid: 210, fastGood: 190 };
    expect(availabilityCounts(metrics)).toEqual({ good: 200, valid: 210 });
    expect(latencyCounts(metrics)).toEqual({ good: 190, valid: 200 });
  });

  it('rejects impossible counts', () => {
    expect(() => sliRatio({ good: 11, valid: 10 })).toThrow(RangeError);
    expect(() => sliRatio({ good: -1, valid: 10 })).toThrow(RangeError);
    expect(() => sliRatio({ good: 1.5, valid: 10 })).toThrow(RangeError);
  });
});

describe('error budget', () => {
  const W28 = 28 * DAY_MS;

  it('allows (1 − target) of the valid events to be bad', () => {
    const budget = errorBudget({ good: 997, valid: 1000 }, { target: 0.995, windowMs: W28 });
    expect(budget.bad).toBe(3);
    expect(budget.allowedBad).toBeCloseTo(5, 10);
    expect(budget.remainingBad).toBeCloseTo(2, 10);
    expect(budget.consumed).toBeCloseTo(0.6, 10);
    expect(budget.remaining).toBeCloseTo(0.4, 10);
    expect(budget.exhausted).toBe(false);
  });

  it('expresses the budget as time: 99.5 % of 28 days is 3 h 21 min 36 s of outage', () => {
    const budget = errorBudget({ good: 0, valid: 0 }, { target: 0.995, windowMs: W28 });
    expect(budget.allowedDowntimeMs).toBeCloseTo((3 * 3600 + 21 * 60 + 36) * 1000, 3);
  });

  it('gives the well-known 43 min 12 s a month for three nines', () => {
    const budget = errorBudget({ good: 0, valid: 0 }, { target: 0.999, windowMs: 30 * DAY_MS });
    expect(budget.allowedDowntimeMs).toBeCloseTo((43 * 60 + 12) * 1000, 3);
  });

  it('converts consumption into equivalent outage time', () => {
    const budget = errorBudget({ good: 997, valid: 1000 }, { target: 0.995, windowMs: W28 });
    expect(budget.consumedDowntimeMs).toBeCloseTo(0.6 * budget.allowedDowntimeMs, 3);
  });

  it('goes negative when overspent and reports exhaustion', () => {
    const budget = errorBudget({ good: 980, valid: 1000 }, { target: 0.995, windowMs: W28 });
    expect(budget.consumed).toBeCloseTo(4, 10);
    expect(budget.remaining).toBeCloseTo(-3, 10);
    expect(budget.remainingBad).toBeCloseTo(-15, 10);
    expect(budget.exhausted).toBe(true);
  });

  it('is undefined, not 100 % left, when nothing was measured', () => {
    const budget = errorBudget({ good: 0, valid: 0 }, { target: 0.995, windowMs: W28 });
    expect(budget.consumed).toBeNull();
    expect(budget.remaining).toBeNull();
    expect(budget.consumedDowntimeMs).toBeNull();
    expect(budget.exhausted).toBe(false);
  });

  it('rejects targets of 0 or 100 % and empty windows', () => {
    expect(() => errorBudget({ good: 1, valid: 1 }, { target: 1, windowMs: W28 })).toThrow(
      RangeError,
    );
    expect(() => errorBudget({ good: 1, valid: 1 }, { target: 0, windowMs: W28 })).toThrow(
      RangeError,
    );
    expect(() => errorBudget({ good: 1, valid: 1 }, { target: 0.99, windowMs: 0 })).toThrow(
      RangeError,
    );
  });
});

describe('SLO evaluation', () => {
  const objective = { target: 0.995, windowMs: 28 * DAY_MS };

  it('meets the objective exactly at the boundary despite floating point', () => {
    // 1 − 0.995 is 0.0050000000000000044 in binary; 995 of 1000 must still count as met.
    const result = evaluateSlo({ good: 995, valid: 1000 }, objective);
    expect(result.met).toBe(true);
    expect(result.budget.consumed).toBeCloseTo(1, 10);
    expect(result.budget.exhausted).toBe(true);
  });

  it('misses it one request later', () => {
    expect(evaluateSlo({ good: 994, valid: 1000 }, objective).met).toBe(false);
  });

  it('has no verdict without data', () => {
    const result = evaluateSlo({ good: 0, valid: 0 }, objective);
    expect(result.sli).toBeNull();
    expect(result.met).toBeNull();
  });
});

describe('burn rate', () => {
  it('is the bad rate divided by the allowed rate', () => {
    expect(burnRate({ good: 990, valid: 1000 }, 0.995)).toBeCloseTo(2, 10);
    expect(burnRate({ good: 1000, valid: 1000 }, 0.995)).toBe(0);
    expect(burnRate({ good: 0, valid: 10 }, 0.999)).toBeCloseTo(1000, 6);
  });

  it('spends exactly the whole budget over the window at 1×', () => {
    // 0.5 % bad against a 99.5 % objective: consumption equals 1 at the end of the window.
    const counts = { good: 199_000, valid: 200_000 };
    expect(burnRate(counts, 0.995)).toBeCloseTo(1, 10);
    expect(errorBudget(counts, { target: 0.995, windowMs: DAY_MS }).consumed).toBeCloseTo(1, 10);
  });

  it('is undefined without valid events', () => {
    expect(burnRate({ good: 0, valid: 0 }, 0.995)).toBeNull();
  });
});
