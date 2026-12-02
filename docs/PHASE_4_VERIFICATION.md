# Phase 4 standard-token checkpoint

Work started on clean local and remote `main` at `77d70c19d74e16dc62b332e83b449f2320783ba1`. [Phase 3](PHASE_3_VERIFICATION.md) preserves the two-participant custom-funding browser proof and the separate 5-update CIP-0112 registry lifecycle. The first pilot still pairs the property-owning client with the painter he hires.

## Contract candidate

- `RetainFlow.Agreement` 0.6.0 adds an optional standard-token policy covering registry administrator, instrument and deadline. Custom contracts remain available and the live browser continues to use its original custom-asset configuration.
- `RetainFlow.StandardFunding` 0.1.0 reuses the accepted agreement, one-time registration, activation and completion records. The client proposes standard funding, and the contractor independently accepts. Activation checks both registry-signed committed allocations against the exact registered agreement, settlement CID, parties, amount, transfer sides, registry, instrument, executor and deadline.
- The settlement choice requires approved work on the current agreement and calls the registry factory and agreement completion within one transaction. Refund proposal and acceptance are separate choices. Unresolved disputes block both release and refund. Work submission requires live allocations through the standard gate.
- The proposed executor is a separate Canton external party provisioned with a one-use bootstrap signature. It holds no business role. The intended model requires keeping its signing material and topology control outside application operators and both business parties. Canton authorization and registry bypass checks are still pending. Independently prove this property before enabling browser operations.

The standard package compiled with SDK/runtime 3.6.3, LF 2.1, and the allocation V2, holding V2 and metadata V1 interface DARs from pinned Splice 0.9.4. The extraction script checks SHA-256 before use. The candidate build package ID is `1a919beac20d21b4b1b3b5c393097f616a28b3ab136bfce47253c14cc8ded892`. The proof harness uses the installed Canton Wallet SDK 1.7.0 for external signing and loopback LocalNet only. [Canton Token Standard](https://docs.canton.network/appdev/deep-dives/token-standard) · [CIP-0112 committed allocations](https://github.com/canton-foundation/cips/blob/main/cip-0112/cip-0112.md#436-committed-allocations-and-iterated-settlement) · [Splice V2 API](https://docs.global.canton.network.sync.global/app_dev/api/splice-api-token-allocation-v2/Splice-Api-Token-AllocationV2.html)

## Executed checks and evidence

- Before contract changes, the 0.5.0 build and all 28 Daml IDE scenarios plus two fixtures passed. After the change, the 0.6.0 build and the same 28 scenarios and two fixtures passed. SQLite passed 14 tests, TypeScript passed, and Playwright's suite discovery found the three browser specs without loading the SQLite test file. [IDE baseline](PROOF/phase4/ide-baseline.json) · [IDE regression](PROOF/phase4/ide-regression.txt)
- The stopped Canton container was restarted with both named volumes retained. App Provider (port 23975) and App User (port 22975) returned HTTP 200. Phase 3 records the distinct retained node identities. [Participant identities](PROOF/phase3/participants.json)
- The phase 4 two-participant browser agreement journey passed with 23 updates, including corrections, disputes, payment reporting and private audit. The first Phase 4 funding and API security runs timed out while checking connectivity and the anonymous API response respectively. The API security retry passed all 20 checks after fixing proof-directory setup. With the milestone selector scoped to the new agreement, the funded retry reached confirmed custom release and accepted the second funding offer. It then returned HTTP 409 `NOT_SEQUENCED_TIMEOUT` when the client proposed the refund. The complete funded browser proof remains the Phase 3 run. [Funded retry](PROOF/phase4/custom-funding-browser-retry.json) [API checks](PROOF/phase4/api-security-results.json) [Agreement update IDs](PROOF/phase4/agreement-browser-updates.json)
- Inspected real desktop 1440 px, tablet 834 px and phone 390 px work-review captures from that browser run. The phone test checked horizontal overflow. [Desktop](PROOF/phase4/screenshots/desktop-work-review.png) · [Tablet](PROOF/phase4/screenshots/tablet-work-review.png) · [Phone](PROOF/phase4/screenshots/mobile-work-review.png)
- New integrated standard-token run recorded zero updates, zero denials and zero holding changes. Both validator Scan Proxies returned HTTP 500 on registry metadata. Splice reported connection refused on its internal Scan listener at port 5012 even while validator readiness was HTTP 200. The script stopped before allocating or tapping any test asset. A retained-container restart reached Scan initialization, then logs showed database instance-lock loss and validator initialization failure. Splice exited with code 1 and both registry proxies refused connections. [Integrated attempt](PROOF/phase4/standard-attempt.json) · [Retry](PROOF/phase4/standard-retry.json) · [Registry after exit](PROOF/phase4/registry-after-exit.json)
- The DevNet metadata endpoint returned HTTP 200 and reported Splice 0.10.4, migration 1. The public unauthenticated Scan version request returned an AWS load balancer HTTP 403 without an authentication challenge. That response does not establish the exact rule. The official guide requires a sponsor and VPN for DevNet onboarding. There were zero DevNet transactions. [Endpoint evidence](PROOF/phase4/devnet-access.json) · [Official DevNet onboarding](https://docs.canton.network/appdev/quickstart/deploy-to-devnet)

## Reproduction

Run from the existing worktree, with the retained LocalNet and the private synthetic demo directory. The standard-token harness is a test-only entry point.

```sh
python3 scripts/localnet.py status
python3 scripts/localnet.py ready
npm run contracts:build
npm run contracts:test
node --test tests/storage.test.mjs
npm run typecheck
bash scripts/prepare-standard-contracts.sh
RETAINFLOW_DAML_PACKAGE=standard bash scripts/dpm.sh build
node scripts/localnet-registry.mjs
node scripts/localnet-standard-milestone.mjs
npm run test:e2e
```

## Release gate

CIP-0112 authorizers can withdraw after the deadline, and registry administrators can expire allocations under the registry's rules. RetainFlow rejects activation if the registry reports expiry earlier than the agreed deadline. Registry-side expiry still needs reconciliation to prevent the app from showing stale funding. Partial funding, expired cancellation and cross-participant transaction recovery also need live evidence.

Restore Scan discovery and replay the two-party settlement and bilateral refund through the ledger harness. Verify both parties' transaction views, the new spendable contractor holding and the restored client holding, and direct attempts to bypass the executor, dispute and consent rules. Then enable the funded milestone controls through the application's authenticated routes and run the browser workflow. The browser currently offers the Phase 3 custom test-unit rail.
