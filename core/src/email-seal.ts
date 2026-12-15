/**
 * email-seal.ts — Sello del email del titular (CertiChain-Evidence v1.0, docs/PROTOCOL.md §6.2).
 *
 * El manifiesto firmado puede traer `account_email.commitment`; el paquete del titular puede traer la apertura
 * (`account_email_opening`: email + sal) en `verification-proof.json`, que NO está firmado. Lo que hace creíble la
 * apertura es que reproduzca el sello firmado:
 *
 *   commitment = SHA-256( UTF-8(scheme) || 0x00 || UTF-8(certificate_id) || 0x00 || salt (32 bytes) || UTF-8(email) )
 *
 * Es una dimensión APARTE (como la vigencia declarada): nunca cambia el estado de la prueba del archivo. Prueba que el
 * registro se hizo desde una cuenta que controlaba ese email; no verifica una identidad civil.
 */

import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import type { Manifest } from './manifest.ts';

export const EMAIL_SEAL_SCHEME = 'CertiChain-Email-Commitment-v1';

const HEX64 = /^[0-9a-f]{64}$/;
const utf8 = (s: string) => new TextEncoder().encode(s);

export interface EmailOpening {
  scheme: string;
  email: string;
  salt: string;
}

/**
 * - `match`: la apertura del paquete reproduce el sello firmado (`email` comprobado).
 * - `mismatch`: hay apertura pero no lo reproduce (el email NO se informa: no está probado).
 * - `not_included`: el registro tiene el email sellado, pero este paquete no trae la apertura.
 * - `unverified`: la firma del manifiesto no se verificó (o el bloque está mal formado): el sello no es creíble.
 */
export type EmailSealResult =
  | { status: 'match'; email: string; emailVerifiedAt: string | null }
  | { status: 'mismatch' | 'not_included' | 'unverified'; emailVerifiedAt: string | null };

export function emailCommitment(i: { certificateId: string; salt: string; email: string }): string {
  if (typeof i.certificateId !== 'string' || !i.certificateId || i.certificateId.includes('\u0000')) throw new Error('email-seal: invalid certificate_id');
  if (typeof i.salt !== 'string' || !HEX64.test(i.salt)) throw new Error('email-seal: invalid salt');
  if (typeof i.email !== 'string' || !i.email || i.email.includes('\u0000')) throw new Error('email-seal: invalid email');
  const parts = [utf8(EMAIL_SEAL_SCHEME), new Uint8Array([0]), utf8(i.certificateId), new Uint8Array([0]), hexToBytes(i.salt), utf8(i.email)];
  const h = sha256.create();
  for (const p of parts) h.update(p);
  return bytesToHex(h.digest());
}

/**
 * @param signatureVerified true solo si la firma Ed25519 del manifiesto pasó: sin ella, el sello no vale nada.
 * Nunca lanza.
 */
export function checkEmailSeal(manifest: Manifest | null, opening: unknown, signatureVerified: boolean): EmailSealResult | undefined {
  const block = (manifest as any)?.account_email;
  if (block === undefined || block === null) return undefined;
  const emailVerifiedAt = typeof block?.email_verified_at === 'string' ? block.email_verified_at : null;
  const wellFormed = typeof block === 'object' && block.scheme === EMAIL_SEAL_SCHEME && typeof block.commitment === 'string' && HEX64.test(block.commitment);
  if (!signatureVerified || !wellFormed) return { status: 'unverified', emailVerifiedAt };
  if (opening === undefined || opening === null) return { status: 'not_included', emailVerifiedAt };
  const o = opening as Partial<EmailOpening>;
  if (typeof o !== 'object' || o.scheme !== EMAIL_SEAL_SCHEME || typeof o.email !== 'string' || typeof o.salt !== 'string') {
    return { status: 'mismatch', emailVerifiedAt };
  }
  try {
    if (emailCommitment({ certificateId: (manifest as Manifest).certificate_id, salt: o.salt, email: o.email }) === block.commitment) {
      return { status: 'match', email: o.email, emailVerifiedAt };
    }
  } catch {
    // apertura mal formada: no abre el sello
  }
  return { status: 'mismatch', emailVerifiedAt };
}
