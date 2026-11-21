import { describe, expect, it } from 'vitest';
import { createRpcClient } from '../src/rpc.ts';
import { checkOnchain, type OnchainClaim } from '../src/chain.ts';
import { decodeRegisteredEvent, decodeVerifyResult, encodeVerifyCall, TOPIC0, uciHash } from '../src/event.ts';
import { DEFAULT_IDENTITY, DEFAULT_POLYGON_RPCS, type ExpectedIdentity } from '../src/identity.ts';
import type { Check } from '../src/types.ts';
import rec from './fixtures/mainnet-CC-73468BB51EB940EB.json' with { type: 'json' };

const FILE = '2c090406af3f9a07d5232ccf3150822502871b3b5c5f473b79e305f9ecce9fdc';
const META = 'a6006a72174709d1bd2fe16a86fe6b16b5e5b1abf65323a0bd7a28157b4cea2d';
const claim: OnchainClaim = { uci: rec.uci, fileHash: FILE, metadataHash: META, txHash: rec.txHash, blockNumber: 97682714 };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

type Rec = typeof rec;
/** fetch simulado que responde como un nodo JSON-RPC a partir de la grabación (modificable). */
function fakeFetch(r: Rec | null, opts: { chainId?: string; finalized?: string; verifyResult?: string; receipt?: unknown } = {}) {
  const calls: string[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push(`${url} ${body.method}`);
    if (!r) throw new TypeError('fetch failed');
    const result = (() => {
      switch (body.method) {
        case 'eth_chainId':
          return opts.chainId ?? r.chainId;
        case 'eth_blockNumber':
          return '0x5d28600';
        case 'eth_getTransactionReceipt':
          return 'receipt' in opts ? opts.receipt : r.receipt;
        case 'eth_getBlockByNumber':
          return body.params[0] === 'finalized' ? { number: opts.finalized ?? r.finalizedNumber } : r.block;
        case 'eth_call':
          expect(body.params[0].data).toBe(r.verifyCall.data);
          return opts.verifyResult ?? r.verifyCall.result;
        default:
          throw new Error(`método inesperado ${body.method}`);
      }
    })();
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { status: 200 });
  }) as unknown as typeof fetch;
  return Object.assign(f, { calls });
}

async function run(r: Rec | null, opts: Parameters<typeof fakeFetch>[1] = {}, c: OnchainClaim = claim, expected: ExpectedIdentity = DEFAULT_IDENTITY) {
  const rpc = createRpcClient({ urls: ['https://rpc.test'], fetch: fakeFetch(r, opts), timeoutMs: 200 });
  return checkOnchain(rpc, expected, c);
}
const byId = (checks: Check[], id: string) => checks.find((c) => c.id === id);
const failures = (checks: Check[]) => checks.filter((c) => c.status === 'fail').map((c) => `${c.id}:${c.reason}`);

describe('event.ts (ABI a mano, sin ethers)', () => {
  it('decodifica el evento real de mainnet', () => {
    const log = rec.receipt.logs.find((l) => l.topics[0] === TOPIC0)!;
    expect(decodeRegisteredEvent(log)).toEqual({
      uciHash: uciHash(rec.uci),
      uci: rec.uci,
      issuer: '0xe46b3ecb0ea056641258428ce2a5b0b395056027',
      fileHash: FILE,
      metadataHash: META,
      issuerType: 'CERTICHAIN_B2C',
      timestamp: Number(rec.block.timestamp),
    });
  });

  it('codifica la llamada verifyExternalCertificate(string) igual que el nodo la espera', () => {
    expect(encodeVerifyCall(rec.uci)).toBe(rec.verifyCall.data);
    expect(decodeVerifyResult(rec.verifyCall.result)).toMatchObject({ exists: true, status: 0, fileHash: FILE, metadataHash: META, issuer: '0xe46b3ecb0ea056641258428ce2a5b0b395056027' });
  });

  it('rechaza datos de evento truncados o con desplazamientos fuera de rango', () => {
    const log = rec.receipt.logs.find((l) => l.topics[0] === TOPIC0)!;
    expect(() => decodeRegisteredEvent({ ...log, data: log.data.slice(0, 200) })).toThrow();
    expect(() => decodeRegisteredEvent({ ...log, data: `0x${'f'.repeat(64)}${log.data.slice(66)}` })).toThrow();
  });
});

describe('createRpcClient (respaldo entre nodos)', () => {
  it('el primero da timeout y el segundo responde', async () => {
    const good = fakeFetch(rec);
    const f = (async (url: string, init: RequestInit) => {
      if (url === 'https://slow.test') {
        return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
      }
      return good(url, init);
    }) as unknown as typeof fetch;
    const rpc = createRpcClient({ urls: ['https://slow.test', 'https://rpc.test'], fetch: f, timeoutMs: 50 });
    expect(await rpc.call('eth_chainId', [])).toBe('0x89');
  });

  it('pasa al siguiente ante HTTP 500, un error JSON-RPC o una respuesta sin result', async () => {
    const good = fakeFetch(rec);
    let n = 0;
    const f = (async (url: string, init: RequestInit) => {
      n += 1;
      if (url === 'https://a.test') return new Response('boom', { status: 500 });
      if (url === 'https://b.test') return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'x' } }));
      if (url === 'https://c.test') return new Response('{"jsonrpc":"2.0","id":1}');
      return good(url, init);
    }) as unknown as typeof fetch;
    const rpc = createRpcClient({ urls: ['https://a.test', 'https://b.test', 'https://c.test', 'https://rpc.test'], fetch: f });
    expect(await rpc.call('eth_chainId', [])).toBe('0x89');
    expect(n).toBe(4);
  });

  it('los RPC por defecto son los tres públicos, en orden', () => {
    expect(DEFAULT_POLYGON_RPCS).toEqual(['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org', 'https://1rpc.io/matic']);
  });
});

describe('checkOnchain', () => {
  it('la transacción real de mainnet pasa todas las comprobaciones', async () => {
    const { checks, facts } = await run(rec);
    expect(failures(checks)).toEqual([]);
    for (const id of ['network', 'chain_id', 'contract', 'receipt', 'event', 'onchain_file_hash', 'metadata_hash', 'issuer', 'finality', 'revocation']) {
      expect(byId(checks, id)?.status, id).toBe('pass');
    }
    expect(facts).toMatchObject({ chainId: 137, blockNumber: 97682714, blockTimestamp: Number(rec.block.timestamp), issuer: '0xe46b3ecb0ea056641258428ce2a5b0b395056027' });
  });

  it('todos los RPC caídos → unavailable, nunca fail', async () => {
    const { checks } = await run(null);
    expect(failures(checks)).toEqual([]);
    expect(byId(checks, 'network')?.status).toBe('unavailable');
    expect(byId(checks, 'receipt')?.status).toBe('unavailable');
    expect(byId(checks, 'finality')?.status).toBe('unavailable');
  });

  it('recibo con status 0x0 → receipt fail', async () => {
    const r = clone(rec);
    r.receipt.status = '0x0';
    expect(failures((await run(r)).checks)).toContain('receipt:tx_failed');
  });

  it('transacción inexistente → receipt fail', async () => {
    expect(failures((await run(rec, { receipt: null })).checks)).toContain('receipt:tx_not_found');
  });

  it('el bloque de la transacción no coincide con el declarado → receipt fail', async () => {
    expect(failures((await run(rec, {}, { ...claim, blockNumber: 1 })).checks)).toContain('receipt:block_mismatch');
  });

  it('log emitido por otro contrato → event fail', async () => {
    const r = clone(rec);
    for (const l of r.receipt.logs) if (l.topics[0] === TOPIC0) l.address = '0x0000000000000000000000000000000000000bad';
    expect(failures((await run(r)).checks)).toContain('event:event_not_found');
  });

  it('topic0 distinto → event fail', async () => {
    const r = clone(rec);
    for (const l of r.receipt.logs) if (l.topics[0] === TOPIC0) l.topics[0] = `0x${'1'.repeat(64)}`;
    expect(failures((await run(r)).checks)).toContain('event:event_not_found');
  });

  it('UCI distinta → event fail', async () => {
    expect(failures((await run(rec, {}, { ...claim, uci: 'CC-0000000000000000' })).checks)).toContain('event:event_not_found');
  });

  it('emisor no autorizado → issuer fail', async () => {
    const r = clone(rec);
    for (const l of r.receipt.logs) if (l.topics[0] === TOPIC0) l.topics[2] = `0x${'0'.repeat(24)}${'ab'.repeat(20)}`;
    expect(failures((await run(r)).checks)).toContain('issuer:unauthorized_issuer');
  });

  it('emisor fuera de su periodo → issuer fail', async () => {
    const expected = clone(DEFAULT_IDENTITY) as ExpectedIdentity;
    expected.issuers[0]!.valid_to = '2026-11-01T00:00:00.000Z';
    expect(failures((await run(rec, {}, claim, expected)).checks)).toContain('issuer:issuer_out_of_period');
  });

  it('fileHash distinto → onchain_file_hash fail', async () => {
    expect(failures((await run(rec, {}, { ...claim, fileHash: 'f'.repeat(64) })).checks)).toContain('onchain_file_hash:hash_mismatch');
  });

  it('metadataHash distinto → metadata_hash fail', async () => {
    expect(failures((await run(rec, {}, { ...claim, metadataHash: 'e'.repeat(64) })).checks)).toContain('metadata_hash:hash_mismatch');
  });

  it('chainId del nodo distinto → chain_id fail', async () => {
    expect(failures((await run(rec, { chainId: '0x1' })).checks)).toContain('chain_id:wrong_chain');
  });

  it('identidad esperada en otra red → chain_id fail', async () => {
    const expected = { ...clone(DEFAULT_IDENTITY), chainId: 8453 } as ExpectedIdentity;
    expect(failures((await run(rec, {}, claim, expected)).checks)).toContain('chain_id:wrong_chain');
  });

  it('revocado on-chain → revocation fail', async () => {
    const res = rec.verifyCall.result;
    const revoked = `${res.slice(0, 2 + 64)}${'1'.padStart(64, '0')}${res.slice(2 + 128)}`;
    expect(failures((await run(rec, { verifyResult: revoked })).checks)).toContain('revocation:revoked');
  });

  it('no registrado en el contrato → revocation fail', async () => {
    expect(failures((await run(rec, { verifyResult: `0x${'0'.repeat(64 * 7)}` })).checks)).toContain('revocation:not_registered');
  });

  it('bloque aún no finalizado → finality pending (no fail)', async () => {
    const { checks } = await run(rec, { finalized: '0x5d28519' });
    expect(byId(checks, 'finality')?.status).toBe('pending');
    expect(failures(checks)).toEqual([]);
  });
});

/** Varios nodos: cada uno con su propia "vista" de la cadena (para simular un nodo atrasado o roto). */
function multiFetch(views: Record<string, Parameters<typeof fakeFetch>[1] & { head?: string; base?: Rec }>) {
  return (async (url: string, init: RequestInit) => {
    const v = views[url]!;
    const body = JSON.parse(String(init.body));
    if (body.method === 'eth_blockNumber') return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: v.head ?? '0x5d28600' }));
    return fakeFetch(v.base ?? rec, v)(url, init);
  }) as unknown as typeof fetch;
}
const multi = (views: Parameters<typeof multiFetch>[0], c: OnchainClaim = claim) =>
  checkOnchain(createRpcClient({ urls: Object.keys(views), fetch: multiFetch(views), timeoutMs: 200 }), DEFAULT_IDENTITY, c);
const LAGGING_VIEW = `0x${'0'.repeat(64 * 7)}`;

describe('revisión final I2/M2: un nodo atrasado o roto nunca produce "inválido" (AC-13)', () => {
  it('el primer nodo aún no tiene el recibo y el segundo sí → pasa', async () => {
    const { checks } = await multi({ 'https://lag.test': { receipt: null, verifyResult: LAGGING_VIEW, head: '0x5d28500' }, 'https://ok.test': {} });
    expect(failures(checks)).toEqual([]);
    expect(byId(checks, 'receipt')?.status).toBe('pass');
    expect(byId(checks, 'revocation')?.status).toBe('pass');
  });

  it('ningún nodo tiene el recibo y todos están por debajo del bloque declarado → unavailable, no fail', async () => {
    const { checks } = await multi({ 'https://lag1.test': { receipt: null, head: '0x5d28500' }, 'https://lag2.test': { receipt: null, head: '0x5d28510' } });
    expect(failures(checks)).toEqual([]);
    expect(byId(checks, 'receipt')?.status).toBe('unavailable');
  });

  it('un bloque declarado absurdamente adelantado NO convierte el fail en unavailable (revisor de seguridad)', async () => {
    const far = { ...claim, blockNumber: 97682714 + 10_000_000 };
    const { checks } = await multi({ 'https://a.test': { receipt: null }, 'https://b.test': { receipt: null } }, far);
    expect(failures(checks)).toContain('receipt:tx_not_found');
  });

  it('ningún nodo tiene el recibo aunque ya pasaron el bloque declarado → fail tx_not_found', async () => {
    const { checks } = await multi({ 'https://a.test': { receipt: null }, 'https://b.test': { receipt: null } });
    expect(failures(checks)).toContain('receipt:tx_not_found');
  });

  it('eth_call "no existe" en un nodo atrasado y "existe" en otro → pasa', async () => {
    const { checks } = await multi({ 'https://lag.test': { verifyResult: LAGGING_VIEW }, 'https://ok.test': {} });
    expect(byId(checks, 'revocation')?.status).toBe('pass');
  });

  it('eth_call "no existe" en todos, pero ninguno llegó aún al bloque del recibo → unavailable', async () => {
    const { checks } = await multi({ 'https://a.test': { verifyResult: LAGGING_VIEW, head: '0x5d28510' } });
    expect(failures(checks)).toEqual([]);
    expect(byId(checks, 'revocation')?.status).toBe('unavailable');
  });

  it('revocación: un nodo atrasado que aún lo ve ACTIVO no oculta la revocación que ve otro nodo', async () => {
    const res = rec.verifyCall.result;
    const revoked = `${res.slice(0, 66)}${'1'.padStart(64, '0')}${res.slice(130)}`;
    const { checks } = await multi({ 'https://stale.test': {}, 'https://fresh.test': { verifyResult: revoked } });
    expect(failures(checks)).toContain('revocation:revoked');
  });

  it('M2: un nodo que devuelve un recibo de OTRA transacción o un log indescifrable → unavailable, no fail', async () => {
    const r1 = clone(rec);
    r1.receipt.transactionHash = `0x${'9'.repeat(64)}`;
    expect(failures((await run(r1)).checks)).toEqual([]);
    const r2 = clone(rec);
    for (const l of r2.receipt.logs) if (l.topics[0] === TOPIC0) l.data = `0x${'f'.repeat(64 * 5)}`;
    const { checks } = await run(r2);
    expect(failures(checks)).toEqual([]);
    expect(byId(checks, 'event')?.status).toBe('unavailable');
  });
});

describe.runIf(process.env.VERIFIER_LIVE_RPC === '1')('en vivo contra Polygon mainnet (opcional)', () => {
  it('CC-73468BB51EB940EB pasa contra los RPC públicos', async () => {
    const rpc = createRpcClient({ urls: [...DEFAULT_POLYGON_RPCS] });
    const { checks } = await checkOnchain(rpc, DEFAULT_IDENTITY, claim);
    expect(failures(checks)).toEqual([]);
    expect(byId(checks, 'finality')?.status).toBe('pass');
  });
});
