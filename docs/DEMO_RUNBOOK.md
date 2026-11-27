# Genuine local product demo

Follow README setup. Use two separate browser profiles/accounts. The client's pilot role is the brother commissioning work on his own property; the contractor is his hired painter. Public fixtures are fictional.

1. Client signs in and creates a proposal: scope, materials/labor responsibility, exact NGN amount, dates and inspectable milestone criteria. Load the fictional example only if demonstrating synthetic data.
2. Worker signs in separately, inspects all terms and accepts. The client cannot accept on the worker's behalf.
3. Before starting, propose amended terms. The other participant reviews the replacement and accepts or rejects; no self-acceptance.
4. Worker uploads a synthetic evidence note/photo and completion notes. Client privately downloads it, then approves, requests correction or opens a reasoned dispute.
5. Respond to a dispute and propose a resolution. The other account accepts. Show the ledger history and consuming contract/update IDs.
6. Record an **unverified external payment report** with reference `REHEARSAL-NO-MONEY-MOVED`. The worker acknowledges or rejects. This does not prove a transfer or hold money.
7. Complete all three milestones and separately agree to closure. Export the private audit JSON.
8. Run `node scripts/funding-proof.mjs` for the separate funded-test prototype. Show its raw proof, issuer/recipient holdings, accepted lock and atomic release ID, plus wrong-party, premature, wrong-job, disputed and duplicate release rejections. These are non-redeemable custom test units, not NGN or Canton Coin. Funding is not integrated into the browser yet.

`npm run test:e2e` executes the browser journey and captures desktop/tablet/mobile screenshots with synthetic evidence. Read its actual result before claiming success. `node scripts/auth-proof.mjs` checks 401/403 party boundaries. Old `ledger-proof.py` is a historical unauthenticated harness, not the current app demo.

Never show passwords, JWTs, real property addresses or unconsented photographs. Final video remains deferred until requested or officially required. No render, public deployment or real customer feedback is claimed.
