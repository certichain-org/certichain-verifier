/**
 * verify.ts — Orquestador del algoritmo de verificación (PRD §11.3) y estados de resultado (§11.4).
 *
 * Entradas posibles (cualquier combinación):
 *   - `file`: el original (Blob/bytes) o su huella ya calculada;
 *   - `zip`: el Paquete de Evidencia;
 *   - `manifest`: el manifiesto firmado servido por la página pública (sin ZIP);
 *   - `presented`: datos públicos SIN manifiesto (titular que ocultó sus datos): se verifica la
 *     cadena recalculando el metadataHash desde datos no personales.
 *
 * Precedencia de estados:
 *   1. Algún `fail` → INVALID_PROOF; salvo que lo ÚNICO que falle sea la huella del archivo → MISMATCH.
 *   2. Sin datos del certificado o sin archivo → UNVERIFIED.
 *   3. Red no disponible: con la firma del manifiesto verificada localmente → MATCH_CHAIN_NOT_REFRESHED;
 *      si no → BLOCKCHAIN_UNAVAILABLE. Nunca INVALID por un problema de red (AC-13).
 *   4. Todo en `pass` (finalidad `pass` o `pending`) → VALID_MATCH.
 * La vigencia declarada (D15) es una dimensión aparte: nunca cambia el estado.
 * El sello del email del titular (§6.2) también es una dimensión aparte: nunca cambia el estado.
 */

import { checkOnchain, type OnchainClaim, type OnchainFacts } from './chain.ts';
import { checkEmailSeal, type EmailSealResult } from './email-seal.ts';
import { DEFAULT_IDENTITY, DEFAULT_POLYGON_RPCS, type ExpectedIdentity } from './identity.ts';
import { computeMetadataHash, ManifestError, onchainMetadataHash, parseManifest, type Manifest } from './manifest.ts';
import { buildReport } from './report.ts';
import { createRpcClient, type RpcClient } from './rpc.ts';
import { sha256Stream } from './sha256.ts';
import { verifyManifestSignature, type SignatureFile } from './signature.ts';
import { CHECK_ORDER, type Check, type CheckId, type CheckStatus } from './types.ts';
import { readEvidenceZip, ZipError } from './zip.ts';

export type VerifyState = 'VALID_MATCH' | 'MISMATCH' | 'INVALID_PROOF' | 'UNVERIFIED' | 'BLOCKCHAIN_UNAVAILABLE' | 'MATCH_CHAIN_NOT_REFRESHED';

export interface PresentedCertificate {
  uci: string;
  fileHash: string;
  sizeBytes: number;
  validUntil: string | null;
  txHash: string;
  blockNumber?: number | null;
  blockTimestamp?: number | null;
}

export interface VerifyInput {
  file?: Blob | Uint8Array | { sha256: string };
  zip?: Uint8Array;
  manifest?: { canonicalJson: string; signature: SignatureFile };
  presented?: PresentedCertificate;
  /** Identidad exigida; por defecto, la de CertiChain en Polygon (identity.ts). */
  expected?: ExpectedIdentity;
  /**
   * Certificado que se está mirando (p. ej. el de la URL `/verify/CC-…`). Si el manifiesto o los
   * datos presentados son de OTRO certificado, la prueba es inválida para ESTE (revisión final I1).
   */
  uci?: string;
}

export interface VerifyOptions {
  rpcUrls?: readonly string[];
  rpc?: RpcClient;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => Date;
  onProgress?: (done: number, total: number) => void;
}

export interface Validity {
  validUntil: string;
  expired: boolean;
  comparedWith: string;
}

export interface VerifyResult {
  state: VerifyState;
  checks: Check[];
  validity?: Validity;
  /** Sello del email del titular (§6.2), solo si el manifiesto lo trae. Nunca cambia `state`. */
  emailSeal?: EmailSealResult;
  /** Datos del certificado verificado (para mostrar), solo si se conocen. */
  certificate?: { uci: string; fileHash: string; sizeBytes: number; manifest: Manifest | null };
  computedFileHash?: string;
  facts: OnchainFacts;
  report: Record<string, unknown>;
}

const isHashObj = (f: unknown): f is { sha256: string } => typeof f === 'object' && f !== null && 'sha256' in f && !(f instanceof Uint8Array);

export function evaluateValidity(validUntil: string | null | undefined, now: Date): Validity | undefined {
  if (!validUntil) return undefined;
  // Fecha declarada inclusive, en UTC: vence al empezar el día siguiente.
  const end = Date.parse(`${validUntil}T00:00:00.000Z`) + 24 * 60 * 60 * 1000;
  return { validUntil, expired: now.getTime() >= end, comparedWith: now.toISOString() };
}

export async function verify(input: VerifyInput, opts: VerifyOptions = {}): Promise<VerifyResult> {
  const expected = input.expected ?? DEFAULT_IDENTITY;
  const now = (opts.now ?? (() => new Date()))();
  const checks = new Map<CheckId, Check>();
  const set = (id: CheckId, status: CheckStatus, reason?: string) => checks.set(id, reason ? { id, status, reason } : { id, status });

  // 1. Paquete de Evidencia (lectura segura).
  let manifestBytes: Uint8Array | null = null;
  let sigFile: SignatureFile | null = null;
  let emailOpening: unknown = undefined;
  if (input.zip) {
    try {
      const files = readEvidenceZip(input.zip);
      if (!files['manifest.json'] || !files['signatures/manifest.sig']) {
        set('package', 'fail', 'missing_entry');
      } else {
        manifestBytes = files['manifest.json'];
        sigFile = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(files['signatures/manifest.sig'])) as SignatureFile;
        set('package', 'pass');
        // §6.2: la apertura del sello del email (opcional, NO firmada). Un archivo ilegible solo la descarta.
        try {
          const vp = files['verification-proof.json'];
          if (vp) emailOpening = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(vp))?.account_email_opening;
        } catch {
          emailOpening = undefined;
        }
      }
    } catch (e) {
      set('package', 'fail', e instanceof ZipError ? e.code : 'corrupt');
    }
  } else {
    set('package', 'skipped');
    if (input.manifest) {
      manifestBytes = new TextEncoder().encode(input.manifest.canonicalJson);
      sigFile = input.manifest.signature;
    }
  }

  // 2–4. Manifiesto: esquema, versión y firma con la clave histórica correcta.
  let manifest: Manifest | null = null;
  if (manifestBytes && sigFile) {
    try {
      manifest = parseManifest(manifestBytes);
      set('manifest', 'pass');
    } catch (e) {
      set('manifest', 'fail', e instanceof ManifestError ? e.code : 'malformed');
    }
    if (manifest && sigFile && typeof sigFile === 'object') {
      const sig = verifyManifestSignature(manifestBytes, sigFile, expected.keys, manifest.blockchain.block_timestamp * 1000);
      set('manifest_signature', sig.status, sig.status === 'fail' ? sig.reason : undefined);
    } else {
      set('manifest_signature', manifest ? 'fail' : 'skipped', manifest ? 'malformed_signature' : undefined);
    }
  } else {
    set('manifest', 'skipped');
    set('manifest_signature', 'skipped');
  }

  // Qué se afirma (manifiesto firmado o datos públicos sin manifiesto).
  let claim: OnchainClaim | null = null;
  let validUntil: string | null = null;
  let sizeBytes = 0;
  if (manifest) {
    validUntil = manifest.declared_validity?.valid_until ?? null;
    sizeBytes = manifest.file.size_bytes;
    claim = {
      uci: manifest.certificate_id,
      fileHash: manifest.integrity.hash,
      metadataHash: onchainMetadataHash(manifest),
      txHash: manifest.blockchain.transaction_hash,
      blockNumber: manifest.blockchain.block_number,
      blockTimestamp: manifest.blockchain.block_timestamp,
      chainId: manifest.blockchain.chain_id,
      contract: manifest.blockchain.contract_address,
    };
  } else if (input.presented && checks.get('package')?.status !== 'fail') {
    const p = input.presented;
    validUntil = p.validUntil;
    sizeBytes = p.sizeBytes;
    claim = {
      uci: p.uci,
      fileHash: p.fileHash.toLowerCase(),
      metadataHash: computeMetadataHash({ uci: p.uci, fileHash: p.fileHash.toLowerCase(), sizeBytes: p.sizeBytes, validUntil: p.validUntil }),
      txHash: p.txHash,
      blockNumber: p.blockNumber ?? null,
      blockTimestamp: p.blockTimestamp ?? null,
    };
  }

  if (claim && input.uci && claim.uci !== input.uci.trim().toUpperCase()) set('manifest', 'fail', 'certificate_mismatch');

  // 5–6. Huella del archivo, calculada localmente.
  let computed: string | undefined;
  if (input.file) {
    computed = isHashObj(input.file) ? input.file.sha256.toLowerCase() : await sha256Stream(input.file, { onProgress: opts.onProgress });
    if (claim) set('file_hash', computed === claim.fileHash ? 'pass' : 'fail', computed === claim.fileHash ? undefined : 'hash_mismatch');
    else set('file_hash', 'skipped');
  } else {
    set('file_hash', 'skipped');
  }

  // 7–10. Cadena, contra un RPC independiente.
  let facts: OnchainFacts = {};
  if (claim) {
    const rpc = opts.rpc ?? createRpcClient({ urls: opts.rpcUrls ?? DEFAULT_POLYGON_RPCS, timeoutMs: opts.timeoutMs, fetch: opts.fetch });
    const on = await checkOnchain(rpc, expected, claim);
    for (const c of on.checks) checks.set(c.id, c);
    facts = on.facts;
  } else {
    for (const id of ['chain_id', 'contract', 'network', 'receipt', 'event', 'onchain_file_hash', 'metadata_hash', 'issuer', 'finality', 'revocation'] as CheckId[]) set(id, 'skipped');
  }

  const list = CHECK_ORDER.map((id) => checks.get(id)!);
  const state = decideState(list, Boolean(claim));
  const validity = evaluateValidity(validUntil, now);
  // El sello solo es creíble con el manifiesto válido, de ESTE certificado y con la firma verificada.
  const sealTrusted = checks.get('manifest')?.status === 'pass' && checks.get('manifest_signature')?.status === 'pass';
  const emailSeal = checkEmailSeal(manifest, emailOpening, sealTrusted);
  const result: VerifyResult = {
    state,
    checks: list,
    ...(validity ? { validity } : {}),
    ...(emailSeal ? { emailSeal } : {}),
    ...(claim ? { certificate: { uci: claim.uci, fileHash: claim.fileHash, sizeBytes, manifest } } : {}),
    ...(computed ? { computedFileHash: computed } : {}),
    facts,
    report: {},
  };
  result.report = buildReport(result, {
    expected,
    claim,
    signingKeyId: manifest && sigFile ? sigFile.key_id : null,
    rpcUrls: opts.rpc ? [] : [...(opts.rpcUrls ?? DEFAULT_POLYGON_RPCS)],
    now,
  });
  return result;
}

const REQUIRED_PASS: CheckId[] = ['chain_id', 'contract', 'network', 'receipt', 'event', 'onchain_file_hash', 'metadata_hash', 'issuer', 'revocation'];

export function decideState(checks: Check[], hasClaim: boolean): VerifyState {
  const st = (id: CheckId) => checks.find((c) => c.id === id)?.status;
  const fails = checks.filter((c) => c.status === 'fail');
  if (fails.length) return fails.every((c) => c.id === 'file_hash') ? 'MISMATCH' : 'INVALID_PROOF';
  if (!hasClaim || st('file_hash') !== 'pass') return 'UNVERIFIED';
  if (checks.some((c) => c.status === 'unavailable')) {
    return st('manifest_signature') === 'pass' ? 'MATCH_CHAIN_NOT_REFRESHED' : 'BLOCKCHAIN_UNAVAILABLE';
  }
  const finality = st('finality');
  if (REQUIRED_PASS.every((id) => st(id) === 'pass') && (finality === 'pass' || finality === 'pending')) return 'VALID_MATCH';
  return 'UNVERIFIED';
}
