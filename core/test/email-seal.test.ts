/**
 * email-seal.test.ts — Sello del email del titular (CertiChain-Evidence v1.0, §6.2; protocolo docs/PROTOCOL.md).
 *
 * El vector de la fórmula (test-vectors/email-seal.json) es el mismo que fija CertiChain en su servidor.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkEmailSeal, emailCommitment, EMAIL_SEAL_SCHEME } from '../src/email-seal.ts';
import { verify } from '../src/verify.ts';
import type { ExpectedIdentity } from '../src/identity.ts';
import { fixtureFetch } from './helpers.ts';
import vector from '../../test-vectors/email-seal.json' with { type: 'json' };
import identity from '../../test-vectors/identity.json' with { type: 'json' };

const VEC = fileURLToPath(new URL('../../test-vectors/', import.meta.url));
const vec = (p: string) => new Uint8Array(readFileSync(VEC + p));
const rpc = () => JSON.parse(readFileSync(`${VEC}rpc/valid-email-sealed.json`, 'utf8'));
const run = (zip: string) =>
  verify(
    { zip: vec(zip), file: new Blob([vec('files/original.txt')]), expected: identity as ExpectedIdentity },
    { rpcUrls: ['https://rpc.test'], fetch: fixtureFetch(rpc()), now: () => new Date('2026-11-21T12:00:00.000Z'), timeoutMs: 100 },
  );

describe('fórmula del sello', () => {
  it('reproduce el vector publicado (test-vectors/email-seal.json)', () => {
    expect(vector.scheme).toBe(EMAIL_SEAL_SCHEME);
    expect(emailCommitment({ certificateId: vector.certificate_id, salt: vector.salt, email: vector.email })).toBe(vector.commitment);
    expect(vector.commitment).toBe('ad40b685c797cf36c67149cdfb85d4e4b2318127f31510015c5e9b0994555472');
  });

  it('rechaza sal, email o certificado mal formados', () => {
    expect(() => emailCommitment({ certificateId: vector.certificate_id, salt: 'zz', email: vector.email })).toThrow();
    expect(() => emailCommitment({ certificateId: vector.certificate_id, salt: vector.salt.toUpperCase(), email: vector.email })).toThrow();
    expect(() => emailCommitment({ certificateId: vector.certificate_id, salt: vector.salt, email: '' })).toThrow();
    expect(() => emailCommitment({ certificateId: 'CC-1\u0000', salt: vector.salt, email: vector.email })).toThrow();
  });
});

describe('checkEmailSeal (sin red)', () => {
  const manifest = { certificate_id: vector.certificate_id, account_email: { commitment: vector.commitment, scheme: EMAIL_SEAL_SCHEME, email_verified_at: '2026-12-14T15:04:05.000Z' } } as any;
  const opening = { scheme: EMAIL_SEAL_SCHEME, email: vector.email, salt: vector.salt };

  it('sin bloque account_email → undefined (registro sin sello)', () => {
    expect(checkEmailSeal({ certificate_id: vector.certificate_id } as any, opening, true)).toBeUndefined();
  });
  it('firma del manifiesto sin verificar → unverified (el sello no es creíble sin la firma)', () => {
    expect(checkEmailSeal(manifest, opening, false)).toEqual({ status: 'unverified', emailVerifiedAt: '2026-12-14T15:04:05.000Z' });
  });
  it('match / not_included / mismatch', () => {
    expect(checkEmailSeal(manifest, opening, true)).toEqual({ status: 'match', email: vector.email, emailVerifiedAt: '2026-12-14T15:04:05.000Z' });
    expect(checkEmailSeal(manifest, null, true)).toEqual({ status: 'not_included', emailVerifiedAt: '2026-12-14T15:04:05.000Z' });
    const bad = checkEmailSeal(manifest, { ...opening, email: 'ana@example.org' }, true);
    expect(bad).toEqual({ status: 'mismatch', emailVerifiedAt: '2026-12-14T15:04:05.000Z' });
    expect(JSON.stringify(bad)).not.toContain('ana@example.org'); // un email que no coincide nunca se muestra
  });
  it('apertura con forma rara (no objeto, sal corta, otro esquema) → mismatch, nunca lanza', () => {
    for (const o of ['x', 42, { scheme: EMAIL_SEAL_SCHEME, email: vector.email, salt: 'ab' }, { ...opening, scheme: 'other' }]) {
      expect(checkEmailSeal(manifest, o as any, true)?.status).toBe('mismatch');
    }
  });
  it('bloque account_email mal formado → unverified', () => {
    expect(checkEmailSeal({ ...manifest, account_email: { commitment: 'xyz', scheme: EMAIL_SEAL_SCHEME } } as any, opening, true)?.status).toBe('unverified');
  });
});

describe('verify() con paquetes sellados (vectores)', () => {
  it('con la apertura: VALID_MATCH + email comprobado; el informe lo incluye', async () => {
    const r = await run('packages/valid-email-sealed.zip');
    expect(r.state).toBe('VALID_MATCH');
    expect(r.emailSeal).toMatchObject({ status: 'match', email: 'author@example.com' });
    expect((r.report as any).email_seal).toMatchObject({ status: 'match', email: 'author@example.com' });
  });
  it('descargado sin el email: VALID_MATCH + not_included; el informe no tiene email', async () => {
    const r = await run('packages/email-sealed-no-opening.zip');
    expect(r.state).toBe('VALID_MATCH');
    expect(r.emailSeal?.status).toBe('not_included');
    expect(JSON.stringify(r.report)).not.toContain('@example.com');
  });
  it('apertura alterada: la prueba del archivo sigue VALID_MATCH; el email no coincide y no se muestra', async () => {
    const r = await run('packages/email-opening-tampered.zip');
    expect(r.state).toBe('VALID_MATCH');
    expect(r.emailSeal?.status).toBe('mismatch');
    expect(JSON.stringify(r)).not.toContain('attacker@example.com');
  });
  it('un paquete sin sello no informa nada del email', async () => {
    const r = await verify(
      { zip: vec('packages/valid.zip'), file: new Blob([vec('files/original.txt')]), expected: identity as ExpectedIdentity },
      { rpcUrls: ['https://rpc.test'], fetch: fixtureFetch(JSON.parse(readFileSync(`${VEC}rpc/valid.json`, 'utf8'))), now: () => new Date('2026-11-21T12:00:00.000Z'), timeoutMs: 100 },
    );
    expect(r.emailSeal).toBeUndefined();
    expect((r.report as any).email_seal).toBeNull();
  });
});
