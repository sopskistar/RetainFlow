# Visual and interaction verification — 2026-11-27

This is an in-thread review using the installed Creative Studio, Hallmark and Impeccable guidance. No independent designer, user approval, physical-device test or customer feedback is claimed.

## Rendered evidence

The genuine application ran in Chromium headless shell 158.0.8127.18 against Next production builds and the authenticated Canton sandbox. All job values/evidence were synthetic. Desktop 1440×1000, tablet 834×1112 and phone 390×844 screenshots were captured and visually inspected for the work-review and private-audit views. [Screenshots](PROOF/screenshots/), [read-only visual QA result](PROOF/visual-qa.json), [two passing browser/API tests](PROOF/browser-results.json).

The complete browser journey recorded 23 actual Canton updates through three milestones, correction, dispute, separate resolution, acknowledgement and closure. The evidence download matched the uploaded fixture's SHA256. Audit export retained the original records. These are application/ledger proofs, not real painting or payment evidence.

Final checks passed: keyboard skip link first in tab order; native full-decision disclosure expands; no document horizontal overflow at all three audit sizes; compact native job selector visible on phone; no browser JS errors. Reduced motion was enabled. Computed body text/paper contrast was **16.70:1**, secondary text/paper **6.92:1**. These two samples are not a full WCAG certification or an audit of every state/control.

An explicitly injected BFF HTTP 503 verified that an amendment draft stays visible and retains its scope. It made **no Canton submission** and is labelled as fault injection in the result. All main journey screenshots and ledger proof use genuine data from the running participant.

## Critique and changes

The original paired-corner identity, warm paper, self-hosted Red Hat Text, green bilateral commitment band and selected milestone form a coherent work/inspection application. The next authorized action is visible beside its evidence; ledger identifiers are behind disclosure. No decorative financial charts, invented balances or simulated connection badge are present.

Batched screenshot review identified and corrected these issues: a long phone job list displaced work controls (now a native selector); prefilled textarea labels were unstable (explicit accessible names); stale notices survived refresh (cleared); raw Daml decision serialization dominated the audit (readable summaries plus intact expandable records); a failed amendment request discarded its draft (retained); and a connection failure could resemble an empty invitation list (separate load-failure state). The origin/host mismatch and expired development issuer were actual failures, not passing results. Earlier browser attempts failed; the retained final suite passed after fixes.

Hallmark final source sweep: **0 FAIL / 0 REFLEX / 0 WARN**. Impeccable's final source detector returned `[]` ([raw output](PROOF/impeccable-static.json)). Source detection does not establish visual quality or accessibility by itself.

## Impeccable technical audit

Heuristic review of this local checkpoint, not an external certification:

| Dimension | Score / 4 | Evidence / limit |
| --- | --- | --- |
| Accessibility | 3 | Native controls, explicit names, focus styling, busy state, keyboard entry and sampled contrast; screen-reader/full keyboard audit open |
| Performance | 2 | Production build, local font, restrained CSS motion; no representative network/device performance measurement |
| Theming | 3 | Project tokens and deliberate light workspace; inherited unused foundation tokens remain |
| Responsive design | 3 | Three sizes captured/inspected, phone selector and overflow checks; physical touch and browser zoom untested |
| Implementation integrity | 3 | Coherent original product, truthful states, clean detectors; broad single-page component needs decomposition before more complex funding UI |
| Total | 14 / 20 | Good local checkpoint, further pilot hardening required |

Integrity verdict: pass for the demonstrated local workflow. No P0/P1 visual blocker was found in inspected views. Open P2: duplicate human project names can be hard to distinguish in navigation despite safe contract identity; add a human-friendly unique job reference before multi-job pilot use. Code-review risks not yet exercised include links containing a consumed successor CID after later updates, reconnect/reload recovery and every non-primary control. Native select touch, physical camera/file picking, 200% zoom, screen readers, slow/unstable mobile networks, every validation edge and large production histories remain unverified. Full funding UI and genuine pilot evidence remain future work.

Recommended next design work: `$impeccable harden` for recovery/long-content cases, `$impeccable adapt` for physical phone use, then `$impeccable polish` after the funding workflow is integrated. The user has authorized continued implementation; no extra design-approval ceremony is required.

## Reference provenance

Before implementation, public content was consulted from Framer Marketplace, 21st, shadcn blocks and Recent, and the actual installed Furrow reference image was inspected. **External reference screenshots were not captured**, so no claim of inspecting their exact rendered pixels is made. Their templates/assets were not copied. Product screenshots here are actual RetainFlow captures. The original SVG mark and OFL-licensed self-hosted font are recorded in DESIGN.md. Social identity variants and final video remain M5/M6 work.
