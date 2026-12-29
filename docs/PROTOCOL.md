# CertiChain-Evidence protocol — version 1.0

This document specifies how a CertiChain file registration is proven and how anyone can verify
it **without trusting CertiChain's servers**. The reference implementation is `core/` in this
repository.

## 1. What is registered

A person registers the **SHA-256 fingerprint** of a file. The file itself is never uploaded.
CertiChain anchors, in one Polygon transaction per file, the fingerprint and a hash of the
non-personal metadata, then signs a manifest describing the registration.

Certificate IDs have the form `CC-` followed by 16 uppercase hex characters (`^CC-[0-9A-F]{16}$`).

## 2. Canonical JSON

All signed and hashed JSON uses **RFC 8785 (JCS)**, UTF-8 encoded. Version 1.0 only uses objects,
arrays, strings, booleans, `null` and integers (safe integers, no fractions, no exponents).

## 3. Expected identity (published, never taken from the package)

| Item | Value |
|---|---|
| Network | Polygon PoS |
| Chain ID | `137` |
| Registry contract (B2C instance, UUPS proxy) | `0x7397DAa4150539E8a0Ee65EF6A04F149EDd34644` |
| Event | `ExternalCertificateRegistered(bytes32,string,address,bytes32,bytes32,string,uint48)` |
| `issuerType` in the event | `CERTICHAIN_B2C` |

**Authorized issuer wallets (history).** An event is accepted only if its `issuer` is listed here
for the network and contract **and** the block timestamp falls inside `[valid_from, valid_to)`.

| Address | Chain | Contract | valid_from | valid_to |
|---|---|---|---|---|
| `0xE46B3ecb0ea056641258428ce2a5b0b395056027` | 137 | `0x7397…4644` | 2026-11-20T00:00:00Z | — |

**Manifest signing keys (history).** Ed25519. `key_id` = `ed25519:` + the first 16 hex characters
of the SHA-256 of the key's DER SubjectPublicKeyInfo.

| key_id | Public key (PEM) | valid_from | valid_to |
|---|---|---|---|
| `ed25519:c6b3334ff402a4dd` | `MCowBQYDK2VwAyEAqwIWelDH6QItmBmzqNW2US1g2359glRSWBEMwSX/rxw=` | 2026-11-20T00:00:00Z | — |

Rotation: the current entry gets a `valid_to` and a new entry is **added**; entries are never
removed, so older evidence keeps verifying with the key or wallet of its time. A key marked
`COMPROMISED` is rejected at every time. CertiChain also publishes this history at
`https://certichain.org/.well-known/certichain-keys.json`; the values in this document (and in
`core/src/identity.ts`) are the verifier's own reference.

## 4. On-chain record

One transaction per file calls `registerExternalCertificate(uci, fileHash, metadataHash, "CERTICHAIN_B2C")`
and emits:

```
event ExternalCertificateRegistered(
  bytes32 indexed uciHash,      // keccak256(utf8(uci))
  string  uci,
  address indexed issuer,
  bytes32 fileHash,             // SHA-256 of the file
  bytes32 metadataHash,         // §5
  string  issuerType,           // "CERTICHAIN_B2C"
  uint48  timestamp             // block timestamp
)
```

Current status (revocation) is read with the view
`verifyExternalCertificate(string uci) returns (bool exists, uint8 status, bytes32 fileHash, bytes32 metadataHash, bytes32 issuerTypeHash, uint48 issuedAt, address issuer)`;
`status` `0` = ACTIVE, `1` = REVOKED.

## 5. Metadata hash (no personal data)

```
metadataHash = SHA-256( JCS({
  "protocol": "CertiChain-Evidence",
  "protocol_version": "1.0",
  "certificate_id": <uci>,
  "integrity": { "algorithm": "SHA-256", "hash": <file sha256, 64 lowercase hex> },
  "size_bytes": <integer>,
  "declared_validity": { "valid_until": "YYYY-MM-DD" }      // only if a validity was declared
}) )
```

## 6. Evidence Package (`{UCI}.zip`)

Exactly these paths, plus the optional one marked below (the original file is never included):

| Path | Content |
|---|---|
| `manifest.json` | The JCS bytes that were signed (§6.1). |
| `signatures/manifest.sig` | `{ algorithm: "Ed25519", key_id, canonicalization: "RFC8785-JCS", protocol_version, signed_at, signature (base64) }` |
| `keys/key-history.json` | Signing keys published at signing time (informative; the verifier uses §3). |
| `blockchain-proof.json` | Chain ID, contract, transaction, block, log index, issuer, event ABI and expected values. |
| `verification-proof.json` | Machine-readable verification steps. |
| `certificate.pdf` | Human-readable certificate. **Not a source of truth.** |
| `README.html` | Plain-language instructions. |
| `verifier/certichain-verifier.html` | **Optional (package v1.1).** This open source verifier itself, so the package can still be checked if CertiChain and GitHub disappeared. Its SHA-256 can be compared with the published release. It is **never** used to decide anything: the result is the same with or without it. |

The signed manifest (§6.1) does not change between package v1.0 and v1.1: v1.1 only allows the optional
verifier file above. A v1.0 verifier rejects a v1.1 package (`unknown_path`); use this version or later.

Verifiers must read the archive defensively: reject any other path (including `..`, absolute paths,
backslashes, directories), duplicate names, more than 32 entries, more than 64 MiB uncompressed,
an expansion ratio above 200:1 per entry, or an entry whose size differs from the declared size.

### 6.1 Manifest

```
{
  "protocol": "CertiChain-Evidence", "protocol_version": "1.0",
  "certificate_id": "CC-…",
  "file": { "name", "extension", "mime_type", "detected_type", "size_bytes" },
  "integrity": { "algorithm": "SHA-256", "hash": "<64 lowercase hex>" },
  "blockchain": { "network", "chain_id", "contract_address", "transaction_hash", "block_number", "block_timestamp" },
  "registration": { "status": "finalized", "registered_at" },
  "verification_url": "https://certichain.org/verify/CC-…",
  "declared_validity": { "valid_until": "YYYY-MM-DD" },     // optional
  "account_email": { "scheme", "commitment", "email_verified_at" },  // optional (§6.2)
  "file_set": { "schema", "count", "root", "total_bytes" }           // optional (§6.3)
}
```

`manifest.json` must be in canonical form (parsing and re-canonicalizing yields the same bytes).
The manifest is signed **once**, after the block is final, and never re-signed.
Verifiers must accept fields they do not know: optional blocks (such as `declarant` or `account_email`)
were added without changing `protocol_version`.

### 6.2 Account email seal (optional)

If the account holder enabled it before registering, the signed manifest carries a **commitment** to the
email of the account that made the registration. The manifest never contains the email:

```
"account_email": {
  "scheme": "CertiChain-Email-Commitment-v1",
  "commitment": "<64 lowercase hex>",
  "email_verified_at": "<ISO-8601 UTC>"        // when the account proved control of the email
}

commitment = SHA-256( UTF-8(scheme) || 0x00 || UTF-8(certificate_id) || 0x00 || salt || UTF-8(email) )
```

`salt` is 32 random bytes, different for every registration, so two registrations by the same email
cannot be linked, and the email cannot be guessed from the commitment. The email is used exactly as the account
stored it.

The **opening** travels only in the package the account holder downloads (and only if they choose so),
inside `verification-proof.json`, which is **not** signed:

```
"account_email_opening": { "scheme": "CertiChain-Email-Commitment-v1", "email": "…", "salt": "<64 lowercase hex>" }
```

The opening is credible only because it reproduces the signed commitment. A verifier reports, apart
from the result state (§7):

| Result | Meaning |
|---|---|
| `match` | The opening reproduces the signed commitment: the registration was made from an account that controlled this email. |
| `mismatch` | The package carries an opening that does not reproduce it. The email must not be shown. |
| `not_included` | The registration has a sealed email, but this package does not carry the opening. |
| `unverified` | The manifest signature did not verify (or the block is malformed): the seal cannot be trusted. |

The email seal **never changes the result state** (like the declared validity). It proves control of an
email account at registration time; it does **not** verify a person's civil identity. Fixed vector:
`test-vectors/email-seal.json`.

### 6.3 Groups of files (optional)

One registration can cover a **group of up to 750 files** with a single fingerprint. What is registered is the
SHA-256 of the *group card*, a short canonical JSON text with the number of files and the root of a hash tree:

```
secret_i = HMAC-SHA-256(key, UTF-8("CertiChain-FileSet-Leaf-v1") || 0x00 || i as 4 bytes big-endian)     // i starts at 0
leaf_i   = SHA-256(0x00 || secret_i || SHA-256(file i))
node     = SHA-256(0x01 || left || right)        // tree shape of RFC 6962: a node without a pair moves up unchanged
card     = {"count":<n>,"root":"<64 lowercase hex>","schema":"CertiChain-FileSet-v1"}
integrity.hash = SHA-256(UTF-8(card))            file.size_bytes = length of card in bytes
```

`key`, `secret_i`, `SHA-256(file i)` and every node enter these hashes as their raw 32 bytes, never as hex text.
`key` is 32 random bytes, different for every group. The secret of each leaf prevents whoever receives the proof of one
file from testing whether another file they own is in the group.

The signed manifest carries `file_set: { schema, count, root, total_bytes }`. The card rebuilt from `count` and `root` must
give `integrity.hash`; otherwise the manifest is invalid. `total_bytes` is declared by the registrant. A manifest with an
unknown `schema` is **not** invalid: the verifier reports that it cannot read the group (`UNVERIFIED`). The limit of 750 files is
part of `CertiChain-FileSet-v1`: a larger limit needs a new schema.

**Evidence that a file is in the group.** None of these is signed. They count only because they reproduce the registered
fingerprint, and a verifier must discard them if they do not:

1. `file_set_list` in `verification-proof.json` (only in the holder's package): `{ key, name, files: [{ path, size, sha256 }] }`, in order.
   `name`, `path` and `size` are informative and may be `null` if the holder left the names out.
2. The **File list**, a UTF-8 text file:

   ```
   CertiChain-FileList-v1
   # any free text, in any language
   key: <64 hex>
   files: <n>
   1<TAB><sha256><TAB><size in bytes><TAB><path>
   …
   ```

   Files are numbered from 1, consecutively. Every line that is not `key:`, `files:` or a numbered file is free text and is
   ignored. Readers should accept a BOM, UTF-16, any line ending, spaces instead of tabs, and hex in either case. The whole list is
   rejected if the first line is missing, `key:` or `files:` is missing or repeated, the numbering has a gap, or the total differs.
   A reader may refuse files larger than 2 MiB.
3. `file_set_proofs` in `verification-proof.json`: `[{ sha256, proof }]`, where
   `proof = { schema, index, count, secret, path }` and `path` goes from leaf to root. Verify it with the inclusion algorithm
   of RFC 9162 §2.1.3.2: the side of each hash follows from `index` and `count`, never from the presenter. Then rebuild the card with
   `count` and the resulting root. Unknown keys are ignored. If a `sha256` appears more than once, one valid proof is enough.
4. A **proofs file** (JSON) that replaces the package when the holder hid their details:

   ```
   { "format": "CertiChain-FileSetProofs-v1", "certificate_id",
     "file_set": { "schema", "count", "root" },
     "declared_validity": { "valid_until" },                              // only if declared
     "blockchain": { "transaction_hash", "block_number", "block_timestamp" },
     "file_set_proofs": [ … ] }
   ```

   The registered fingerprint and its size are recomputed from the card. It has no signature, so the blockchain must confirm it, on
   the chain and contract the verifier expects (§3). `blockchain` may also carry `chain_id` and `contract_address`; they are
   informative. A later version of `format`, or an unknown `schema`, is not invalid: the verifier cannot read it (`UNVERIFIED`).

**Result of each file:**

| Result | Meaning |
|---|---|
| `match` | Proven to be in the group (or it is the group card itself). |
| `not_in_set` | A list that reproduces the registered fingerprint is available, and the file is not in it. |
| `undetermined` | No valid list or proof: it cannot be known. **A verifier must never report this as a mismatch.** |
| `unreadable` | The file could not be read. |

Result state (§7): any `not_in_set` → `MISMATCH`; otherwise any `undetermined` or `unreadable` → `UNVERIFIED`; all `match` → as for a
single file. If neither the manifest signature nor the blockchain event was verified, those two states
become `BLOCKCHAIN_UNAVAILABLE` (the second one only if the network could not be reached), and the result of each file must not be presented as proven.

The fingerprints prove the **content** of each file. Names, folders and sizes are informative: changing them in a list goes
unnoticed. The registration does not show that the group is complete. Verifiers 1.0.0 and 1.1.0 accept the package of a group
but only recognize the group card as the original. Fixed vector: `test-vectors/file-set.json`.

## 7. Verification algorithm

1. Read the package safely (§6).
2. Parse the manifest; require `protocol` and `protocol_version`; validate every field.
3. Verify the Ed25519 signature over the exact bytes of `manifest.json` with the key whose `key_id`
   matches and whose validity period covers `signed_at`. The signature cannot predate the anchoring
   it describes: `blockchain.block_timestamp` (checked against the real block in step 6) must be
   ≤ `signed_at`. A retired key therefore cannot sign evidence anchored after its retirement, while
   evidence anchored under an old key and signed after a rotation with the new key stays valid.
4. Compute the SHA-256 of the original file locally and compare with `integrity.hash`. For a group of files, apply §6.3 to
   each file.
5. Recompute `metadataHash` (§5) from the manifest.
6. Query an RPC endpoint of your choice: `eth_chainId` must be the expected chain; the receipt must
   exist with `status = 1`, be in the declared block (number, hash and timestamp); exactly one log
   from the expected contract with the event's `topic0` and `topics[1] = keccak256(uci)`, whose
   `uci`, `fileHash`, `metadataHash` and `issuerType` match; the issuer must be authorized at the
   block time (§3).
7. Finality: the block number must be ≤ the `finalized` block (otherwise: included, pending finality).
8. Current status: `verifyExternalCertificate(uci)` must say `exists`, `status = ACTIVE` and the same hashes.

### Result states

| State | Meaning |
|---|---|
| `VALID_MATCH` | File, manifest signature and blockchain proof pass (finality may be `pending`). |
| `MISMATCH` | The only failure is the file fingerprint: this is not the registered file. |
| `INVALID_PROOF` | Package, manifest, signature, transaction, event, issuer, revocation or identity fails. |
| `UNVERIFIED` | Not enough data to conclude (no file, no certificate data). |
| `BLOCKCHAIN_UNAVAILABLE` | The network could not be reached and nothing local supports the result. **Not proof of invalidity.** |
| `MATCH_CHAIN_NOT_REFRESHED` | Offline cryptographic check passed (file + signed manifest); blockchain status not refreshed. |

A network failure never produces `INVALID_PROOF`. A **declared validity** is reported separately
(`in force` / `expired`, inclusive date, UTC) and never changes the state. Neither does the **account
email seal** (§6.2).

When the certificate holder hid their file details, the public page verifies the file and the
on-chain record using public, non-personal data (§5); the manifest signature is then reported as
`skipped` and can be verified with the Evidence Package.

## 8. Privacy of verification

The file is hashed locally and never transmitted. Querying a public RPC reveals to that provider
the visitor's IP address and the transaction being checked; use your own node to avoid it.
