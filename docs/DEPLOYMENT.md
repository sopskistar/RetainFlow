# Local development and deployment

Ubuntu/WSL x86_64; Node 22+, Python 3, Java 21, DPM SDK 3.6.3. Docker Compose for full LocalNet. Tooling downloads are free; the SDK archive is about 1.2 GB. Use existing compatible global tooling if installed. The wrapper keeps caches/toolchain in ignored `.tools/` and caps Java heap at 512 MB unless `JAVA_TOOL_OPTIONS` is set.

```sh
bash scripts/setup-tools.sh
npm run verify:contracts
```

## Single-participant Canton sandbox

CLI flags differ between older documentation and the installed SDK; 3.6.3 uses `--ledger-api-port`, and script runner uses `--ledger-port`. Verify `bash scripts/dpm.sh sandbox --help` and `bash scripts/dpm.sh script --help`.

Verified startup command (separate terminal):

```sh
bash scripts/dpm.sh sandbox --ledger-api-port 16865 --admin-api-port 16866 \
  --sequencer-public-port 16867 --sequencer-admin-port 16868 \
  --mediator-admin-port 16869 --json-api-port 17575 \
  --log-file-name ../.local/canton.log
```

`curl -f http://127.0.0.1:17575/readyz` must pass; cold startup took several minutes on the busy host. This baseline sandbox has no request authentication and binds to loopback; it is only a trusted synthetic test environment. Stop only RetainFlow's own process with Ctrl+C. In-memory state disappears when stopped; preserve proof before shutdown. Never describe this as authenticated production access.

## Multi-validator Splice LocalNet

Pinned official source: `2cf01ceff42ce32d26c692170e3253a2bfd48f12` (Apache-2.0). Network modules live under ignored `.tools/cn-quickstart/quickstart/docker/modules/localnet/`. SDK/runtime 3.6.3; Splice 0.9.4. Reuse the network only, not its UI.

The host currently has approximately 2.4–3.1 GiB available RAM and full 4 GiB swap. Official limits allow 4 GiB for Canton and 3 GiB for Splice alone. Full LocalNet startup is deferred to avoid disrupting existing projects. Existing PostgreSQL occupies 5432; RetainFlow must use 55440. No unrelated container was stopped.

Follow the [official LocalNet-only command](https://docs.canton.network/sdks-tools/development-tools/localnet#start-localnet-without-the-quickstart-application). Before starting, render Compose config with RetainFlow-specific names and **loopback-only** overrides for every published port. Use project `retainflow`, network `retainflow-localnet` and prefixed container names to avoid generic upstream names. Do not use `down -v` for routine stopping; preserve volumes. A project-specific wrapper will be tested before claiming LocalNet support.

## DevNet / production

No DevNet participant, tenant, authenticated endpoint or wallet was provided. Public Scan version request returned 403 in this environment. Ask for organizer-managed access only when it is needed; no MainNet funds or paid host are required now. [Official DevNet deployment guide](https://docs.canton.network/appdev/quickstart/deploy-to-devnet).

A future hosted UI/BFF needs HTTPS to an authenticated participant and least-privilege identity binding. Vercel cannot host the Canton participant. Do not publish sandbox/admin APIs or unsafe dev tokens. No cloud deployment has been performed.
