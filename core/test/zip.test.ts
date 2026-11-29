import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { DEFAULT_ZIP_LIMITS, EVIDENCE_PATHS, OPTIONAL_EVIDENCE_PATHS, readEvidenceZip, ZipError } from '../src/zip.ts';

const ok = () => Object.fromEntries(EVIDENCE_PATHS.map((p) => [p, strToU8(`{"p":"${p}"}`)]));
const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ZipError);
    return (e as ZipError).code;
  }
  throw new Error('no lanzó');
};

/** Reescribe el tamaño descomprimido declarado (directorio central y cabecera local). */
function lieAboutSize(zip: Uint8Array, declared: number): Uint8Array {
  const z = zip.slice();
  const dv = new DataView(z.buffer);
  for (let i = 0; i < z.length - 4; i++) {
    const sig = dv.getUint32(i, true);
    if (sig === 0x04034b50) dv.setUint32(i + 22, declared, true);
    if (sig === 0x02014b50) dv.setUint32(i + 24, declared, true);
  }
  return z;
}

describe('readEvidenceZip (lectura segura)', () => {
  it('lee un paquete con las 7 rutas conocidas', () => {
    const files = readEvidenceZip(zipSync(ok()));
    expect(Object.keys(files).sort()).toEqual([...EVIDENCE_PATHS].sort());
    expect(new TextDecoder().decode(files['manifest.json'])).toBe('{"p":"manifest.json"}');
  });

  it('v1.1 del paquete: acepta además el verificador incluido (verifier/certichain-verifier.html), sin exigirlo', () => {
    expect(OPTIONAL_EVIDENCE_PATHS).toEqual(['verifier/certichain-verifier.html']);
    const html = strToU8('<!doctype html><title>v</title>'.repeat(100));
    const files = readEvidenceZip(zipSync({ ...ok(), 'verifier/certichain-verifier.html': html }));
    expect(Object.keys(files).sort()).toEqual([...EVIDENCE_PATHS, 'verifier/certichain-verifier.html'].sort());
    expect(files['verifier/certichain-verifier.html']).toEqual(html);
  });

  it.each(['verifier/otro.html', 'verifier/', 'Verifier/certichain-verifier.html', 'verifier/../manifest.json', 'verifier\certichain-verifier.html'])(
    'v1.1: sigue rechazando cualquier otra ruta, también dentro de verifier/ (%s)',
    (name) => {
      expect(codeOf(() => readEvidenceZip(zipSync({ ...ok(), [name]: strToU8('x') })))).toBe('unknown_path');
    },
  );

  it('acepta un paquete al que le falten rutas (las exige quien lo usa)', () => {
    const files = readEvidenceZip(zipSync({ 'manifest.json': strToU8('{}') }));
    expect(Object.keys(files)).toEqual(['manifest.json']);
  });

  it.each(['../x', '/abs', 'a\\b', 'keys/../manifest.json', 'otro.txt', 'MANIFEST.JSON', 'keys/', 'C:/x'])(
    'rechaza la ruta %s',
    (name) => {
      expect(codeOf(() => readEvidenceZip(zipSync({ ...ok(), [name]: strToU8('x') })))).toBe('unknown_path');
    },
  );

  it('rechaza nombres duplicados', () => {
    // fflate no escribe duplicados: se fabrica uno renombrando una entrada en los bytes.
    const z = zipSync({ 'manifest.json': strToU8('{}'), 'manifest.jsoX': strToU8('{}') }, { level: 0 });
    const s = Array.from(z, (c) => String.fromCharCode(c)).join('').replaceAll('manifest.jsoX', 'manifest.json');
    const dup = Uint8Array.from(s, (c) => c.charCodeAt(0));
    expect(codeOf(() => readEvidenceZip(dup))).toBe('duplicate_path');
  });

  it('rechaza más de 32 entradas', () => {
    const many: Record<string, Uint8Array> = {};
    for (let i = 0; i < 33; i++) many[`f${i}`] = strToU8('x');
    expect(codeOf(() => readEvidenceZip(zipSync(many)))).toBe('too_many_entries');
  });

  it('rechaza una bomba de expansión (zip chico → 300 MB)', () => {
    const bomb = zipSync({ 'manifest.json': new Uint8Array(300 * 1024 * 1024) }, { level: 9 });
    expect(bomb.length).toBeLessThan(400 * 1024);
    expect(codeOf(() => readEvidenceZip(bomb))).toMatch(/^(too_large|expansion_ratio)$/);
  });

  it('rechaza una relación de expansión mayor que 200:1 aunque el total sea chico', () => {
    const z = zipSync({ 'README.html': new Uint8Array(2 * 1024 * 1024) }, { level: 9 });
    expect(codeOf(() => readEvidenceZip(z))).toBe('expansion_ratio');
  });

  it('rechaza una entrada que descomprime a un tamaño distinto del declarado', () => {
    const z = zipSync({ 'manifest.json': strToU8(`{"a":"${'x'.repeat(500)}"}`) }, { level: 0 });
    expect(codeOf(() => readEvidenceZip(lieAboutSize(z, 10)))).toMatch(/^(size_mismatch|corrupt)$/);
  });

  it('revisión final I3: una entrada COMPRIMIDA que miente sobre su tamaño se rechaza rápido (no se trunca en silencio)', () => {
    const big = zipSync({ 'manifest.json': new Uint8Array(200 * 1024 * 1024) }, { level: 9 });
    const t0 = Date.now();
    expect(codeOf(() => readEvidenceZip(lieAboutSize(big, 1000)))).toBe('size_mismatch');
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it('revisión final I3: comprueba el CRC-32 de cada entrada', () => {
    const z = zipSync({ 'manifest.json': strToU8('{"a":"contenido original del manifiesto"}') }, { level: 0 });
    const s = Array.from(z, (c) => String.fromCharCode(c)).join('').replace('contenido original', 'contenido 0riginal');
    expect(codeOf(() => readEvidenceZip(Uint8Array.from(s, (c) => c.charCodeAt(0))))).toBe('crc_mismatch');
  });

  it('revisión final I3: rechaza un ZIP de entrada mayor que el límite antes de leerlo', () => {
    expect(codeOf(() => readEvidenceZip(zipSync(ok()), { ...DEFAULT_ZIP_LIMITS, maxZipBytes: 100 }))).toBe('too_large');
    expect(DEFAULT_ZIP_LIMITS.maxZipBytes).toBe(70 * 1024 * 1024);
  });

  it('rechaza bytes que no son un ZIP', () => {
    expect(codeOf(() => readEvidenceZip(strToU8('no soy un zip')))).toBe('corrupt');
  });
});
