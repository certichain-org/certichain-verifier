/**
 * signature.ts — Firma Ed25519 del manifiesto (`signatures/manifest.sig`) sobre los bytes EXACTOS
 * de `manifest.json`, con la clave histórica que corresponde (keys.ts).
 */

import { ed25519 } from '@noble/curves/ed25519';
import { base64ToBytes, selectKey, type KeyRecord, type KeySelection } from './keys.ts';

export interface SignatureFile {
  algorithm: string;
  key_id: string;
  signed_at: string;
  signature: string; // base64
}

export type SignatureCheck =
  | { status: 'pass'; keyId: string }
  | {
      status: 'fail';
      reason: 'unsupported_algorithm' | 'malformed_signature' | 'unknown_key' | 'key_id_mismatch' | 'key_out_of_period' | 'key_compromised' | 'signed_before_anchoring' | 'bad_signature';
    };

/** `anchorTime` (ms, obligatorio): momento del anclaje; la firma no puede ser anterior (ver keys.ts). */
export function verifyManifestSignature(manifestBytes: Uint8Array, sig: SignatureFile, keys: readonly KeyRecord[], anchorTime: number): SignatureCheck {
  if (sig.algorithm !== 'Ed25519') return { status: 'fail', reason: 'unsupported_algorithm' };
  const sel = selectKey(keys, sig.key_id, sig.signed_at, anchorTime);
  // Cast explícito: también compila en proyectos sin `strict` (que no estrechan uniones por booleano).
  if (!sel.ok) return { status: 'fail', reason: (sel as Extract<KeySelection, { ok: false }>).reason };
  const chosen = sel as Extract<KeySelection, { ok: true }>;
  let raw: Uint8Array;
  try {
    raw = base64ToBytes(sig.signature);
  } catch {
    return { status: 'fail', reason: 'malformed_signature' };
  }
  if (raw.length !== 64) return { status: 'fail', reason: 'malformed_signature' };
  let ok = false;
  try {
    ok = ed25519.verify(raw, manifestBytes, chosen.publicKey);
  } catch {
    ok = false;
  }
  return ok ? { status: 'pass', keyId: chosen.key.key_id } : { status: 'fail', reason: 'bad_signature' };
}
