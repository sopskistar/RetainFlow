# RetainFlow

Private work agreements, evidence review and payment accountability for skilled trades, enforced by Canton/Daml. **Funded milestone protection is a core objective, beginning with test assets. It is not implemented or claimed by the current agreement baseline.**

First pilot: the founder's brother commissions painting on his own property as the **client/project owner**. A painting worker he genuinely hires is the **contractor**, with a separate identity. No outside client or mandatory reviewer is needed. The origin is the brother's past nonpayment experience, supplied by the owner; no interviews or customer outcomes are invented.

## Working checkpoint

Daml 3.6.3 / LF 2.1 contracts build. Thirteen test scenarios passed in the IDE ledger **and** a real single-participant Canton sandbox. A separate JSON API run committed **19 transactions** and returned **14 expected rejections**, covering proposal/acceptance, three milestones, evidence, correction, dispute, obligation, payment report/acknowledgement and closure. [Raw requests/responses and IDs](docs/PROOF/ledger-api-run.json), [test results and limits](docs/TEST_RESULTS.md).

An agreement is not escrow. Approval creates an obligation. A self-report is not verified settlement. Mutual acknowledgement is not bank verification. All NGN amounts and evidence in these fixtures are explicitly fictional; no funds moved.

```mermaid
flowchart LR
  P[Owner proposal] --> A[Worker acceptance]
  A --> W[Worker evidence]
  W --> R[Owner review]
  R --> D[Recorded dispute]
  D --> J[Joint resolution]
  J --> O[Payment obligation]
  R --> O
  O --> S[Owner self-report]
  S --> K[Worker acknowledgement]
  K --> C[Joint closure and private audit]
```

## Reproduce

Ubuntu/WSL x86_64, Node 22+, Python 3 and Java 21. Project-local free toolchain setup downloads about 1.2 GB for the pinned SDK and verifies the JDK checksum:

```sh
bash scripts/setup-tools.sh
python3 scripts/checkpoint.py
```

Start the sandbox in a separate terminal:

```sh
bash scripts/dpm.sh sandbox --ledger-api-port 16865 --admin-api-port 16866 \
  --sequencer-public-port 16867 --sequencer-admin-port 16868 \
  --mediator-admin-port 16869 --json-api-port 17575 \
  --log-file-name ../.local/canton.log
```

After `curl -f http://127.0.0.1:17575/readyz` succeeds:

```sh
bash scripts/dpm.sh script --dar .daml/dist/retainflow-0.1.0.dar --all \
  --ledger-host 127.0.0.1 --ledger-port 16865 --upload-dar true --wall-clock-time
python3 scripts/ledger-proof.py
```

This sandbox has no request authentication and is for trusted synthetic testing on loopback only. It is not a deployed app or full LocalNet. Ctrl+C stops it and loses its in-memory state; committed proof remains. More setup/troubleshooting in [deployment](docs/DEPLOYMENT.md).

## Next milestones

Authenticated owner/worker UI with party-bound commands and independent consent steps; private file evidence; full multi-validator LocalNet; verifiable V2 committed allocation and test-asset release; then consented brother/worker validation and submission polish. Full LocalNet is currently constrained by host memory; no other project's containers were stopped. No DevNet access, MainNet execution or cloud deployment is claimed.

## Project records

- Authority: [complete master brief](RetainFlow-Codex-Master-Build-Brief.md).
- [Research](docs/HACKCANTON_RESEARCH.md), [competition](docs/COMPETITOR_MATRIX.md), [product thesis](docs/PRODUCT_THESIS.md), [submission requirements](docs/SUBMISSION_REQUIREMENTS.md).
- [Architecture](docs/CANTON_ARCHITECTURE.md), [state machine](docs/CONTRACT_STATE_MACHINE.md), [security boundaries](docs/SECURITY_AND_PRIVACY.md), [funded protection](docs/FUNDED_PAYMENT_PROTECTION.md).
- [Pilot](docs/PILOT_PLAN.md), [interviews](docs/VALIDATION_PLAN.md), [business brief](docs/BUSINESS_BRIEF.md), [metrics](docs/PRODUCT_METRICS.md), [pitch](docs/PITCH.md), [demo](docs/DEMO_RUNBOOK.md), [submission record](docs/HACKATHON_SUBMISSION.md).

The [organizer](https://appsfactory.cc/hackathons) says Season 4 is postponed; no confirmed December 6 deadline or guaranteed $50,000 cash prize is asserted. CI is defined but has not run on GitHub. No final demo video is requested/required yet.
