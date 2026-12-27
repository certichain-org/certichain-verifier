# Test vectors — CertiChain-Evidence v1.0

Deterministic vectors for any implementation of the protocol (`docs/PROTOCOL.md`).
They are generated from CertiChain's real evidence code (manifest, metadata hash, Evidence
Package) with `ethers` as an independent ABI encoder:

```
# in the CertiChain repository
npx tsx scripts/b2c/make-verifier-vectors.ts --out <path-to>/certichain-verifier/test-vectors
```

Running the generator again produces byte-identical files (with the same revision and time zone). The packages from before 1.2.0 are kept
as they were generated then, to show that older evidence keeps verifying.

| Path | Content |
|---|---|
| `identity.json` | Expected identity for these vectors (local chain `31337`, test contract, test issuer, test signing key). **Test keys only.** |
| `files/original.txt` / `files/other.txt` | The registered file and a different one. |
| `packages/valid.zip` | Valid Evidence Package. |
| `packages/valid-with-validity.zip` | Valid package with a declared validity (`2027-06-30`). |
| `packages/tampered-manifest.zip` | One character of `manifest.json` changed (still canonical JSON): signature must fail. |
| `packages/wrong-key.zip` | Signed with a key that is not in the expected key history. |
| `packages/valid-email-sealed.zip` | Valid package whose manifest seals the account email (§6.2), with the opening in `verification-proof.json`. |
| `packages/email-sealed-no-opening.zip` | Same registration, downloaded without the email (no opening). |
| `packages/email-opening-tampered.zip` | The email of the opening changed (the signed manifest is untouched): the seal must not match, and the file proof stays valid. |
| `email-seal.json` | The fixed vector of the email-seal formula (§6.2). |
| `packages/hostile-traversal.zip` | Contains `../evil.txt`: must be rejected before anything is extracted. |
| `packages/group-*.zip` | The same registration of a group of 5 files (§6.3): complete, to share (no list), to share with the proofs of files 1 and 5, and with an altered list. |
| `files/group/*.txt`, `files/group-card.json` | The 5 files and the group card. |
| `lists/group.txt`, `lists/group-reordered.txt` | The File list, and the same files in another order (must not be accepted). |
| `lists/group-proofs.json` | Proofs file for file 2, without a package. |
| `file-set.json` | The fixed vector of the group formula (§6.3), with every inclusion proof. |
| `rpc/*.json` | Recorded JSON-RPC answers (`eth_chainId`, receipt, block, `finalized` block, `verifyExternalCertificate`). `other-contract` = event emitted by another contract; `revoked` = on-chain status `REVOKED`. |
| `cases.json` | Each case: inputs, the RPC fixture (`null` = network down), optional `now`, and the expected state (and `expired` for validity, `email_seal` for the account email seal, `file_list` and `files_in_set` for groups). |

Every result state of the protocol (§7) has at least one case.
