# Test vectors — CertiChain-Evidence v1.0

Deterministic vectors for any implementation of the protocol (`docs/PROTOCOL.md`).
They are generated from CertiChain's real evidence code (manifest, metadata hash, Evidence
Package) with `ethers` as an independent ABI encoder:

```
# in the CertiChain repository
npx tsx scripts/b2c/make-verifier-vectors.ts --out <path-to>/certichain-verifier/test-vectors
```

Running the generator again produces byte-identical files.

| Path | Content |
|---|---|
| `identity.json` | Expected identity for these vectors (local chain `31337`, test contract, test issuer, test signing key). **Test keys only.** |
| `files/original.txt` / `files/other.txt` | The registered file and a different one. |
| `packages/valid.zip` | Valid Evidence Package. |
| `packages/valid-with-validity.zip` | Valid package with a declared validity (`2027-06-30`). |
| `packages/tampered-manifest.zip` | One character of `manifest.json` changed (still canonical JSON): signature must fail. |
| `packages/wrong-key.zip` | Signed with a key that is not in the expected key history. |
| `packages/hostile-traversal.zip` | Contains `../evil.txt`: must be rejected before anything is extracted. |
| `rpc/*.json` | Recorded JSON-RPC answers (`eth_chainId`, receipt, block, `finalized` block, `verifyExternalCertificate`). `other-contract` = event emitted by another contract; `revoked` = on-chain status `REVOKED`. |
| `cases.json` | Each case: inputs, the RPC fixture (`null` = network down), optional `now`, and the expected state (and `expired` for validity). |

Every result state of the protocol (§7) has at least one case.
