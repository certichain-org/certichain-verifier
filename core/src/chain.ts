/**
 * chain.ts — Comprobaciones on-chain contra un RPC independiente (PRD §11.3 pasos 5–7).
 *
 * La identidad (red, contrato, emisores) la fija el verificador (`ExpectedIdentity`), nunca los
 * datos que se están verificando. Si la red no responde, las comprobaciones quedan `unavailable`
 * — jamás `fail` (AC-13: "no disponible" no significa "inválido").
 */

import { RpcUnavailableError, type RpcClient } from './rpc.ts';
import { decodeRegisteredEvent, decodeVerifyResult, encodeVerifyCall, ISSUER_TYPE, STATUS_ACTIVE, TOPIC0, uciHash, type RegisteredEvent } from './event.ts';
import { inPeriod } from './keys.ts';
import type { ExpectedIdentity } from './identity.ts';
import type { Check, CheckId, CheckStatus } from './types.ts';

export interface OnchainClaim {
  uci: string;
  fileHash: string; // 64 hex
  metadataHash: string; // 64 hex
  txHash: string;
  /** Lo que declara el manifiesto o la API (si se conoce): debe coincidir con la cadena. */
  blockNumber?: number | null;
  blockTimestamp?: number | null;
  chainId?: number | null;
  contract?: string | null;
}

export interface OnchainFacts {
  chainId?: number;
  blockNumber?: number;
  blockTimestamp?: number; // segundos
  finalizedBlock?: number;
  issuer?: string;
  logIndex?: number;
}

export interface OnchainResult {
  checks: Check[];
  facts: OnchainFacts;
}

interface RpcLog {
  address: string;
  topics: string[];
  data: string;
  logIndex?: string;
}
interface RpcReceipt {
  status: string;
  blockNumber: string;
  blockHash: string;
  transactionHash: string;
  logs: RpcLog[];
}

const lower = (s: unknown) => String(s ?? '').toLowerCase();
const hexNum = (s: unknown) => {
  const n = Number(BigInt(String(s)));
  if (!Number.isSafeInteger(n)) throw new Error('number out of range');
  return n;
};

/** El bloque más alto que conoce alguno de los nodos (-1 si ninguno contesta). */
async function maxHead(rpc: RpcClient): Promise<number> {
  const heads = await rpc.callAll<string>('eth_blockNumber', []);
  let max = -1;
  for (const h of heads) {
    try {
      max = Math.max(max, hexNum(h));
    } catch {
      /* respuesta inválida de ese nodo */
    }
  }
  return max;
}

/**
 * Distancia máxima creíble entre el bloque declarado y la cabeza de los nodos para atribuir un
 * "no encontrado" a un nodo atrasado (≈ 20 min en Polygon). Más allá, el dato declarado no es
 * creíble y NO puede convertir un fallo en "no disponible" (revisor de seguridad).
 */
export const MAX_NODE_LAG_BLOCKS = 600;
/** ¿Ningún nodo llegó aún al bloque? (sin cabeza conocida = red con problemas → también). */
function nodesBehind(head: number, block: number): boolean {
  if (head < 0) return true;
  return head < block && block - head <= MAX_NODE_LAG_BLOCKS;
}

const IDS: CheckId[] = ['chain_id', 'contract', 'network', 'receipt', 'event', 'onchain_file_hash', 'metadata_hash', 'issuer', 'finality', 'revocation'];

export async function checkOnchain(rpc: RpcClient, expected: ExpectedIdentity, claim: OnchainClaim): Promise<OnchainResult> {
  const out = new Map<CheckId, Check>();
  const set = (id: CheckId, status: CheckStatus, reason?: string) => {
    // Un fail ya registrado nunca se "mejora" con un pass posterior.
    if (out.get(id)?.status === 'fail') return;
    out.set(id, reason ? { id, status, reason } : { id, status });
  };
  const facts: OnchainFacts = {};
  const contract = lower(expected.contract);

  // Locales: lo declarado debe ser la identidad esperada.
  if (claim.chainId != null && claim.chainId !== expected.chainId) set('chain_id', 'fail', 'wrong_chain');
  set('contract', claim.contract != null && lower(claim.contract) !== contract ? 'fail' : 'pass', claim.contract != null && lower(claim.contract) !== contract ? 'wrong_contract' : undefined);

  try {
    const chainId = hexNum(await rpc.call('eth_chainId', []));
    set('network', 'pass');
    facts.chainId = chainId;
    set('chain_id', chainId === expected.chainId ? 'pass' : 'fail', chainId === expected.chainId ? undefined : 'wrong_chain');

    // Un nodo atrasado no tiene la última palabra: se pregunta a los demás (revisión final I2).
    const receipt = await rpc.callFirst<RpcReceipt | null>('eth_getTransactionReceipt', [claim.txHash], (r) => r != null);
    if (!receipt) {
      // Si ningún nodo llegó aún al bloque declarado (o no se sabe), es "no disponible", no "inválido".
      if (claim.blockNumber != null && nodesBehind(await maxHead(rpc), claim.blockNumber)) throw new RpcUnavailableError(['nodes behind the declared block']);
      set('receipt', 'fail', 'tx_not_found');
    } else {
      const bn = hexNum(receipt.blockNumber);
      facts.blockNumber = bn;
      // Un recibo de OTRA transacción es un nodo roto, no una prueba inválida (M2).
      if (lower(receipt.transactionHash) !== lower(claim.txHash)) throw new RpcUnavailableError(['node returned another transaction']);
      if (lower(receipt.status) !== '0x1') set('receipt', 'fail', 'tx_failed');
      else if (claim.blockNumber != null && claim.blockNumber !== bn) set('receipt', 'fail', 'block_mismatch');

      const block = await rpc.call<{ hash: string; timestamp: string } | null>('eth_getBlockByNumber', [receipt.blockNumber, false]);
      if (!block) throw new RpcUnavailableError(['block not served']);
      if (lower(block.hash) !== lower(receipt.blockHash)) set('receipt', 'fail', 'block_mismatch');
      const ts = hexNum(block.timestamp);
      facts.blockTimestamp = ts;
      if (claim.blockTimestamp != null && claim.blockTimestamp !== ts) set('receipt', 'fail', 'block_mismatch');
      set('receipt', 'pass');

      // Evento: del contrato esperado, con la firma del evento y el uciHash de ESTA UCI.
      const want = uciHash(claim.uci);
      const logs = (receipt.logs ?? []).filter((l) => lower(l.address) === contract && lower(l.topics?.[0]) === TOPIC0 && lower(l.topics?.[1]) === want);
      let ev: RegisteredEvent | null = null;
      if (logs.length !== 1) {
        set('event', 'fail', logs.length ? 'ambiguous_event' : 'event_not_found');
      } else {
        try {
          ev = decodeRegisteredEvent(logs[0]!);
        } catch {
          // El contrato esperado solo emite eventos bien formados: un log indescifrable es un nodo roto (M2).
          throw new RpcUnavailableError(['undecodable event from the expected contract']);
        }
        try {
          facts.logIndex = logs[0]!.logIndex != null ? hexNum(logs[0]!.logIndex) : undefined;
        } catch {
          facts.logIndex = undefined;
        }
      }
      if (ev) {
        set('event', ev.uci === claim.uci && ev.issuerType === ISSUER_TYPE ? 'pass' : 'fail', ev.uci === claim.uci && ev.issuerType === ISSUER_TYPE ? undefined : 'event_mismatch');
        set('onchain_file_hash', ev.fileHash === lower(claim.fileHash) ? 'pass' : 'fail', ev.fileHash === lower(claim.fileHash) ? undefined : 'hash_mismatch');
        set('metadata_hash', ev.metadataHash === lower(claim.metadataHash) ? 'pass' : 'fail', ev.metadataHash === lower(claim.metadataHash) ? undefined : 'hash_mismatch');
        facts.issuer = ev.issuer;
        const mine = expected.issuers.filter((i) => lower(i.address) === ev!.issuer && i.chain_id === expected.chainId && lower(i.contract_address) === contract);
        if (!mine.length) set('issuer', 'fail', 'unauthorized_issuer');
        else if (!mine.some((i) => inPeriod(ts * 1000, i.valid_from, i.valid_to))) set('issuer', 'fail', 'issuer_out_of_period');
        else set('issuer', 'pass');
      }

      const fin = await rpc.call<{ number: string } | null>('eth_getBlockByNumber', ['finalized', false]);
      if (!fin) throw new RpcUnavailableError(['finalized block not served']);
      facts.finalizedBlock = hexNum(fin.number);
      set('finality', bn <= facts.finalizedBlock ? 'pass' : 'pending');
    }

    // Estado ACTUAL en el contrato: revocación y coherencia con el evento.
    // Se pregunta a TODOS los nodos: uno atrasado que aún lo ve ACTIVO no puede ocultar una
    // revocación que otro ya ve (revisor de seguridad). Basta un "revocado" para fallar.
    const answers = await rpc.callAll<string>('eth_call', [{ to: expected.contract, data: encodeVerifyCall(claim.uci) }, 'latest']);
    const views = answers.flatMap((raw) => {
      try {
        return [decodeVerifyResult(raw)];
      } catch {
        return [];
      }
    });
    if (!views.length) throw new RpcUnavailableError(['no decodable eth_call result']);
    const view = views.find((v) => v.exists && v.status !== STATUS_ACTIVE) ?? views.find((v) => v.exists) ?? views[0]!;
    const anchoredAt = facts.blockNumber ?? claim.blockNumber ?? null;
    if (!view.exists && anchoredAt != null && nodesBehind(await maxHead(rpc), anchoredAt)) throw new RpcUnavailableError(['nodes behind the anchoring block']);
    if (!view.exists) set('revocation', 'fail', 'not_registered');
    else if (view.status !== STATUS_ACTIVE) set('revocation', 'fail', 'revoked');
    else if (view.fileHash !== lower(claim.fileHash) || view.metadataHash !== lower(claim.metadataHash)) set('revocation', 'fail', 'state_mismatch');
    else set('revocation', 'pass');
  } catch (e) {
    // Red caída o respuesta incomprensible del nodo: "no disponible", nunca "inválido".
    void e;
    for (const id of IDS) if (!out.has(id)) set(id, 'unavailable');
    if (out.get('network')?.status === 'pass') out.set('network', { id: 'network', status: 'unavailable' });
  }
  for (const id of IDS) if (!out.has(id)) set(id, 'skipped');
  return { checks: IDS.map((id) => out.get(id)!), facts };
}
