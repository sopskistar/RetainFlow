# Funded milestone protection — core product objective

Owner clarification, 2026-11-26: funded protection is a core objective, not a feature to abandon. Agreement, work verification and accountability are progressive foundations. Start release demonstrations with test assets; real deposits require a proven compatible rail and explicit opt-in.

## Research performed

- [CIP-0056 Token Standard V1](https://github.com/canton-foundation/cips/blob/main/cip-0056/cip-0056.md) and [CIP-0112 V2](https://github.com/canton-foundation/cips/blob/main/cip-0112/cip-0112.md) define common token interfaces. Registry/version compatibility must be established for the actual network.
- [Official LocalNet token guide](https://docs.canton.network/sdks-tools/development-tools/localnet#test-token-standard-flows) demonstrates Canton Coin faucet and externally signed transfers. It recommends LocalNet CC for Token Standard testing and reports Wallet SDK 1.7.0 / Splice 0.9.4. This is test-environment CC, not NGN or a bank deposit.
- Inspected official QuickStart's `Splice/Testing/Apps/TradingApp.daml`: settlement fetches each Allocation view, checks it exactly matches the expected transfer specification and exercises Allocation_ExecuteTransfer. Its source explicitly warns its cancellation example is an approximation; do not copy it as safe escrow.
- Inspected official allocation V1/V2 and allocation-instruction V2 OpenAPI definitions. V2 exposes settlement factories and withdraw/cancel choice-context endpoints. An allocation's existence alone does not prove an irrevocable lock for a construction milestone.

## Intended mechanism

Prefer a supported Token Standard allocation with the correct sender, recipient, instrument, amount, executor, unique milestone reference, settlement deadline and authorization. Milestone approval and allocation execution must compose atomically. Validate issuer/registry and the full interface view; never trust a browser funding flag or a bare contract ID.

Before describing protection, prove whether the sender can withdraw before acceptance, what cancellation/refund authority exists, expiry behavior, fee/traffic requirements and issuer restrictions. A short-lived withdrawable reservation cannot be marketed as payment protection. If standard allocations cannot safely span the work period, implement a clearly scoped Daml test-asset lock to validate the authorization invariant while researching a production-compatible holding/allocation mechanism. A custom test asset is not Canton Coin, NGN, a stablecoin or standard wallet compatibility.

## Required proof gate

1. Actual issuance/faucet on the named test environment; record source holding and funded amount in test units.
2. Reserve funds against the accepted milestone; verify client cannot spend the same holding twice or reclaim it outside agreed rules.
3. Reject contractor self-approval, outsider release, premature release and dispute bypass.
4. Atomically consume the allocation and create/verify recipient holdings; record update IDs and before/after balances.
5. Reject duplicate release; prove mutually authorized cancellation/refund and expiry recovery. Distinguish pending transfer from accepted recipient holdings.
6. UI says **Test asset funded/released** only after verifying these actual ledger artifacts. NGN obligations remain separate, with no conversion/redemption implication.

## Executed custom test-asset prototype (2026-11-27)

Implemented `RetainFlow.TestFunding` with non-redeemable `TestHolding`, withdrawable `TestFundingOffer`, jointly accepted `FundedTestMilestone` and `TestReleaseReceipt`. These are actual Canton contracts with integer test units, not a simulated database balance. They have **no monetary value**, no NGN conversion/redemption, no Canton Coin identity and no Token Standard wallet compatibility.

[Actual authenticated sandbox proof](PROOF/test-asset-ledger.json) passed: **18 committed transactions, 10 expected rejected commands**. The test issuer minted 175 units. An unaccepted 75-unit offer was withdrawn. A separately accepted 100-unit lock rejected client-only reclaim, premature release, contractor/outsider release, a different job with the same name, and disputed release. Separate client/worker submissions resolved the dispute. Release consumed the lock and atomically created a 100-unit contractor holding plus receipt. Authorized queries verified client 75 / contractor 100, conserved total 175. Duplicate release failed. No bank/crypto money moved and the NGN obligation remained unchanged.

The first proof attempt released units successfully but then failed by expecting the recipient holding's event in the non-stakeholder client's response. Canton correctly filtered it. That failed run is retained as `PROOF/test-asset-initial-visibility-failure.json`; the corrected proof verifies the receipt-linked holding through its authorized issuer view. It is not counted as a passing end-to-end run.

### Historical prototype limitations

The bullets below describe the November 27 implementation. [Phase 3](PHASE_3_VERIFICATION.md) subsequently verified unique registration, bilateral browser refunds, and the funded workflow across two LocalNet participants. It also verified a separate committed test Amulet allocation lifecycle. [Phase 4](PHASE_4_VERIFICATION.md) tracks the guarded standard-token contract and the remaining live verification before browser activation.

- Trusted test issuer can mint and burn unallocated holdings. It sees funding metadata and transaction disclosures. This is not a production asset or custody design.
- Accepted lock has no unilateral client/issuer reclaim or expiry escape. Bilateral refund is tested in IDE scenarios; unresolved disputes can lock units indefinitely. A real rail needs reviewed recovery and legal terms.
- Multiple distinct locks can be separately funded for one milestone; no unique funding gate is implemented. No partial release, fee handling, issuer registry validation or standardized instrument integration.
- Release requires client action after client-approved, undisputed work. A hostile client can still refuse approval/release; reviewed acceptance deadlines/arbitration and liveness are core future protection work. No guaranteed payment claim is justified.
- Browser funding controls, independent refund proposals and test-funding audit presentation are the next application milestone. Current web payment reporting remains unfunded external accountability.
- Standard V2 committed allocations, full LocalNet, multi-validator privacy and DevNet compatibility remain unverified. Host memory currently prevents safe full Splice LocalNet startup. No real funds, production wallet credentials or purchases are needed for the next test integration.
