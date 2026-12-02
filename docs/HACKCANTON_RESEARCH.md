# HackCanton research

Organizer status rechecked 2026-12-02. Authority: the complete root master brief, fetched by fast-forward from origin/main at `e5227ba`.

## Current organizer status

[AppsFactory's Hackathons page](https://appsfactory.cc/hackathons) is client-rendered. The November 26 check found a postponement notice. The December 2 public check did not establish a replacement schedule or current eligibility terms. December 6 is an old advertised date, **not a verified current deadline**. No entry, eligibility or prize claim is made.

The brief supplies older guidance: Problem → ICP → Validation → GTM → MVP → Pitch, five tracks, up to two tracks, and up to $50,000 cash **and credits**. These remain provisional until the current season's detailed terms are available. Target: RWA & Business Workflows only. See SUBMISSION_REQUIREMENTS.md for unresolved details.

Also fetched the organizer frontend's linked [FAQ API](https://api.noders.app/api/hackathons/latest/faq). Despite `latest` in its URL, it returns a **May 6, 2026 deadline and four older tracks**, so it cannot establish current Season 4 rules. That historical FAQ welcomes worldwide/solo participation, allows open-source tooling with original core work, lists prototype/public repo/pitch materials, and says local/testnet nodes are eligible. It gives six judging categories: MVP materials, GTM, ICP, value/problem, metrics/validation and pitch. Preserve these as historical organizer statements; resolve current-season eligibility and technology rules before entering.

## Previous seasons

The organizer's October 22 announcement names Canborsa Lending, Exodus and Tavryn as overall Season 3 winners, PledgeGuard as RWA winner, Alluvren for investment infrastructure, and Plimsoll for analytics. [Organizer announcement as publicly indexed](https://x.com/appsfactory_cc), [independent report](https://cantonnews.org/canton-roundup-hackcanton-winners-wallet-access-and-builder-funding). Awards announced do not establish prize disbursement or MainNet deployment.

The organizer's October 27 PledgeGuard post links [pledgeguard.fyra.fun](https://pledgeguard.fyra.fun/) and describes preventing double-pledged collateral without revealing lenders' books. Direct inspection failed with a TLS error; its deployed code and exact implementation remain unverified. Search results for a Rust secret scanner and an unrelated child-marriage app are name collisions, not this competitor.

[Tavryn's own site](https://tavryn.site/) describes private supplier/buyer invoice approval, separate lender offers, first-paid exclusivity, and Canton Coin payment checks. Its published proof claims are **the team's claims**, not RetainFlow's independently reproduced measurements. Inspected its public workflow and proof description; no Tavryn ledger execution was performed. This is adjacent invoice financing, not permission to claim RetainFlow has unique milestone payments.

For RetainFlow's demo, PledgeGuard illustrates the value of showing a failed bypass without opening private records. Tavryn illustrates the value of showing a recipient holding in addition to a workflow receipt. Canborsa Lending's overall award is confirmed by the organizer, while its implementation and judging feedback were not independently verified. Keep the demo focused on one complete painting workflow. [Organizer results](https://x.com/appsfactory_cc) · [Tavryn](https://tavryn.site/)

## Canton technical sources inspected

- [Documentation index](https://docs.canton.network/llms.txt).
- [Compatibility dashboard](https://docs.canton.network/shared/version-compatibility-dashboard): markdown updated November 24; dynamic version rows were absent from the fetched representation. DevNet Scan version endpoint returned HTTP 403 here. DevNet compatibility remains unverified.
- [QuickStart](https://docs.canton.network/appdev/quickstart) and [LocalNet-only setup](https://docs.canton.network/sdks-tools/development-tools/localnet): build original app, reuse network infrastructure only.
- [Official QuickStart source](https://github.com/digital-asset/cn-quickstart/tree/2cf01ceff42ce32d26c692170e3253a2bfd48f12), pinned `.env` runtime 3.6.3, Splice 0.9.4 and licensing `daml.yaml` SDK 3.6.3. Use this exact baseline locally; SDK latest installer returns 3.7.4, which is not evidence of network compatibility.
- [DPM](https://docs.canton.network/sdks-tools/cli-tools/dpm): `dpm test` uses the IDE ledger; distinguish this from a running Canton participant and the multi-validator LocalNet.
- [Privacy model](https://docs.canton.network/overview/learn/privacy-model): stakeholders, participant hosting and transaction divulgence matter. A central server with all parties' rights remains a trust boundary.

## Independent problem evidence and limits

[Construction Dive's report of Billd's 2025 subcontractor survey](https://www.constructiondive.com/news/subcontractors-cash-flow-profit-payment/746232/) describes slow payment and cash-flow friction. This is US construction evidence with vendor-survey limitations; it does not measure Nigerian painters or prove demand for RetainFlow. The founder's brother's experience is user-provided context. No interview, testimonial, demand metric or payment recovery has been fabricated.

## Decisions

Differentiate through an explicit bilateral commitment gate, private evidence trail and honest payment-obligation states before settlement. Prove negative authorizations, corrections and dispute blocking. Lead the demo with brother-as-owner and separately identified hired painter. No required outside client or reviewer. Current rules and pilot demand remain research obligations, not completed validations.
