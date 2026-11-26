# Security and privacy boundaries

Ledger: client and worker see their proposal/agreement. No mandatory platform admin or reviewer observes business terms. Choice controllers and assertions enforce transitions even when UI state is manipulated. Hosted participant operators can access their hosted parties' data; local dev identities and shared-secret authentication are not production security.

Application: M3 must bind verified sessions to immutable party mappings. Never accept an arbitrary `actAs`, party, template or choice from a browser. Use least-privilege separate ledger users. A service with both parties' actAs can impersonate them; do not describe that architecture as independent signing. Production bilateral actions need consent-bound proposals or independent transaction signatures.

Evidence: only opaque reference, digest, notes and timestamps go on ledger. A hash proves byte consistency, not that a photo is truthful or the work is complete. Notes/references can leak identity; use synthetic data for public proof. Raw files need authorization, quotas, MIME/signature checks, malware policy and private storage; no public buckets. Ledger history cannot revoke information already seen by an observer.

Money: no custody, keys or transfers. Approval means payment obligation. A client's report is unverified. Worker acknowledgement establishes mutual acknowledgement, not bank verification. There is no API/choice for a client to assert a verified transfer.

Operational: bind local admin APIs to loopback; keep credentials and real personal data out of source and proof. Record synthetic party/contract/update IDs only. Preserve raw error codes without tokens. Stable command IDs and reconciliation are required before retrying ambiguous ledger responses. No real participant credentials or live pilot data were provided.
