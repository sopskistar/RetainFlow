# Genuine technical demo — contract baseline

Use only a local synthetic environment. The brother/client and hired worker/painter are separate ledger parties. The fixture's ₦120,000 is fictional; acknowledgement labels explicitly say no money moved.

1. `bash scripts/setup-tools.sh`; `npm run verify:contracts`.
2. In a separate terminal, start the sandbox command in DEPLOYMENT.md with the verified 3.6.3 flags. Wait for `Canton sandbox is ready` and an actual 200 `/readyz` response.
3. Upload and execute all scripts with the command in TEST_RESULTS.md. This is real participant execution, separate from IDE tests.
4. Run `python3 scripts/ledger-proof.py`. Inspect docs/PROOF/ledger-api-run.json for each command, returned update ID, synthetic party and predecessor/successor contract. Show the 400 owner-acceptance rejection and 404 duplicate-finalization response.
5. Inspect the final ClosedJob payload and its history. Explain that payment was self-reported and mutually acknowledged in a synthetic rehearsal. No token or bank settlement occurred.

Do not show raw real identities, tokens, addresses or property photographs. The script is a trusted test harness on a loopback-only, unauthenticated node; do not expose it as an application API. Signed-in app and funded test assets are next milestones. No video has been rendered or claimed.
