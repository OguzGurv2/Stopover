/**
 * Hashing for assignment. Pure, synchronous and identical in browsers and Node: the input is
 * encoded to UTF-8 by hand (no TextEncoder, no platform differences) and hashed with 32-bit
 * integer maths (`Math.imul`, shifts), which JavaScript defines exactly on every engine.
 */

/**
 * UTF-8 bytes of `input`, the same bytes `new TextEncoder().encode(input)` produces. A lone
 * surrogate (invalid UTF-16) becomes U+FFFD, as TextEncoder does, so every string has one
 * encoding.
 */
export function utf8Bytes(input: string): Uint8Array {
  // Fast path: ids, slugs and salts are ASCII, where UTF-8 is one byte per code unit.
  const ascii = new Uint8Array(input.length);
  let i = 0;
  for (; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0x80) break;
    ascii[i] = code;
  }
  if (i === input.length) return ascii;
  return utf8BytesSlow(input);
}

function utf8BytesSlow(input: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdfff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      } else {
        code = 0xfffd;
      }
    }
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(out);
}

function rotl32(x: number, r: number): number {
  return (x << r) | (x >>> (32 - r));
}

/**
 * MurmurHash3, x86 32-bit variant (Austin Appleby, public domain), over raw bytes. Returns an
 * unsigned 32-bit integer. Not cryptographic: it only has to spread similar ids evenly.
 */
export function murmur3x86_32(bytes: Uint8Array, seed = 0): number {
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  const length = bytes.length;
  const tail = length & ~3;
  let h = seed >>> 0;

  for (let i = 0; i < tail; i += 4) {
    let k = bytes[i]! | (bytes[i + 1]! << 8) | (bytes[i + 2]! << 16) | (bytes[i + 3]! << 24);
    k = Math.imul(k, c1);
    k = rotl32(k, 15);
    k = Math.imul(k, c2);
    h ^= k;
    h = rotl32(h, 13);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }

  const rest = length & 3;
  if (rest > 0) {
    let k = 0;
    if (rest === 3) k ^= bytes[tail + 2]! << 16;
    if (rest >= 2) k ^= bytes[tail + 1]! << 8;
    k ^= bytes[tail]!;
    k = Math.imul(k, c1);
    k = rotl32(k, 15);
    k = Math.imul(k, c2);
    h ^= k;
  }

  h ^= length;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** MurmurHash3 x86-32 of the UTF-8 encoding of `input`. */
export function hashUtf8(input: string, seed = 0): number {
  return murmur3x86_32(utf8Bytes(input), seed);
}

/** Buckets per experiment: one bucket is 1 basis point (0.01 %) of traffic. */
export const BUCKET_COUNT = 10_000;

/**
 * Maps a 32-bit hash to a bucket in [0, 10 000) by remainder.
 *
 * 2^32 is not a multiple of 10 000, so buckets 0–7 295 receive 429 497 hash values each and
 * buckets 7 296–9 999 receive 429 496: a relative difference of 2.3 × 10⁻⁶ between buckets,
 * far below the sampling noise of any experiment this project can run.
 */
export function toBucket(hash: number): number {
  return (hash >>> 0) % BUCKET_COUNT;
}
