import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { verify, type VerifyInput } from '../src/verify.ts';
import type { ExpectedIdentity } from '../src/identity.ts';
import { fixtureFetch, downFetch } from './helpers.ts';
import cases from '../../test-vectors/cases.json' with { type: 'json' };
import identity from '../../test-vectors/identity.json' with { type: 'json' };
import validRpc from '../../test-vectors/rpc/valid.json' with { type: 'json' };

const VEC = fileURLToPath(new URL('../../test-vectors/', import.meta.url));
const vec = (p: string) => new Uint8Array(readFileSync(VEC + p));
const expected = identity as ExpectedIdentity;
const NOW = () => new Date('2026-11-21T12:00:00.000Z');
const opts = (rpc: unknown) => ({ rpcUrls: ['https://rpc.test'], fetch: rpc ? fixtureFetch(rpc as any) : downFetch(), now: NOW, timeoutMs: 100 });

describe('vectores de prueba (test-vectors/cases.json)', () => {
  it('hay al menos un vector por cada estado del PRD §11.4', () => {
    const states = new Set(cases.map((c) => c.state));
    for (const s of ['VALID_MATCH', 'MISMATCH', 'INVALID_PROOF', 'UNVERIFIED', 'BLOCKCHAIN_UNAVAILABLE', 'MATCH_CHAIN_NOT_REFRESHED']) expect(states).toContain(s);
  });

  for (const c of cases as any[]) {
    it(`${c.name} → ${c.state}`, async () => {
      const input: VerifyInput = { expected };
      if (c.zip) input.zip = vec(c.zip);
      if (c.file) input.file = new Blob([vec(c.file)]);
      if (c.files) input.files = c.files.map((p: string) => ({ name: p, data: new Blob([vec(p)]) }));
      if (c.list) input.fileList = vec(c.list);
      if (c.proof_file) input.proofsFile = vec(c.proof_file);
      if (c.presented) input.presented = c.presented;
      const rpc = c.rpc ? JSON.parse(readFileSync(VEC + c.rpc, 'utf8')) : null;
      const res = await verify(input, { ...opts(rpc), now: () => new Date(c.now ?? '2026-11-21T12:00:00.000Z') });
      expect(res.state, JSON.stringify(res.checks)).toBe(c.state);
      // §6.2: el sello del email, si el caso lo declara (dimensión aparte: el estado ya se comprobó arriba).
      if (c.email_seal) expect(res.emailSeal).toMatchObject(c.email_seal);
      // §6.3: el resultado de cada archivo de un grupo.
      if (c.files_in_set) {
        expect(res.fileSet).toMatchObject({ supported: true, count: 5, list: c.file_list });
        expect(res.fileSet!.files.map((f) => f.status)).toEqual(c.files_in_set);
      } else expect(res.fileSet).toBeUndefined();
      if (c.expired !== undefined) {
        expect(res.validity).toMatchObject({ validUntil: '2027-06-30', expired: c.expired });
      }
    });
  }
});

describe('verify — reglas', () => {
  it('no confía en el ZIP: con la identidad por defecto (CertiChain en Polygon) el vector de prueba NO valida', async () => {
    const res = await verify({ zip: vec('packages/valid.zip'), file: vec('files/original.txt') }, opts(validRpc));
    expect(res.state).toBe('INVALID_PROOF');
    expect(res.checks.find((c) => c.id === 'manifest_signature')).toMatchObject({ status: 'fail', reason: 'unknown_key' });
  });

  it('revisión final I1: un paquete de OTRO certificado nunca valida en la página de este código', async () => {
    const res = await verify({ uci: 'CC-00000000000000FF', zip: vec('packages/valid.zip'), file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(res.state).toBe('INVALID_PROOF');
    expect(res.checks.find((c) => c.id === 'manifest')).toMatchObject({ status: 'fail', reason: 'certificate_mismatch' });
    const same = await verify({ uci: 'CC-0000000000000001', zip: vec('packages/valid.zip'), file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(same.state).toBe('VALID_MATCH');
  });

  it('M5: también con el manifiesto servido por la API o con datos públicos de otro certificado', async () => {
    const files = unzipSync(vec('packages/valid.zip'));
    const manifest = { canonicalJson: new TextDecoder().decode(files['manifest.json']), signature: JSON.parse(new TextDecoder().decode(files['signatures/manifest.sig'])) };
    const res = await verify({ uci: 'CC-00000000000000FF', manifest, file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(res.state).toBe('INVALID_PROOF');
    const c = (cases as any[]).find((x) => x.name === 'no package, public data only');
    const pres = await verify({ uci: 'CC-00000000000000FF', presented: c.presented, file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(pres.state).toBe('INVALID_PROOF');
  });

  it('v1.1: un paquete que incluye el verificador da el mismo resultado (el HTML no interviene en la decisión)', async () => {
    const files = unzipSync(vec('packages/valid.zip'));
    const withVerifier = zipSync({ ...files, 'verifier/certichain-verifier.html': strToU8('<!doctype html><title>v</title>') });
    const res = await verify({ zip: withVerifier, file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(res.state).toBe('VALID_MATCH');
  });

  it('acepta la huella ya calculada en lugar del archivo', async () => {
    const sha256 = 'a'.repeat(64);
    const res = await verify({ zip: vec('packages/valid.zip'), file: { sha256 }, expected }, opts(validRpc));
    expect(res.state).toBe('MISMATCH');
  });

  it('acepta el manifiesto firmado desde la API pública (sin ZIP)', async () => {
    const files = unzipSync(vec('packages/valid.zip'));
    const manifest = { canonicalJson: new TextDecoder().decode(files['manifest.json']), signature: JSON.parse(new TextDecoder().decode(files['signatures/manifest.sig'])) };
    const res = await verify({ manifest, file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(res.state).toBe('VALID_MATCH');
    expect(res.checks.find((c) => c.id === 'manifest_signature')?.status).toBe('pass');
  });

  it('sin manifiesto (datos ocultos): la firma queda "skipped" y el resultado se apoya en la cadena', async () => {
    const c = (cases as any[]).find((x) => x.name === 'no package, public data only');
    const res = await verify({ presented: c.presented, file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(res.state).toBe('VALID_MATCH');
    expect(res.checks.find((x) => x.id === 'manifest_signature')?.status).toBe('skipped');
  });

  it('bloque aún no finalizado → VALID_MATCH con finality=pending', async () => {
    const rpc = { ...validRpc, finalizedNumber: '0x63' };
    const res = await verify({ zip: vec('packages/valid.zip'), file: vec('files/original.txt'), expected }, opts(rpc));
    expect(res.state).toBe('VALID_MATCH');
    expect(res.checks.find((c) => c.id === 'finality')?.status).toBe('pending');
  });

  it('solo un archivo, sin certificado → UNVERIFIED', async () => {
    const res = await verify({ file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(res.state).toBe('UNVERIFIED');
  });

  it('un manifiesto manipulado nunca da VALID aunque la cadena responda bien (AC-12)', async () => {
    const res = await verify({ zip: vec('packages/tampered-manifest.zip'), file: vec('files/original.txt'), expected }, opts(validRpc));
    expect(res.state).toBe('INVALID_PROOF');
    expect(res.checks.find((c) => c.id === 'manifest_signature')).toMatchObject({ status: 'fail', reason: 'bad_signature' });
  });

  it('la vigencia nunca cambia el estado y se compara con "ahora"', async () => {
    const res = await verify(
      { zip: vec('packages/valid-with-validity.zip'), file: vec('files/original.txt'), expected },
      { ...opts(JSON.parse(readFileSync(`${VEC}rpc/valid-with-validity.json`, 'utf8'))), now: () => new Date('2030-01-01T00:00:00.000Z') },
    );
    expect(res.state).toBe('VALID_MATCH');
    expect(res.validity).toEqual({ validUntil: '2027-06-30', expired: true, comparedWith: '2030-01-01T00:00:00.000Z' });
  });
});

describe('informe JSON (PRD §11.3 último paso, §11.5)', () => {
  it('lista todas las comprobaciones del modo auditor', async () => {
    const res = await verify({ zip: vec('packages/valid.zip'), file: vec('files/original.txt'), expected }, opts(validRpc));
    const r = res.report as any;
    expect(r.protocol).toBe('CertiChain-Evidence');
    expect(r.protocol_version).toBe('1.0');
    expect(r.state).toBe('VALID_MATCH');
    expect(r.checks.map((c: any) => c.id)).toEqual([
      'package', 'file_hash', 'manifest', 'manifest_signature', 'chain_id', 'contract', 'network', 'receipt', 'event',
      'onchain_file_hash', 'metadata_hash', 'issuer', 'finality', 'revocation',
    ]);
    expect(r.facts).toMatchObject({
      certificate_id: 'CC-0000000000000001',
      file_sha256_computed: expect.stringMatching(/^[0-9a-f]{64}$/),
      file_sha256_registered: expect.stringMatching(/^[0-9a-f]{64}$/),
      signing_key_id: identity.keys[0]!.key_id,
      key_history: [identity.keys[0]!.key_id],
      chain_id: 31337,
      contract_address: identity.contract,
      transaction_hash: validRpc.txHash,
      block_number: 100,
      block_timestamp: '2026-11-21T10:00:00.000Z',
      finalized_block: 164,
      event_signature: 'ExternalCertificateRegistered(bytes32,string,address,bytes32,bytes32,string,uint48)',
      issuer: expect.stringMatching(/^0x[0-9a-f]{40}$/),
    });
    expect(r.rpc_endpoints).toEqual(['rpc.test']);
    expect(r.verified_at).toBe('2026-11-21T12:00:00.000Z');
    expect(r.verifier).toMatchObject({ name: 'certichain-verifier' });
  });
});
