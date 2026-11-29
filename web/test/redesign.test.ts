/**
 * redesign.test.ts — Página rediseñada (HANDOFF-B2C-VERIFIER-RELEASE-2026-11-29, VR-1…VR-8): 4 idiomas, dos pasos
 * con zona de archivo accesible, veredicto para los 6 estados, manual integrado y bloque de autenticidad.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { buildWeb } from '../build.mjs';
import { fixtureFetch } from '../../core/test/helpers.ts';
import { LANGS, MESSAGES, pickLang } from '../src/i18n.ts';

const VEC = fileURLToPath(new URL('../../test-vectors/', import.meta.url));
const vecFile = (p: string, type = 'application/octet-stream') => new File([readFileSync(VEC + p)], p.split('/').pop()!, { type });
const STATES = ['VALID_MATCH', 'MISMATCH', 'INVALID_PROOF', 'UNVERIFIED', 'BLOCKCHAIN_UNAVAILABLE', 'MATCH_CHAIN_NOT_REFRESHED'] as const;

const keysOf = (o: any, pre = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keysOf(v, `${pre}${k}.`) : [`${pre}${k}`])).sort();
const valuesOf = (o: any): string[] => Object.values(o).flatMap((v: any) => (v && typeof v === 'object' ? valuesOf(v) : [String(v)]));

async function open(lang = 'en-US', rpcFixture: string | null = null) {
  const { html } = await buildWeb({ write: false });
  const fx = rpcFixture ? JSON.parse(readFileSync(VEC + rpcFixture, 'utf8')) : null;
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    beforeParse(win: any) {
      Object.assign(win, { TextEncoder, TextDecoder, Blob, File, Response, URL, AbortController, DOMException, atob, btoa });
      Object.defineProperty(win.navigator, 'language', { value: lang, configurable: true });
      win.fetch = fx ? fixtureFetch(fx) : async () => { throw new TypeError('fetch failed'); };
      win.URL.createObjectURL = () => 'blob:report';
    },
  });
  return dom.window.document;
}

describe('VR-2: cuatro idiomas', () => {
  it('es/en/de/fr con exactamente las mismas claves; el francés usa espacio fino antes de « : ? ! ; »', () => {
    expect([...LANGS]).toEqual(['es', 'en', 'de', 'fr']);
    const base = keysOf(MESSAGES.en);
    for (const l of LANGS) expect(keysOf(MESSAGES[l]), l).toEqual(base);
    for (const v of valuesOf(MESSAGES.fr)) expect(v, v).not.toMatch(/ [:?!;]/);
  });

  it('idioma inicial según el navegador (respaldo inglés)', () => {
    expect(pickLang('es-PE')).toBe('es');
    expect(pickLang('de')).toBe('de');
    expect(pickLang('fr-CA')).toBe('fr');
    expect(pickLang('pt-BR')).toBe('en');
    expect(pickLang(undefined)).toBe('en');
  });

  it('la página abre en el idioma del navegador y el selector cambia textos y <html lang> sin recargar', async () => {
    const doc = await open('es-ES');
    expect(doc.documentElement.lang).toBe('es');
    expect(doc.querySelector('h1')!.textContent).toBe(MESSAGES.es.title);
    const sel = doc.getElementById('lang') as HTMLSelectElement;
    sel.value = 'de';
    sel.dispatchEvent(new doc.defaultView!.Event('change'));
    expect(doc.documentElement.lang).toBe('de');
    expect(doc.querySelector('h1')!.textContent).toBe(MESSAGES.de.title);
    expect(doc.getElementById('verify')!.textContent).toBe(MESSAGES.de.verify);
  });
});

describe('VR-1: dos pasos con zona de archivo accesible', () => {
  it('cada paso tiene un input de archivo real con su <label>; al elegir, muestra nombre y tamaño', async () => {
    const doc = await open('es-ES');
    for (const id of ['zip', 'file']) {
      const input = doc.getElementById(id) as HTMLInputElement;
      expect(input.type).toBe('file');
      expect(doc.querySelector(`label[for="${id}"]`), id).not.toBeNull();
    }
    const input = doc.getElementById('zip') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [vecFile('packages/valid.zip', 'application/zip')] });
    input.dispatchEvent(new doc.defaultView!.Event('change'));
    const zone = doc.querySelector('[data-drop="zip"]')!;
    expect(zone.classList.contains('filled')).toBe(true);
    expect(zone.textContent).toContain('valid.zip');
  });
});

describe('VR-3/VR-4: veredicto', () => {
  it('los 6 estados tienen título, explicación y "qué puedes hacer" en los 4 idiomas', () => {
    for (const l of LANGS)
      for (const s of STATES) {
        const t = MESSAGES[l].states[s];
        expect(t.title.length, `${l}/${s}`).toBeGreaterThan(3);
        expect(t.explain.length, `${l}/${s}`).toBeGreaterThan(10);
        expect(t.todo.length, `${l}/${s}`).toBeGreaterThan(10);
      }
  });

  it('válido: veredicto verde con datos clave y las 14 comprobaciones plegadas, en español', async () => {
    const doc = await open('es-ES', 'rpc/valid.json');
    const set = (id: string, f: File) => Object.defineProperty(doc.getElementById(id), 'files', { value: [f] });
    set('zip', vecFile('packages/valid.zip', 'application/zip'));
    set('file', vecFile('files/original.txt', 'text/plain'));
    (doc.getElementById('rpc') as HTMLTextAreaElement).value = 'https://rpc.test';
    (doc.getElementById('identity') as HTMLTextAreaElement).value = readFileSync(`${VEC}identity.json`, 'utf8');
    (doc.getElementById('verify') as HTMLButtonElement).click();
    for (let i = 0; i < 100 && !doc.getElementById('result')?.dataset.state; i++) await new Promise((r) => setTimeout(r, 20));
    const r = doc.getElementById('result')!;
    expect(r.dataset.state).toBe('VALID_MATCH');
    expect(r.dataset.tone).toBe('ok');
    expect(doc.getElementById('state')!.textContent).toBe(MESSAGES.es.states.VALID_MATCH.title);
    expect(r.querySelector('#facts')!.textContent).toMatch(/CC-[0-9A-F]{16}/);
    expect(r.querySelector('details#checks-box')).not.toBeNull();
    expect(doc.querySelectorAll('#checks li').length).toBe(14);
    expect(doc.getElementById('again')).not.toBeNull();
  });
});

describe('VR-5/VR-6: manual integrado y autenticidad', () => {
  it('manual con sus 4 partes y bloque "¿Es este el verificador auténtico?" con el enlace a la versión publicada', async () => {
    const doc = await open('es-ES');
    const manual = doc.getElementById('manual')!;
    expect(manual.querySelector('ol')!.children.length).toBe(4);
    for (const id of ['m-results', 'm-checks', 'm-scope']) expect(doc.getElementById(id), id).not.toBeNull();
    const auth = doc.getElementById('authentic')!;
    expect(auth.innerHTML).toContain('https://github.com/certichain-org/certichain-verifier/releases');
    expect(doc.querySelector('footer')!.textContent).toMatch(/MIT/);
  });
});

describe('VR-8: restricciones', () => {
  it('sigue siendo un único archivo de como mucho 150 KB, con el logo oficial en línea', async () => {
    const { html } = await buildWeb({ write: false });
    expect(Buffer.byteLength(html)).toBeLessThanOrEqual(150 * 1024);
    expect(html).toContain('m9 12 2 2 4-4'); // check del logo oficial
  });
});
