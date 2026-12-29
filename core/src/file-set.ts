/**
 * file-set.ts — Grupos de archivos (CertiChain-Evidence v1.0, docs/PROTOCOL.md §6.3).
 *
 * Un registro puede cubrir un grupo de hasta 750 archivos con una sola huella: la de la «ficha» del grupo, que lleva el total y
 * la raíz de un árbol de huellas. Que un archivo pertenece al grupo se demuestra con la lista completa y su clave, o con una
 * prueba de ese archivo. Ninguna de las dos está firmada: valen solo porque reproducen la huella REGISTRADA.
 *
 * Por eso un archivo tiene tres respuestas posibles, no dos: está, no está, o no se puede saber. «No está» exige una lista que
 * reproduzca la huella; sin ella, decir que un archivo auténtico «no coincide» sería falso.
 */

import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, concatBytes, hexToBytes } from '@noble/hashes/utils';

export const FILE_SET_SCHEMA = 'CertiChain-FileSet-v1';
export const FILE_LIST_FORMAT = 'CertiChain-FileList-v1';
export const FILE_SET_PROOFS_FORMAT = 'CertiChain-FileSetProofs-v1';
export const FILE_SET_MAX_FILES = 750;
/** 750 rutas con sus huellas ocupan menos de 1 MB; más que esto no es una Lista de archivos. */
export const FILE_LIST_MAX_BYTES = 2 * 1024 * 1024;
const PROOFS_FILE_MAX_BYTES = 8 * 1024 * 1024;

const utf8 = (s: string) => new TextEncoder().encode(s);
const LEAF_LABEL = utf8('CertiChain-FileSet-Leaf-v1\0');
const HEX64 = /^[0-9a-f]{64}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isHash = (v: unknown): v is string => typeof v === 'string' && HEX64.test(v);
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= FILE_SET_MAX_FILES;

const leafHash = (secret: Uint8Array, digest: string) => sha256(concatBytes(Uint8Array.of(0), secret, hexToBytes(digest)));
const nodeHash = (left: Uint8Array, right: Uint8Array) => sha256(concatBytes(Uint8Array.of(1), left, right));

/** Texto exacto registrado: JSON canónico (JCS). */
export function fileSetCard(count: number, root: string): string {
  if (!isCount(count) || !isHash(root)) throw new Error('file-set: invalid count or root');
  return `{"count":${count},"root":"${root}","schema":"${FILE_SET_SCHEMA}"}`;
}
export const fileSetHash = (count: number, root: string): string => bytesToHex(sha256(utf8(fileSetCard(count, root))));

/** Huella registrada de un grupo, desde su clave y las huellas de sus archivos en orden. */
export function hashOfFileSet(key: string, digests: readonly string[]): string {
  if (!isHash(key) || !isCount(digests.length) || !digests.every(isHash)) throw new Error('file-set: invalid key or files');
  const k = hexToBytes(key);
  let level = digests.map((d, i) => {
    const n = new Uint8Array(4);
    new DataView(n.buffer).setUint32(0, i, false);
    return leafHash(hmac(sha256, k, concatBytes(LEAF_LABEL, n)), d);
  });
  // Un nodo sin pareja sube tal cual: es la forma de árbol de RFC 6962 (la última hoja no se duplica).
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? nodeHash(level[i]!, level[i + 1]!) : level[i]!);
    level = next;
  }
  return fileSetHash(digests.length, bytesToHex(level[0]!));
}

export interface FileSetProof {
  schema: string;
  /** Posición del archivo en la lista, desde 0. */
  index: number;
  count: number;
  secret: string;
  /** Huellas vecinas, de la hoja a la raíz. */
  path: string[];
}

function parseProof(raw: unknown): FileSetProof | null {
  if (!isObj(raw)) return null; // las claves desconocidas se ignoran: no intervienen en el cálculo
  const { schema, index, count, secret, path } = raw;
  if (schema !== FILE_SET_SCHEMA || !isCount(count) || !isHash(secret)) return null;
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= count) return null;
  if (!Array.isArray(path) || path.length > 10 || !Array.from(path).every(isHash)) return null;
  return { schema, index: index as number, count, secret, path: [...path] };
}

/** ¿La prueba demuestra que el archivo con esta huella está en el grupo registrado? Nunca lanza. */
export function verifyFileInSet(digest: string, rawProof: unknown, registeredHash: string): boolean {
  const p = parseProof(rawProof);
  if (!p || !isHash(digest)) return false;
  // RFC 9162 §2.1.3.2: el lado de cada huella sale del número y del total, nunca de quien presenta la prueba.
  let fn = p.index;
  let sn = p.count - 1;
  let node = leafHash(hexToBytes(p.secret), digest);
  for (const step of p.path) {
    if (sn === 0) return false;
    if (fn % 2 === 1 || fn === sn) {
      node = nodeHash(hexToBytes(step), node);
      while (fn % 2 === 0 && fn !== 0) {
        fn >>= 1;
        sn >>= 1;
      }
    } else {
      node = nodeHash(node, hexToBytes(step));
    }
    fn >>= 1;
    sn >>= 1;
  }
  return sn === 0 && fileSetHash(p.count, bytesToHex(node)) === registeredHash;
}

export interface FileList {
  key: string;
  files: { sha256: string; path: string | null }[];
}

/** `file_set_list` de verification-proof.json (solo en el paquete del titular; sin los nombres si los excluyó). */
export function listFromPackage(raw: unknown): FileList | null {
  if (!isObj(raw) || !isHash(raw.key) || !Array.isArray(raw.files) || !isCount(raw.files.length)) return null;
  const files: FileList['files'] = [];
  for (const f of raw.files) {
    if (!isObj(f) || !isHash(f.sha256)) return null;
    files.push({ sha256: f.sha256, path: typeof f.path === 'string' ? f.path : null });
  }
  return { key: raw.key, files };
}

/**
 * Lista de archivos (TXT). Tolera lo que hace un editor de texto al guardar: BOM, UTF-16, CRLF y tabuladores cambiados por
 * espacios. Toda línea que no sea un dato es texto libre y se ignora; un dato dañado rompe la numeración y se rechaza.
 */
export function parseFileList(bytes: Uint8Array): FileList | null {
  if (bytes.byteLength > FILE_LIST_MAX_BYTES) return null;
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  let format = false;
  let key: string | null = null;
  let count: number | null = null;
  const files: FileList['files'] = [];
  for (const raw of new TextDecoder(encoding).decode(bytes).split(/\r\n|\n|\r/)) {
    const line = raw.trim();
    if (line === FILE_LIST_FORMAT) format = true;
    let m = /^key:\s*([0-9a-f]{64})$/i.exec(line);
    if (m) {
      if (key) return null;
      key = m[1]!.toLowerCase();
      continue;
    }
    m = /^files:\s*(\d{1,6})$/i.exec(line);
    if (m) {
      if (count !== null) return null;
      count = Number(m[1]);
      continue;
    }
    m = /^(\d{1,6})\s+([0-9a-f]{64})\s+\d+\s+(\S.*)$/i.exec(line);
    if (m) {
      if (Number(m[1]) !== files.length + 1 || files.length >= FILE_SET_MAX_FILES) return null;
      files.push({ sha256: m[2]!.toLowerCase(), path: m[3]! });
    }
  }
  return format && key && files.length > 0 && files.length === count ? { key, files } : null;
}

/** Pruebas sueltas: `[{ sha256, proof }]`. Lo que no tiene esa forma se ignora. */
function proofsByDigest(raw: unknown): Map<string, unknown[]> {
  const out = new Map<string, unknown[]>();
  if (!Array.isArray(raw)) return out;
  for (const e of raw.slice(0, FILE_SET_MAX_FILES)) {
    // Repetidas: se prueban todas, para que el resultado no dependa del orden.
    if (isObj(e) && isHash(e.sha256)) out.set(e.sha256, [...(out.get(e.sha256) ?? []), e.proof]);
  }
  return out;
}

export type FileInSetStatus =
  | 'match' // demostrado: está en el grupo registrado
  | 'not_in_set' // hay una lista que reproduce la huella registrada, y este archivo no está en ella
  | 'undetermined' // sin lista ni prueba válidas: puede ser auténtico
  | 'unreadable'; // el navegador no pudo leer el archivo

export interface FileInSet {
  name: string | null;
  sha256: string | null;
  status: FileInSetStatus;
  /** Ruta con la que figura en la lista. Informativa: la huella prueba el contenido, no el nombre. */
  path?: string | null;
}

export interface FileSetResult {
  /** false = el grupo usa un esquema que esta versión no conoce. */
  supported: boolean;
  count: number | null;
  root: string | null;
  /** Declarado por quien registró. */
  totalBytes: number | null;
  /** `match`: hay una lista y reproduce la huella registrada. `mismatch`: hay una, pero no la reproduce y no se usa. */
  list: 'match' | 'mismatch' | 'not_included';
  files: FileInSet[];
  /** true = el registro en sí es creíble; si es false, `files` no significa nada y no debe mostrarse. */
  reliable: boolean;
}

export interface FileSetClaim {
  schema: unknown;
  count: unknown;
  root: unknown;
  total_bytes?: unknown;
}

/** La ficha declarada, comprobada contra la huella registrada. */
export function checkCard(claim: FileSetClaim, registeredHash: string): 'ok' | 'unsupported' | 'invalid' {
  if (typeof claim.schema !== 'string') return 'invalid';
  if (claim.schema !== FILE_SET_SCHEMA) return 'unsupported';
  return isCount(claim.count) && isHash(claim.root) && fileSetHash(claim.count, claim.root) === registeredHash ? 'ok' : 'invalid';
}

/** `lists`: las que se hayan aportado (null = se aportó una ilegible). Sirve la primera que reproduce la huella registrada. */
export function checkFilesInSet(
  digests: readonly { name: string | null; sha256: string | null }[],
  evidence: { lists: readonly (FileList | null)[]; proofs: readonly unknown[] },
  registeredHash: string,
): Pick<FileSetResult, 'list' | 'files'> {
  const list = evidence.lists.find((l) => l && hashOfFileSet(l.key, l.files.map((f) => f.sha256)) === registeredHash) ?? null;
  const byDigest = new Map(list?.files.map((f) => [f.sha256, f.path]));
  const proofs = evidence.proofs.map(proofsByDigest);
  const files = digests.map(({ name, sha256: d }): FileInSet => {
    if (d === null) return { name, sha256: null, status: 'unreadable' };
    if (byDigest.has(d)) return { name, sha256: d, status: 'match', path: byDigest.get(d) };
    // La ficha es el «original» que pedían las versiones 1.0.0 y 1.1.0.
    if (d === registeredHash || proofs.some((p) => p.get(d)?.some((x) => verifyFileInSet(d, x, registeredHash)))) return { name, sha256: d, status: 'match' };
    return { name, sha256: d, status: list ? 'not_in_set' : 'undetermined' };
  });
  return { list: list ? 'match' : evidence.lists.length ? 'mismatch' : 'not_included', files };
}

/** Datos sin firma que hay que comprobar en la blockchain. */
interface PresentedGroup {
  uci: string;
  fileHash: string;
  sizeBytes: number;
  validUntil: string | null;
  txHash: string;
  blockNumber: number | null;
  blockTimestamp: number | null;
  fileSet: { schema: string; count: number; root: string };
}

/**
 * Archivo con las pruebas de uno o varios archivos, sin paquete (registros con datos ocultos). La huella registrada y su tamaño
 * no se leen: se recalculan desde la ficha. Todo lo demás se comprueba en la blockchain.
 *
 * `unsupported`: es de una versión futura del formato. No se sabe leer, que no es lo mismo que no ser válido.
 */
export function parseProofsFile(bytes: Uint8Array): { presented: PresentedGroup; proofs: unknown } | 'unsupported' | null {
  if (bytes.byteLength > PROOFS_FILE_MAX_BYTES) return null;
  let v: unknown;
  try {
    v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (!isObj(v) || typeof v.format !== 'string') return null;
  if (v.format !== FILE_SET_PROOFS_FORMAT) return /^CertiChain-FileSetProofs-v\d+$/.test(v.format) ? 'unsupported' : null;
  if (!isObj(v.file_set) || !isObj(v.blockchain)) return null;
  const { schema, count, root } = v.file_set;
  if (typeof schema === 'string' && schema !== FILE_SET_SCHEMA) return 'unsupported';
  const tx = v.blockchain.transaction_hash;
  const uint = (x: unknown) => (Number.isSafeInteger(x) && (x as number) >= 0 ? (x as number) : null);
  const until = isObj(v.declared_validity) ? v.declared_validity.valid_until : null;
  if (schema !== FILE_SET_SCHEMA || !isCount(count) || !isHash(root)) return null;
  if (typeof v.certificate_id !== 'string' || !/^CC-[0-9A-F]{16}$/.test(v.certificate_id)) return null;
  if (typeof tx !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(tx)) return null;
  const isDate = typeof until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(until) && !Number.isNaN(Date.parse(`${until}T00:00:00Z`));
  if (until !== null && !isDate) return null;
  return {
    presented: {
      uci: v.certificate_id,
      fileHash: fileSetHash(count, root),
      sizeBytes: utf8(fileSetCard(count, root)).length,
      validUntil: isDate ? (until as string) : null,
      txHash: tx,
      blockNumber: uint(v.blockchain.block_number),
      blockTimestamp: uint(v.blockchain.block_timestamp),
      fileSet: { schema, count, root },
    },
    proofs: v.file_set_proofs,
  };
}
