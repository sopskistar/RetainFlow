# RetainFlow design system

Original identity for a work agreement and inspection application. The user authorized implementation directly; these are implementation decisions, not a claimed user approval of a visual comp. Product truth lives in PRODUCT.md and the master brief.

## Direction

Operate mode. The working scene is a property owner and hired painter agreeing scope and inspecting work on a phone. Use a top navigation, a private job index, clear terms and a milestone review workbench. The signature is the bilateral commitment band followed by the selected milestone's evidence and next authorized action. Ledger details are disclosed only when someone wants to verify them.

Hallmark dealt Furrow as candidate 1/3; its working-record material informed surfaces, spacing and restrained orange/green states. Inspected its actual reference image. No survey map, ornamental grid or farm content is used. Impeccable direction seed `seed:937efcb0e9511395`, Operate index 5. The implementation draws on workwear care-label identity: readable sans, warm paper, functional green and a paired handoff mark; standard app navigation and controls remain familiar. The alternative map/specimen/catalog ideas did not improve task clarity. No decision page or user selection is claimed: the user explicitly requested proceeding without repeated questions.

## Identity and tokens

The original mark uses two offset corners meeting at an orange handoff. Avoid shields, locks, hexagons and blockchain cubes. It is an original draft, not a claim of trademark clearance. SVG: public/brand/mark.svg. Deep green anchors identity and bilateral acceptance. Orange marks primary actions and selected milestones. Amber carries dispute/proposed-decision state. Warm white separates evidence/terms from the outer workspace.

Typography: self-hosted variable Red Hat Text from [Google Fonts source](https://github.com/google/fonts/tree/main/ofl/redhattext), with the supplied OFL license in public/fonts/OFL.txt. One family for the app; tabular money/date figures. App scale uses fixed rem steps of approximately 1.2; 16px body, 14px labels. Font loading swaps to the installed system sans without hiding content.

Token source: app/tokens.css. Primitive spacing/color → semantic surfaces, states and typography → primary button and panel tokens in app/globals.css. All CSS color/font use is tokenized; @font-face declares the actual font. Shared spacing uses the 4px scale. Controls have at least 44px hit height, visible focus and disabled/busy states.

## Responsive and motion behavior

Desktop has a job index beside the work area. Milestone index and evidence form sit side by side when space permits. At 1100px the workbench stacks; below 760px a native job selector replaces the long index, and review/actions form one readable column. No task content is hidden on phone. Identifiers wrap. Creation and amendment drafts remain on a failed request; the amendment failure path was checked with an explicitly injected service error.

Motion is limited to button feedback and short state transitions. No page-load choreography or simulated activity. prefers-reduced-motion removes transitions; content is visible without waiting for animation. The authenticated app requires JavaScript for interactions.

## References and provenance

Consulted public, free material: [Framer Marketplace](https://www.framer.com/marketplace/templates/) for hierarchy/category references; [21st](https://21st.dev/) for component/navigation treatment; [shadcn blocks](https://ui.shadcn.com/blocks) for familiar operational layout; [Recent](https://recent.design/) for branding/interface separation. Their public text/content and the local Furrow image were inspected before the initial code. No paid template, restricted asset or competitor's app was copied. External public reference screenshots were not captured; only their public content and the actual local Furrow image were inspected. Genuine product screenshot inspection is recorded in docs/VISUAL_QA.md.

## Proof language

Use exact states: no funding claimed, work awaiting review, payment due, payment self-reported, payment mutually acknowledged. Future test funding must say test asset and name its units. No invented money transfers, metrics, customers, testimonials or network-connected badge. Connection derives from authenticated participant readiness/version checks.

## Quality gates

Hallmark static sweep passed with 0 FAIL / 0 REFLEX / 0 WARN after token spacing and label fixes. This does not establish rendered quality. The genuine local browser flow and desktop/tablet/mobile review/audit captures passed; sampled contrast, keyboard entry and reduced-motion behavior are recorded in docs/VISUAL_QA.md. Physical devices and full accessibility certification remain unverified. Final marketing/social/video assets remain M5/M6 work; no final video has been requested or rendered.
