/**
 * keys.ts — Claves públicas Ed25519 de firma de manifiestos y elección de la clave histórica
 * correcta (PRD §11.3 paso 4): la del `key_id` de la firma CUYO periodo cubre `signed_at`.
 */

import { bytesToHex } from '@noble/hashes/utils';
import { sha256Hex } from './sha256.ts';

export interface KeyRecord {
  key_id: string;
  algorithm: string;
  public_key_pem: string;
  valid_from: string | null;
  valid_to: string | null;
  status?: string;
}

/** Prefijo DER de un SubjectPublicKeyInfo Ed25519 (OID 1.3.101.112) seguido de los 32 bytes. */
const ED25519_SPKI_PREFIX = '302a300506032b6570032100';

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) throw new Error('invalid base64');
  const bin = atob(clean);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function pemToDer(pem: string): Uint8Array {
  const m = /^-----BEGIN PUBLIC KEY-----([\s\S]+?)-----END PUBLIC KEY-----\s*$/.exec(pem.trim());
  if (!m) throw new Error('invalid PEM');
  return base64ToBytes(m[1]!);
}

/** Los 32 bytes de la clave pública Ed25519; lanza si el PEM no es Ed25519. */
export function publicKeyFromPem(pem: string): Uint8Array {
  const der = pemToDer(pem);
  if (der.length !== 44 || bytesToHex(der.subarray(0, 12)) !== ED25519_SPKI_PREFIX) throw new Error('not an Ed25519 public key');
  return der.subarray(12);
}

/** `ed25519:` + primeros 16 hex del SHA-256 del DER SPKI (misma regla que el emisor). */
export function keyIdFromPem(pem: string): string {
  publicKeyFromPem(pem);
  return `ed25519:${sha256Hex(pemToDer(pem)).slice(0, 16)}`;
}

const time = (iso: string | null, fallback: number) => (iso === null ? fallback : Date.parse(iso));

/** ¿`at` cae en [valid_from, valid_to)? (null = sin límite por ese lado). */
export function inPeriod(at: string | number, from: string | null, to: string | null): boolean {
  const t = typeof at === 'number' ? at : Date.parse(at);
  if (Number.isNaN(t)) return false;
  const f = time(from, -Infinity);
  const u = time(to, Infinity);
  if (Number.isNaN(f) || Number.isNaN(u)) return false;
  return f <= t && t < u;
}

export type KeySelection =
  | { ok: true; key: KeyRecord; publicKey: Uint8Array }
  | { ok: false; reason: 'unknown_key' | 'key_id_mismatch' | 'key_out_of_period' | 'key_compromised' | 'signed_before_anchoring' };

/**
 * `signedAt` viene del archivo de firma y NO está firmado. Reglas:
 *   - la clave debe estar vigente en `signedAt` (valid_from ≤ signedAt < valid_to);
 *   - la firma no puede ser anterior al anclaje que describe (`anchorTime` ≤ signedAt; `anchorTime`
 *     en ms es el block_timestamp firmado en el manifiesto, que el verificador contrasta on-chain).
 *     Así una clave retirada no puede firmar evidencia anclada DESPUÉS de su retiro, y una rotación
 *     legítima (anclado con la clave vieja vigente, firmado luego con la nueva) sigue validando;
 *   - una clave COMPROMISED no vale nunca.
 */
export function selectKey(keys: readonly KeyRecord[], keyId: string, signedAt: string, anchorTime: number): KeySelection {
  const named = keys.filter((k) => k.key_id === keyId);
  if (!named.length) return { ok: false, reason: 'unknown_key' };
  const genuine = named.filter((k) => {
    try {
      return k.algorithm === 'Ed25519' && keyIdFromPem(k.public_key_pem) === keyId;
    } catch {
      return false;
    }
  });
  if (!genuine.length) return { ok: false, reason: 'key_id_mismatch' };
  if (genuine.some((k) => k.status === 'COMPROMISED')) return { ok: false, reason: 'key_compromised' };
  const key = genuine.find((k) => inPeriod(signedAt, k.valid_from, k.valid_to));
  if (!key) return { ok: false, reason: 'key_out_of_period' };
  if (!(Number.isFinite(anchorTime) && anchorTime <= Date.parse(signedAt))) return { ok: false, reason: 'signed_before_anchoring' };
  return { ok: true, key, publicKey: publicKeyFromPem(key.public_key_pem) };
}
