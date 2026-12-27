/**
 * manifest.ts — Manifiesto canónico del protocolo CertiChain-Evidence v1.0 (PRD §10.1).
 *
 * `manifest.json` son los bytes JCS exactos que se firmaron. Se exige que estén en forma canónica:
 * así lo que se lee es exactamente lo que se firmó (sin claves duplicadas ni espacios ambiguos).
 */

import { checkCard, type FileSetClaim } from './file-set.ts';
import { canonicalize, utf8 } from './jcs.ts';
import { sha256Hex } from './sha256.ts';

export const PROTOCOL = 'CertiChain-Evidence';
export const PROTOCOL_VERSION = '1.0';
export const UCI_RE = /^CC-[0-9A-F]{16}$/;

export interface Manifest {
  protocol: string;
  protocol_version: string;
  certificate_id: string;
  file: { name: string | null; extension: string | null; mime_type: string | null; detected_type: string | null; size_bytes: number };
  integrity: { algorithm: 'SHA-256'; hash: string };
  blockchain: {
    network: string;
    chain_id: number;
    contract_address: string;
    transaction_hash: string;
    block_number: number;
    block_timestamp: number;
  };
  registration?: { status: string; registered_at: string };
  verification_url?: string;
  declared_validity?: { valid_until: string };
  /** Grupo de archivos (§6.3): el registro cubre varios archivos con una sola huella. */
  file_set?: FileSetClaim;
}

export type ManifestErrorCode = 'malformed' | 'not_canonical' | 'unsupported_protocol' | 'unsupported_version' | 'invalid_field';

export class ManifestError extends Error {
  constructor(
    readonly code: ManifestErrorCode,
    readonly field?: string,
  ) {
    super(`manifest rejected: ${code}${field ? ` (${field})` : ''}`);
    this.name = 'ManifestError';
  }
}

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isUint = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const isStrOrNull = (v: unknown) => v === null || typeof v === 'string';
const HEX64 = /^[0-9a-f]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TX = /^0x[0-9a-fA-F]{64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function req(ok: boolean, field: string): void {
  if (!ok) throw new ManifestError('invalid_field', field);
}

export function parseManifest(bytes: Uint8Array): Manifest {
  let text: string;
  let m: unknown;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    m = JSON.parse(text);
  } catch {
    throw new ManifestError('malformed');
  }
  if (!isObj(m)) throw new ManifestError('malformed');
  let canon: string;
  try {
    canon = canonicalize(m);
  } catch {
    throw new ManifestError('not_canonical');
  }
  if (canon !== text) throw new ManifestError('not_canonical');
  if (m.protocol !== PROTOCOL) throw new ManifestError('unsupported_protocol');
  if (m.protocol_version !== PROTOCOL_VERSION) throw new ManifestError('unsupported_version');

  req(typeof m.certificate_id === 'string' && UCI_RE.test(m.certificate_id), 'certificate_id');
  const f = m.file;
  req(isObj(f) && isStrOrNull(f.name) && isStrOrNull(f.extension) && isStrOrNull(f.mime_type) && isStrOrNull(f.detected_type) && isUint(f.size_bytes), 'file');
  req(isObj(m.integrity) && m.integrity.algorithm === 'SHA-256' && typeof m.integrity.hash === 'string' && HEX64.test(m.integrity.hash), 'integrity');
  const b = m.blockchain;
  req(
    isObj(b) &&
      typeof b.network === 'string' &&
      isUint(b.chain_id) &&
      typeof b.contract_address === 'string' &&
      ADDRESS.test(b.contract_address) &&
      typeof b.transaction_hash === 'string' &&
      TX.test(b.transaction_hash) &&
      isUint(b.block_number) &&
      isUint(b.block_timestamp),
    'blockchain',
  );
  if (m.declared_validity !== undefined) {
    const v = m.declared_validity;
    req(isObj(v) && typeof v.valid_until === 'string' && DATE.test(v.valid_until) && !Number.isNaN(Date.parse(`${v.valid_until}T00:00:00Z`)), 'declared_validity');
  }
  // §6.3: la ficha del grupo debe dar la huella firmada. Un esquema desconocido no invalida el registro: solo no se sabe leer.
  if (m.file_set !== undefined) req(isObj(m.file_set) && checkCard(m.file_set as unknown as FileSetClaim, m.integrity.hash) !== 'invalid', 'file_set');
  return m as unknown as Manifest;
}

/** Datos sin información personal que fijan el `metadataHash` anclado (PRD §9.3 + D15). */
export interface MetadataHashInput {
  uci: string;
  fileHash: string;
  sizeBytes: number;
  validUntil: string | null;
}

export function computeMetadataHash(i: MetadataHashInput): string {
  return sha256Hex(
    utf8(
      canonicalize({
        protocol: PROTOCOL,
        protocol_version: PROTOCOL_VERSION,
        certificate_id: i.uci,
        integrity: { algorithm: 'SHA-256', hash: i.fileHash },
        size_bytes: i.sizeBytes,
        ...(i.validUntil ? { declared_validity: { valid_until: i.validUntil } } : {}),
      }),
    ),
  );
}

/** Recalcula, desde el manifiesto, la huella de metadatos que debe estar anclada on-chain. */
export function onchainMetadataHash(m: Manifest): string {
  return computeMetadataHash({
    uci: m.certificate_id,
    fileHash: m.integrity.hash,
    sizeBytes: m.file.size_bytes,
    validUntil: m.declared_validity?.valid_until ?? null,
  });
}
