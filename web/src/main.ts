/**
 * web/src/main.ts — Página autónoma del verificador (AC-B4): ZIP + archivo, sin backend.
 * Todo el texto de datos se inserta con `textContent` (nunca innerHTML).
 */

import { DEFAULT_POLYGON_RPCS, DEFAULT_ZIP_LIMITS, verify, type CheckStatus, type ExpectedIdentity, type VerifyResult, type VerifyState } from '../../core/src/index.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const STATE_TEXT: Record<VerifyState, { title: string; explain: string; tone: 'ok' | 'bad' | 'warn' }> = {
  VALID_MATCH: { title: 'Valid — the file matches', explain: 'The file fingerprint, the signed manifest and the blockchain record all pass.', tone: 'ok' },
  MISMATCH: { title: 'Mismatch — this is not the registered file', explain: 'The proof is valid, but the file you selected has a different SHA-256 fingerprint.', tone: 'bad' },
  INVALID_PROOF: { title: 'Invalid proof', explain: 'The signature, the transaction, the event or the package itself failed validation. See the checks below.', tone: 'bad' },
  UNVERIFIED: { title: 'Unverified', explain: 'There is not enough data to conclude. Select both the Evidence Package and the original file.', tone: 'warn' },
  BLOCKCHAIN_UNAVAILABLE: { title: 'Blockchain unavailable', explain: 'The network could not be reached. This is not proof of invalidity — try again or use another RPC.', tone: 'warn' },
  MATCH_CHAIN_NOT_REFRESHED: {
    title: 'Offline cryptographic check passed — blockchain status not refreshed',
    explain: 'The file and the signed manifest match. The current blockchain status could not be refreshed: this is not proof of invalidity.',
    tone: 'warn',
  },
};

const CHECK_TEXT: Record<string, string> = {
  package: 'Evidence Package read safely',
  file_hash: 'File SHA-256 matches the registered fingerprint',
  manifest: 'Manifest structure and protocol version',
  manifest_signature: 'Manifest signature (Ed25519, historical key)',
  chain_id: 'Network (chain ID)',
  contract: 'CertiChain registry contract',
  network: 'Blockchain reachable',
  receipt: 'Transaction receipt',
  event: 'Registration event for this certificate',
  onchain_file_hash: 'File fingerprint anchored on-chain',
  metadata_hash: 'Metadata hash anchored on-chain',
  issuer: 'Authorized issuer at that time',
  finality: 'Block finalized',
  revocation: 'Not revoked',
};
const STATUS_TEXT: Record<CheckStatus, string> = { pass: 'pass', fail: 'fail', pending: 'pending', skipped: 'skipped', unavailable: 'unavailable' };

function render(r: VerifyResult): void {
  const box = $('result');
  const t = STATE_TEXT[r.state];
  $('state').textContent = t.title;
  $('explain').textContent = t.explain;
  $('validity').textContent = r.validity
    ? `Declared validity: until ${r.validity.validUntil} — ${r.validity.expired ? 'expired' : 'in force'} (compared with ${r.validity.comparedWith}). Validity never changes the verification result.`
    : '';
  const list = $('checks');
  list.replaceChildren(
    ...r.checks.map((c) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = CHECK_TEXT[c.id] ?? c.id;
      const s = document.createElement('span');
      s.className = `s ${c.status}`;
      s.textContent = c.reason ? `${STATUS_TEXT[c.status]} (${c.reason})` : STATUS_TEXT[c.status];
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
  box.dataset.tone = t.tone;
  box.dataset.state = r.state;
  box.hidden = false;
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
    progress.textContent = 'The expected identity is not valid JSON.';
    return;
  }
  if (zip && zip.size > DEFAULT_ZIP_LIMITS.maxZipBytes) {
    progress.textContent = 'The Evidence Package is too large (more than 70 MB): it is not a CertiChain package.';
    return;
  }
  btn.disabled = true;
  progress.textContent = 'Verifying…';
  try {
    const result = await verify(
      { zip: zip ? new Uint8Array(await zip.arrayBuffer()) : undefined, file, expected },
      {
        rpcUrls: rpcUrls.length ? rpcUrls : DEFAULT_POLYGON_RPCS,
        onProgress: (done, total) => {
          progress.textContent = `Computing fingerprint… ${Math.floor((done / Math.max(total, 1)) * 100)}%`;
        },
      },
    );
    progress.textContent = '';
    render(result);
  } catch (err) {
    progress.textContent = `Could not verify: ${(err as Error)?.message ?? String(err)}`;
  } finally {
    btn.disabled = false;
  }
}

$<HTMLTextAreaElement>('rpc').value = DEFAULT_POLYGON_RPCS.join('\n');
$<HTMLFormElement>('form').addEventListener('submit', (e) => void onSubmit(e));
