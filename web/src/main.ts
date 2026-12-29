/**
 * web/src/main.ts — Página autónoma del verificador (AC-B4; rediseño HANDOFF-B2C-VERIFIER-RELEASE VR-1…VR-8):
 * ZIP + archivo, sin backend, en es/en/de/fr. Todo el texto (también los datos del paquete) se inserta con
 * `textContent` (nunca innerHTML).
 */

import {
  DEFAULT_POLYGON_RPCS,
  DEFAULT_ZIP_LIMITS,
  FILE_LIST_MAX_BYTES,
  FILE_SET_SCHEMA,
  fileSetHash,
  hashOfFileSet,
  listFromPackage,
  readEvidenceZip,
  verify,
  type ExpectedIdentity,
  type FileSetResult,
  type VerifyResult,
  type VerifyState,
} from '../../core/src/index.ts';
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
/** Lo que dice el paquete elegido, solo para preparar el formulario: el resultado lo decide siempre `verify`. */
let group: { count: number; hasList: boolean } | null = null;
/** Aviso del paso 1: falta el paquete, o lo elegido es otra cosa (nunca da nada por bueno). */
let zipNote: 'missing' | 'notPackage' | null = null;
/** El último resultado se obtuvo sin originales: su botón vuelve al formulario sin perder el paquete. */
let needsFiles = false;
let inspecting: Promise<void> = Promise.resolve();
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

type DropId = 'zip' | 'list' | 'file';
const count = (n: number) => new Intl.NumberFormat(INTL[lang]).format(n);

/** Pinta el estado de una zona de archivo (vacía / elegida). */
function paintDrop(id: DropId): void {
  const zone = document.querySelector<HTMLElement>(`[data-drop="${id}"]`)!;
  const many = id === 'file' && group !== null;
  const all = [...($<HTMLInputElement>(id).files ?? [])];
  const files = id === 'file' ? all : all.slice(0, 1); // del paquete y de la lista solo se usa uno
  const f = files[0];
  const step = id === 'zip' ? m().step1 : id === 'list' ? m().group.list : many ? m().group.step2 : m().step2;
  const foreign = id === 'zip' && zipNote === 'notPackage';
  zone.classList.toggle('filled', !!f && !foreign);
  zone.querySelector('.name')!.textContent = !f ? step.drop : files.length > 1 ? fill(m().group.selected, { n: count(files.length) }) : f.name;
  zone.querySelector('.sub')!.textContent = f ? `${formatBytes(files.reduce((n, x) => n + x.size, 0))}${foreign ? '' : ` · ${m().ready}`}` : step.or;
  zone.querySelector('[data-role="choose"]')!.textContent = f ? m().change : many ? m().group.choose : m().choose;
}

/** Un registro de un archivo se ve igual que siempre; el de un grupo acepta varios y pide la lista solo si falta. */
function paintForm(): void {
  const step = group ? m().group.step2 : m().step2;
  $('step2-title').textContent = step.title;
  $('step2-help').textContent = fill(step.help, { n: count(group?.count ?? 0) });
  $<HTMLInputElement>('file').multiple = group !== null;
  $('list-box').hidden = !group || group.hasList;
  for (const id of ['zip', 'list', 'file'] as const) paintDrop(id);
  paintNote();
}

function paintNote(): void {
  $('zip-note').hidden = !zipNote;
  $('zip-note').textContent = zipNote ? m().errors[zipNote] : '';
}

/**
 * ¿Es claramente otra cosa? Un archivo que no es ZIP, o un ZIP sin `manifest.json` en su raíz (la Copia segura, una carpeta
 * vuelta a comprimir…). Un ZIP que no se puede leer se deja a `verify`: puede ser un paquete dañado.
 */
function isForeign(z: Uint8Array): boolean {
  if (z[0] !== 0x50 || z[1] !== 0x4b) return true; // sin «PK»
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
  let end = z.length - 22;
  for (const stop = Math.max(0, end - 0xffff); end >= stop && dv.getUint32(end, true) !== 0x06054b50; ) end--;
  if (end < 0 || dv.getUint32(end, true) !== 0x06054b50) return false;
  let p = dv.getUint32(end + 16, true);
  for (let n = dv.getUint16(end + 10, true); n > 0; n--) {
    if (p + 46 > z.length || dv.getUint32(p, true) !== 0x02014b50) return false;
    const len = dv.getUint16(p + 28, true);
    if (new TextDecoder().decode(z.subarray(p + 46, p + 46 + len)) === 'manifest.json') return false;
    p += 46 + len + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return true;
}

/** Archivo de pruebas (JSON) y no un ZIP. Un editor puede haberle agregado un BOM o espacios. */
const isJson = (b: Uint8Array) => /^\s*\{/.test(new TextDecoder().decode(b.subarray(0, 64)));

async function inspectPackage(): Promise<void> {
  const f = $<HTMLInputElement>('zip').files?.[0];
  let found: typeof group = null;
  // Más de 70 MB: tampoco es un paquete; no se lee.
  let note: typeof zipNote = f && f.size > DEFAULT_ZIP_LIMITS.maxZipBytes ? 'notPackage' : null;
  try {
    if (f && f.size <= DEFAULT_ZIP_LIMITS.maxZipBytes) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const read = (b: Uint8Array | undefined) => (b ? JSON.parse(new TextDecoder().decode(b)) : null);
      const json = isJson(bytes);
      if (!json && isForeign(bytes)) note = 'notPackage';
      const zip = json ? null : readEvidenceZip(bytes);
      const set = (zip ? read(zip['manifest.json']) : read(bytes))?.file_set;
      // Un esquema más nuevo se trata como un registro corriente: `verify` dirá que hace falta otra versión.
      if (set?.schema === FILE_SET_SCHEMA) {
        found = { count: Number.isInteger(set.count) ? set.count : 0, hasList: false };
        // Una lista que no reproduce la huella no sirve: se sigue ofreciendo aportar otra.
        const list = zip && listFromPackage(read(zip['verification-proof.json'])?.file_set_list);
        found.hasList = !!list && hashOfFileSet(list.key, list.files.map((x) => x.sha256)) === fileSetHash(set.count, set.root);
      }
    }
  } catch {
    // Paquete o lista dañados: lo dirá `verify`. Si ya se sabía que es un grupo, se conserva.
  }
  if (f !== $<HTMLInputElement>('zip').files?.[0]) return; // ya se eligió otro
  zipNote = note;
  group = found;
  if (!group) {
    $<HTMLInputElement>('list').value = '';
    // Varios archivos elegidos para un grupo no sirven para un registro de un archivo.
    if (($<HTMLInputElement>('file').files?.length ?? 0) > 1) $<HTMLInputElement>('file').value = '';
  }
  paintForm();
}

function applyLang(next: Lang): void {
  lang = next;
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = lookup(el.dataset.t!);
  $<HTMLTextAreaElement>('identity').placeholder = m().advanced.identityPlaceholder;
  $<HTMLSelectElement>('lang').value = lang;
  paintForm();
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

/** Título y explicación de un grupo; null = valen los generales (registro no creíble, red caída…). */
function groupState(r: VerifyResult, g: FileSetResult) {
  if (!g.reliable) return null;
  const s = m().group.states;
  if (!g.supported) return s.unsupported;
  const has = (x: string) => g.files.some((f) => f.status === x);
  switch (r.state) {
    case 'VALID_MATCH':
      // Un archivo de pruebas no lleva firma: no se puede decir que sea auténtica.
      return r.checks.some((c) => c.id === 'manifest_signature' && c.status === 'pass') ? s.valid : { ...s.valid, explain: m().group.validUnsigned };
    case 'MISMATCH':
      return has('match') ? s.mismatch : { ...s.mismatch, title: m().group.noneTitle };
    case 'MATCH_CHAIN_NOT_REFRESHED':
      return s.offline;
    case 'UNVERIFIED':
      return !g.files.length ? s.noFiles : has('undetermined') ? s.listNeeded : has('unreadable') ? s.unreadable : null;
    default:
      return null;
  }
}

function renderFiles(g: FileSetResult | undefined): void {
  const show = !!g?.reliable && g.files.length > 0;
  $('files-box').hidden = !show;
  if (!show) return $('files').replaceChildren();
  // Primero lo que necesita atención.
  const order = ['not_in_set', 'unreadable', 'undetermined', 'match'];
  $('files').replaceChildren(
    ...[...g.files]
      .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))
      .map((f) => {
        const li = document.createElement('li');
        const name = text('span', f.name ?? f.sha256 ?? m().unnamed);
        name.className = 'n';
        if (f.path && f.path !== f.name) name.append(text('small', fill(m().group.inList, { path: f.path })));
        const s = text('span', m().group.file[f.status]);
        s.className = `s ${f.status}`;
        li.append(name, s);
        return li;
      }),
  );
}

function render(r: VerifyResult): void {
  last = r;
  const g = r.fileSet;
  const why = (id: string) => r.checks.find((c) => c.id === id)?.reason;
  const special = why('package') === 'unsupported_file_set' ? m().group.states.unsupported : why('file_hash') === 'one_file_expected' ? m().group.oneFile : null;
  const t = (g ? groupState(r, g) : r.state === 'UNVERIFIED' ? special ?? (needsFiles ? m().noFile : null) : null) ?? m().states[r.state];
  const totals = { ok: count(g?.files.filter((f) => f.status === 'match').length ?? 0), n: count((g?.files.length || g?.count) ?? 0) };
  const L = m().labels;
  $('state').textContent = fill(t.title, totals);
  $('explain').textContent = fill(t.explain, totals);
  $('todo').textContent = t.todo;
  $('again').textContent = !needsFiles ? m().again : g ? m().pickFiles : m().pickFile;

  const facts = $<HTMLTableElement>('facts');
  const rows: HTMLTableRowElement[] = [];
  const cert = r.certificate;
  if (g) {
    const size = g.totalBytes ? [text('small', fill(m().group.size, { size: formatBytes(g.totalBytes) }))] : [];
    if (g.count) rows.push(row(m().group.content, [text('span', fill(m().group.title, { n: count(g.count) })), ...size]));
  } else if (cert?.manifest) rows.push(row(L.file, cert.manifest.file.name ?? m().unnamed));
  if (cert?.uci) rows.push(row(L.uci, [text('b', cert.uci)]));
  if (r.facts.blockTimestamp) {
    const when = `${new Intl.DateTimeFormat(INTL[lang], { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(r.facts.blockTimestamp * 1000))} UTC`;
    rows.push(row(L.registered, [text('span', when), text('small', g ? m().group.registeredNote : L.registeredNote)]));
  }
  if (cert?.fileHash) rows.push(row(g ? m().group.hash : L.hash, cert.fileHash, true));
  if (g?.reliable && g.supported) rows.push(row(m().group.listLabel, m().group.listStatus[g.list]));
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
  renderFiles(g);
  $('validity').textContent = '';

  $('checks-summary').textContent = fill(m().checksSummary, { n: r.checks.length });
  $('checks').replaceChildren(
    ...r.checks.map((c) => {
      const li = document.createElement('li');
      const name = text('span', g && c.id === 'file_hash' ? m().group.check : m().checks[c.id] ?? c.id);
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
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    // Si mientras se lee un paquete se elige otro, se espera también al nuevo.
    for (let seen; seen !== inspecting; ) await (seen = inspecting);
    await run();
  } finally {
    btn.disabled = false;
  }
}

async function run(): Promise<void> {
  const progress = $('progress');
  const zip = $<HTMLInputElement>('zip').files?.[0];
  // Sin paquete, o con otra cosa en su lugar, no hay nada que comprobar: se dice en el paso 1.
  if (!zip) zipNote = 'missing';
  if (zipNote) {
    paintForm();
    $('zip').focus();
    return;
  }
  const list = group && !group.hasList ? $<HTMLInputElement>('list').files?.[0] : undefined;
  const files = [...($<HTMLInputElement>('file').files ?? [])];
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
  progress.textContent = m().verifying;
  try {
    const pkg = zip ? new Uint8Array(await zip.arrayBuffer()) : undefined;
    const result = await verify(
      {
        ...(pkg && isJson(pkg) ? { proofsFile: pkg } : { zip: pkg }),
        // Un byte de más basta para que el núcleo la rechace: no se lee entero un archivo enorme elegido por error.
        fileList: list && new Uint8Array(await list.slice(0, FILE_LIST_MAX_BYTES + 1).arrayBuffer()),
        files: files.map((f) => ({ name: f.name, data: f })),
        expected,
      },
      {
        rpcUrls: rpcUrls.length ? rpcUrls : DEFAULT_POLYGON_RPCS,
        onProgress: (done, total) => {
          progress.textContent = fill(m().hashing, { pct: Math.floor((done / Math.max(total, 1)) * 100) });
        },
      },
    );
    progress.textContent = '';
    needsFiles = files.length === 0 && result.state === 'UNVERIFIED' && !!result.certificate;
    render(result);
  } catch (err) {
    progress.textContent = fill(m().errors.failed, { error: (err as Error)?.message ?? String(err) });
  }
}

function reset(): void {
  last = null;
  if (!needsFiles) {
    for (const id of ['zip', 'list', 'file'] as const) $<HTMLInputElement>(id).value = '';
    group = null;
    zipNote = null;
  }
  paintForm();
  $('result').hidden = true;
  delete $('result').dataset.state;
  $('form').hidden = false;
  $('progress').textContent = '';
  if (needsFiles) $('file').focus();
  needsFiles = false;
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
for (const id of ['zip', 'list', 'file'] as const) {
  const input = $<HTMLInputElement>(id);
  const zone = document.querySelector<HTMLElement>(`[data-drop="${id}"]`)!;
  const onChange = () => {
    paintDrop(id);
    if (id === 'zip') inspecting = inspectPackage();
  };
  input.addEventListener('change', onChange);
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
      onChange();
    }
  });
}

$('again').addEventListener('click', reset);
$<HTMLTextAreaElement>('rpc').value = DEFAULT_POLYGON_RPCS.join('\n');
$<HTMLFormElement>('form').addEventListener('submit', (e) => void onSubmit(e));
applyLang(lang);
