import { describe, expect, it } from 'vitest';
import { decodeBase64Url, encodeBase64Url } from './base64url.js';

describe('base64url', () => {
  it.each(['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar', '{"v":1,"k":-870,"id":"lis-001"}'])(
    'round-trips %j and matches the platform encoder',
    (text) => {
      const encoded = encodeBase64Url(text);
      expect(encoded).toBe(btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
      expect(decodeBase64Url(encoded)).toBe(text);
    },
  );

  it('rejects non-ASCII input and invalid encodings', () => {
    expect(() => encodeBase64Url('é')).toThrow(RangeError);
    expect(() => decodeBase64Url('a')).toThrow(RangeError);
    expect(() => decodeBase64Url('ab+c')).toThrow(RangeError);
  });
});
