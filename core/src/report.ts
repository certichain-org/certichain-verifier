/**
 * report.ts — Informe JSON para máquina (PRD §11.3 último paso, §11.5 modo auditor).
 * Solo datos técnicos: nunca el contenido del archivo (que nunca se lee fuera del navegador).
 */

import type { OnchainClaim } from './chain.ts';
import { EVENT_SIGNATURE, TOPIC0 } from './event.ts';
import type { ExpectedIdentity } from './identity.ts';
import { PROTOCOL, PROTOCOL_VERSION } from './manifest.ts';
import type { VerifyResult } from './verify.ts';

export const VERIFIER_NAME = 'certichain-verifier';
export const VERIFIER_VERSION = '1.2.1';

const host = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return 'invalid-url';
  }
};

export function buildReport(
  r: Omit<VerifyResult, 'report'>,
  ctx: { expected: ExpectedIdentity; claim: OnchainClaim | null; signingKeyId: string | null; rpcUrls: string[]; now: Date },
): Record<string, unknown> {
  const f = r.facts;
  return {
    protocol: PROTOCOL,
    protocol_version: PROTOCOL_VERSION,
    verifier: { name: VERIFIER_NAME, version: VERIFIER_VERSION },
    verified_at: ctx.now.toISOString(),
    state: r.state,
    checks: r.checks.map((c) => ({ ...c })),
    validity: r.validity ?? null,
    // §6.2: dimensión aparte. El email solo aparece si la apertura reproduce el sello firmado.
    email_seal: r.emailSeal
      ? { status: r.emailSeal.status, ...(r.emailSeal.status === 'match' ? { email: r.emailSeal.email } : {}), email_verified_at: r.emailSeal.emailVerifiedAt }
      : null,
    // §6.3. Con `reliable: false`, el resultado de cada archivo no significa nada.
    file_set: r.fileSet
      ? {
          supported: r.fileSet.supported,
          count: r.fileSet.count,
          root: r.fileSet.root,
          file_list: r.fileSet.list,
          reliable: r.fileSet.reliable,
          files: r.fileSet.files.map((f) => ({ name: f.name, sha256: f.sha256, status: f.status })),
        }
      : null,
    facts: {
      certificate_id: ctx.claim?.uci ?? null,
      file_sha256_computed: r.computedFileHash ?? null,
      file_sha256_registered: ctx.claim?.fileHash ?? null,
      metadata_hash_expected: ctx.claim?.metadataHash ?? null,
      signing_key_id: ctx.signingKeyId,
      key_history: ctx.expected.keys.map((k) => k.key_id),
      chain_id: f.chainId ?? ctx.expected.chainId,
      contract_address: ctx.expected.contract,
      transaction_hash: ctx.claim?.txHash ?? null,
      block_number: f.blockNumber ?? null,
      block_timestamp: f.blockTimestamp != null ? new Date(f.blockTimestamp * 1000).toISOString() : null,
      finalized_block: f.finalizedBlock ?? null,
      log_index: f.logIndex ?? null,
      event_signature: EVENT_SIGNATURE,
      event_topic0: TOPIC0,
      issuer: f.issuer ?? null,
      authorized_issuers: ctx.expected.issuers.map((i) => ({ ...i })),
    },
    rpc_endpoints: ctx.rpcUrls.map(host),
  };
}
