# Security and privacy boundaries

## Agreement and application

Client and hired worker are the original agreement signatories. No compulsory platform admin or reviewer observes business terms. Controllers enforce transitions even if browser state is manipulated. A shared participant operator can access data for hosted parties: this local setup is not a proof of privacy between separate validators.

Implemented BFF sessions are opaque, HttpOnly and SameSite Strict, expire after two hours and map to fixed server-side profiles. Salted scrypt verifies generated local passwords. Every submission uses only that profile's user/party; browser `actAs` is ignored. Templates, choices and role eligibility are allowlisted. Proposals for amendments, resolution and closure require the other user to accept; the proposer cannot accept for them. These are independent app submissions, not independent hardware/external signatures. The development host still controls both identity mappings and the local JWT issuer.

POSTs require an exact allowed loopback Origin/Host pair. Next's internal request URL is not used to infer the external origin. Requests have size and field limits; logins have a process-local rate limit. API responses prohibit caching. Security headers disallow framing and unused device permissions. Production needs HTTPS/secure cookies, external identity/secret management, distributed rate limits and audited authorization. No production readiness is claimed.

## Evidence

Raw evidence is private local storage, limited to 5 MB, with basic PNG/JPEG signature or UTF-8 text checks. Each opaque UUID is bound to the upload's agreement CID, digest and original parties. Work submission verifies that binding. Downloads require an authorized party, recheck the hash, prohibit caching and use attachment/nosniff headers. Only an opaque reference, digest, notes and ledger time enter the contract. A digest proves byte consistency, not honest work. File signatures are not malware scanning. Durable object storage, quotas, scanning, retention, deletion/consent procedures and backup recovery remain necessary before a real pilot.

## Test asset boundaries

The custom `RetainFlow.TestFunding` asset has **no economic or redemption value** and no standard wallet compatibility. Its identity includes the issuer party and contract template, not just a displayed name. The trusted issuer can mint and burn unallocated holdings. Accepted locks require issuer/client/worker signatures; issuer alone and client alone cannot reclaim or release them. The client must reference a current agreement with matching root, parties, milestone terms and approved undisputed status to release. Consuming holdings/locks reject duplicate use. Refund requires client and worker authorization. There is no unilateral expiry, emergency platform release or guaranteed dispute liveness.

The issuer sees funding metadata and participates in the funding/release transaction; no privacy from the issuer is promised. The recipient holding's created event is correctly filtered from the non-stakeholder client's response. Test receipts and authorized holding queries supply evidence. The trusted proof runner loads the **local development issuer key** and is not a browser API or real-user wallet. Multiple separately consented locks can fund the same milestone; there is no uniqueness gate yet. Test units never count as NGN paid, and real settlement/custody is not implemented.

## Retry, storage and operations

Stable command IDs and payload digests deduplicate successful repeated requests in the running BFF. Changed payload under the same key returns 409. An ambiguous outcome retains its ID, but the cache/session store is in memory and durable recovery/reconciliation across restarts is unfinished. Consuming Daml contracts prevent repeated business transitions; they do not replace durable application recovery.

All local service ports bind to loopback. `.local` (0600 credential files), `.tools` and evidence are ignored and excluded from Next traces. Do not deploy this directory wholesale. Password fields clear after all sign-in attempts; test logs must redact credentials. A failed diagnostic exposed a generated rehearsal password during development; both local passwords were rotated. No real participant credentials or photographs were used. Sandbox restarts lose in-memory ledger data. Public proofs contain synthetic IDs/data only. No bank transfer, test CC transfer, MainNet transaction or real-user validation has occurred.
