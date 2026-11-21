import { createHash, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { canonicalize } from '../src/jcs.ts';

export function makeKey(validFrom = '2026-01-01T00:00:00.000Z', validTo: string | null = null) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const der = createPublicKey(pem).export({ type: 'spki', format: 'der' });
  const keyId = `ed25519:${createHash('sha256').update(der).digest('hex').slice(0, 16)}`;
  return {
    keyId,
    record: { key_id: keyId, algorithm: 'Ed25519', public_key_pem: pem, valid_from: validFrom, valid_to: validTo, status: 'ACTIVE' },
    sign: (b: Uint8Array) => new Uint8Array(sign(null, b, privateKey)),
  };
}

export function sampleManifest(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    protocol: 'CertiChain-Evidence',
    protocol_version: '1.0',
    certificate_id: 'CC-0123456789ABCDEF',
    file: { name: 'a.pdf', extension: 'pdf', mime_type: 'application/pdf', detected_type: 'pdf', size_bytes: 10 },
    integrity: { algorithm: 'SHA-256', hash: 'a'.repeat(64) },
    blockchain: {
      network: 'polygon',
      chain_id: 137,
      contract_address: '0x7397DAa4150539E8a0Ee65EF6A04F149EDd34644',
      transaction_hash: `0x${'b'.repeat(64)}`,
      block_number: 100,
      block_timestamp: 1_790_000_000,
    },
    registration: { status: 'finalized', registered_at: '2026-09-21T12:53:20.000Z' },
    verification_url: 'https://certichain.org/verify/CC-0123456789ABCDEF',
    ...over,
  };
}

export const jcsBytes = (v: unknown) => new TextEncoder().encode(canonicalize(v));

export interface RpcFixture {
  chainId: string;
  receipt: unknown;
  block: unknown;
  finalizedNumber: string;
  verifyCall: { data: string; result: string };
}

/** fetch que responde como un nodo JSON-RPC a partir de una grabación (test-vectors/rpc/*.json). */
export function fixtureFetch(fx: RpcFixture): typeof fetch {
  return (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const result = (() => {
      switch (body.method) {
        case 'eth_chainId':
          return fx.chainId;
        case 'eth_blockNumber':
          return '0xffffffff';
        case 'eth_getTransactionReceipt':
          return fx.receipt;
        case 'eth_getBlockByNumber':
          return body.params[0] === 'finalized' ? { number: fx.finalizedNumber } : fx.block;
        case 'eth_call':
          return body.params[0].data === fx.verifyCall.data ? fx.verifyCall.result : `0x${'0'.repeat(64 * 7)}`;
        default:
          return null;
      }
    })();
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { status: 200 });
  }) as unknown as typeof fetch;
}

/** fetch de una red caída. */
export const downFetch = (): typeof fetch => (async () => {
  throw new TypeError('fetch failed');
}) as unknown as typeof fetch;
