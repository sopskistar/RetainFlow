# Canton architecture — baseline decision

Local target: official QuickStart commit `2cf01ceff42ce32d26c692170e3253a2bfd48f12`, Daml/Canton 3.6.3, LF 2.1, Splice 0.9.4. Exact DevNet participant/wallet compatibility must be checked after access is supplied. No wallet/token integration is included in M1/M2.

```mermaid
flowchart LR
  C[Client / brother] --> UI[Original RetainFlow web app]
  W[Hired painter] --> UI
  UI --> BFF[Authenticated party-bound adapter]
  BFF --> API[Canton JSON Ledger API]
  API --> D[Daml agreement state machine]
  UI --> E[Authorized private evidence storage]
  E --> H[SHA-256 and opaque reference]
  H --> D
```

Contract package first. Web target is Next.js/TypeScript with a server-side JSON Ledger API adapter. No database is necessary for shared contract state. Add off-ledger storage only for drafts, identity bindings and private evidence. A Vercel deployment would require a secured reachable participant; Vercel does not host a validator.

M1 uses owner-only Proposal and worker-controlled Accept. Agreement has both signatories and no third-party observer. M2 uses a single consuming agreement snapshot with progress and append-only workflow history. This keeps transition validation atomic and eliminates cross-contract duplicate-finalization races. Ledger update IDs, not the embedded history alone, are authoritative evidence of commands. Project labels are not a global uniqueness mechanism: distinct proposals can intentionally share a human label. API idempotency must use stable command IDs.

Test layers are distinct: IDE ledger (`dpm test`), running single-participant sandbox, and multi-validator Splice LocalNet. Never label one as another. LocalNet uses only official network modules, not the starter UI. Bilateral choices requiring both actors are contract primitives; a future sequential signing/propose-accept adapter must not manufacture the second party's consent.

## Authenticated app checkpoint

The repo now contains a Next.js BFF with immutable local role-to-user/party mappings, separate short-lived JWTs and private evidence storage. Bilateral changes use `JointActionProposal`: one party freezes the agreement into an offer; only the other can accept; rejection or withdrawal restores it with history. The browser never submits two parties' `actAs`. This is a trusted local development identity host, not external signing or multi-validator privacy proof.

Version 0.3 adds optional `origin` fields **at the end** of Agreement/ClosedJob/ProposalOutcome records, preserving upgrade compatibility. New jobs retain the initial Proposal CID across consuming successors. Human project names are not identity. Canton rejected required/reordered field attempts; upgrade checks remained enabled. Legacy records with no origin lack a UI migration.

Version 0.4 adds `RetainFlow.TestFunding` without altering NGN accounting. Its custom non-redeemable holdings, withdrawable offers, jointly accepted locks and actual recipient holdings are an authorization prototype on Canton. They are not Token Standard allocations or money. See FUNDED_PAYMENT_PROTECTION.md for issuer authority, visibility and liveness limitations.
