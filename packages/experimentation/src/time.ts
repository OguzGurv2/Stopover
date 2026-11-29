/**
 * Fast paths for the one timestamp format events use, `YYYY-MM-DDTHH:mm:ss.sssZ` (what
 * `Date.prototype.toISOString()` writes). The simulator and the analysis handle tens of
 * thousands of timestamps per recompute; the built-ins dominated the profile.
 */
const ZERO = 48;
const codes: number[] = Array.from('0000-00-00T00:00:00.000Z', (c) => c.charCodeAt(0));
let cachedDay = Number.NaN;

function writeDigits(value: number, at: number, width: number): void {
  let v = value | 0;
  for (let i = width - 1; i >= 0; i--) {
    codes[at + i] = (ZERO + (v % 10)) | 0;
    v = (v / 10) | 0;
  }
}

/** Same output as `new Date(ms).toISOString()` for years 1970–9999, as a flat string. */
export function formatIsoInstant(ms: number): string {
  const day = Math.floor(ms / 86_400_000);
  if (day !== cachedDay) {
    const date = new Date(day * 86_400_000);
    writeDigits(date.getUTCFullYear(), 0, 4);
    writeDigits(date.getUTCMonth() + 1, 5, 2);
    writeDigits(date.getUTCDate(), 8, 2);
    cachedDay = day;
  }
  let rest = ms - day * 86_400_000;
  writeDigits(Math.floor(rest / 3_600_000), 11, 2);
  rest %= 3_600_000;
  writeDigits(Math.floor(rest / 60_000), 14, 2);
  rest %= 60_000;
  writeDigits(Math.floor(rest / 1000), 17, 2);
  writeDigits(rest % 1000, 20, 3);
  return String.fromCharCode.apply(null, codes);
}

function digits(text: string, from: number, width: number): number {
  let value = 0;
  for (let i = from; i < from + width; i++) {
    const d = text.charCodeAt(i) - ZERO;
    if (d < 0 || d > 9) return Number.NaN;
    value = value * 10 + d;
  }
  return value;
}

/** Epoch ms of an ISO 8601 instant. Exact for the canonical form; anything else uses Date.parse. */
export function parseIsoInstant(text: string): number {
  if (
    text.length === 24 &&
    text.charCodeAt(4) === 45 && // -
    text.charCodeAt(7) === 45 &&
    text.charCodeAt(10) === 84 && // T
    text.charCodeAt(13) === 58 && // :
    text.charCodeAt(16) === 58 &&
    text.charCodeAt(19) === 46 && // .
    text.charCodeAt(23) === 90 // Z
  ) {
    const value = Date.UTC(
      digits(text, 0, 4),
      digits(text, 5, 2) - 1,
      digits(text, 8, 2),
      digits(text, 11, 2),
      digits(text, 14, 2),
      digits(text, 17, 2),
      digits(text, 20, 3),
    );
    if (!Number.isNaN(value)) return value;
  }
  return Date.parse(text);
}
