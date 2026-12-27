/**
 * types.ts — Tipos compartidos del verificador (PRD §11.3–§11.5).
 */

export type CheckId =
  | 'package' // lectura segura del Paquete de Evidencia
  | 'file_hash' // SHA-256 del archivo original = huella registrada (en un grupo, §6.3: todos los archivos están en él)
  | 'manifest' // estructura, protocolo y versión del manifiesto
  | 'manifest_signature' // firma Ed25519 con la clave histórica correcta
  | 'chain_id' // red esperada (Polygon PoS, 137)
  | 'contract' // contrato B2C esperado
  | 'network' // ¿se pudo consultar la blockchain?
  | 'receipt' // transacción existente y exitosa, en el bloque declarado
  | 'event' // evento ExternalCertificateRegistered del contrato esperado para esta UCI
  | 'onchain_file_hash' // huella del archivo anclada = la del certificado
  | 'metadata_hash' // metadataHash anclado = recalculado
  | 'issuer' // emisor autorizado en ese momento
  | 'finality' // bloque finalizado
  | 'revocation'; // estado actual en el contrato (no revocado)

/** `pending` solo para `finality`: incluido pero aún no finalizado. */
export type CheckStatus = 'pass' | 'fail' | 'pending' | 'skipped' | 'unavailable';

export interface Check {
  id: CheckId;
  status: CheckStatus;
  /** Código estable en inglés (p. ej. `hash_mismatch`, `revoked`); la UI lo traduce. */
  reason?: string;
}

export const CHECK_ORDER: readonly CheckId[] = [
  'package',
  'file_hash',
  'manifest',
  'manifest_signature',
  'chain_id',
  'contract',
  'network',
  'receipt',
  'event',
  'onchain_file_hash',
  'metadata_hash',
  'issuer',
  'finality',
  'revocation',
];

export const ONCHAIN_CHECKS: readonly CheckId[] = [
  'network',
  'receipt',
  'event',
  'onchain_file_hash',
  'metadata_hash',
  'issuer',
  'finality',
  'revocation',
];
