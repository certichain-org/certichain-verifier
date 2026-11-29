/**
 * zip.ts — Lectura SEGURA del Paquete de Evidencia (PRD §11.3 paso 1, §13).
 *
 * El ZIP es entrada hostil: puede venir de cualquiera. Se lee el directorio central a mano y,
 * ANTES de descomprimir nada, se exige:
 * - como mucho 70 MiB de ZIP y como mucho 32 entradas;
 * - solo las 7 rutas conocidas (+ la opcional del verificador incluido, v1.1), escritas EXACTAMENTE así (sin `..`, `/` inicial, `\`, mayúsculas
 *   distintas ni directorios), sin repetir, y el mismo nombre en la cabecera local;
 * - sin cifrado, sin ZIP64, métodos store/deflate;
 * - como mucho 64 MiB descomprimidos en total (declarados) y una expansión ≤ 200:1 por entrada.
 * Cada entrada se descomprime EN STREAMING contando los bytes reales: si supera el tamaño
 * declarado se aborta en ese momento (un tamaño falso no puede colgar la pestaña ni truncarse
 * en silencio), y al final se comprueban el tamaño exacto y el CRC-32.
 * Nada se escribe a disco: el resultado es un mapa en memoria ruta → bytes.
 */

import { Inflate } from 'fflate';

export const EVIDENCE_PATHS = [
  'certificate.pdf',
  'manifest.json',
  'blockchain-proof.json',
  'verification-proof.json',
  'signatures/manifest.sig',
  'keys/key-history.json',
  'README.html',
] as const;
/**
 * Paquete v1.1 (PROTOCOL.md §4): el Paquete puede incluir la propia herramienta de verificación para que sobreviva aunque
 * desaparezcan CertiChain y GitHub. Es OPCIONAL y no interviene en ninguna decisión: el resultado se calcula igual con
 * o sin ella.
 */
export const OPTIONAL_EVIDENCE_PATHS = ['verifier/certichain-verifier.html'] as const;
export type EvidencePath = (typeof EVIDENCE_PATHS)[number] | (typeof OPTIONAL_EVIDENCE_PATHS)[number];

export interface ZipLimits {
  maxZipBytes: number;
  maxEntries: number;
  maxTotalBytes: number;
  maxRatio: number;
}
export const DEFAULT_ZIP_LIMITS: ZipLimits = { maxZipBytes: 70 * 1024 * 1024, maxEntries: 32, maxTotalBytes: 64 * 1024 * 1024, maxRatio: 200 };

export type ZipErrorCode =
  | 'corrupt'
  | 'too_many_entries'
  | 'unknown_path'
  | 'duplicate_path'
  | 'too_large'
  | 'expansion_ratio'
  | 'size_mismatch'
  | 'crc_mismatch';

export class ZipError extends Error {
  constructor(readonly code: ZipErrorCode) {
    super(`evidence zip rejected: ${code}`);
    this.name = 'ZipError';
  }
}

const ALLOWED = new Set<string>([...EVIDENCE_PATHS, ...OPTIONAL_EVIDENCE_PATHS]);
const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;
const CHUNK = 64 * 1024;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

interface Entry {
  name: string;
  method: number;
  flags: number;
  crc: number;
  compSize: number;
  size: number;
  localOffset: number;
}

function readCentralDirectory(z: Uint8Array, limits: ZipLimits): Entry[] {
  if (z.length < 22) throw new ZipError('corrupt');
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
  let eocd = -1;
  for (let i = z.length - 22, stop = Math.max(0, z.length - 22 - 0xffff); i >= stop; i--) {
    if (dv.getUint32(i, true) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError('corrupt');
  const count = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new ZipError('corrupt'); // ZIP64: no se usa
  if (count > limits.maxEntries) throw new ZipError('too_many_entries');
  const names = new TextDecoder('utf-8', { fatal: true });
  const out: Entry[] = [];
  let p = cdOffset;
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > z.length || dv.getUint32(p, true) !== CEN_SIG) throw new ZipError('corrupt');
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const compSize = dv.getUint32(p + 20, true);
    const size = dv.getUint32(p + 24, true);
    const nLen = dv.getUint16(p + 28, true);
    const eLen = dv.getUint16(p + 30, true);
    const cLen = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    if (p + 46 + nLen > z.length) throw new ZipError('corrupt');
    let name: string;
    try {
      name = names.decode(z.subarray(p + 46, p + 46 + nLen));
    } catch {
      throw new ZipError('unknown_path');
    }
    if (!ALLOWED.has(name)) throw new ZipError('unknown_path');
    if (out.some((e) => e.name === name)) throw new ZipError('duplicate_path');
    if (flags & 0x1 || (method !== 0 && method !== 8)) throw new ZipError('corrupt');
    if (size === 0xffffffff || compSize === 0xffffffff) throw new ZipError('corrupt');
    total += size;
    if (total > limits.maxTotalBytes) throw new ZipError('too_large');
    if (size > limits.maxRatio * Math.max(compSize, 1)) throw new ZipError('expansion_ratio');
    out.push({ name, method, flags, crc, compSize, size, localOffset });
    p += 46 + nLen + eLen + cLen;
  }
  return out;
}

function extract(z: Uint8Array, e: Entry): Uint8Array {
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const o = e.localOffset;
  if (o + 30 > z.length || dv.getUint32(o, true) !== LOC_SIG) throw new ZipError('corrupt');
  const nLen = dv.getUint16(o + 26, true);
  const eLen = dv.getUint16(o + 28, true);
  if (o + 30 + nLen > z.length) throw new ZipError('corrupt');
  const localName = new TextDecoder('utf-8', { fatal: false }).decode(z.subarray(o + 30, o + 30 + nLen));
  if (localName !== e.name) throw new ZipError('unknown_path');
  const start = o + 30 + nLen + eLen;
  const end = start + e.compSize;
  if (end > z.length) throw new ZipError('corrupt');
  const data = z.subarray(start, end);

  let out: Uint8Array;
  if (e.method === 0) {
    out = data.slice();
  } else {
    const parts: Uint8Array[] = [];
    let got = 0;
    const inf = new Inflate((chunk) => {
      got += chunk.length;
      if (got > e.size) throw new ZipError('size_mismatch'); // aborta en cuanto miente
      parts.push(chunk);
    });
    try {
      for (let i = 0; i < data.length; i += CHUNK) inf.push(data.subarray(i, Math.min(i + CHUNK, data.length)), i + CHUNK >= data.length);
      if (data.length === 0) inf.push(new Uint8Array(0), true);
    } catch (err) {
      if (err instanceof ZipError) throw err;
      throw new ZipError('corrupt');
    }
    out = new Uint8Array(got);
    let k = 0;
    for (const part of parts) {
      out.set(part, k);
      k += part.length;
    }
  }
  if (out.length !== e.size) throw new ZipError('size_mismatch');
  if (crc32(out) !== e.crc) throw new ZipError('crc_mismatch');
  return out;
}

export function readEvidenceZip(bytes: Uint8Array, limits: ZipLimits = DEFAULT_ZIP_LIMITS): Partial<Record<EvidencePath, Uint8Array>> {
  if (bytes.byteLength > limits.maxZipBytes) throw new ZipError('too_large');
  const entries = readCentralDirectory(bytes, limits);
  const out: Partial<Record<EvidencePath, Uint8Array>> = {};
  for (const e of entries) out[e.name as EvidencePath] = extract(bytes, e);
  return out;
}
