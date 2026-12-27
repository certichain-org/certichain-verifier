/** file-set.test.ts — Grupos de archivos (docs/PROTOCOL.md §6.3). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { checkFilesInSet, FILE_LIST_MAX_BYTES, fileSetCard, fileSetHash, hashOfFileSet, listFromPackage, parseFileList, parseProofsFile, verifyFileInSet } from '../src/file-set.ts';
import type { ExpectedIdentity } from '../src/identity.ts';
import { ManifestError, parseManifest } from '../src/manifest.ts';
import { sha256Hex } from '../src/sha256.ts';
import { verify } from '../src/verify.ts';
import { downFetch, fixtureFetch, jcsBytes, sampleManifest } from './helpers.ts';
import vector from '../../test-vectors/file-set.json' with { type: 'json' };
import identity from '../../test-vectors/identity.json' with { type: 'json' };
import groupRpc from '../../test-vectors/rpc/group.json' with { type: 'json' };

const VEC = fileURLToPath(new URL('../../test-vectors/', import.meta.url));
const vec = (p: string) => new Uint8Array(readFileSync(VEC + p));
const expected = identity as ExpectedIdentity;
const opts = (up = true) => ({ rpcUrls: ['https://rpc.test'], fetch: up ? fixtureFetch(groupRpc as any) : downFetch(), now: () => new Date('2026-11-21T12:00:00.000Z'), timeoutMs: 100 });
const file = (n: number) => ({ name: `${n}.txt`, data: vec(`files/group/${n}.txt`) });
const text = () => new TextDecoder().decode(vec('lists/group.txt'));
const parsed = parseFileList(vec('lists/group.txt'))!;

describe('fórmula', () => {
  it('vector fijo: ficha, huella y las 7 pruebas', () => {
    expect(hashOfFileSet(vector.key, vector.files)).toBe(vector.registered_hash);
    expect(fileSetCard(7, vector.root)).toBe(vector.card);
    expect(sha256Hex(strToU8(vector.card))).toBe(vector.registered_hash);
    vector.files.forEach((d, i) => expect(verifyFileInSet(d, vector.proofs[i], vector.registered_hash), String(i)).toBe(true));
    // El mismo vector que fija el repositorio de CertiChain (calculado también en Python).
    expect(vector.registered_hash).toBe('79d17118f0131397940c970460b1c5c30d37c7b5cccfd2d9c3d678b5a0e61b78');
  });

  it('una prueba no sirve para otro archivo, otro grupo ni alterada', () => {
    const [d0, d1] = vector.files as [string, string];
    const p = vector.proofs[0]!;
    const h = vector.registered_hash;
    expect(verifyFileInSet(d1, p, h)).toBe(false);
    expect(verifyFileInSet(d0, p, 'a'.repeat(64))).toBe(false);
    for (const bad of [
      { ...p, index: 1 }, { ...p, count: 8 }, { ...p, count: 6 }, { ...p, index: -1 }, { ...p, count: 751 }, { ...p, index: 0.5 },
      { ...p, secret: 'f'.repeat(64) }, { ...p, path: p.path.slice(1) }, { ...p, path: [...p.path, 'a'.repeat(64)] }, { ...p, path: [...p.path].reverse() },
      { ...p, path: new Array(3) }, { ...p, schema: 'v2' }, null, undefined, 5, 'x', [], {},
    ]) expect(verifyFileInSet(d0, bad, h), JSON.stringify(bad)).toBe(false);
  });

  it('una clave desconocida se ignora, y una prueba repetida vale si alguna es buena, en cualquier orden', () => {
    const sha256 = vector.files[0]!;
    const good = { sha256, proof: { ...vector.proofs[0], note: 'x' } };
    const bad = { sha256, proof: vector.proofs[1] };
    for (const list of [[good], [good, bad], [bad, good]]) {
      expect(checkFilesInSet([{ name: null, sha256 }], { lists: [], proofs: [list] }, vector.registered_hash).files[0]!.status).toBe('match');
    }
  });

  it('750 archivos sí, 751 y 0 no', () => {
    expect(hashOfFileSet(vector.key, Array(750).fill(vector.files[0]))).toMatch(/^[0-9a-f]{64}$/);
    for (const n of [0, 751]) expect(() => hashOfFileSet(vector.key, Array(n).fill(vector.files[0]))).toThrow();
  });
});

describe('Lista de archivos (TXT)', () => {
  it('lee la clave, las huellas y las rutas; el texto libre no confunde', () => {
    expect(text()).toContain('# key:'); // la trampa está en el vector
    expect(parsed.files.map((f) => f.path)).toEqual(['día 1/foto (1).txt', 'día 1/niño.txt', 'día 2/foto (1).txt', '写真.txt', 'zeta.txt']);
    expect(parsed.files[0]!.sha256).toBe(sha256Hex(vec('files/group/1.txt')));
  });

  it('tolera lo que hace un editor al guardar: BOM, LF, UTF-16, espacios por tabuladores, mayúsculas', () => {
    const t = text();
    const utf16 = (s: string, big: boolean) => {
      const b = new Uint8Array(2 + s.length * 2);
      const dv = new DataView(b.buffer);
      dv.setUint16(0, 0xfeff, !big);
      for (let i = 0; i < s.length; i++) dv.setUint16(2 + i * 2, s.charCodeAt(i), !big);
      return b;
    };
    const variants: Record<string, Uint8Array> = {
      bom: strToU8(`\ufeff${t}`), lf: strToU8(t.replace(/\r\n/g, '\n')), cr: strToU8(t.replace(/\r\n/g, '\r')), le: utf16(t, false), be: utf16(t, true),
      spaces: strToU8(t.replace(/\t/g, '    ')), indented: strToU8(t.replace(/^/gm, '  ')),
      upper: strToU8(t.replace(/[0-9a-f]{64}/g, (h) => h.toUpperCase())), extra: strToU8(`${t}\nun comentario al final`),
    };
    for (const [k, b] of Object.entries(variants)) expect(parseFileList(b), k).toEqual(parsed);
  });

  it('rechaza una lista incompleta, dañada o ajena; nunca lanza', () => {
    const t = text();
    const lines = t.split('\r\n');
    const without = (re: RegExp) => lines.filter((l) => !re.test(l)).join('\n');
    const bad: Record<string, string> = {
      format: without(/^CertiChain-FileList/), key: without(/^key:/), count: without(/^files:/), middle: without(/^3\t/), last: without(/^5\t/),
      broken: t.replace(/^2\t[0-9a-f]{10}/m, '2\t'), twoKeys: `${t}key: ${'a'.repeat(64)}`, twice: t + t, empty: '', other: 'hola',
    };
    for (const [k, s] of Object.entries(bad)) expect(parseFileList(strToU8(s)), k).toBeNull();
    expect(parseFileList(vec('packages/group-share.zip'))).toBeNull();
    expect(parseFileList(new Uint8Array(FILE_LIST_MAX_BYTES + 1))).toBeNull();
    for (const raw of [null, 5, [], {}, { key: 'x', files: [] }, { key: vector.key, files: [null] }, { key: vector.key, files: Array(751).fill({ sha256: vector.files[0] }) }]) expect(listFromPackage(raw)).toBeNull();
  });
});

describe('resultado de cada archivo', () => {
  const registered = groupHash();
  function groupHash() {
    return hashOfFileSet(parsed.key, parsed.files.map((f) => f.sha256));
  }
  const d = (sha256: string | null) => ({ name: null, sha256 });

  it('una lista alterada nunca permite decir «no está»', () => {
    const altered = { ...parsed, files: parsed.files.slice(0, 4) };
    const r = checkFilesInSet([d(parsed.files[4]!.sha256), d(parsed.files[0]!.sha256)], { lists: [altered], proofs: [] }, registered);
    expect(r).toMatchObject({ list: 'mismatch', files: [{ status: 'undetermined' }, { status: 'undetermined' }] });
  });

  it('si el paquete trae una lista alterada, vale la que aporta la persona (y al revés)', () => {
    const altered = { ...parsed, files: [...parsed.files].reverse() };
    for (const lists of [[altered, parsed], [parsed, altered], [null, parsed]]) {
      expect(checkFilesInSet([d(parsed.files[0]!.sha256)], { lists, proofs: [] }, registered)).toMatchObject({ list: 'match', files: [{ status: 'match', path: 'día 1/foto (1).txt' }] });
    }
  });

  it('pruebas basura, repetidas o de otro archivo no demuestran nada', () => {
    const sha256 = parsed.files[0]!.sha256;
    for (const proofs of [undefined, null, 'x', {}, [null, 5, { sha256 }], [{ sha256, proof: vector.proofs[0] }]]) {
      expect(checkFilesInSet([d(sha256)], { lists: [], proofs: [proofs] }, registered)).toMatchObject({ list: 'not_included', files: [{ status: 'undetermined' }] });
    }
  });
});

describe('verify — grupos', () => {
  it('muestra la ruta de la lista y el informe lleva cada archivo', async () => {
    const r = await verify({ zip: vec('packages/group-complete.zip'), files: [file(2), file(4)], expected }, opts());
    expect(r.state).toBe('VALID_MATCH');
    expect(r.fileSet).toMatchObject({ reliable: true, count: 5, files: [{ name: '2.txt', path: 'día 1/niño.txt' }, { path: '写真.txt' }] });
    expect(r.fileSet!.totalBytes).toBe(5 * vec('files/group/1.txt').length);
    expect((r.report as any).file_set).toMatchObject({ file_list: 'match', reliable: true, files: [{ name: '2.txt', status: 'match' }, { status: 'match' }] });
    expect(JSON.stringify(r.report)).not.toContain('niño'); // los nombres de la lista no salen en el informe
    expect((r.report as any).verifier.version).toBe('1.2.0');
  });

  it('un archivo ilegible no detiene a los demás ni da «no está»', async () => {
    const cloud = { name: 'nube.jpg', data: { size: 10, slice: () => ({ arrayBuffer: async () => { throw new DOMException('x', 'NotReadableError'); } }) } as unknown as Blob };
    const r = await verify({ zip: vec('packages/group-complete.zip'), files: [cloud, file(1)], expected }, opts());
    expect(r.fileSet!.files.map((f) => f.status)).toEqual(['unreadable', 'match']);
    expect(r.state).toBe('UNVERIFIED');
    expect(r.checks.find((c) => c.id === 'file_hash')).toMatchObject({ status: 'skipped', reason: 'unreadable_file' });
  });

  it('una carpeta arrastrada (0 bytes, ilegible) nunca da «no está»', async () => {
    const folder = { name: 'fotos', data: { size: 0, slice: () => new Blob([]), arrayBuffer: async () => { throw new DOMException('x', 'NotFoundError'); } } as unknown as Blob };
    const r = await verify({ zip: vec('packages/group-complete.zip'), files: [folder], expected }, opts());
    expect(r.fileSet!.files[0]!.status).toBe('unreadable');
    expect(r.state).toBe('UNVERIFIED');
  });

  it('un formato futuro no es una prueba falsa: «sin confirmar»', async () => {
    const v = JSON.parse(new TextDecoder().decode(vec('lists/group-proofs.json')));
    for (const next of [{ ...v, format: 'CertiChain-FileSetProofs-v2' }, { ...v, file_set: { schema: 'CertiChain-FileSet-v2' } }]) {
      const r = await verify({ proofsFile: strToU8(JSON.stringify(next)), files: [file(2)], expected }, opts());
      expect(r.state).toBe('UNVERIFIED');
      expect(r.checks[0]).toMatchObject({ id: 'package', status: 'skipped', reason: 'unsupported_file_set' });
    }
  });

  it('pruebas sin red que no cubren el archivo: el problema es la red', async () => {
    const r = await verify({ proofsFile: vec('lists/group-proofs.json'), files: [file(1)], expected }, opts(false));
    expect(r.state).toBe('BLOCKCHAIN_UNAVAILABLE');
  });

  it('el progreso suma todos los archivos', async () => {
    const seen: [number, number][] = [];
    await verify({ zip: vec('packages/group-complete.zip'), files: [file(1), file(2)], expected }, { ...opts(), onProgress: (a, b) => seen.push([a, b]) });
    const total = vec('files/group/1.txt').length * 2;
    expect(seen).toEqual([[total / 2, total], [total, total]]);
  });

  it('un registro que no es creíble nunca presenta sus archivos como comprobados', async () => {
    const files = unzipSync(vec('packages/group-complete.zip'));
    const m = new TextDecoder().decode(files['manifest.json']).replace('"registered_at":"2026', '"registered_at":"2025');
    const forged = zipSync({ ...files, 'manifest.json': strToU8(m) });
    const r = await verify({ zip: forged, files: [file(1)], expected }, opts());
    expect(r.state).toBe('INVALID_PROOF');
    expect(r.fileSet).toMatchObject({ reliable: false });
  });

  it('pruebas sin paquete y sin red: ni «auténtico» ni «no está»; con red, sí', async () => {
    const proofsFile = vec('lists/group-proofs.json');
    const off = await verify({ proofsFile, fileList: vec('lists/group.txt'), files: [{ data: vec('files/other.txt') }], expected }, opts(false));
    expect(off.state).toBe('BLOCKCHAIN_UNAVAILABLE');
    expect(off.fileSet!.reliable).toBe(false);
    const on = await verify({ proofsFile, fileList: vec('lists/group.txt'), files: [{ data: vec('files/other.txt') }], expected }, opts());
    expect(on.state).toBe('MISMATCH');
    expect(on.fileSet!.reliable).toBe(true);
  });

  it('un archivo de pruebas de una transacción inventada o de otro grupo no vale', async () => {
    const v = JSON.parse(new TextDecoder().decode(vec('lists/group-proofs.json')));
    const other = { ...v, file_set: { ...v.file_set, root: 'a'.repeat(64) } };
    const r = await verify({ proofsFile: strToU8(JSON.stringify(other)), files: [file(2)], expected }, opts());
    expect(r.state).toBe('INVALID_PROOF');
    for (const bad of [{ ...v, format: 'x' }, { ...v, certificate_id: 'CC-1' }, { ...v, file_set: null }, { ...v, blockchain: { transaction_hash: 'x' } }, { ...v, declared_validity: { valid_until: 'mañana' } }, []]) {
      expect(parseProofsFile(strToU8(JSON.stringify(bad)))).toBeNull();
    }
    const broken = await verify({ proofsFile: strToU8('{'), files: [file(2)], expected }, opts());
    expect(broken.state).toBe('INVALID_PROOF');
    expect(broken.checks[0]).toMatchObject({ id: 'package', status: 'fail', reason: 'malformed_proofs_file' });
  });

  it('pruebas por otra vía (la página pública): se comprueban, no se creen', async () => {
    const v = JSON.parse(new TextDecoder().decode(vec('lists/group-proofs.json')));
    const zip = vec('packages/group-share.zip');
    expect((await verify({ zip, files: [file(2)], fileSetProofs: v.file_set_proofs, expected }, opts())).state).toBe('VALID_MATCH');
    const lie = [{ sha256: sha256Hex(vec('files/other.txt')), proof: v.file_set_proofs[0].proof }];
    expect((await verify({ zip, files: [{ data: vec('files/other.txt') }], fileSetProofs: lie, expected }, opts())).state).toBe('UNVERIFIED');
  });

  it('un registro de UN archivo no cambia: ni lista ni pruebas lo afectan, y varios archivos no se mezclan', async () => {
    const one = { zip: vec('packages/valid.zip'), expected, fileList: vec('lists/group.txt') };
    const rpc = JSON.parse(readFileSync(`${VEC}rpc/valid.json`, 'utf8'));
    const o = { ...opts(), fetch: fixtureFetch(rpc) };
    expect((await verify({ ...one, files: [{ data: vec('files/original.txt') }] }, o)).state).toBe('VALID_MATCH');
    expect((await verify({ ...one, files: [{ data: vec('files/group/1.txt') }] }, o)).state).toBe('MISMATCH');
    const two = await verify({ ...one, files: [{ data: vec('files/original.txt') }, { data: vec('files/other.txt') }] }, o);
    expect(two.state).toBe('UNVERIFIED');
    expect(two.checks.find((c) => c.id === 'file_hash')?.reason).toBe('one_file_expected');
  });
});

describe('manifiesto', () => {
  const root = 'b'.repeat(64);
  const m = (file_set: unknown, hash = fileSetHash(3, root)) => jcsBytes(sampleManifest({ file_set, integrity: { algorithm: 'SHA-256', hash } }));

  it('la ficha debe dar la huella firmada', () => {
    const good = { schema: 'CertiChain-FileSet-v1', count: 3, root, total_bytes: 9 };
    expect(parseManifest(m(good)).file_set).toEqual(good);
    for (const bad of [{ ...good, count: 4 }, { ...good, count: 0 }, { ...good, root: 'c'.repeat(64) }, { ...good, count: '3' }, {}, null, 5, []]) {
      expect(() => parseManifest(m(bad)), JSON.stringify(bad)).toThrow(ManifestError);
    }
  });

  it('un esquema futuro no invalida el registro', () => {
    expect(parseManifest(m({ schema: 'CertiChain-FileSet-v2', whatever: 1 }, 'd'.repeat(64)))).toBeTruthy();
  });
});
