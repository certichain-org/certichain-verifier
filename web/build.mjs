/**
 * web/build.mjs — Construye `dist/certichain-verifier.html`: UN solo archivo autónomo (sin CDN),
 * con el script y el estilo en línea autorizados por hash en una CSP estricta.
 * El build es reproducible: mismas fuentes → mismo SHA-256 (se imprime al final).
 *
 *   npm run build:web
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const cspHash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

export async function buildWeb({ write = true } = {}) {
  const out = await build({
    entryPoints: [here('./src/main.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    legalComments: 'none',
    charset: 'utf8',
    write: false,
    logLevel: 'silent',
  });
  const script = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const style = readFileSync(here('./src/style.css'), 'utf8').replace(/\r\n/g, '\n');
  const csp = [
    "default-src 'none'",
    `script-src ${cspHash(script)}`,
    `style-src ${cspHash(style)}`,
    // RPC configurable por el auditor (§11.7): cualquier https, o un nodo propio local.
    'connect-src https: http://localhost:* http://127.0.0.1:*',
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  const version = JSON.parse(readFileSync(here('../package.json'), 'utf8')).version;
  const html = readFileSync(here('./index.html'), 'utf8')
    .replace(/\r\n/g, '\n')
    .split('__VERSION__')
    .join(version)
    .replace('__CSP__', csp)
    .replace('__STYLE__', () => style)
    .replace('__SCRIPT__', () => script);
  const sha256 = createHash('sha256').update(html).digest('hex');
  let path = null;
  if (write) {
    mkdirSync(here('../dist'), { recursive: true });
    path = here('../dist/certichain-verifier.html');
    writeFileSync(path, html);
  }
  return { html, sha256, path };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { sha256, path } = await buildWeb();
  console.log(`${path}\nSHA-256 ${sha256}`);
}
