# Phase 2 recovery

The local branch stopped at `9281ef7`, two commits ahead of the GitHub main branch. The next milestone was already in progress in the unstaged working tree. The earlier checkpoint's evidence records 23 browser-driven Canton updates, 20 application security checks, and a separate custom test asset run with 18 commits and 10 expected rejections. The custom asset run released 100 non-redeemable units into the contractor's holding. [Historical proof](PROOF/test-asset-ledger.json)

## Recovered implementation

- Daml 0.5.0 registers each funding policy during bilateral agreement acceptance. Work on a protected milestone requires an accepted lock. Either original party can release it to the contractor after client approval, and an unresolved dispute blocks settlement. The other party must explicitly approve a refund.
- The defined recovery paths cancel unfunded work after the funding deadline, allow recovery of unused locked funds after the agreed abandonment deadline, and restore a lock after an expired refund request. A submitted or disputed milestone cannot be recovered under the unused-work clause.
- The application provides browser controls and party-scoped ledger verification for these transitions. Local SQLite stores sessions, evidence and the command journal. External NGN reports and acknowledgements continue through the separate agreement workflow.

At takeover, none of the eleven RetainFlow LocalNet containers was running. PostgreSQL, Canton and Splice were restarted using the same containers and volumes. The previous Canton shutdown log showed PostgreSQL connection loss and a fatal synchronizer disconnect. The rerun returned HTTP 503 from both app-provider and app-user readiness endpoints during startup. DevNet's public Scan version endpoint returned HTTP 403. The supported DevNet deployment requires an onboarded validator and sponsor connectivity. [Official LocalNet guide](https://docs.canton.network/sdks-tools/development-tools/localnet) · [Official DevNet guide](https://docs.canton.network/appdev/quickstart/deploy-to-devnet)

The retry exhausted host swap and logged sequencer backpressure and backward clock steps. Both participant readiness checks remained unsuccessful, and the three restarted services were stopped with their data volumes intact. The 0.5.0 DAR built, 28 Daml IDE scenarios and two setup fixtures passed, and the local storage suite passed 14 tests. The first IDE rerun timed out before executing scenarios. A retry with two runtime threads passed. The Next.js production build and TypeScript check passed. [Verification summary](PROOF/phase2/recovery-verification.json) · [Daml test output](PROOF/phase2/recovery-ide-tests.txt) · [Storage test output](PROOF/phase2/recovery-storage-tests.txt)

A second LocalNet retry after host memory recovered also failed to bring either participant to readiness. PostgreSQL became healthy, while Canton stayed unhealthy and logged backward clock steps. No LocalNet command was submitted.

The authenticated single-participant sandbox sequenced a mint of 10,000 custom test units at offset 21. The submitting HTTP request timed out before the ledger committed it. The recovery read the committed update and reused that synthetic fixture. The provisioning script now looks for the original mint command after an uncertain response. [Sandbox mint proof](PROOF/phase2/recovery-sandbox-mint.json)

The first browser attempts timed out during navigation and sign-in initialization. A production browser run then signed in with both roles and reached the agreement form, where the funding option was disabled because sign-in omitted the test issuer. Sign-in and session restoration now return the same workspace identity.

After that fix, the browser committed seven ledger updates through the worker's release of 100 custom test units. The next Playwright action timed out on the numbered milestone selector. The ledger index records the successful release independently of that test failure. [Browser release checkpoint](PROOF/phase2/recovery-browser-release.json)

## Standard token proof gate

CIP-0056 V1 allocations can allow unilateral sender withdrawal. CIP-0112 V2 adds a committed allocation mode and defines when funds can be released, cancelled, withdrawn after the settlement deadline, or expired by the registry admin. RetainFlow's custom test asset and the Wallet SDK dependency provide no V2 conformance evidence. [Official Token Standard guide](https://docs.canton.network/appdev/deep-dives/token-standard) · [CIP-0112 committed allocation semantics](https://github.com/canton-foundation/cips/blob/main/cip-0112/cip-0112.md#436-committed-allocations-and-iterated-settlement)

The next network gate is to restore both LocalNet participants, upload and vet the current DAR, and prove the custom flow across those participants. A separate compatibility run must bind a registry-issued committed allocation to the same accepted job, instrument, sender, receiver and amount. Capture the denied premature withdrawal and transition, authorized settlement, recipient holding and mutually agreed cancellation as real ledger updates. Repeat against the target DevNet registry before making interoperability claims.

The first human rehearsal remains the property-owning brother as client and the painter he hires as contractor, each with a separately enrolled identity. Pilot preparation is recorded in the existing plan. Participant consent, production identity, reviewed private storage and funding integration remain separate delivery gates. [Pilot plan](PILOT_PLAN.md)
