# Local development and deployment

Use the exact commands in the root README. SDK/runtime 3.6.3, LF 2.1, project-local Java 21; Next 16.4.6 / React 19.3.1. Dependencies and lockfile are declared here. The wrapper keeps tooling/caches under ignored `.tools/` and defaults Java heap to 512 MB. Cold Canton startup can take minutes on this busy host.

## Authenticated local rehearsal

`scripts/start-sandbox.sh` creates a private random HS256 configuration and starts Canton on loopback: gRPC 16865, admin 16866, sequencer 16867/16868, mediator 16869, JSON 17575. This is a single participant and local synchronizer, **not Splice LocalNet**.

`demo-config.mjs provision` uploads version 0.4.0, creates distinct ledger users and allocates client/worker parties. Each gets its own CanActAs right. Passwords are salted scrypt hashes; plaintext generated passwords stay in `.local/demo-passwords.json` (0600). Never print them in diagnostics. Provision only once per fresh node; deploy preserves existing mappings. Legacy 0.2 records without origin IDs have no migration in this UI.

`refresh-local-tokens.mjs` is a development identity issuer, deliberately separate from the app. It issues four-minute JWTs for fixed users every minute. The app reads role-bound tokens, not the signing key. This shared host can administer all local users and is not independent external signing or a production IdP. Keep the issuer alive while using the app. Native Canton token TTL checks remain enabled.

The app binds only 127.0.0.1:3150. Cookies are HttpOnly/SameSite Strict; Secure=false is restricted to this HTTP loopback build. Hosted deployment needs HTTPS, secure cookies and a production IdP/secret store. API responses prohibit caching. File evidence is private, bounded to 5 MB and stored under `.local/evidence` with party metadata and SHA256. This filesystem is not durable production object storage.

Stop only this project's own processes with Ctrl+C. The sandbox ledger is ephemeral; restarting requires provisioning again, while retained proof records earlier actual execution. Do not expose local participant/admin APIs or archive `.local` into deployments. Next tracing explicitly excludes credentials, tooling, DAR build cache and proof.

## Historical proof

`scripts/ledger-proof.py` and the 0.1 sandbox script logs describe the earlier **unauthenticated trusted harness**. They are retained for provenance, not commands for the current authenticated node. Current API access checks use `auth-proof.mjs`; test-unit releases use `funding-proof.mjs`. The latter is a trusted synthetic runner using the local dev issuer, not an end-user payment API.

## Multi-validator Splice LocalNet

Pinned official QuickStart source: `2cf01ceff42ce32d26c692170e3253a2bfd48f12` (Apache-2.0), SDK/runtime 3.6.3 / Splice 0.9.4. Reuse its network, not its UI.

Full LocalNet has not been started. Host RAM has been severely constrained and swap full; official Canton/Splice limits alone total about 7 GiB. No unrelated project's process/container was stopped. Existing PostgreSQL uses 5432; RetainFlow must use 55440.

Before starting, render Compose config with project `retainflow`, unique container/network names and loopback-only bindings for every published port. A project-specific wrapper remains unverified. Follow the [official LocalNet-only guide](https://docs.canton.network/sdks-tools/development-tools/localnet#start-localnet-without-the-quickstart-application). Preserve volumes; do not use destructive teardown for ordinary stops.

## DevNet / production

No participant tenant, authenticated DevNet endpoint or wallet was provided. Public Scan version returned 403 here. No MainNet funds, paid host or cloud deployment was used. A hosted BFF requires authenticated participant connectivity, durable recovery, reviewed storage and funding integration. Vercel cannot host Canton. See the [official DevNet guide](https://docs.canton.network/appdev/quickstart/deploy-to-devnet).
