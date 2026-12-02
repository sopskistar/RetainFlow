# Local development and deployment

Use the exact commands in the root README. SDK/runtime 3.6.3, LF 2.1, project-local Java 21; Next 16.4.6 / React 19.3.1. Dependencies and lockfile are declared here. The wrapper keeps tooling/caches under ignored `.tools/` and defaults Java heap to 512 MB. Cold Canton startup can take minutes on this busy host.

## Authenticated local rehearsal

`scripts/start-sandbox.sh` creates a private random HS256 configuration and starts Canton on loopback: gRPC 16865, admin 16866, sequencer 16867/16868, mediator 16869, JSON 17575. This is a single participant and local synchronizer, **not Splice LocalNet**.

`demo-config.mjs provision` uploads version 0.5.0, creates distinct ledger users, allocates client and worker parties, and mints non-redeemable custom test units for the rehearsal. Each participant gets its own CanActAs right. Passwords are salted scrypt hashes. Generated rehearsal passwords stay in `.local/demo-passwords.json` (0600). Provision only once per fresh node. Deploy preserves existing mappings and retains the prior package ID for active-contract lookup. Legacy 0.2 records without origin IDs have no migration in this UI.

`refresh-local-tokens.mjs` is a development identity issuer, deliberately separate from the app. It issues four-minute JWTs for fixed users every minute. The app reads role-bound tokens, not the signing key. This shared host can administer all local users and is not independent external signing or a production IdP. Keep the issuer alive while using the app. Native Canton token TTL checks remain enabled.

The app binds only 127.0.0.1:3150. Cookies are HttpOnly and SameSite Strict. Hosted deployment needs HTTPS, secure cookies and a production IdP and secret store. API responses prohibit caching. Evidence is bounded to 5 MB and stored with party metadata and SHA256 in `.local/state/retainflow.sqlite`. The same local database stores opaque sessions and command outcomes. Existing `.local/evidence` downloads retain their party and SHA256 checks. Keep the database, its audit key and legacy evidence directory on private, backed-up local storage.

Stop only this project's own processes with Ctrl+C. The sandbox ledger is ephemeral; restarting requires provisioning again, while retained proof records earlier actual execution. Do not expose local participant/admin APIs or archive `.local` into deployments. Next tracing explicitly excludes credentials, tooling, DAR build cache and proof.

## Historical proof

`scripts/ledger-proof.py` and the 0.1 sandbox script logs describe the earlier **unauthenticated trusted harness**. They are retained for provenance, not commands for the current authenticated node. Current API access checks use `auth-proof.mjs`; test-unit releases use `funding-proof.mjs`. The latter is a trusted synthetic runner using the local dev issuer, not an end-user payment API.

## Multi-validator Splice LocalNet

Pinned official QuickStart source: `2cf01ceff42ce32d26c692170e3253a2bfd48f12` (Apache-2.0), SDK/runtime 3.6.3 / Splice 0.9.4. Reuse its network, not its UI.

The recovered LocalNet stack previously started containers and later lost participant readiness. See [Phase 2 recovery](PHASE_2_RECOVERY.md) for the retry. RetainFlow isolates PostgreSQL on loopback port 55440.

Render the isolated Compose configuration and start the core network with the project wrapper. The wrapper retains the existing Compose project name and named volumes. The PostgreSQL health check waits for the final TCP listener, and the participant checks probe App Provider and App User separately.

```sh
python3 scripts/localnet.py prepare
python3 scripts/localnet.py up-core
python3 scripts/localnet.py ready
python3 scripts/localnet.py status
```

`up` also starts the optional upstream web interfaces. `stop` preserves volumes. When both participant checks return 200, use `node scripts/demo-config.mjs provision-localnet` with a separate private `RETAINFLOW_LOCAL_DIR`. Start the app and token issuer with the same directory. Run the funded Playwright test with `RETAINFLOW_REQUIRE_LOCALNET=1` and a fresh `RETAINFLOW_BROWSER_PROOF` destination. This verifies two participant IDs and the shared updates through both role-scoped APIs. [Official LocalNet-only guide](https://docs.canton.network/sdks-tools/development-tools/localnet#start-localnet-without-the-quickstart-application)

Run `node scripts/localnet-registry.mjs` after the Splice validators are ready. It queries both Scan Proxies for registry identity, listed instruments and declared V2 capabilities. Registry declarations need a separate allocation lifecycle replay on the ledger.

`node scripts/localnet-v2-proof.mjs` exercises the standalone CIP-0112 lifecycle using the same synthetic LocalNet parties. It is pinned to the two loopback Ledger APIs and their LocalNet validators. It uses test Amulet and taps the LocalNet faucet only when needed. The [Phase 3 verification record](PHASE_3_VERIFICATION.md) links the browser and registry ledger evidence.

For the application-bound standard-token candidate, build the separate standard package and use the loopback-only harness described in [Phase 4](PHASE_4_VERIFICATION.md). A successful Ledger API readiness check does not verify Scan Proxy registry access. Check both proxies before attempting to create allocations.

## DevNet / production

No participant tenant, authenticated DevNet endpoint or wallet was provided. Public Scan version returned 403 here. No MainNet funds, paid host or cloud deployment was used. A hosted BFF requires authenticated participant connectivity, durable recovery, reviewed storage and funding integration. Vercel cannot host Canton. See the [official DevNet guide](https://docs.canton.network/appdev/quickstart/deploy-to-devnet).
