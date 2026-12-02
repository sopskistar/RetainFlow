# RetainFlow

Private work agreements, evidence review and payment accountability for skilled trades on Canton. **Funded milestone protection is a core objective.** The browser rehearsal uses non-redeemable custom units. A separate LocalNet registry replay used test Amulet. Neither rehearsal handles real deposits.

First pilot: the founder's brother commissions painting on **his own property as client/project owner**. A painter he genuinely hires is the **contractor**, with a separate identity. No outside client or mandatory reviewer is required. No customer interviews or outcomes have been invented.

## Implemented

- Daml bilateral agreements with exact integer-kobo pricing, scope, materials/labor responsibilities, deadlines and acceptance criteria.
- Evidence submission, inspection, correction, documented disputes and resolution proposals accepted by the other participant in a separate submission.
- Payment obligations, explicitly unverified payment reports, contractor acknowledgement/rejection, joint closure and private audit export.
- Original responsive Next.js application, separate rehearsal accounts, party-bound Canton API commands, private evidence uploads and hash-checked downloads.
- Custom test-asset offers, jointly accepted locks, release against approved undisputed work, bilateral refund and recipient holdings. The ledger proof records actual results; this is not standard wallet integration or real financial protection yet.
- Browser controls for reserving and accepting test units, releasing approved milestones, and proposing and deciding refunds. Funding status comes from the participant's active contracts. Local SQLite persists evidence, sessions and command outcomes.

See [executed verification and limits](docs/TEST_RESULTS.md), [funding model](docs/FUNDED_PAYMENT_PROTECTION.md) and [security boundaries](docs/SECURITY_AND_PRIVACY.md). The historical agreement baseline committed 19 transactions with 14 expected rejections. Current proof is in [PROOF](docs/PROOF/). An acknowledgement is not bank verification; a test-unit release does not settle an NGN obligation.

## Run locally

Ubuntu/WSL x86_64, Node 22+, Python 3. The project-local pinned SDK/Java setup downloads about 1.4 GB. Keep `.local/` private.

```sh
bash scripts/setup-tools.sh
npm ci
npm run verify:contracts
```

In terminal 1, start the authenticated Canton sandbox and wait for readiness:

```sh
bash scripts/start-sandbox.sh
```

In terminal 2:

```sh
curl -f http://127.0.0.1:17575/readyz
node scripts/demo-config.mjs provision
node scripts/refresh-local-tokens.mjs
```

Leave the local token issuer running. In terminal 3:

```sh
npm run build
npm start
```

Open `http://127.0.0.1:3150`. Separate generated passwords are in `.local/demo-passwords.json`; do not share them in screenshots or proof. Use different browser profiles for the client and contractor. The accounts are synthetic rehearsals, not enrolled pilot users.

On an existing running node, use `node scripts/demo-config.mjs deploy` to upload the rebuilt package while preserving accounts. `provision` is for a fresh node; it allocates parties. Stopping the sandbox loses its in-memory ledger. Stop only RetainFlow's processes with Ctrl+C.

```sh
node scripts/auth-proof.mjs
node scripts/funding-proof.mjs
npm run test:e2e
```

Browser tests require an installed Playwright Chromium. This workstation reuses its existing headless shell; elsewhere set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` or install the matching Playwright browser. See [deployment](docs/DEPLOYMENT.md) and [demo runbook](docs/DEMO_RUNBOOK.md).

Set `RETAINFLOW_LOCAL_DIR` to the same absolute path for the sandbox, provisioner, token issuer, app and browser tests to run a separate synthetic rehearsal. Set `RETAINFLOW_BROWSER_PROOF` to a new directory to preserve earlier browser evidence.

## Remaining milestones

[Phase 3](docs/PHASE_3_VERIFICATION.md) verified the custom funding browser flow on two Splice LocalNet participants and a separate CIP-0112 registry lifecycle. [Phase 4](docs/PHASE_4_VERIFICATION.md) adds an application-bound standard-token contract candidate. A successful two-participant replay and recovery checks are required before enabling that rail in the browser. Review identity and evidence storage before the consented brother-and-worker pilot.

## Project records

- Authority: [complete master brief](RetainFlow-Codex-Master-Build-Brief.md).
- [Research](docs/HACKCANTON_RESEARCH.md), [competition](docs/COMPETITOR_MATRIX.md), [product thesis](docs/PRODUCT_THESIS.md), [submission requirements](docs/SUBMISSION_REQUIREMENTS.md).
- [Architecture](docs/CANTON_ARCHITECTURE.md), [state machine](docs/CONTRACT_STATE_MACHINE.md), [design](DESIGN.md).
- [Pilot](docs/PILOT_PLAN.md), [validation](docs/VALIDATION_PLAN.md), [business](docs/BUSINESS_BRIEF.md), [metrics](docs/PRODUCT_METRICS.md), [pitch](docs/PITCH.md), [submission record](docs/HACKATHON_SUBMISSION.md).

The [organizer](https://appsfactory.cc/hackathons) says Season 4 is postponed. No confirmed December 6 deadline or guaranteed cash prize is asserted. Recheck official rules before submission.
