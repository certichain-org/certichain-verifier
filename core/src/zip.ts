/**
 * zip.ts — Lectura SEGURA del Paquete de Evidencia (PRD §11.3 paso 1, §13).
 *
 * El ZIP es entrada hostil: puede venir de cualquiera. Antes de descomprimir nada se exige:
 * - como mucho 32 entradas (leído del registro final del ZIP);
 * - solo las 7 rutas conocidas, escritas EXACTAMENTE así (sin `..`, `/` inicial, `\`, mayúsculas
 *   distintas ni directorios), sin repetir;
 * - como mucho 64 MiB descomprimidos en total y una expansión ≤ 200:1 por entrada.
 * Después se comprueba que cada entrada descomprimió exactamente al tamaño declarado.
 * Nada se escribe a disco: el resultado es un mapa en memoria ruta → bytes.
 */

import { unzipSync } from 'fflate';

export const EVIDENCE_PATHS = [
  'certificate.pdf',
  'manifest.json',
  'blockchain-proof.json',
  'verification-proof.json',
  'signatures/manifest.sig',
  'keys/key-history.json',
  'README.html',
] as const;
export type EvidencePath = (typeof EVIDENCE_PATHS)[number];

export interface ZipLimits {
  maxEntries: number;
  maxTotalBytes: number;
  maxRatio: number;
}
export const DEFAULT_ZIP_LIMITS: ZipLimits = { maxEntries: 32, maxTotalBytes: 64 * 1024 * 1024, maxRatio: 200 };

export type ZipErrorCode = 'corrupt' | 'too_many_entries' | 'unknown_path' | 'duplicate_path' | 'too_large' | 'expansion_ratio' | 'size_mismatch';

export class ZipError extends Error {
  constructor(readonly code: ZipErrorCode) {
    super(`evidence zip rejected: ${code}`);
    this.name = 'ZipError';
  }
}

const ALLOWED = new Set<string>(EVIDENCE_PATHS);
const EOCD_SIG = 0x06054b50;

/** Número de entradas declarado en el "End of Central Directory" (busca desde el final). */
function declaredEntryCount(z: Uint8Array): number {
  if (z.length < 22) throw new ZipError('corrupt');
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const stop = Math.max(0, z.length - 22 - 0xffff);
  for (let i = z.length - 22; i >= stop; i--) {
    if (dv.getUint32(i, true) === EOCD_SIG) return dv.getUint16(i + 10, true);
  }
  throw new ZipError('corrupt');
}

export function readEvidenceZip(bytes: Uint8Array, limits: ZipLimits = DEFAULT_ZIP_LIMITS): Partial<Record<EvidencePath, Uint8Array>> {
  if (declaredEntryCount(bytes) > limits.maxEntries) throw new ZipError('too_many_entries');
  let count = 0;
  let total = 0;
  const declared = new Map<string, number>();
  let out: Record<string, Uint8Array>;
  try {
    out = unzipSync(bytes, {
      filter(f) {
        count += 1;
        if (count > limits.maxEntries) throw new ZipError('too_many_entries');
        if (!ALLOWED.has(f.name)) throw new ZipError('unknown_path');
        if (declared.has(f.name)) throw new ZipError('duplicate_path');
        if (f.compression !== 0 && f.compression !== 8) throw new ZipError('corrupt');
        total += f.originalSize;
        if (total > limits.maxTotalBytes) throw new ZipError('too_large');
        if (f.originalSize > limits.maxRatio * Math.max(f.size, 1)) throw new ZipError('expansion_ratio');
        declared.set(f.name, f.originalSize);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ZipError) throw e;
    throw new ZipError('corrupt');
  }
  for (const [name, size] of declared) {
    if (out[name]?.byteLength !== size) throw new ZipError('size_mismatch');
  }
  return out as Partial<Record<EvidencePath, Uint8Array>>;
}
