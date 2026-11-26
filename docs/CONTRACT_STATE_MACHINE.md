# Contract state machine

`Proposal` (client signatory, worker observer) → `Accept` (worker controller) → bilateral `Agreement`.

Proposal can be declined by the worker or withdrawn by the client with a reason. Acceptance rejects expiry and past milestone due dates. Parties must differ; positive integer kobo, exact total, unique milestone titles and required text are validated.

| From | Choice | Controller | Result |
| --- | --- | --- | --- |
| Ready / Correction requested | SubmitWork | Worker | Submitted with SHA-256, opaque storage reference, notes and ledger time |
| Submitted | ApproveWork | Client | Payment due; no funding or transfer claimed |
| Submitted | RequestCorrection | Client | Correction requested; old evidence retained |
| Submitted / Correction requested / Payment due | OpenDispute | One of the original parties | Disputed; approval and payment reporting blocked |
| Disputed | RespondToDispute | Original party | Disputed with preserved response event |
| Disputed | ResolveDispute | Both original parties | Payment due or correction requested |
| All milestones Ready | AmendTerms | Both original parties | Revised terms; same project label; revision increases |
| Payment due | ReportPayment | Client | Payment self-reported |
| Payment self-reported | RejectPaymentReport | Worker | Payment due with rejection reason |
| Payment self-reported | AcknowledgePayment | Worker | Payment mutually acknowledged |
| All mutually acknowledged | CloseJob | Both original parties | ClosedJob audit snapshot |

Every Agreement choice consumes the prior contract and creates a successor, except closure creates ClosedJob. Repeat/stale requests fail against the consumed ID. No unilateral rewrite, admin override, verified-bank-payment state, token-paid state, escrow or automatic release exists. Original parties can always jointly create a new bilateral contract; this is consent, not unilateral forgery.

Baseline limitations: no partial proportional approval, no unilateral timed escalation, no mediator, no post-start change orders, no sequential bilateral settlement proposal yet. Amendment deadline revalidation, field-size limits and production evidence controls require further hardening. Ordinary template Archive also requires the template's signatories; app routes will not expose it as job completion.
