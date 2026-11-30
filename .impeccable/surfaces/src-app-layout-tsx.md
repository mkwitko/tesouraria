---
version: 1
slug: "src-app-layout-tsx"
primary_target: "src/app/Layout.tsx"
related_targets: ["src/pages/Dashboard.tsx","src/pages/Presentation.tsx"]
---

# Surface: Painel da Tesouraria (app shell + all admin pages + presentation)

Scope: whole admin app (src/app/Layout.tsx, src/pages/*, src/components/*) and the projected presentation. Mode: Operate (presentation: Read, projected).
Audience/job: one treasurer at a desktop, monthly import → reconcile → health check → present. Presentation shown on a washed-out projector in a lit room.
Constraints: pt-BR, WCAG AA (presentation higher), caixa and conta never summed or visually merged, presentation shows aggregates only.
Direction: pinned by the user — Dribbble "OripioFin" finance dashboard (docs/superpowers/specs/2026-11-30-redesign-visual.md). No roll.

## Direction contract
THESIS: The month's financial health is the headline, read in one glance: account balance, result and reserve months lead; everything else is drill-down. Refuses the grey admin table-dump with a teal accent.
OWN-WORLD: Cool grey ground (#F3F4F6-ish), white cards radius 16 with 1px hairline, one committed deep green (≈#0F6B45) that owns the lead card as a full gradient field, the active nav pill in near-black, pale-green data bars; state colours only where meaningful (amber atenção, red crítico) always with text. Inter, tabular numbers, big 32–36px figures, line icons in rounded squares.
STORY: The treasurer opens the panel, sees whether the month is saudável/atenção/crítico and why, checks caixas apart from contas, scans the cash-flow bars, then drills into receipts, members or imports.
FIRST VIEWPORT: Left rail (grouped nav, Tesouraria wordmark). Top bar: breadcrumb, month select, green "Gerar apresentação". Row 1: green "Saldo em contas" card + "Resultado do mês" (Δ% vs previous) + "Saúde financeira" (status + reserve meter), each with "Ver detalhes →" footer. Row 2: Caixas 2×2 mini-cards (labelled "destinação gerencial — não somar às contas") beside Fluxo de caixa bars with the selected month in deep green. Row 3: Movimentos recentes table.
FORM: Pinned by the user (reference 4 of the Dribbble finance-dashboard search); concept-seed roll skipped because a user-pinned direction beats the roll. roll run for the record; the user-pinned reference governs. seed:8d3496f956d2537d
SIGNATURE: the reserve meter — reserve months drawn as segments against the 3-month goal inside the health card; and the cash-flow bar of the selected month lifting into deep green with a pin dot, its figures (receita/despesa/resultado) in a fixed dark readout panel above the plot so no bar is ever hidden (ruling after finish review round 1); hover tooltip for other bars.
Presentation: same palette, light high-contrast slides with very large type for a lit room; no dark theme.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
