---
name: Painel da Tesouraria
description: Read-only treasury panel where the month's financial health is the headline.
colors:
  accent: "#0f6b45"
  accent-strong: "#0a5034"
  accent-soft: "#e4f2ea"
  accent-pale: "#cfe5d9"
  canvas: "#f3f4f6"
  surface: "#ffffff"
  ink: "#111827"
  night: "#111827"
  muted: "#4b5563"
  expense: "#374151"
  line: "#e5e7eb"
  line-strong: "#d1d5db"
  ok: "#0f6b45"
  ok-soft: "#e4f2ea"
  warn: "#92400e"
  warn-soft: "#fef3c7"
  bad: "#b42318"
  bad-soft: "#fee4e2"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
    fontFeature: "\"cv11\", \"ss01\", \"tnum\""
  headline:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    letterSpacing: "-0.025em"
  stat:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
  slide-display:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 4.2vw, 5rem)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.025em"
  slide-figure:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2rem, 4vw, 5rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.025em"
  slide-label:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.1rem, 1.6vw, 2rem)"
    fontWeight: 600
rounded:
  control: "0.75rem"
  card: "1rem"
  slide-card: "1.5rem"
  pill: "9999px"
spacing:
  xs: "0.375rem"
  sm: "0.75rem"
  md: "1.25rem"
  lg: "1.5rem"
  xl: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.accent-strong}"
  button-ghost:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.canvas}"
  pill-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
    height: "36px"
  pill-off:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
    height: "36px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "24px"
  card-lead:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "24px"
  nav-item-active:
    backgroundColor: "{colors.night}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "44px"
  nav-item:
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "44px"
  tag:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  status-badge-ok:
    backgroundColor: "{colors.ok-soft}"
    textColor: "{colors.ok}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
  month-chip-complete:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ok}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "56px"
  month-chip-empty:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "56px"
  file-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "20px"
  tooltip:
    backgroundColor: "{colors.night}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "10px 14px"
---

# Design System: Painel da Tesouraria

## Overview

**Creative North Star: "The Month at a Glance"**

A calm, precise finance dashboard for one treasurer. A cool grey ground carries white hairline cards; one committed deep green owns the single most important figure on the screen and the selected moment in every chart. Everything else is quiet grey ink, so the eye lands on the month's health first and drills down second.

Density is moderate: big tabular figures (2.25rem on the dashboard lead row) sit above small, plain supporting text. Icons are thin line icons (1.75 stroke), set either bare in navigation or inside a rounded-square tile at the head of a card. State colours (amber atenção, red crítico, green saudável) appear only where they carry meaning and always beside words that say the same thing.

The projected presentation is the same world turned up for a lit room: white ground, heavier weight (700), fluid type up to 5rem, 2px borders, and the deep green field as the one card that must survive a washed-out projector. There is no dark theme.

**Key Characteristics:**
- Cool grey canvas, white cards, 1px hairlines, near-invisible ambient shadow.
- One deep green accent, used as a full gradient field on the lead card, on the primary action and on the selected data point.
- Near-black for the active nav item and for chart tooltips.
- Inter with tabular numerals everywhere money appears.
- Line icons in rounded-square tiles; meaning never by colour alone.

## Colors

A neutral cool-grey system with a single deep green voice and three semantic states.

### Primary
- **Deep Ledger Green** (accent): the lead "Saldo em contas" card (as a 160deg gradient into Ledger Green Shadow), the primary button, the active segmented pill, the selected cash-flow bar, focus rings, caret and form accent.
- **Ledger Green Shadow** (accent-strong): hover state of the primary button and the dark end of every green gradient.
- **Mint Wash** (accent-soft) and **Pale Mint** (accent-pale): unselected cash-flow bars, text selection, soft positive fills.

### Neutral
- **Cool Canvas** (canvas): page ground, table header band, ghost-button hover, the inset mini-cards inside a card (caixas).
- **Paper White** (surface): every card, the rail, the top bar, inputs.
- **Ink** (ink) and **Night** (night): body text; Night is the same value used as a surface for the active nav item and chart tooltips.
- **Slate Muted** (muted): secondary text, notes, axis ticks, nav group labels.
- **Graphite** (expense): expense series in charts and secondary text on slides, where Slate Muted is too light for a projector.
- **Hairline** (line) and **Hairline Strong** (line-strong): card and table borders; input and ghost-button borders respectively.

### Semantic
- **ok / ok-soft**: saudável, positive deltas, "Ativo". Same green as accent by design.
- **warn / warn-soft**: atenção, "prévio" months, reconciliation mismatches.
- **bad / bad-soft**: crítico, negative balances, load errors.

### Named Rules
**The One Green Field Rule.** Per screen, exactly one card is filled with the green gradient: the figure that answers "how is the month?". Every other card is white.

**The Words-With-Colour Rule.** A state colour never appears without the word (Saudável, Atenção, Crítico, prévio) or an icon-plus-text pair beside it. Caixa dots are user data, not system colour, and always sit next to the caixa's name.

## Typography

**Display Font:** Inter (with ui-sans-serif, system-ui fallbacks), loaded at 400/500/600/700
**Body Font:** Inter
**Label/Mono Font:** Inter with tabular numerals; no mono face.

**Character:** A single workmanlike sans with `cv11` and `ss01` on and tight tracking on anything 1rem or larger. Hierarchy comes from size and weight, never from a second family or from uppercase.

### Hierarchy
- **Display**: the dashboard's lead figures (saldo, resultado). Always money, always tabular.
- **Headline**: the page title in the page header, balanced wrap.
- **Title**: card titles.
- **Stat**: secondary figures inside cards and detail pages.
- **Body**: everything else in the admin; notes capped at 75ch.
- **Label**: table headers, tags, hints, nav group labels. Sentence case, muted.
- **Slide Display / Slide Figure / Slide Label**: presentation only, fluid with the viewport, weight 700 for type and figures that must read from the back of a room.

### Named Rules
**The Tabular Money Rule.** Every monetary value renders through the money formatter with tabular numerals, so columns of figures align and deltas don't jitter.

**The No-Shouting Rule.** No uppercase labels and no wide letter-spacing. Group labels and table headers are small, muted, sentence case.

## Layout

Desktop: a 17rem white left rail (wordmark, then grouped navigation: Principal, Gestão, Dados, Geral) beside a sticky 4rem top bar (breadcrumb, month select on monthly pages, green "Gerar apresentação") and a content column capped at 90rem with 2rem side padding.

The dashboard is three rows: a 3-up row of equal lead cards, a 5/7 split on a 12-column grid (caixas 2×2 mini-cards beside the cash-flow chart), then a full-width recent-movements table. Cards sit 1.25rem apart. Card padding is 1.25rem on mobile and 1.5rem from `sm`.

Below `lg` (1024px) the rail becomes a native `<dialog>` drawer (min(20rem, 86vw)) opened from a hamburger tile in the top bar; grids collapse to one column; side padding drops to 1rem. Touch targets are at least 40px (buttons), 44px (nav items).

Slides are centred columns capped at 110rem with fluid gaps (1.5rem to 2.5rem), charts at 52vh.

## Elevation & Depth

Mostly flat with tonal layering: canvas below, white cards above, canvas-coloured insets inside cards. Shadows are ambient and barely visible; borders do the real separation work.

### Shadow Vocabulary
- **Card** (`box-shadow: 0 1px 2px rgb(17 24 39 / 0.04), 0 2px 6px -2px rgb(17 24 39 / 0.05)`): every card, the primary button, the active nav item, the wordmark tile.
- **Pop** (`box-shadow: 0 8px 24px -6px rgb(17 24 39 / 0.25)`): floating dark tooltips only.

### Named Rules
**The Hairline-First Rule.** A card is defined by its 1px Hairline border; the Card shadow only softens it. Never raise a card by shadow alone.

## Shapes

Soft, consistent rounding in three steps: 0.75rem on controls, tiles, tables and inset panels; 1rem on cards; full pills for tags, status badges and segmented toggles. Slides step up to 1.5rem cards with 2px borders. Chart bars are fully rounded (8px all corners). Icons live in 40px rounded-square tiles with a hairline border (or translucent white on the green field).

## Components

### Buttons
- **Shape:** gently rounded (0.75rem), min height 40px, 14px medium text with optional 16px leading icon.
- **Primary:** Deep Ledger Green fill, white text, Card shadow; hover darkens to Ledger Green Shadow.
- **Ghost:** white fill, Hairline Strong border, Ink text; hover fills Cool Canvas.
- **Focus:** global 2px Deep Ledger Green outline, 2px offset.
- **Disabled:** 50% opacity, not-allowed cursor.

### Segmented Pills
- **Style:** full pills, 36px min height, used with `aria-pressed`. On: green fill and border, white text. Off: white with Hairline Strong border.

### Section Tabs (Sócios)
- A `<nav aria-label="Seções de sócios">` of segmented pills that are links (`/socios?aba=…`), the current one with `aria-current="page"` and the On pill style. One row on desktop; on mobile the row scrolls sideways inside the gutter (never the page). Sections: Visão geral (with the Cadastro list), Inadimplência, Movimento, Projeção de mensalidades, Risco.

### Aging Bucket Tiles (Inadimplência)
- Card "Em atraso desde": the band is measured from the member's oldest open month to the reference month (last imported, capped at the current month); "meses em aberto" is a separate column. One card holding four inset Cool Canvas tiles (2×2 on mobile, 4-up from `lg`), no borders of their own (no nested cards): bucket name (1 mês, 2–3, 4–6, 7+ meses) with a count tag (warn for 1–3 months, bad for 4+), then the open value in Crisis Red at Stat size. Each tile is a toggle button (`aria-pressed`) that filters the debtor list; On adds an accent border and Mint Wash.
- The debtor list carries a ghost "Exportar CSV" action; every export writes an audit record (`exportLog`) before the file is offered, and a muted line under the table says so.


- **Tag:** small pill, Cool Canvas fill or a semantic soft fill with its strong text; optional 8px colour dot for caixas/categories.
- **Status badge:** larger semibold pill with a 16px state icon and the state word.

### Cards / Containers
- **Corner Style:** 1rem.
- **Background:** Paper White; the lead card is the green gradient field with white text at 85% for notes.
- **Shadow Strategy:** Card shadow plus 1px Hairline (see Elevation).
- **Header:** optional icon tile, 17px semibold title, muted note, actions aligned right.
- **Footer link:** full-width "Ver detalhes →" row above a hairline divider; arrow nudges 2px right on hover.

### Inputs / Fields
- **Style:** white, Hairline Strong border, 0.75rem radius, 8px 12px padding, muted placeholder.
- **Hover / Focus:** border darkens to Slate Muted on hover, turns Deep Ledger Green on focus, plus the global focus ring.

### Tables
- Wrapped in a 0.75rem hairline frame; header band on Cool Canvas in 12px muted medium; rows divided by Hairline, hover tints canvas at 60%; tabular numerals.
- **Sortable headers** (`SortHead`): label plus a 14px up/down arrow; the first click sorts descending, the next inverts; the active column's label turns Ink.
- **Mobile row cards** (`.rtable`, below 640px): each row becomes a stacked card, each cell a "header label left, value right" line (the label comes from the column header, set as `data-label`). The first cell is the card title (semibold). `m-hide` drops secondary cells (document numbers, complements) on mobile; `m-stack` puts the label above rich cells (checklists, problem lists). No money or action column is ever clipped off-screen.

### KPI Band
- **Kpis**: one row of 2 to 4 figure cards at the top of an interior page. The first is the page's lead, on the green gradient field with an on-accent icon tile (One Green Field Rule); the rest are white hairline cards with a plain icon tile. Each: icon tile + label, figure at clamp(1.375rem, 6vw, 1.875rem) semibold tabular, optional 12px hint naming the source ("Planilha de Mensalidades", "Soma dos itens de recibo"). Mobile: the lead spans both columns.

### Empty State
- **EmptyState**: centred 48px Mint Wash tile with the accent line icon, 16px semibold title naming what is missing, one muted line saying why or where it comes from, and one primary action when there is a next step (e.g. "Importar primeiro mês"). The first-run variant adds the three numbered steps on Night circles. `compact` for empty sections inside a card (Regras, Geradas, Mensalidades nunca importadas).

### Month Timeline (Importar)
- **Month cell**: one per month from jan/2024 to the current month, grouped under a year heading ("2024 · 11 de 12 completos"), inside the timeline card as flat cells with no border of their own (no nested cards). 3 columns with short names (Jan, Fev) on mobile, 4 from `sm`, 6 from `xl`. Each cell is a link (`?month=YYYY-MM`): month name with the state icon at the right, then the state word in 12px medium. Emphasis points at the work still to do: **Vazio** (Cool Canvas fill, Ink, dashed circle) and **Prévio** (warn-soft fill, clock, amber) and **Parcial** (warn-soft fill, triangle, amber, line "forma de pag. parcial": the stored payment methods no longer cover the month's totals; not counted as complete) carry the weight; **Completo** is quiet (no fill, muted name, green check and word); **Obrigatórios ok** (no fill, Ink check) adds a muted line naming what is missing ("falta Extrato", "faltam 2 recomendados"; "Obrig. ok" on mobile). Queued files add a 2px inset green ring and "N na fila".
- **Progress line** above the years: "21 de 35 meses completos" at Stat size, an 8px stacked bar (green completo, Pale Mint obrigatórios, warn prévio on canvas), and a legend that repeats each state word with its count.

### File Card (Importar, month view)
- One white card per expected file, in two labelled groups (Obrigatórios: Balancete, Receitas, Despesas; Recomendados: Extrato, Forma de pagamento — Receitas, Forma de pagamento — Despesas; um XLSX atual preenche os dois cartões de forma de pagamento, e o PDF antigo A7 só o de Receitas e o C3 só o de Despesas), 3-up from `xl`, 2-up from `md`, stacked on mobile. Head: icon tile, title on its own line, then the format (PDF ou XLSX, XLSX, OFX) beside the requirement tag (Obrigatório / Recomendado).
- An inset state panel carries icon + state word + one detail line: **Importado** (canvas, green; file name · importado em dd/mm/aaaa), **Prévio** (warn-soft; balancete emitido até o último dia do mês, lido de "Emitido em" — o título "BALANCETE PRÉVIO" aparece em todo balancete do Real Valor e não conta), **Faltando** (canvas, muted; says whether it blocks, or on a saved month that it can be imported alone), **Arquivo selecionado** (Mint Wash panel, green card border), **Erro de leitura** (bad-soft panel; plain-language cause and fix, technical detail in a "Detalhe técnico" disclosure; on a Recomendado card it also says the error blocks the import) and **Arquivo recusado** (wrong kind or month, with the reason), **Parcial — reimporte este relatório** (warn-soft; the stored payment report no longer covers the month's totals, shown only on the side that diverges). A confirmed replacement adds "Substituído manualmente em dd/mm/aaaa".
- Footer: ghost "Escolher arquivo" / "Substituir arquivo" / "Trocar arquivo" plus a single "Remover" verb for a queued file or an error. The whole card is a drop target (accent border + Mint Wash while dragging over).

### Month Action Bar (Importar, month view)
- White hairline card below both groups (green border once something is selected), so the commit sits after every card it confirms. Left: "N de 3 obrigatórios selecionados" (new month) or "N arquivos selecionados · o resto do mês continua como está gravado" (saved month), then one line: the blocking reason in red, or the reconciliation (Receitas R$ x ✓ / Despesas R$ y ✓, mismatch shows the balancete figure with an amber icon). Right: primary "Importar <mês>".
- **Confirm step**: when the import would overwrite stored data (prévio over final, replacing an imported file, a single-file replace that no longer matches the balancete) the line becomes a warn-soft panel "Confirme o que será substituído" listing each overwrite in plain words, and the button reads "Substituir mesmo assim". Read errors are never confirmable.

### Disclosures
- `Summary` inside `<details className="group">`: a 16px line chevron that rotates 90° on open replaces the browser marker everywhere (storage notice, file list, warnings, technical detail).

### Money
- Money never wraps (`white-space: nowrap` in the money component). Mobile figures use clamp() sizes instead of wrapping.

### Navigation
- Grouped rail with muted 12px group labels. Items are 44px rows, 14px medium, 18px line icon. Active: Night fill, white text, Card shadow. Hover: Cool Canvas.
- Mobile: the same nav inside a native dialog drawer sliding in from the left (0.28s, cubic-bezier(0.16, 1, 0.3, 1)), with a 45% Night backdrop.

### Reserve Meter (signature)
Reserve months drawn as 12px rounded segments, one per month of fixed expense, against the goal (3). Segments within the goal sit on Hairline, beyond it on Cool Canvas; fills are green when the goal is met and amber below it. Exposed as `role="meter"` with a spoken value text.

### Cash-Flow Bars (signature)
Pale Mint gradient bars; the selected month lifts into a deep green gradient (opacity fade-in, 0.6s) with a white dot ringed in green at its top, and a Night readout/tooltip reports receita, despesa and resultado. Negative months use a pale red bar, or Crisis Red when selected.

### Cadastro (Sócios)
- Desktop: sortable table; the tag column is headed "Mensalidades" (source of the tag). Below `sm`: compact rows (name link, one muted line "Último recibo · N de 12 sem recibo", the tag), not stacked row cards. Merge checkboxes appear only in "Mesclar cadastros" mode.

### Unknown Months
- A month that was never imported is unknown, not zero: charts leave a gap and the tooltip says "não importado"; movement and risk only compute over fully imported windows.

### Chart Legends
- Legend text is always Graphite (`formatter` on recharts' Legend), never the series colour: pale series (Pale Mint, bad-pale) would otherwise fail contrast. The swatch carries the colour.
- Movimento: Novos Deep Ledger Green, Reativados Ink, Pararam Crisis Red (state); y-axis capped at max + 1.
- Count and percentage series use the dark tooltip with a `fmt` formatter instead of BRL.

### Dues Scenario Line (Projeção)
- "Base + mensalidades a X%": a round-dotted Deep Ledger Green line (never dashed: dashed dark is the reserve goal), with its own green endpoint label opposite the selected scenario's label, over the existing scenarios, explained in one sentence under the chart with a link to where the target is set. It adds only the difference against the current 6-month rate; the projection formula itself is unchanged.

### Simulador (Gestão → Simulador)
- Section tabs like Sócios (`/simulador`, `/simulador?aba=sazonalidade`). Nothing on this page enters a presentation snapshot.
- **Answers list** (`aria-label="Respostas"`): one plain pt-BR sentence per run, led by a 16px line swatch in the series colour: "Mantendo como está, em <mês> o saldo em contas seria R$ X (Y meses de reserva, Saudável)", then "Com <cenário>: ±R$ Z no período …" with the delta in ok/bad colour plus sign. Goal reached/lost months and a negative balance ("O saldo em contas ficaria negativo a partir de …", Crisis Red, bold) are spoken in words.
- **Saldo negativo (simulator only)**: a projected month whose account balance is below zero shows "Saldo negativo" (bad-soft pill, XCircle, Crisis Red) in the answers, the Saúde KPI and the month badges, instead of the health status; the shared health rule is unchanged. On the chart the R$ 0 line is drawn in Ink Soft 1.5px with a red "R$ 0" label and the band below zero is tinted bad-soft (listed in the legend). Money on this page uses the true minus (−R$) and reserve reads "3,4 meses", never "m".
- **Comparison chart**: base "Como está hoje" in Graphite 2.5px; up to 3 saved scenarios in Deep Ledger Green, Blue and Warn amber (names always beside: in the answers, in the HTML legend under the chart, in the table pills); reserve goal as the dashed Ink step line. Legend is an HTML list under the plot (recharts' Legend overlapped the plot when wrapping on phones).
- **Scenario editor**: inline card (never a modal) under "Cenários salvos". Rows of adjustments and one-off items sit on Cool Canvas insets (no nested cards); category is a native select grouped Receitas/Despesas, "Nome · código", leaves indented. A Mint Wash preview bar (`role="status"`) repeats the end balance and delta vs base live, beside the primary "Salvar cenário".
- **Month table**: desktop table; below `sm` a compact list of `<details>` rows (month, saldo, health pill; expand for receita, despesa, superávit, diferença, reserva). A one-line note explains that Atenção in a month means that month's deficit.
- **Delete**: "Excluir" opens an inline bad-soft confirm strip in the row ("Manter" ghost, "Excluir de vez" Crisis Red fill); no browser dialog.
- **Editor validation**: on save, each invalid row gets a thin red ring and a Crisis Red line with an XCircle naming the fix (category, % range, R$ format, end before start, R$/mês on a group without history); a summary alert counts the fields; the preview keeps running on the valid rows. R$/mês on a group is spread over its accounts in proportion to the base; a cut larger than the group is capped and the answer says how much did not fit. The dues shortcut stores the target rate and is recalculated from the Mensalidades sheet whenever the scenario is opened.

### Seasonality Heatmap (Simulador → Sazonalidade)
- Rows = months (jan–dez), columns = years, plus a muted Média column: fits 390px without page scroll. Cells are 0.5rem-rounded tiles mixing a hue into white by value: Deep Ledger Green (6–70%) for receita, Warn amber (6–60%) for despesa, so the costliest month is never painted in the "good" colour (text stays Ink, ≥4.5:1 at the darkest step). A gradient legend under the map reads "menor → maior gasto/arrecadação" with the min and max figures with the compact figure ("4,3 mil") printed; each known cell is focusable with the full value and YoY % in `title`/`aria-label`. Not imported = Cool Canvas tile with "não importado"; prévio = "prévio". Colour is never the only carrier.
- **Year over year**: a plain 4-column table (not row cards) that fits 390px, month abbreviated on phones.
- **Average by month of year**: Pale Mint bars for receita, pale amber for despesa, (radius 8) with an Ink min–max whisker drawn by a custom bar shape (recharts' ErrorBar rendered without stroke); dark tooltip gives média, mínimo, máximo and how many years. Ranked lists "Meses que mais/menos gastam (arrecadam)" under it.

### Apresentação mensal v2 (snapshot `version: 2`)
- **Ten slides**: Resumo (previous × current month table like the old Canva demonstrativo: saldo anterior, entradas, saídas, resultado, one row per account, total em contas; contribuintes and mensalidades below), Entradas, Saídas, Repasses, Comparações, Evolução, Saúde, Projeção, Pontos de atenção, Próximos passos. The per-caixa slide is gone from v2 (caixas stay in the system); v1 snapshots keep their original eight slides.
- **Category tables**: full chart-of-accounts table without repasses; level-4 rows bold on Canvas with 2px Hairline Strong, level-5 rows indented 2.2vw; per-line note in Ink Soft at 0.8em under the name; columns previous month, month, Variação (deltaTone colours, "—" when equal); 4px Ink rule above the total. Row text clamp(1.1rem, 1.5vw, 1.9rem) (about 29px at 1920), tight leading so about 13 rows fit 1080p.
- **Drill-down**: each account name is a button (chevron, hover Deep Ledger Green). The detail replaces the slide: figure row (month at 4.5rem, previous month and same month last year in Ink Soft) with a pill "Voltar" at the right, then a 12-month line (green for receitas, Ink for despesas) beside subaccounts and, for saídas only, the expense list (dd/mm, fornecedor or "Pessoa física" in Ink Soft, valor). Escape, Backspace or ← go back and focus returns to the row that opened it; slide arrows are disabled while drilled.
- **Suppression (contributions and repasses)**: only member contributions (1.1.1.01) and repasse funds count contributors; Receitas Administrativas are sales and show normally. A contribution account with 1–4 distinct contributors (or a month without receipts) leaves the table and its value joins "Outras receitas de associados (agrupadas)" (indented, not drillable); a repasse fund with 1–4 hides both sides into "Outros repasses (agrupados)". "suprimido" (Ink Soft, 0.8em) marks a suppressed value in an imported month; "—" only means no data. Variação is always "+R$ 18,00 (+2%)" (no % when the base is zero); the Total row carries the previous month and its variation. R$ is joined to its figure by a non-breaking space on every slide.
- **Slide 1 verdict**: status chip (2px border in the status colour), superávit próprio and reserve months beside the members line. **Slide 6**: superávit próprio as bars, Deep Ledger Green above zero and Crisis Red below, symmetric ticks, with the month's surplus as the headline; saldo em contas stays a line below. **Slide 7**: the reserve card is the green field only when the goal is met; below it the field is amber (Warn → #78350f).
- **Apresentações list**: one row per month, the latest non-archived tagged "mais recente: use esta"; older ones in a disclosure with Arquivar/Restaurar (`snapshotMeta/{id}`; snapshots stay immutable). **Ver prévia** opens the deck over the review page from the in-memory draft with a "Prévia: não gravada" tag; nothing is saved.
- **Suppliers**: only company-like names (or ones the treasurer released, `settings/fornecedoresPublicos`) appear by name with date; everything else in an account is one row "Pessoa física / não identificado · total do mês" without date. A difference between the account and its listed expenses shows as "Outros lançamentos sem conta identificada". Prévio comparison months carry "(prévio)" in the column header.
- **Repasses**: pairs side by side (Entrou, Saiu, Saldo); a non-zero saldo is Warn amber with a line warning icon.
- **Pontos de atenção**: amber AlertTriangle bullets at clamp(1.4rem, 2.3vw, 2.9rem); empty state is a green CheckCircle2 sentence.
- **Revisar e gerar** (`/apresentacoes`): a note input beside each account (two columns), supplier table with "Mostrar nome" checkboxes (only company-like or previously released names pre-checked; advances locked hidden), editable attention points (one per line), próximos passos. A member name in any free text or visible supplier blocks generation with a bad Alert.
- **PDF para a ata** (`/apresentacao/:id/pdf`): A4 document pages (210mm, 16mm padding, 10.5pt, hairline tables, 2px Ink rule under each page title), short sections share a sheet (4 sheets: demonstrativo + entradas, saídas + repasses + comparações, saídas detalhadas, evolução + atenção), `.pdf-page { break-after: page }`, and an `@page` bottom-center footer "… gerada em dd/mm/aa hh:mm · página n de m"; toolbar hidden in print. Tables only, no charts; same privacy as the slides.

## Do's and Don'ts

### Do:
- **Do** give each screen one green gradient field at most, on the figure that answers the screen's question.
- **Do** render money in tabular Inter with tight tracking; lead figures at 2.25rem semibold.
- **Do** pair every state colour with its word or an icon-plus-text label.
- **Do** keep caixas and contas in separate cards, and label caixas "destinação gerencial — não somar às contas".
- **Do** use the Night surface for active navigation and for chart tooltips.
- **Do** honour `prefers-reduced-motion`: drawer, slide entrance and bar lift all switch off.
- **Do** go heavier on slides: weight 700, 2px borders, Graphite rather than Slate Muted for secondary text.

### Don't:
- **Don't** add a second accent hue; caixa dot colours are data, not palette.
- **Don't** use uppercase labels, eyebrows or wide letter-spacing.
- **Don't** separate surfaces with shadow alone or with heavier shadows than the Card value.
- **Don't** introduce a dark theme for the presentation; it is projected in lit rooms.
- **Don't** use filled or glyph icons; icons are line icons at 1.75 stroke.
