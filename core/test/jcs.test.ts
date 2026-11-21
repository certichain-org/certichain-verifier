import { describe, expect, it } from 'vitest';
import { canonicalize } from '../src/jcs.ts';
import vectors from './fixtures/jcs-vectors-from-certichain.json' with { type: 'json' };

describe('canonicalize (RFC 8785 JCS)', () => {
  it('produce exactamente los bytes que firma CertiChain (vectores generados con lib/b2c/evidence/manifest.ts)', () => {
    expect(vectors.length).toBe(2);
    for (const v of vectors) expect(canonicalize(v.manifest)).toBe(v.jcs);
  });

  it('ordena las claves por unidades UTF-16 (RFC 8785 §3.2.3)', () => {
    const input = { '\u20ac': 1, '\r': 2, '\ufb33': 3, '1': 4, '\ud83d\ude00': 5, '\u0080': 6, '\u00f6': 7 };
    expect(canonicalize(input)).toBe('{"\\r":2,"1":4,"\u0080":6,"\u00f6":7,"\u20ac":1,"\ud83d\ude00":5,"\ufb33":3}');
  });

  it('escapa solo lo obligatorio en las cadenas', () => {
    expect(canonicalize('a"b\\c\n\u000f\u007f/é')).toBe('"a\\"b\\\\c\\n\\u000f\u007f/é"');
  });

  it('enteros como enteros; rechaza no enteros, no finitos y enteros inseguros', () => {
    expect(canonicalize([0, -1, 9007199254740991, null, true, false])).toBe('[0,-1,9007199254740991,null,true,false]');
    expect(() => canonicalize(1.5)).toThrow();
    expect(() => canonicalize(Number.NaN)).toThrow();
    expect(() => canonicalize(2 ** 60)).toThrow();
  });

  it('rechaza undefined y tipos no JSON', () => {
    expect(() => canonicalize({ a: undefined })).toThrow();
    expect(() => canonicalize(() => 1)).toThrow();
  });
});
