import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { buildWeb } from '../build.mjs';
import { fixtureFetch } from '../../core/test/helpers.ts';

const VEC = fileURLToPath(new URL('../../test-vectors/', import.meta.url));
const vecFile = (p: string, type = 'application/octet-stream') => new File([readFileSync(VEC + p)], p.split('/').pop()!, { type });

describe('web/ — build', () => {
  it('es reproducible: dos builds producen el mismo SHA-256', async () => {
    const a = await buildWeb({ write: false });
    const b = await buildWeb({ write: false });
    expect(a.sha256).toBe(b.sha256);
    expect(createHash('sha256').update(a.html).digest('hex')).toBe(a.sha256);
  });

  it('es un único HTML autónomo, sin recursos externos, con CSP estricta', async () => {
    const { html } = await buildWeb({ write: false });
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+href=/i);
    expect(html).not.toMatch(/https:\/\/(cdn|unpkg|fonts)\./);
    const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
    expect(csp).toContain("default-src 'none'");
    expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
  });
});

async function runPage(zip: string, file: string, rpcFixture: string | null) {
  const { html } = await buildWeb({ write: false });
  const fx = rpcFixture ? JSON.parse(readFileSync(VEC + rpcFixture, 'utf8')) : null;
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    beforeParse(win: any) {
      // jsdom no trae estas APIs: se toman las de Node (el navegador real las tiene).
      Object.assign(win, { TextEncoder, TextDecoder, Blob, File, Response, URL, AbortController, DOMException, atob, btoa });
      win.fetch = fx ? fixtureFetch(fx) : async () => {
        throw new TypeError('fetch failed');
      };
      win.URL.createObjectURL = () => 'blob:report';
    },
  });
  const doc = dom.window.document;
  const setFiles = (id: string, f: File) => Object.defineProperty(doc.getElementById(id), 'files', { value: [f] });
  setFiles('zip', vecFile(zip, 'application/zip'));
  setFiles('file', vecFile(file, 'text/plain'));
  (doc.getElementById('rpc') as HTMLTextAreaElement).value = 'https://rpc.test';
  (doc.getElementById('identity') as HTMLTextAreaElement).value = readFileSync(`${VEC}identity.json`, 'utf8');
  (doc.getElementById('verify') as HTMLButtonElement).click();
  for (let i = 0; i < 100 && !doc.getElementById('result')?.dataset.state; i++) await new Promise((r) => setTimeout(r, 20));
  return doc;
}

describe('web/ — prueba de humo (jsdom)', () => {
  it('ZIP + archivo correcto → VALID_MATCH en pantalla, con comprobaciones e informe', async () => {
    const doc = await runPage('packages/valid.zip', 'files/original.txt', 'rpc/valid.json');
    const result = doc.getElementById('result')!;
    expect(result.dataset.state).toBe('VALID_MATCH');
    expect(result.textContent).toContain('Valid');
    expect(doc.querySelectorAll('#checks li').length).toBe(14);
    expect((doc.getElementById('download') as HTMLButtonElement).hidden).toBe(false);
  });

  it('archivo distinto → MISMATCH', async () => {
    const doc = await runPage('packages/valid.zip', 'files/other.txt', 'rpc/valid.json');
    expect(doc.getElementById('result')!.dataset.state).toBe('MISMATCH');
  });

  it('revisión final I3: un ZIP de más de 70 MB se rechaza sin leerlo', async () => {
    const { html } = await buildWeb({ write: false });
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      beforeParse(win: any) {
        Object.assign(win, { TextEncoder, TextDecoder, Blob, File, Response, URL, AbortController, DOMException, atob, btoa });
      },
    });
    const doc = dom.window.document;
    let read = false;
    const huge = new File(['x'], 'huge.zip');
    Object.defineProperty(huge, 'size', { value: 80 * 1024 * 1024 });
    Object.defineProperty(huge, 'arrayBuffer', { value: async () => { read = true; return new ArrayBuffer(0); } });
    Object.defineProperty(doc.getElementById('zip'), 'files', { value: [huge] });
    (doc.getElementById('verify') as HTMLButtonElement).click();
    for (let i = 0; i < 50 && !/too large/i.test(doc.getElementById('progress')!.textContent ?? ''); i++) await new Promise((r) => setTimeout(r, 10));
    expect(doc.getElementById('progress')!.textContent).toMatch(/too large/i);
    expect(read).toBe(false);
  });

  it('red caída → "not proof of invalidity"', async () => {
    const doc = await runPage('packages/valid.zip', 'files/original.txt', null);
    expect(doc.getElementById('result')!.dataset.state).toBe('MATCH_CHAIN_NOT_REFRESHED');
    // Rediseño (VR-3): el mensaje sigue diciendo que el estado no se actualizó y que NO es prueba de invalidez.
    expect(doc.getElementById('result')!.textContent).toMatch(/could not be refreshed/i);
    expect(doc.getElementById('result')!.textContent).toMatch(/does not mean the registration is fake/i);
  });
});

describe('web/ — sello del email del titular (PROTOCOL §6.2)', () => {
  const sealRow = (doc: Document) => doc.querySelector<HTMLTableRowElement>('#facts tr[data-email-seal]');

  it('con la apertura: muestra el email comprobado y la nota de alcance; el estado sigue VALID_MATCH', async () => {
    const doc = await runPage('packages/valid-email-sealed.zip', 'files/original.txt', 'rpc/valid-email-sealed.json');
    expect(doc.getElementById('result')!.dataset.state).toBe('VALID_MATCH');
    const tr = sealRow(doc)!;
    expect(tr.dataset.emailSeal).toBe('match');
    expect(tr.textContent).toContain('author@example.com');
    expect(tr.textContent).toMatch(/2026/); // fecha de verificación del email
  });

  it('apertura alterada: dice que no coincide y NUNCA muestra el email falso', async () => {
    const doc = await runPage('packages/email-opening-tampered.zip', 'files/original.txt', 'rpc/valid-email-sealed.json');
    expect(doc.getElementById('result')!.dataset.state).toBe('VALID_MATCH');
    expect(sealRow(doc)!.dataset.emailSeal).toBe('mismatch');
    expect(doc.body.textContent).not.toContain('attacker@example.com');
  });

  it('descargado sin el email: lo dice, sin email; un paquete sin sello no muestra la fila', async () => {
    const doc = await runPage('packages/email-sealed-no-opening.zip', 'files/original.txt', 'rpc/valid-email-sealed.json');
    expect(sealRow(doc)!.dataset.emailSeal).toBe('not_included');
    expect(doc.body.textContent).not.toContain('@example.com');
    const plain = await runPage('packages/valid.zip', 'files/original.txt', 'rpc/valid.json');
    expect(sealRow(plain)).toBeNull();
  });
});
