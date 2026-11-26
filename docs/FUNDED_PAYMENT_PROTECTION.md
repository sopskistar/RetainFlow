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

Current status: research and implementation target. No assets have been issued, allocated, transferred or deposited. Full Splice LocalNet needs more available host RAM than the environment currently has. No funds, production wallet credentials or hosting purchases are needed for the test demonstration.
