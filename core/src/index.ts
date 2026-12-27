/**
 * certichain-verifier core — API pública (CertiChain-Evidence v1.0, docs/PROTOCOL.md).
 */

export { verify, decideState, evaluateValidity } from './verify.ts';
export type { VerifyInput, VerifyOptions, VerifyResult, VerifyState, PresentedCertificate, FileInput, Validity } from './verify.ts';
export { buildReport, VERIFIER_NAME, VERIFIER_VERSION } from './report.ts';
export { checkOnchain } from './chain.ts';
export type { OnchainClaim, OnchainFacts, OnchainResult } from './chain.ts';
export { createRpcClient, RpcUnavailableError } from './rpc.ts';
export type { RpcClient, RpcOptions } from './rpc.ts';
export { DEFAULT_IDENTITY, DEFAULT_POLYGON_RPCS, B2C_REGISTRY_POLYGON, POLYGON_MAINNET_CHAIN_ID } from './identity.ts';
export type { ExpectedIdentity, IssuerRecord } from './identity.ts';
export { readEvidenceZip, ZipError, EVIDENCE_PATHS, OPTIONAL_EVIDENCE_PATHS, DEFAULT_ZIP_LIMITS } from './zip.ts';
export { parseManifest, ManifestError, onchainMetadataHash, computeMetadataHash, PROTOCOL, PROTOCOL_VERSION, UCI_RE } from './manifest.ts';
export type { Manifest } from './manifest.ts';
export { verifyManifestSignature } from './signature.ts';
export type { SignatureFile, SignatureCheck } from './signature.ts';
export { keyIdFromPem, selectKey } from './keys.ts';
export type { KeyRecord } from './keys.ts';
export { sha256Stream, sha256Hex, CHUNK_BYTES } from './sha256.ts';
export { canonicalize } from './jcs.ts';
export { EVENT_SIGNATURE, TOPIC0, ISSUER_TYPE } from './event.ts';
export { CHECK_ORDER } from './types.ts';
export { checkEmailSeal, emailCommitment, EMAIL_SEAL_SCHEME } from './email-seal.ts';
export type { EmailOpening, EmailSealResult } from './email-seal.ts';
export {
  FILE_SET_SCHEMA,
  FILE_LIST_FORMAT,
  FILE_LIST_MAX_BYTES,
  FILE_SET_PROOFS_FORMAT,
  FILE_SET_MAX_FILES,
  fileSetCard,
  fileSetHash,
  hashOfFileSet,
  listFromPackage,
  parseFileList,
  verifyFileInSet,
} from './file-set.ts';
export type { FileInSet, FileInSetStatus, FileList, FileSetProof, FileSetResult } from './file-set.ts';
export type { Check, CheckId, CheckStatus } from './types.ts';
