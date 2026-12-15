/**
 * web/src/main.ts — Página autónoma del verificador (AC-B4; rediseño HANDOFF-B2C-VERIFIER-RELEASE VR-1…VR-8):
 * ZIP + archivo, sin backend, en es/en/de/fr. Todo el texto (también los datos del paquete) se inserta con
 * `textContent` (nunca innerHTML).
 */

import { DEFAULT_POLYGON_RPCS, DEFAULT_ZIP_LIMITS, verify, type ExpectedIdentity, type VerifyResult, type VerifyState } from '../../core/src/index.ts';
import { LANGS, MESSAGES, pickLang, type Lang, type Messages } from './i18n.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const TONE: Record<VerifyState, 'ok' | 'bad' | 'warn'> = {
  VALID_MATCH: 'ok',
  MISMATCH: 'bad',
  INVALID_PROOF: 'bad',
  UNVERIFIED: 'warn',
  BLOCKCHAIN_UNAVAILABLE: 'warn',
  MATCH_CHAIN_NOT_REFRESHED: 'warn',
};
const INTL: Record<Lang, string> = { es: 'es', en: 'en-US', de: 'de-DE', fr: 'fr-FR' };

let lang: Lang = pickLang(navigator.language);
let last: VerifyResult | null = null;
const m = (): Messages => MESSAGES[lang];
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

function lookup(path: string): string {
  let cur: any = m();
  for (const k of path.split('.')) cur = cur?.[k];
  return typeof cur === 'string' ? cur : '';
}

function formatBytes(n: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${new Intl.NumberFormat(INTL[lang], { maximumFractionDigits: i ? 1 : 0 }).format(v)} ${units[i]}`;
}

/** Pinta el estado de una zona de archivo (vacía / elegida). */
function paintDrop(id: 'zip' | 'file'): void {
  const zone = document.querySelector<HTMLElement>(`[data-drop="${id}"]`)!;
  const f = $<HTMLInputElement>(id).files?.[0];
  const step = id === 'zip' ? m().step1 : m().step2;
  zone.classList.toggle('filled', !!f);
  zone.querySelector('.name')!.textContent = f ? f.name : step.drop;
  zone.querySelector('.sub')!.textContent = f ? `${formatBytes(f.size)} · ${m().ready}` : step.or;
  zone.querySelector('[data-role="choose"]')!.textContent = f ? m().change : m().choose;
}

function applyLang(next: Lang): void {
  lang = next;
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = lookup(el.dataset.t!);
  $<HTMLTextAreaElement>('identity').placeholder = m().advanced.identityPlaceholder;
  $<HTMLSelectElement>('lang').value = lang;
  paintDrop('zip');
  paintDrop('file');
  if (last) render(last);
}

function row(label: string, value: string | Node[], code = false): HTMLTableRowElement {
  const tr = document.createElement('tr');
  const a = document.createElement('td');
  a.textContent = label;
  const b = document.createElement('td');
  if (typeof value === 'string') {
    const el = code ? document.createElement('code') : document.createElement('span');
    el.textContent = value;
    b.append(el);
  } else b.append(...value);
  tr.append(a, b);
  return tr;
}

const text = (tag: string, s: string) => {
  const el = document.createElement(tag);
  el.textContent = s;
  return el;
};
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

function render(r: VerifyResult): void {
  last = r;
  const t = m().states[r.state];
  const L = m().labels;
  $('state').textContent = t.title;
  $('explain').textContent = t.explain;
  $('todo').textContent = t.todo;

  const facts = $<HTMLTableElement>('facts');
  const rows: HTMLTableRowElement[] = [];
  const cert = r.certificate;
  if (cert?.manifest) rows.push(row(L.file, cert.manifest.file.name ?? m().unnamed));
  if (cert?.uci) rows.push(row(L.uci, [text('b', cert.uci)]));
  if (r.facts.blockTimestamp) {
    const when = `${new Intl.DateTimeFormat(INTL[lang], { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(r.facts.blockTimestamp * 1000))} UTC`;
    rows.push(row(L.registered, [text('span', when), text('small', L.registeredNote)]));
  }
  if (cert?.fileHash) rows.push(row(L.hash, cert.fileHash, true));
  if (r.state === 'MISMATCH' && r.computedFileHash) rows.push(row(L.yourHash, r.computedFileHash, true));
  if (r.facts.chainId) {
    const net = r.facts.chainId === 137 ? 'Polygon PoS' : `Chain ${r.facts.chainId}`;
    const parts = [net];
    if (r.facts.blockNumber) parts.push(`${m().block} ${new Intl.NumberFormat(INTL[lang]).format(r.facts.blockNumber)}`);
    if (r.facts.blockNumber && r.facts.finalizedBlock !== undefined) parts.push(r.facts.finalizedBlock >= r.facts.blockNumber ? m().finalized : m().notFinalized);
    rows.push(row(L.network, parts.join(' · ')));
  }
  if (r.facts.issuer) {
    const ok = r.checks.find((c) => c.id === 'issuer')?.status === 'pass';
    rows.push(row(L.issuer, [text('code', short(r.facts.issuer)), text('span', ok ? ` (${m().issuerAuthorized})` : '')]));
  }
  if (r.validity) {
    const v = fill(r.validity.expired ? m().validityExpired : m().validityInForce, { date: r.validity.validUntil });
    rows.push(row(L.validity, [text('span', v), text('small', m().validityNote)]));
  }
  // Sello del email del titular (PROTOCOL §6.2): dimensión aparte; el email solo se muestra si reproduce el sello firmado.
  if (r.emailSeal) {
    const es = r.emailSeal;
    const when = es.emailVerifiedAt && !Number.isNaN(Date.parse(es.emailVerifiedAt))
      ? fill(m().emailSeal.verifiedOn, { date: new Intl.DateTimeFormat(INTL[lang], { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(es.emailVerifiedAt)) })
      : '';
    const main = es.status === 'match' ? fill(m().emailSeal.match, { email: es.email }) : m().emailSeal[es.status];
    const parts = [text('span', main)];
    if (es.status === 'match') parts.push(text('small', fill(m().emailSeal.note, { date: when })));
    const tr = row(L.accountEmail, parts);
    tr.dataset.emailSeal = es.status;
    rows.push(tr);
  }
  facts.replaceChildren(...rows);
  facts.hidden = rows.length === 0;
  $('validity').textContent = '';

  $('checks-summary').textContent = fill(m().checksSummary, { n: r.checks.length });
  $('checks').replaceChildren(
    ...r.checks.map((c) => {
      const li = document.createElement('li');
      const name = text('span', m().checks[c.id] ?? c.id);
      const s = text('span', c.reason ? `${m().status[c.status]} (${c.reason})` : m().status[c.status]);
      s.className = `s ${c.status}`;
      li.append(name, s);
      return li;
    }),
  );

  const dl = $<HTMLButtonElement>('download');
  dl.hidden = false;
  dl.onclick = () => {
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(r.report, null, 2)}\n`], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `certichain-verification-${r.certificate?.uci ?? 'report'}.json`;
    a.click();
  };

  const box = $('result');
  box.dataset.tone = TONE[r.state];
  box.dataset.state = r.state;
  box.hidden = false;
  $('form').hidden = true;
}

async function onSubmit(e?: Event): Promise<void> {
  e?.preventDefault();
  const btn = $<HTMLButtonElement>('verify');
  const progress = $('progress');
  const zip = $<HTMLInputElement>('zip').files?.[0];
  const file = $<HTMLInputElement>('file').files?.[0];
  const rpcUrls = $<HTMLTextAreaElement>('rpc').value.split(/\s+/).filter(Boolean);
  const idText = $<HTMLTextAreaElement>('identity').value.trim();
  let expected: ExpectedIdentity | undefined;
  try {
    expected = idText ? (JSON.parse(idText) as ExpectedIdentity) : undefined;
  } catch {
    progress.textContent = m().errors.identityJson;
    return;
  }
  if (zip && zip.size > DEFAULT_ZIP_LIMITS.maxZipBytes) {
    progress.textContent = m().errors.tooLarge;
    return;
  }
  btn.disabled = true;
  progress.textContent = m().verifying;
  try {
    const result = await verify(
      { zip: zip ? new Uint8Array(await zip.arrayBuffer()) : undefined, file, expected },
      {
        rpcUrls: rpcUrls.length ? rpcUrls : DEFAULT_POLYGON_RPCS,
        onProgress: (done, total) => {
          progress.textContent = fill(m().hashing, { pct: Math.floor((done / Math.max(total, 1)) * 100) });
        },
      },
    );
    progress.textContent = '';
    render(result);
  } catch (err) {
    progress.textContent = fill(m().errors.failed, { error: (err as Error)?.message ?? String(err) });
  } finally {
    btn.disabled = false;
  }
}

function reset(): void {
  last = null;
  for (const id of ['zip', 'file'] as const) {
    $<HTMLInputElement>(id).value = '';
    paintDrop(id);
  }
  $('result').hidden = true;
  delete $('result').dataset.state;
  $('form').hidden = false;
  $('progress').textContent = '';
}

// Selector de idioma.
const sel = $<HTMLSelectElement>('lang');
sel.replaceChildren(
  ...LANGS.map((l) => {
    const o = document.createElement('option');
    o.value = l;
    o.textContent = MESSAGES[l].langName;
    return o;
  }),
);
sel.addEventListener('change', () => applyLang(pickLang(sel.value)));

// Zonas de archivo: el input real hace todo (teclado, lector de pantalla); arrastrar solo amplía el área.
for (const id of ['zip', 'file'] as const) {
  const input = $<HTMLInputElement>(id);
  const zone = document.querySelector<HTMLElement>(`[data-drop="${id}"]`)!;
  input.addEventListener('change', () => paintDrop(id));
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    if (e.dataTransfer?.files?.length) {
      input.files = e.dataTransfer.files;
      paintDrop(id);
    }
  });
}

$('again').addEventListener('click', reset);
$<HTMLTextAreaElement>('rpc').value = DEFAULT_POLYGON_RPCS.join('\n');
$<HTMLFormElement>('form').addEventListener('submit', (e) => void onSubmit(e));
applyLang(lang);
