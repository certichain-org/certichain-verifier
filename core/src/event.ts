/**
 * event.ts — ABI del registro de CertiChain, decodificado a mano (sin ethers) y con límites:
 *
 *   event ExternalCertificateRegistered(bytes32 indexed uciHash, string uci, address indexed issuer,
 *                                       bytes32 fileHash, bytes32 metadataHash, string issuerType, uint48 timestamp)
 *   function verifyExternalCertificate(string uci) view returns
 *     (bool exists, uint8 status, bytes32 fileHash, bytes32 metadataHash, bytes32 issuerTypeHash, uint48 issuedAt, address issuer)
 *
 * Las huellas se devuelven como 64 hex en minúscula SIN `0x` (igual que en el manifiesto).
 */

import { keccak_256 } from '@noble/hashes/sha3';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { utf8 } from './jcs.ts';

export const EVENT_SIGNATURE = 'ExternalCertificateRegistered(bytes32,string,address,bytes32,bytes32,string,uint48)';
export const VERIFY_SIGNATURE = 'verifyExternalCertificate(string)';
export const ISSUER_TYPE = 'CERTICHAIN_B2C';
export const STATUS_ACTIVE = 0;

const keccakHex = (b: Uint8Array) => bytesToHex(keccak_256(b));
export const TOPIC0 = `0x${keccakHex(utf8(EVENT_SIGNATURE))}`;
const VERIFY_SELECTOR = keccakHex(utf8(VERIFY_SIGNATURE)).slice(0, 8);

export const uciHash = (uci: string): string => `0x${keccakHex(utf8(uci))}`;

function body(hex: string): string {
  if (typeof hex !== 'string' || !/^0x([0-9a-fA-F]{64})*$/.test(hex)) throw new Error('ABI: data is not a sequence of 32-byte words');
  return hex.slice(2).toLowerCase();
}
const wordCount = (h: string) => h.length / 64;
function word(h: string, i: number): string {
  if (!Number.isInteger(i) || i < 0 || i >= wordCount(h)) throw new Error('ABI: word out of range');
  return h.slice(i * 64, i * 64 + 64);
}
function uint(h: string, i: number, max = BigInt(Number.MAX_SAFE_INTEGER)): number {
  const v = BigInt(`0x${word(h, i)}`);
  if (v > max) throw new Error('ABI: integer out of range');
  return Number(v);
}
function address(w: string): string {
  if (!/^0{24}[0-9a-f]{40}$/.test(w)) throw new Error('ABI: not an address');
  return `0x${w.slice(24)}`;
}
function str(h: string, offsetBytes: number): string {
  if (offsetBytes % 32 !== 0) throw new Error('ABI: misaligned offset');
  const start = offsetBytes / 32;
  const len = uint(h, start, 1_000_000n);
  const from = (start + 1) * 64;
  const to = from + len * 2;
  if (to > h.length) throw new Error('ABI: string out of range');
  return new TextDecoder('utf-8', { fatal: true }).decode(hexToBytes(h.slice(from, to)));
}

export interface RegisteredEvent {
  uciHash: string;
  uci: string;
  issuer: string; // minúsculas
  fileHash: string;
  metadataHash: string;
  issuerType: string;
  timestamp: number; // segundos
}

export function decodeRegisteredEvent(log: { topics: string[]; data: string }): RegisteredEvent {
  if (!Array.isArray(log.topics) || log.topics.length !== 3) throw new Error('ABI: unexpected topics');
  const [t0, t1, t2] = log.topics.map((t) => String(t).toLowerCase());
  if (t0 !== TOPIC0) throw new Error('ABI: not ExternalCertificateRegistered');
  if (!/^0x[0-9a-f]{64}$/.test(t1!) || !/^0x[0-9a-f]{64}$/.test(t2!)) throw new Error('ABI: bad topic');
  const h = body(log.data);
  return {
    uciHash: t1!,
    uci: str(h, uint(h, 0)),
    issuer: address(t2!.slice(2)),
    fileHash: word(h, 1),
    metadataHash: word(h, 2),
    issuerType: str(h, uint(h, 3)),
    timestamp: uint(h, 4, 2n ** 48n - 1n),
  };
}

export function encodeVerifyCall(uci: string): string {
  const data = bytesToHex(utf8(uci));
  const padded = data.padEnd(Math.ceil(data.length / 64) * 64, '0');
  return `0x${VERIFY_SELECTOR}${(32).toString(16).padStart(64, '0')}${(data.length / 2).toString(16).padStart(64, '0')}${padded}`;
}

export interface VerifyView {
  exists: boolean;
  status: number;
  fileHash: string;
  metadataHash: string;
  issuerTypeHash: string;
  issuedAt: number;
  issuer: string;
}

export function decodeVerifyResult(hex: string): VerifyView {
  const h = body(hex);
  if (wordCount(h) !== 7) throw new Error('ABI: unexpected verifyExternalCertificate result');
  return {
    exists: uint(h, 0, 1n) === 1,
    status: uint(h, 1, 255n),
    fileHash: word(h, 2),
    metadataHash: word(h, 3),
    issuerTypeHash: word(h, 4),
    issuedAt: uint(h, 5, 2n ** 48n - 1n),
    issuer: address(word(h, 6)),
  };
}
