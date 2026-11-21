import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256Hex, sha256Stream } from '../src/sha256.ts';

const MiB = 1024 * 1024;
const ref = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
function bytes(n: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (i * 31 + (i >> 8)) & 0xff;
  return out;
}

describe('sha256Stream (por bloques de 8 MiB)', () => {
  for (const n of [0, 1, 8 * MiB - 1, 8 * MiB, 8 * MiB + 1, 20 * MiB]) {
    it(`coincide con node:crypto para ${n} bytes (Blob y Uint8Array)`, async () => {
      const b = bytes(n);
      expect(await sha256Stream(new Blob([b]))).toBe(ref(b));
      expect(await sha256Stream(b)).toBe(ref(b));
    });
  }

  it('informa el progreso y termina en el tamaño total', async () => {
    const seen: number[] = [];
    await sha256Stream(new Blob([bytes(17 * MiB)]), { onProgress: (done) => seen.push(done) });
    expect(seen).toEqual([8 * MiB, 16 * MiB, 17 * MiB]);
  });

  it('sha256Hex de texto UTF-8', () => {
    expect(sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
