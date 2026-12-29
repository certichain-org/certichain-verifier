/** group.test.ts — Grupos de archivos en la página (PROTOCOL §6.3). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { zipSync } from 'fflate';
import { buildWeb } from '../build.mjs';
import { fixtureFetch } from '../../core/test/helpers.ts';
import { LANGS, MESSAGES } from '../src/i18n.ts';

const VEC = fileURLToPath(new URL('../../test-vectors/', import.meta.url));
const vecFile = (p: string) => new File([readFileSync(VEC + p)], p.split('/').pop()!);
const { html } = await buildWeb({ write: false });
const wait = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(ok()).toBe(true);
};

function open(lang = 'es-ES', rpc: string | null = 'rpc/group.json') {
  const fx = rpc && JSON.parse(readFileSync(VEC + rpc, 'utf8'));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    beforeParse(win: any) {
      Object.assign(win, { TextEncoder, TextDecoder, Blob, File, Response, URL, AbortController, DOMException, atob, btoa });
      Object.defineProperty(win.navigator, 'language', { value: lang, configurable: true });
      win.fetch = fx ? fixtureFetch(fx) : async () => { throw new TypeError('fetch failed'); };
    },
  });
  const doc = dom.window.document;
  const el = <T extends HTMLElement = HTMLElement>(id: string) => doc.getElementById(id) as T;
  el<HTMLTextAreaElement>('rpc').value = 'https://rpc.test';
  el<HTMLTextAreaElement>('identity').value = readFileSync(`${VEC}identity.json`, 'utf8');
  /** Como un input real: poner value = '' vacía la selección. */
  const choose = (id: string, ...paths: (string | File)[]) => {
    let files = paths.map((p) => (typeof p === 'string' ? vecFile(p) : p));
    const input = el(id);
    Object.defineProperty(input, 'files', { configurable: true, get: () => files });
    Object.defineProperty(input, 'value', { configurable: true, get: () => files[0]?.name ?? '', set: () => { files = []; } });
    input.dispatchEvent(new dom.window.Event('change'));
  };
  const verify = async () => {
    el('verify').click();
    await wait(() => !!el('result').dataset.state);
    return el('result');
  };
  const rows = () => [...doc.querySelectorAll('#files li')].map((li) => li.querySelector('.s')!.className.replace('s ', ''));
  return { doc, el, choose, verify, rows };
}
const es = MESSAGES.es.group;

describe('formulario', () => {
  it('un registro de un archivo se ve igual que siempre', async () => {
    const p = open();
    p.choose('zip', 'packages/valid.zip');
    await new Promise((r) => setTimeout(r, 100));
    expect(p.el('step2-title').textContent).toBe(MESSAGES.es.step2.title);
    expect(p.el<HTMLInputElement>('file').multiple).toBe(false);
    expect(p.el('list-box').hidden).toBe(true);
  });

  it('un grupo con lista acepta varios archivos y no pide nada más', async () => {
    const p = open();
    p.choose('zip', 'packages/group-complete.zip');
    await wait(() => p.el<HTMLInputElement>('file').multiple);
    expect(p.el('step2-help').textContent).toContain('grupo de 5 archivos');
    expect(p.el('list-box').hidden).toBe(true);
    p.choose('file', 'files/group/1.txt', 'files/group/2.txt');
    expect(p.doc.querySelector('[data-drop="file"] .name')!.textContent).toBe('2 archivos');
  });

  it.each(['packages/group-share.zip', 'packages/group-list-tampered.zip', 'lists/group-proofs.json'])('%s: ofrece agregar la Lista de archivos', async (pkg) => {
    const p = open();
    p.choose('zip', pkg);
    await wait(() => !p.el('list-box').hidden);
  });

  it('cambiar a un registro de un archivo quita la lista y los archivos sobrantes', async () => {
    const p = open();
    p.choose('zip', 'packages/group-share.zip');
    await wait(() => !p.el('list-box').hidden);
    p.choose('list', 'lists/group.txt');
    p.choose('file', 'files/group/1.txt', 'files/group/2.txt');
    p.choose('zip', 'packages/valid.zip');
    await wait(() => p.el('list-box').hidden);
    expect(p.el<HTMLInputElement>('list').files).toHaveLength(0);
    expect(p.el<HTMLInputElement>('file').files).toHaveLength(0);
  });
});

describe('resultado', () => {
  it('varios archivos del grupo: válido, con cada archivo, sin el nombre interno de la ficha', async () => {
    const p = open();
    p.choose('zip', 'packages/group-complete.zip');
    p.choose('file', 'files/group/1.txt', 'files/group/4.txt');
    const r = await p.verify(); // pulsar Verificar sin esperar a que se lea el paquete también funciona
    expect(r.dataset.state).toBe('VALID_MATCH');
    expect(p.el('state').textContent).toBe('Válido. Archivos en el registro: 2 de 2');
    expect(p.rows()).toEqual(['match', 'match']);
    expect(p.el('files').textContent).toContain('写真.txt');
    expect(p.el('facts').textContent).toContain('Grupo de 5 archivos');
    expect(p.doc.body.textContent).not.toContain('certichain-file-set');
    expect(p.el('checks').textContent).toContain(es.check);
  });

  it('un archivo ajeno sale primero y en rojo', async () => {
    const p = open();
    p.choose('zip', 'packages/group-complete.zip');
    p.choose('file', 'files/group/1.txt', 'files/other.txt');
    const r = await p.verify();
    expect(r.dataset).toMatchObject({ state: 'MISMATCH', tone: 'bad' });
    expect(p.el('state').textContent).toContain('1 de 2');
    expect(p.rows()).toEqual(['not_in_set', 'match']);
  });

  it('sin lista: «sin confirmar», nunca «no coincide»; al agregarla, válido', async () => {
    const p = open();
    p.choose('zip', 'packages/group-share.zip');
    p.choose('file', 'files/group/1.txt');
    const r = await p.verify();
    expect(r.dataset).toMatchObject({ state: 'UNVERIFIED', tone: 'warn' });
    expect(p.el('explain').textContent).toBe(es.states.listNeeded.explain);
    const q = open();
    q.choose('zip', 'packages/group-share.zip');
    await wait(() => !q.el('list-box').hidden);
    q.choose('list', 'lists/group.txt');
    q.choose('file', 'files/group/1.txt');
    expect((await q.verify()).dataset.state).toBe('VALID_MATCH');
  });

  it('archivo de pruebas (.json) en lugar del paquete; sin red no enseña ningún archivo como comprobado', async () => {
    const p = open();
    p.choose('zip', 'lists/group-proofs.json');
    p.choose('file', 'files/group/2.txt');
    expect((await p.verify()).dataset.state).toBe('VALID_MATCH');
    const q = open('es', null);
    q.choose('zip', 'lists/group-proofs.json');
    q.choose('file', 'files/group/2.txt');
    expect((await q.verify()).dataset.state).toBe('BLOCKCHAIN_UNAVAILABLE');
    expect(q.el('files-box').hidden).toBe(true);
    expect(q.rows()).toEqual([]);
  });

  it('pulsar Verificar antes de que se lea el paquete no pierde la lista elegida', async () => {
    const p = open();
    p.choose('zip', 'packages/group-share.zip');
    p.choose('list', 'lists/group.txt');
    p.choose('file', 'files/group/1.txt');
    expect((await p.verify()).dataset.state).toBe('VALID_MATCH');
  });

  it('un archivo de pruebas no presume de una firma que no lleva; con BOM o una línea en blanco también se lee', async () => {
    for (const before of ['', '\ufeff', '\n']) {
      const p = open();
      p.choose('zip', new File([before + readFileSync(`${VEC}lists/group-proofs.json`, 'utf8')], 'p.json'));
      p.choose('file', 'files/group/2.txt');
      expect((await p.verify()).dataset.state).toBe('VALID_MATCH');
      expect(p.el('explain').textContent).toBe(es.validUnsigned);
    }
  });

  it('nada coincide: no dice «no todo»; un formato más nuevo y varios archivos para uno tienen su explicación', async () => {
    const p = open();
    p.choose('zip', 'packages/group-complete.zip');
    p.choose('file', 'files/other.txt');
    await p.verify();
    expect(p.el('state').textContent).toBe('No coincide. Archivos en el registro: 0 de 1');
    const q = open();
    q.choose('zip', new File([readFileSync(`${VEC}lists/group-proofs.json`, 'utf8').replace('FileSetProofs-v1', 'FileSetProofs-v2')], 'p.json'));
    q.choose('file', 'files/group/2.txt');
    await q.verify();
    expect(q.el('explain').textContent).toBe(es.states.unsupported.explain);
    const s = open('es', 'rpc/valid.json');
    s.choose('zip', 'packages/valid.zip');
    await new Promise((r) => setTimeout(r, 100));
    s.choose('file', 'files/original.txt', 'files/other.txt');
    await s.verify();
    expect(s.el('state').textContent).toBe(es.oneFile.title);
  });

  it('sin archivos: pide elegirlos', async () => {
    const p = open();
    p.choose('zip', 'packages/group-complete.zip');
    await p.verify();
    expect(p.el('state').textContent).toBe(es.states.noFiles.title);
    expect(p.el('explain').textContent).toContain('5');
  });

  it('en los 4 idiomas no queda ningún hueco {…} sin rellenar', async () => {
    for (const l of LANGS) {
      const p = open(l);
      p.choose('zip', 'packages/group-share.zip');
      p.choose('file', 'files/group/1.txt');
      await p.verify();
      expect(p.doc.querySelector('main')!.textContent, l).not.toMatch(/\{\w+\}/);
    }
  });
});

describe('avisos claros (v1.2.1)', () => {
  it('hay un solo Paquete de Evidencia: nada habla de uno «completo» o «para compartir»; el que no trae la lista es el de la página pública', () => {
    const OLD = /Evidencia completo|para compartir|complete Evidence Package|for sharing|vollständige[sn]? Nachweispaket|zum Teilen|dossier de preuve complet|pour être partagé/i;
    const PUBLIC = { es: /página pública/, en: /public page/, de: /öffentlichen Seite/, fr: /page publique/ } as const;
    for (const lang of LANGS) {
      expect(JSON.stringify(MESSAGES[lang]), lang).not.toMatch(OLD);
      expect(MESSAGES[lang].group.states.listNeeded.todo, lang).toMatch(PUBLIC[lang]);
      expect(MESSAGES[lang].manual.groupBody, lang).toMatch(PUBLIC[lang]);
    }
  });

  const E = MESSAGES.es.errors;
  const zipOf = (name: string, files: Record<string, string>) =>
    new File([zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, new TextEncoder().encode(v)])))], name);

  it('sin paquete: avisa en el paso 1 y no enseña ningún resultado', async () => {
    const p = open();
    p.choose('file', 'files/group/1.txt');
    p.el('verify').click();
    await wait(() => !p.el('zip-note').hidden);
    expect(p.el('zip-note').textContent).toBe(E.missing);
    expect(p.el('result').hidden).toBe(true);
    expect(p.doc.activeElement?.id).toBe('zip');
    p.choose('zip', 'packages/group-complete.zip');
    await wait(() => p.el('zip-note').hidden);
  });

  it.each([
    ['Copia segura', () => zipOf('copia.zip', { 'Boda/1.jpg': 'x', 'CertiChain/LEEME.txt': 'x' })],
    ['paquete extraído y vuelto a comprimir', () => zipOf('CC-1.zip', { 'CC-1/manifest.json': '{}' })],
    ['un archivo que no es ZIP', () => new File(['hola'], 'foto.jpg')],
  ])('%s en el paso 1: explica cuál elegir y no lo llama «prueba no válida»', async (_n, make) => {
    const p = open();
    p.choose('zip', make());
    await wait(() => !p.el('zip-note').hidden);
    expect(p.el('zip-note').textContent).toBe(E.notPackage);
    expect(p.doc.querySelector('[data-drop="zip"]')!.classList.contains('filled')).toBe(false);
    p.choose('file', 'files/group/1.txt');
    p.el('verify').click();
    await new Promise((r) => setTimeout(r, 100));
    expect(p.el('result').hidden).toBe(true);
    expect(p.el('zip-note').hidden).toBe(false);
  });

  it('un paquete con manifest.json pero incompleto o alterado sigue siendo «prueba no válida»', async () => {
    const p = open();
    p.choose('zip', zipOf('CC-1.zip', { 'manifest.json': '{}', 'extra.txt': 'x' }));
    p.choose('file', 'files/group/1.txt');
    expect((await p.verify()).dataset.state).toBe('INVALID_PROOF');
    expect(p.el('again').textContent).toBe(MESSAGES.es.again);
  });

  it('solo faltan los originales: el botón vuelve sin perder el paquete', async () => {
    const p = open();
    p.choose('zip', 'packages/group-complete.zip');
    expect((await p.verify()).dataset.state).toBe('UNVERIFIED');
    expect(p.el('state').textContent).toBe(es.states.noFiles.title);
    expect(p.el('again').textContent).toBe(MESSAGES.es.pickFiles);
    p.el('again').click();
    expect(p.el('form').hidden).toBe(false);
    expect(p.el<HTMLInputElement>('zip').files!.length).toBe(1);
    expect(p.doc.activeElement?.id).toBe('file');
    p.choose('file', 'files/group/1.txt');
    expect((await p.verify()).dataset.state).toBe('VALID_MATCH');
    expect(p.el('again').textContent).toBe(MESSAGES.es.again);
    p.el('again').click();
    expect(p.el<HTMLInputElement>('zip').files!.length).toBe(0);
  });

  it('registro de un archivo sin su original: lo dice, en lugar de «no hay datos suficientes»', async () => {
    const p = open('es-ES', 'rpc/valid.json');
    p.choose('zip', 'packages/valid.zip');
    await p.verify();
    expect(p.el('state').textContent).toBe(MESSAGES.es.noFile.title);
    expect(p.el('again').textContent).toBe(MESSAGES.es.pickFile);
  });
});
