# certichain-verifier

Independent, open source verifier for **CertiChain Evidence Packages**.

It answers one question — *is this the file that was registered, and is the registration real?* —
without trusting CertiChain: the file is hashed on your device, the signed manifest is checked
against CertiChain's published key history, and the blockchain is queried directly through an RPC
endpoint you choose. If CertiChain disappeared tomorrow, this still works.

- `core/` — TypeScript verification library (no backend, no `ethers`; only `@noble/hashes`,
  `@noble/curves` and `fflate`).
- `web/` — a single self-contained HTML page (no CDN, strict CSP) built from `core/`.
- `test-vectors/` — valid and deliberately tampered packages, with recorded RPC answers.
- `docs/PROTOCOL.md` — the CertiChain-Evidence v1.0 specification.

## For everyone: verify in 3 steps

1. Download **`certichain-verifier.html`** from the
   [latest release](https://github.com/certichain-org/certichain-verifier/releases/latest)
   — or use the copy included in your Evidence Package (`verifier/certichain-verifier.html`).
2. Open it in any browser (double-click; it works from disk, nothing to install).
3. Choose the Evidence Package (`.zip`) and the original file, and press **Verify**.

**A group of files?** One registration can cover up to 750 files. Choose the package and any of its files, one or many: the page
shows the result of each one. If the package was downloaded from the public page of the registration, it does not contain the list of files; add the File
list (`.txt`) that the holder can give you.

The page explains each result and what it does (and does not) prove. It is available in English, Español,
Deutsch and Français.

**Is it authentic?** Compare its SHA-256 with the one published in the release (`SHA256SUMS`):
Windows `certutil -hashfile certichain-verifier.html SHA256` · macOS `shasum -a 256 certichain-verifier.html` ·
Linux `sha256sum certichain-verifier.html`. If they match, it is exactly the published code.

## Build it yourself

```
npm ci
npm run build:web
```

Open `dist/certichain-verifier.html` (it works from disk), choose the Evidence Package (`.zip`)
and the original file, and press **Verify**. The build prints the page's SHA-256: two builds of the
same commit produce the same hash.

## Use your own RPC node

Under **Advanced**, replace the endpoints (one per line, tried in order). By default three public
Polygon endpoints are used; a public provider can see your IP address and which transaction you
check. Any Polygon PoS JSON-RPC endpoint that supports the `finalized` block tag works.

## Use the library

```ts
import { verify } from './core/src/index.ts';

const result = await verify(
  { zip: zipBytes, file: originalFileBlob },
  { rpcUrls: ['https://your-node.example'] },
);
result.state;   // 'VALID_MATCH' | 'MISMATCH' | 'INVALID_PROOF' | 'UNVERIFIED' | 'BLOCKCHAIN_UNAVAILABLE' | 'MATCH_CHAIN_NOT_REFRESHED'
result.checks;  // every individual check, with a reason code on failure
result.report;  // machine-readable JSON report (auditor mode)
result.fileSet; // only for a group of files (PROTOCOL §6.3): the result of each file. Pass them in `files`
result.emailSeal; // optional account email seal (PROTOCOL §6.2): 'match' | 'mismatch' | 'not_included' | 'unverified'
```

The expected identity (chain, contract, issuer wallets, signing keys) is built in
(`core/src/identity.ts`, `docs/PROTOCOL.md` §3) and is never taken from the package.

## Develop

```
npm test                         # all tests, offline (recorded RPC answers)
VERIFIER_LIVE_RPC=1 npm test     # also checks a real mainnet registration
npm run typecheck
```

Test vectors are generated from CertiChain's real evidence code; see `test-vectors/README.md`.

## License

MIT — see `LICENSE`.
