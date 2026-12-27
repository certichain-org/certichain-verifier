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
 *
 * Grupos de archivos (§6.3): se admiten varios archivos. `file_hash` pasa si TODOS están en el grupo; falla si alguno no está; y
 * queda omitido (→ UNVERIFIED) si de alguno no se puede saber.
 */

import { checkOnchain, type OnchainClaim, type OnchainFacts } from './chain.ts';
import { checkEmailSeal, type EmailSealResult } from './email-seal.ts';
import {
  checkCard,
  checkFilesInSet,
  listFromPackage,
  parseFileList,
  parseProofsFile,
  type FileList,
  type FileSetClaim,
  type FileSetResult,
} from './file-set.ts';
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
  /** Solo si el registro es de un grupo (§6.3). */
  fileSet?: { schema: string; count: number; root: string } | null;
}

export type FileInput = Blob | Uint8Array | { sha256: string };

export interface VerifyInput {
  file?: FileInput;
  /** Uno o varios archivos. Más de uno solo tiene sentido si el registro es de un grupo (§6.3). */
  files?: readonly { name?: string | null; data: FileInput }[];
  /** Lista de archivos del grupo (TXT, §6.3), cuando el paquete no la trae. */
  fileList?: Uint8Array;
  /** Archivo con las pruebas de uno o varios archivos (JSON, §6.3), en lugar del paquete. */
  proofsFile?: Uint8Array;
  /** Pruebas sueltas `[{ sha256, proof }]` obtenidas por otra vía. No se confía en ellas: se comprueban. */
  fileSetProofs?: unknown;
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
  /** Solo si el registro es de un grupo de archivos (§6.3): el resultado de cada archivo. */
  fileSet?: FileSetResult;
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
  let presented = input.presented;
  const lists: (FileList | null)[] = input.fileList ? [parseFileList(input.fileList)] : [];
  const proofs: unknown[] = [input.fileSetProofs];
  if (input.zip) {
    try {
      const files = readEvidenceZip(input.zip);
      if (!files['manifest.json'] || !files['signatures/manifest.sig']) {
        set('package', 'fail', 'missing_entry');
      } else {
        manifestBytes = files['manifest.json'];
        sigFile = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(files['signatures/manifest.sig'])) as SignatureFile;
        set('package', 'pass');
        // §6.2 y §6.3: la apertura del sello del email y la lista o las pruebas de un grupo (opcionales, NO firmadas). Un archivo
        // ilegible solo las descarta.
        try {
          const vp = files['verification-proof.json'];
          const proof = vp ? JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(vp)) : null;
          emailOpening = proof?.account_email_opening;
          if (proof?.file_set_list !== undefined) lists.push(listFromPackage(proof.file_set_list));
          proofs.push(proof?.file_set_proofs);
        } catch {
          emailOpening = undefined;
        }
      }
    } catch (e) {
      set('package', 'fail', e instanceof ZipError ? e.code : 'corrupt');
    }
  } else if (input.proofsFile) {
    const p = parseProofsFile(input.proofsFile);
    if (p === 'unsupported') set('package', 'skipped', 'unsupported_file_set');
    else set('package', p ? 'pass' : 'fail', p ? undefined : 'malformed_proofs_file');
    presented = p && p !== 'unsupported' ? p.presented : undefined;
    if (p && p !== 'unsupported') proofs.push(p.proofs);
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
  } else if (presented && checks.get('package')?.status !== 'fail') {
    const p = presented;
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
  const files = [...(input.file ? [{ data: input.file }] : []), ...(input.files ?? [])] as { name?: string | null; data: FileInput }[];
  const group = manifest ? manifest.file_set : claim ? presented?.fileSet : null;
  let fileSet: FileSetResult | undefined;
  if (claim && group) {
    const card = checkCard(group as FileSetClaim, claim.fileHash);
    const digests = await hashAll(files, opts.onProgress);
    const r = checkFilesInSet(digests, { lists, proofs }, claim.fileHash);
    const known = card === 'ok';
    fileSet = {
      supported: known,
      count: known ? (group.count as number) : null,
      root: known ? (group.root as string) : null,
      totalBytes: Number.isSafeInteger((group as FileSetClaim).total_bytes) ? ((group as FileSetClaim).total_bytes as number) : null,
      ...r,
      reliable: false, // se decide al final, con todas las comprobaciones
    };
    const has = (s: string) => r.files.some((f) => f.status === s);
    if (has('not_in_set')) set('file_hash', 'fail', 'not_in_file_set');
    else if (!files.length) set('file_hash', 'skipped');
    else if (has('undetermined')) set('file_hash', 'skipped', known ? 'file_list_needed' : 'unsupported_file_set');
    else if (has('unreadable')) set('file_hash', 'skipped', 'unreadable_file');
    else set('file_hash', 'pass');
  } else if (files.length > 1) {
    set('file_hash', 'skipped', 'one_file_expected');
  } else if (files.length) {
    const only = files[0]!.data;
    computed = isHashObj(only) ? only.sha256.toLowerCase() : await sha256Stream(only, { onProgress: opts.onProgress });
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
  let state = decideState(list, Boolean(claim));
  if (fileSet) {
    const st = (id: CheckId) => checks.get(id)?.status;
    const backed = st('manifest_signature') === 'pass' || st('event') === 'pass';
    fileSet.reliable = backed && list.every((c) => c.status !== 'fail' || c.id === 'file_hash');
    // Sin firma ni blockchain nada respalda el registro: decir «es auténtico, pero este archivo no está» sería falso. Lo que falta
    // es la red, y es lo que se dice.
    if (!backed && files.length && (state === 'MISMATCH' || (state === 'UNVERIFIED' && st('network') === 'unavailable'))) state = 'BLOCKCHAIN_UNAVAILABLE';
  }
  const validity = evaluateValidity(validUntil, now);
  // El sello solo es creíble con el manifiesto válido, de ESTE certificado y con la firma verificada.
  const sealTrusted = checks.get('manifest')?.status === 'pass' && checks.get('manifest_signature')?.status === 'pass';
  const emailSeal = checkEmailSeal(manifest, emailOpening, sealTrusted);
  const result: VerifyResult = {
    state,
    checks: list,
    ...(validity ? { validity } : {}),
    ...(emailSeal ? { emailSeal } : {}),
    ...(fileSet ? { fileSet } : {}),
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

/** Huella de cada archivo. Uno ilegible (solo en la nube, una carpeta) no detiene a los demás. */
async function hashAll(files: readonly { name?: string | null; data: FileInput }[], onProgress?: VerifyOptions['onProgress']) {
  const sizeOf = (d: FileInput) => (isHashObj(d) ? 0 : d instanceof Uint8Array ? d.byteLength : d.size);
  const total = files.reduce((n, f) => n + sizeOf(f.data), 0);
  const out: { name: string | null; sha256: string | null }[] = [];
  let before = 0;
  for (const { name, data } of files) {
    let digest: string | null;
    try {
      // Una carpeta llega como un archivo de 0 bytes: solo `arrayBuffer` entero dice que no se puede leer (`slice` devuelve vacío).
      if (!isHashObj(data) && !(data instanceof Uint8Array) && data.size === 0) await data.arrayBuffer();
      digest = isHashObj(data) ? data.sha256.toLowerCase() : await sha256Stream(data, { onProgress: (done) => onProgress?.(before + done, total) });
    } catch {
      digest = null;
    }
    before += sizeOf(data);
    out.push({ name: name ?? null, sha256: digest });
  }
  return out;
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
