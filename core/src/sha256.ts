/**
 * sha256.ts — Huella SHA-256 del archivo original, por bloques (no carga el archivo entero en memoria).
 */

import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

export const CHUNK_BYTES = 8 * 1024 * 1024;

export const sha256Hex = (bytes: Uint8Array): string => bytesToHex(sha256(bytes));

export interface HashOptions {
  /** Bytes procesados hasta ahora (se llama tras cada bloque). */
  onProgress?: (done: number, total: number) => void;
  chunkBytes?: number;
}

export async function sha256Stream(input: Blob | Uint8Array, opts: HashOptions = {}): Promise<string> {
  const chunk = opts.chunkBytes ?? CHUNK_BYTES;
  const total = input instanceof Uint8Array ? input.byteLength : input.size;
  const h = sha256.create();
  for (let off = 0; off < total; off += chunk) {
    const end = Math.min(off + chunk, total);
    const part = input instanceof Uint8Array ? input.subarray(off, end) : new Uint8Array(await input.slice(off, end).arrayBuffer());
    h.update(part);
    opts.onProgress?.(end, total);
  }
  return bytesToHex(h.digest());
}
