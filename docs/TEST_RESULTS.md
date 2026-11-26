# Executed verification

2026-11-26. Synthetic data only. No actual payment, bank transfer, test-token transfer, live pilot or public deployment occurred.

## Contract baseline

`python3 scripts/checkpoint.py`: build exit 0 and IDE test exit 0. **13 test scenarios passed, plus the setup fixture.** Four templates created; all 14 business choices exercised. Four implicit Archive choices were not exercised (reported total choice coverage 77.8%). See [raw build](PROOF/build.txt), [raw IDE tests](PROOF/ide-tests.txt), [commands and DAR digest](PROOF/checkpoint.json).

Compiler warnings remain: legacy `submitMulti` test helpers and production templates sharing a package with daml-script. Separate test package and migrate test submit APIs at a later checkpoint; these are not hidden as a clean-warning pass.

## Running Canton participant

Actual `/v2/version` reports Canton **3.6.3**. Single participant sandbox plus local synchronizer, gRPC 16865 / JSON API 17575, Java heap capped at 512 MB. This is **not multi-validator Splice LocalNet, DevNet or MainNet**. Startup initially failed under socket restrictions; escalated execution succeeded after a slow cold bootstrap.

Executed:

```sh
bash scripts/dpm.sh script --dar .daml/dist/retainflow-0.1.0.dar --all \
  --ledger-host 127.0.0.1 --ledger-port 16865 --upload-dar true \
  --wall-clock-time --json-test-summary ../docs/PROOF/sandbox-script-summary.json
python3 scripts/ledger-proof.py
```

[Sandbox script output](PROOF/sandbox-script-tests.txt), [script summary with actual synthetic party IDs](PROOF/sandbox-script-summary.json), [actual JSON API requests/responses with contract/update IDs](PROOF/ledger-api-run.json).

JSON API run: owner proposal, rejected owner-only acceptance, worker acceptance, three evidence/review/report/acknowledgement chains, correction, dispute/response/joint resolution, bilateral closure. Wrong-party commands return structured 400 or privacy-preserving 404; stale/duplicate contract choices return 404. Each success has a real update ID. The trusted test runner supplies both actors for bilateral choices; this is not evidence of two independent authenticated human sessions.

The first JSON run exposed an actual serialization bug: Daml Int must be a decimal string in API values. Corrected in the harness and rerun successfully. [Original failed response](PROOF/ledger-api-initial-serialization-failure.json) retained. No failed run is counted as a passing full workflow.

## Not yet verified

Multi-validator privacy/topology, authenticated app users, external independent signatures, full LocalNet, DevNet, retry reconciliation, funded protection, wallet/registry compatibility, real file uploads, production recovery, responsive UI screenshots and real-user validation. These remain delivery work, not implied successes.
