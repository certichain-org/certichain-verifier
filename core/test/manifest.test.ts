import { describe, expect, it } from 'vitest';
import { ManifestError, onchainMetadataHash, parseManifest } from '../src/manifest.ts';
import { jcsBytes, sampleManifest } from './helpers.ts';
import vectors from './fixtures/jcs-vectors-from-certichain.json' with { type: 'json' };

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ManifestError);
    return (e as ManifestError).code;
  }
  throw new Error('no lanzó');
};

describe('parseManifest', () => {
  it('acepta un manifiesto válido y devuelve el objeto', () => {
    const m = parseManifest(jcsBytes(sampleManifest()));
    expect(m.certificate_id).toBe('CC-0123456789ABCDEF');
    expect(m.integrity.hash).toBe('a'.repeat(64));
  });

  it('exige protocol=CertiChain-Evidence y protocol_version=1.0', () => {
    expect(codeOf(() => parseManifest(jcsBytes(sampleManifest({ protocol: 'Otro' }))))).toBe('unsupported_protocol');
    expect(codeOf(() => parseManifest(jcsBytes(sampleManifest({ protocol_version: '2.0' }))))).toBe('unsupported_version');
  });

  it('exige una huella de 64 hex en minúscula', () => {
    for (const hash of ['A'.repeat(64), 'a'.repeat(63), `0x${'a'.repeat(64)}`]) {
      expect(codeOf(() => parseManifest(jcsBytes(sampleManifest({ integrity: { algorithm: 'SHA-256', hash } }))))).toBe('invalid_field');
    }
  });

  it('exige los campos obligatorios y sus formatos', () => {
    const m = sampleManifest();
    delete m.blockchain;
    expect(codeOf(() => parseManifest(jcsBytes(m)))).toBe('invalid_field');
    expect(codeOf(() => parseManifest(jcsBytes(sampleManifest({ certificate_id: 'CERT-1' }))))).toBe('invalid_field');
    expect(codeOf(() => parseManifest(jcsBytes(sampleManifest({ declared_validity: { valid_until: '31/12/2027' } }))))).toBe('invalid_field');
  });

  it('rechaza bytes que no son JSON UTF-8 o no están en forma canónica (p. ej. claves duplicadas)', () => {
    expect(codeOf(() => parseManifest(new Uint8Array([0xff, 0xfe])))).toBe('malformed');
    const pretty = new TextEncoder().encode(JSON.stringify(sampleManifest(), null, 2));
    expect(codeOf(() => parseManifest(pretty))).toBe('not_canonical');
    const canon = new TextDecoder().decode(jcsBytes(sampleManifest()));
    const dup = canon.replace('{"blockchain"', '{"certificate_id":"CC-FFFFFFFFFFFFFFFF","blockchain"');
    expect(dup).not.toBe(canon);
    expect(codeOf(() => parseManifest(new TextEncoder().encode(dup)))).toBe('not_canonical');
  });
});

describe('onchainMetadataHash', () => {
  it('recalcula el metadataHash anclado igual que CertiChain (con y sin vigencia declarada)', () => {
    for (const v of vectors) expect(onchainMetadataHash(v.manifest as any)).toBe(v.metadataHash);
  });
});
