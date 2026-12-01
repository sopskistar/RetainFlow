# Executed verification

The [Phase 2 recovery record](PHASE_2_RECOVERY.md) covers the later 0.5.0 build and verification. The sections below describe the 0.4.0 checkpoint and preserve its environment and transaction history.

2026-11-26/27. Synthetic data only. No real payment, bank transfer, Canton Coin transfer, live pilot or public deployment occurred. The custom test units below have no monetary value.

## Current Daml package 0.4.0

`python3 scripts/checkpoint.py`: build exit 0, IDE test exit 0. **18 scenarios passed, plus the setup fixture (19 declarations).** Nine templates created; all 23 business choices exercised. Nine implicit Archive choices were not exercised, so total choice coverage is **71.9%**, not 100% branch coverage. [Build](PROOF/build.txt), [IDE results](PROOF/ide-tests.txt), [commands/DAR digests](PROOF/checkpoint.json).

Coverage includes bilateral authority, expiry/invalid terms, correction history, dispute blocking/response, payment report rejection, stale/double transitions, separate-party joint proposals, test-unit locking/release/refund, unauthorized mint/reclaim/release, privacy and wrong-job binding. Compiler warnings remain for legacy multi-party submit helpers and shared production/test packaging; no warning-free claim.

Canton's upgrade checker rejected required/reordered origin fields. The corrected optional fields append to records, and versions 0.3/0.4 uploaded with upgrade checks enabled. New job identity uses original Proposal CID, not display name. No legacy-record migration is claimed.

## Actual test-unit protection on Canton

[Raw authenticated proof](PROOF/test-asset-ledger.json): **18 committed transactions and 10 expected rejected commands**, passed. Issuer minted 175 non-redeemable custom units; the accepted 100-unit lock released atomically into the contractor holding and receipt. Final authorized holdings: client 75 / contractor 100. Wrong-party mint, double source use, self-acceptance, client-only refund, premature/contractor/outsider release, wrong-job release, disputed release and duplicate release failed. An outsider query returned no funded lock. Client and worker resolution submissions used their distinct least-privilege users.

Actual release update ID: `122092c64a9d0dfd6ed13732128dfded32f581fd500fc2bd2315f199cb9c304193d7`.

This is a custom test-asset implementation, **not Token Standard, test CC, NGN settlement or guaranteed payment**. Client still initiates release after approval; unresolved disputes can lock units. Bilateral refund is IDE-tested, not independently executed by two humans. The trusted proof harness controls the development issuer and is not a wallet.

The initial test-asset run performed a real release but failed its next assertion by expecting a private recipient holding event in the client's response. [Failed run preserved](PROOF/test-asset-initial-visibility-failure.json). Corrected proof verifies the receipt-linked holding via the issuer's authorized query. The failed run is not counted as a complete pass.

## Authentication and browser

[Actual authenticated boundary checks](PROOF/authenticated-boundaries.json): unauthenticated request 401; client ledger-end/own-rights reads 200; client requests for worker data and worker `actAs` 403. Native four-minute token TTL enforced; development issuer refreshes fixed-role tokens. This is one trusted host, not an external IdP or independent hardware signing.

The Next production build compiled and typechecked; [raw build](PROOF/app-build.txt). The [Playwright suite](PROOF/browser-results.json) passed **2/2 tests**. The separate-account browser journey committed **23 actual Canton updates**, retained in [raw event/update results](PROOF/browser-ledger-updates.json). It covered proposal, worker acceptance, separately accepted amendment, three work/review/payment-report/acknowledgement chains, correction/revision, dispute/response/separate resolution, joint closure, SHA256-verified private evidence download and audit export. No browser JS errors occurred in that journey. Final update: `1220dcf1e549792e9b45a669a88cb1e6c18f362bf287940f13fcb2bac504ff470f84`.

The [BFF security test](PROOF/api-security-results.json) passed **20 checks**: anonymous and CSRF denial, distinct identity, no-store response, forged party fields bound to the server-selected client, identical request returning the same actual update ID, modified replay conflict, role/Archive denial, oversized JSON and fake JPEG rejection, withdrawal and logout invalidation. This does not prove crash-safe retry recovery.

[Desktop](PROOF/screenshots/desktop-work-review.png), [tablet](PROOF/screenshots/tablet-work-review.png), [phone](PROOF/screenshots/mobile-work-review.png) work-review screenshots were captured and visually inspected. Reduced motion was enabled; phone document overflow assertion passed. Final audit presentation, keyboard entry, native disclosure, three-size overflow, sampled contrast (16.70:1 / 6.92:1) and injected amendment-error recovery passed; see [visual QA](VISUAL_QA.md) and [raw result](PROOF/visual-qa.json). Production dependency audit returned zero known vulnerabilities ([raw npm result](PROOF/npm-audit-production.json)); this is not proof of production security. Failures fixed before the passing run include accessible form names, canonical loopback URL/Origin mismatch, expired development credentials and test synchronization against committed responses. Passwords were rotated after a generated credential appeared in a local failure diagnostic; no real credentials were used.

## Historical 0.1 baseline

The earlier unauthenticated trusted single-participant sandbox ran all 13 original scenarios plus setup. [Sandbox script output](PROOF/sandbox-script-tests.txt), [summary](PROOF/sandbox-script-summary.json). A separate [JSON API run](PROOF/ledger-api-run.json) committed **19 transactions** with **14 expected rejections** through three milestones, correction, dispute, external payment reporting/acknowledgement and closure. The harness supplied both actors for bilateral choices; it was not two authenticated human sessions. Its first Int serialization failure is [retained](PROOF/ledger-api-initial-serialization-failure.json).

That node was stopped; these are retained records of actual past execution, not currently queryable persistent state. Historical commands are not appropriate for the current authenticated node.

## Work open at the 0.4.0 checkpoint

Full multi-validator Splice LocalNet, DevNet/MainNet, standard Token Standard allocations/wallets, production identity and durable recovery/storage, guaranteed payment/liveness, app-integrated test funding/refund and consented brother/worker validation remain open. No GitHub CI execution, hosting deployment, customer feedback or video render is claimed.
