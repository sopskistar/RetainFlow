# Phase 3 verification

The Phase 2 checkpoint at `684f8bb` proved the funded painting workflow on the authenticated single-participant sandbox. Phase 3 uses the same RetainFlow app, DAR and two pilot roles. The property-owning brother commissions the work, and his hired painter accepts the agreement and submits the evidence.

## LocalNet recovery

The retained startup logs showed PostgreSQL lock and connection loss, incomplete package metadata initialization and backward host clock steps. An initial Compose restart brought both Ledger APIs up, but the App User validator then exited after it failed to bootstrap its connection to the local Super Validator Scan. The App Provider DAR upload returned HTTP 503 on the first attempt.

The project wrapper now starts the three core services in Compose dependency order, checks the final PostgreSQL TCP listener and probes the two Ledger APIs independently. The prior socket health check could accept PostgreSQL's temporary initialization server. The retry raised the CPU limit to three cores per JVM and used larger heaps to give package and Scan initialization more room. The original `retainflow-localnet_postgres` and `retainflow-localnet_domain-upgrade-dump` volumes stayed attached.

App Provider on port 23975 and App User on port 22975 each returned HTTP 200 on readiness, identity and ledger-end queries. Their participant IDs differ. RetainFlow's DAR upload completed on both Ledger APIs. The app now uses the pinned LocalNet's 30-second command-deduplication limit and bounds any resubmission by that interval. The funded browser test requires distinct participant IDs when LocalNet is selected and checks shared ledger update IDs and funding receipts from both role-scoped views. [Participant evidence](PROOF/phase3/participants.json)

The first browser run committed the proposal. Its one-shot cross-participant refresh ran before the recipient view had caught up. A later authenticated read on each participant returned the same proposal contract. The test now waits for the most recent shared update to be visible through the receiving participant's Ledger API before refreshing the workspace.

The replay passed with 11 committed business updates visible through both role-scoped Ledger APIs. Separate browser sessions accepted the agreement and test-funding reservation, submitted work, approved it, released 100 custom test units to the contractor, and returned a separate 100-unit lock to the client after the other party explicitly accepted the refund. Both views returned the same settlement and refund receipts. [Browser ledger and receipts](PROOF/phase3/localnet-funded-browser.json)

## Standard Token verification

Both authenticated LocalNet Scan Proxies returned the same registry administrator and unpaused `Amulet` instrument. The instrument advertises V2 holdings, allocation and allocation instructions. The lifecycle proof requires an actual committed V2 allocation with matching sender and receiver transfer legs, a denied premature withdrawal, settlement, consent-controlled cancellation and verified spending and receipt holdings. The custom RetainFlow units have separate evidence. [Discovery results](PROOF/phase3/registry-discovery.json) · [Canton Token Standard](https://docs.canton.network/appdev/deep-dives/token-standard) · [CIP-0112](https://github.com/canton-foundation/cips/blob/main/cip-0112/cip-0112.md#436-committed-allocations-and-iterated-settlement)

The standalone LocalNet test Amulet replay passed with five committed transactions and two expected ledger rejections. The sender and receiver created matching committed allocations through their own participant APIs. The registry rejected withdrawal before the deadline and rejected cancellation by the receiver outside the executor set. Batch settlement consumed the sender's input and produced a spendable 1-Amulet contractor holding. The designated executor cancelled a separate allocation, and its cancellation update created a spendable 1-Amulet holding for the client. Earlier attempts captured the real faucet tap and intermediate commits. [Passing registry lifecycle](PROOF/phase3/v2-lifecycle.json) · [First attempt](PROOF/phase3/attempts/v2-initial.json) · [Authorization assertion retry](PROOF/phase3/attempts/v2-authorization-matcher.json)

The compatibility run used the client as the designated CIP-0112 executor. The RetainFlow app's business-level release and bilateral refund rules remain in its custom test funding workflow. Binding standard allocations to those rules is the next payment integration step.

## Regression

The Daml build passed, along with all 28 IDE scenarios, two setup fixtures and 14 SQLite tests. All three Playwright tests passed on two LocalNet participants. The existing agreement journey committed 23 updates through amendments, work and correction, disputes, payment reporting and export. The API regression passed 20 checks. [Regression results](PROOF/phase3/regression-summary.json)

## DevNet access

The documented network metadata endpoint returned HTTP 200 and identified DevNet Splice 0.10.3, migration 1. The unauthenticated Scan version request received a generic HTTP 403 HTML response from the AWS load balancer. That places the observed denial at the endpoint's access boundary. The response does not identify the exact access rule. The official deployment guide requires a sponsoring validator and VPN access for DevNet. No DevNet transaction was submitted. [Endpoint evidence](PROOF/phase3/devnet-access.json) · [Official DevNet guide](https://docs.canton.network/appdev/quickstart/deploy-to-devnet)
