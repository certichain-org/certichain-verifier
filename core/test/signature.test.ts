import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { keyIdFromPem, publicKeyFromPem, selectKey } from '../src/keys.ts';
import { verifyManifestSignature } from '../src/signature.ts';
import { DEFAULT_IDENTITY } from '../src/identity.ts';
import { jcsBytes, makeKey, sampleManifest } from './helpers.ts';

const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');

const ANCHOR = Date.parse('2026-05-31T00:00:00.000Z');

function signed(key = makeKey(), signedAt = '2026-06-01T00:00:00.000Z') {
  const bytes = jcsBytes(sampleManifest());
  const sig = { algorithm: 'Ed25519', key_id: key.keyId, signed_at: signedAt, signature: b64(key.sign(bytes)) };
  return { bytes, sig, key };
}

describe('claves', () => {
  it('keyIdFromPem reproduce el key_id de la clave KMS publicada', () => {
    const k = DEFAULT_IDENTITY.keys[0]!;
    expect(keyIdFromPem(k.public_key_pem)).toBe('ed25519:c6b3334ff402a4dd');
    expect(k.key_id).toBe('ed25519:c6b3334ff402a4dd');
  });

  it('publicKeyFromPem rechaza una clave que no es Ed25519', () => {
    const p256 = '-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE\n-----END PUBLIC KEY-----';
    expect(() => publicKeyFromPem(p256)).toThrow();
  });

  it('selectKey exige key_id y periodo valid_from ≤ signed_at < valid_to', () => {
    const a = makeKey('2026-01-01T00:00:00.000Z', '2026-06-01T00:00:00.000Z');
    expect(selectKey([a.record], a.keyId, '2026-03-01T00:00:00.000Z', Date.parse('2026-02-01T00:00:00.000Z'))).toMatchObject({ ok: true });
    expect(selectKey([a.record], a.keyId, '2026-06-01T00:00:00.000Z', Date.parse('2026-02-01T00:00:00.000Z'))).toMatchObject({ ok: false, reason: 'key_out_of_period' });
    expect(selectKey([a.record], a.keyId, '2025-12-31T23:59:59.000Z', Date.parse('2026-02-01T00:00:00.000Z'))).toMatchObject({ ok: false, reason: 'key_out_of_period' });
    expect(selectKey([a.record], a.keyId, 'ayer', Date.parse('2026-02-01T00:00:00.000Z'))).toMatchObject({ ok: false, reason: 'key_out_of_period' });
    expect(selectKey([a.record], 'ed25519:0000000000000000', '2026-03-01T00:00:00.000Z', ANCHOR)).toMatchObject({ ok: false, reason: 'unknown_key' });
  });

  it('selectKey rechaza un registro cuyo key_id no corresponde a su PEM', () => {
    const a = makeKey();
    const b = makeKey();
    const forged = { ...b.record, key_id: a.keyId };
    expect(selectKey([forged], a.keyId, '2026-03-01T00:00:00.000Z', ANCHOR)).toMatchObject({ ok: false, reason: 'key_id_mismatch' });
  });
});

describe('verifyManifestSignature', () => {
  it('pasa con la clave correcta', () => {
    const { bytes, sig, key } = signed();
    expect(verifyManifestSignature(bytes, sig, [key.record], ANCHOR).status).toBe('pass');
  });

  it('falla si se altera un byte del manifiesto', () => {
    const { bytes, sig, key } = signed();
    const t = bytes.slice();
    t[20] = t[20]! ^ 1;
    expect(verifyManifestSignature(t, sig, [key.record], ANCHOR)).toMatchObject({ status: 'fail', reason: 'bad_signature' });
  });

  it('falla si se altera un byte de la firma', () => {
    const { bytes, sig, key } = signed();
    const raw = Buffer.from(sig.signature, 'base64');
    raw[5] = raw[5]! ^ 1;
    expect(verifyManifestSignature(bytes, { ...sig, signature: raw.toString('base64') }, [key.record], ANCHOR).status).toBe('fail');
  });

  it('falla con una clave de otro periodo o desconocida', () => {
    const old = makeKey('2025-01-01T00:00:00.000Z', '2025-12-31T00:00:00.000Z');
    const s = signed(old);
    expect(verifyManifestSignature(s.bytes, s.sig, [old.record], ANCHOR)).toMatchObject({ status: 'fail', reason: 'key_out_of_period' });
    const other = makeKey();
    expect(verifyManifestSignature(s.bytes, s.sig, [other.record], ANCHOR)).toMatchObject({ status: 'fail', reason: 'unknown_key' });
  });

  it('signed_at no está firmado: una firma no puede ser anterior al anclaje que describe', () => {
    const retired = makeKey('2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z');
    // Quien tuviera la clave retirada no puede "fechar hacia atrás" evidencia anclada después del retiro.
    const s = signed(retired, '2026-02-01T00:00:00.000Z');
    const anchoredAfterRetirement = Date.parse('2026-05-01T00:00:00.000Z');
    expect(verifyManifestSignature(s.bytes, s.sig, [retired.record], anchoredAfterRetirement)).toMatchObject({
      status: 'fail',
      reason: 'signed_before_anchoring',
    });
    const anchoredInside = Date.parse('2026-01-15T00:00:00.000Z');
    expect(verifyManifestSignature(s.bytes, s.sig, [retired.record], anchoredInside).status).toBe('pass');
  });

  it('rotación de clave: anclado en el periodo de la clave vieja y firmado después con la nueva → válido', () => {
    const old = makeKey('2026-01-01T00:00:00.000Z', '2026-06-01T00:00:00.000Z');
    const next = makeKey('2026-06-01T00:00:00.000Z', null);
    const s = signed(next, '2026-07-01T00:00:00.000Z');
    expect(verifyManifestSignature(s.bytes, s.sig, [old.record, next.record], Date.parse('2026-02-01T00:00:00.000Z')).status).toBe('pass');
  });

  it('acepta bytes de otro "realm" (iframe, jsdom, vm): los copia antes de verificar', () => {
    const { bytes, sig, key } = signed();
    const foreign = runInNewContext('(b) => new Uint8Array(b)', {})(Array.from(bytes)) as Uint8Array;
    expect(foreign instanceof Uint8Array).toBe(false);
    expect(verifyManifestSignature(foreign, sig, [key.record], ANCHOR).status).toBe('pass');
  });

  it('una clave marcada COMPROMISED no vale en ningún momento', () => {
    const k = makeKey();
    const s = signed(k);
    expect(verifyManifestSignature(s.bytes, s.sig, [{ ...k.record, status: 'COMPROMISED' }], ANCHOR)).toMatchObject({ status: 'fail', reason: 'key_compromised' });
  });

  it('falla con un algoritmo distinto de Ed25519 o una firma mal formada', () => {
    const { bytes, sig, key } = signed();
    expect(verifyManifestSignature(bytes, { ...sig, algorithm: 'RSA' }, [key.record], ANCHOR).status).toBe('fail');
    expect(verifyManifestSignature(bytes, { ...sig, signature: '###' }, [key.record], ANCHOR).status).toBe('fail');
  });
});
