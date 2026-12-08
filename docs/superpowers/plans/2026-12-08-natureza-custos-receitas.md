# Natureza de custos e receitas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Classificar cada área em fixo/recorrente/planejado/imprevisto, mostrar gráficos empilhados com filtros no Histórico, projeção e meta de sobra limpa no Futuro, slide v3, sugestão automática e assistente com o Claude que aplica configurações.

**Architecture:** Natureza é campo da `Area` (`src/domain/areas.ts`); somas por natureza num módulo puro (`src/domain/nature.ts`) usado por Histórico, Futuro e snapshot. Configuração pela IA: Worker existente ganha `POST /ai/config` (SDK `@anthropic-ai/sdk`), que só devolve operações; o app valida e aplica no Firestore (`src/domain/aiOps.ts`), com versão anterior e registro `aiLog`.

**Tech Stack:** React + TS + Vite, recharts (único lib de gráfico), Firebase (Firestore/Auth/Hosting), Cloudflare Worker, Vitest, Playwright, `@anthropic-ai/sdk` no Worker.

**Spec:** `docs/superpowers/specs/2026-12-08-natureza-custos-receitas-design.md`

## Global Constraints

- Gráficos só com recharts; nenhuma outra lib de gráfico.
- Dinheiro em centavos inteiros (`Cents`), nunca float.
- Texto de UI em pt-BR, para leigos; mobile-first; acessível (`role="img"` + `aria-label`, lista em `<details>`).
- Nenhum nome, inicial ou valor individual de sócio em tela de natureza, slide ou payload da IA.
- Painel somente leitura sobre o Real Valor; a IA só muda configuração do painel.
- Natureza: `'fixo' | 'recorrente' | 'planejado' | 'imprevisto'`; fundos e neutros sem natureza.
- Meta de sobra limpa padrão: `500000` centavos (R$ 5.000).
- Modelo da IA: `claude-opus-5-5`, `tool_choice: {type: 'auto'}`, ferramentas com `strict: true`, `output_config: {effort: 'medium'}`, fallback `betas: ['server-side-fallback-2026-07-01']` + `fallbacks: 'default'`, `max_tokens: 16000`, sem `thinking` (padrão adaptativo).
- Sem deploy em produção nem `wrangler deploy`/segredos: o usuário roda.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- Áreas já salvas sem `nature` e sem as áreas novas: a migração não pode duplicar conta nem perder um movimento manual do usuário (testar em T1).
- Orçamento salvo antes da divisão de áreas: não pode contar Doações/Promoções/Cartão duas vezes no Futuro (testar em T2, `splitSavedBudget`).
- Mês antigo com linhas sem código: entra em "Outras" e na natureza dela; o total por natureza bate com o total do mês (testar em T2).
- Operação da IA inválida (área inexistente, mês 13, centavos negativos, natureza desconhecida): é rejeitada sem aplicar nada do lote (testar em T8).
- Todos os botões de natureza desligados: gráfico vazio com texto "Marque ao menos uma natureza", sem erro (testar em T4).

---

### Task 1: Natureza nas áreas e divisão das áreas

**Files:**
- Modify: `src/domain/areas.ts`
- Test: `src/domain/areas.test.ts`

**Interfaces:**
- Produces:
  - `export type Nature = 'fixo' | 'recorrente' | 'planejado' | 'imprevisto'`; `export const NATURES: Nature[]` (nessa ordem); `export const NATURE_LABEL: Record<Nature, string>` = Fixo, Recorrente, Planejado, Imprevisto.
  - `Area.nature?: Nature`.
  - `export function natureOf(a: Area): Nature | null` — `a.nature` se houver; senão `DEFAULT_NATURE[a.id]`; senão por grupo: `fundos`/`neutro` → `null`, `investimento` → `planejado`, `extra` → `imprevisto`, `dia-a-dia` → `recorrente`, `receita` → `recorrente`.
  - `export const AREAS_VERSION = 2`; `export function migrateAreas(list: Area[], version: number): { list: Area[]; changed: boolean }`.
- `DEFAULT_AREAS` novas/alteradas (ids exatos):
  - entradas: `mensalidades` fixo; `doacoes-dizimos` renomeada "Dízimos", prefixos `['1.1.1.01.0003']`, recorrente; nova `doacoes` "Doações" `['1.1.1.01.0002']` imprevisto; `contrib-obra` planejado; nova `promocoes-entrada` "Promoções (cotas)" `['1.1.1.03.0004']` planejado; demais receitas recorrente.
  - saídas: `contas-casa` + `2.1.1.03.0019` fixo; `taxas` "Tarifas bancárias" fixo (prefixo `2.1.1.04` mantido); nova `cartao` "Cartão de crédito (sorteio/obra)" `['2.1.1.04.0001']` planejado; nova `taxas-municipais` "Taxas municipais" `['2.1.1.04.0003']` imprevisto; `manutencao` sem `0018`/`0019` (fica `2.1.1.03.0020`), recorrente; nova `manutencao-predial` "Manutenção predial" `['2.1.1.03.0018']` imprevisto; `eventos` sem `2.1.1.03.0030`, recorrente; nova `promocoes-saida` "Promoções (prêmios)" `['2.1.1.03.0030']` planejado (grupo `extra`); `departamentos` recorrente; `doacoes-saida` imprevisto; `outras-saidas` imprevisto; `investimento` planejado; `alimentacao`, `limpeza-consumo`, `preparo` recorrente.
  - Áreas novas de saída que são gasto do dia a dia ficam no grupo de hoje mais próximo (`cartao`, `taxas-municipais`, `manutencao-predial` em `dia-a-dia` com `recorrente: false`).

- [ ] **Step 1: Write the failing tests** em `areas.test.ts`:
  - `natureOf` devolve `'fixo'` para `mensalidades` e `contas-casa`, `'planejado'` para `investimento` e `cartao`, `'imprevisto'` para `manutencao-predial`, `null` para `fundos-entrada` e `adiantamentos`.
  - `areaOf('2.1.1.04.0001','despesa',DEFAULT_AREAS).id === 'cartao'`; `'2.1.1.04.0002'` → `taxas`; `'2.1.1.04.0003'` → `taxas-municipais`; `'2.1.1.03.0018'` → `manutencao-predial`; `'2.1.1.03.0019'` → `contas-casa`; `'1.1.1.01.0002'` receita → `doacoes`; `'1.1.1.03.0004'` → `promocoes-entrada`; `'2.1.1.03.0030'` → `promocoes-saida`.
  - `migrateAreas(listaV1, 1)`: lista v1 = cópia das áreas de hoje (antes desta tarefa, fixture literal no teste) com um movimento manual do usuário (`2.1.1.03.0039` movida para `limpeza-consumo`); resultado tem as 6 áreas novas, nenhuma conta em duas áreas (para cada código das áreas novas, `areaOf` aponta a área nova), o movimento manual preservado, `changed === true`; `migrateAreas(resultado, 2).changed === false`.
  - `parseAreas` aceita `nature` válido e rejeita `nature: 'x'`.
- [ ] **Step 2: Run** `npx vitest run src/domain/areas.test.ts` — Expected: FAIL (natureOf não existe).
- [ ] **Step 3: Implement** em `areas.ts`: tipos, `DEFAULT_NATURE` (mapa id → natureza conforme lista acima), `natureOf`, novas `DEFAULT_AREAS`, `parseAreas` valida `nature`, `migrateAreas` (version < 2: para cada área padrão cujo id falta, acrescenta e remove seus prefixos exatos das outras; move `2.1.1.03.0019` de `manutencao` para `contas-casa` se estiver lá; remove `1.1.1.01.0002` de `doacoes-dizimos` e renomeia para "Dízimos" se o nome ainda for "Doações e dízimos"; remove `2.1.1.03.0030` de `eventos`; não toca prefixos que o usuário colocou em outras áreas).
- [ ] **Step 4: Run** `npx vitest run src/domain/areas.test.ts` — Expected: PASS. Run `npx vitest run` — corrigir testes antigos que fixavam o id/nome de `doacoes-dizimos` ou contagem de áreas (atualizar a expectativa, não o comportamento).
- [ ] **Step 5: Commit** `feat(areas): natureza por área e divisão de cartão, manutenção predial, doações e promoções`.

### Task 2: Somas por natureza, meta de sobra e orçamento dividido

**Files:**
- Create: `src/domain/nature.ts`, `src/domain/nature.test.ts`
- Modify: `src/domain/budget.ts`, `src/domain/budget.test.ts`

**Interfaces:**
- Consumes: `natureOf`, `NATURES`, `Nature` (T1); `actualByArea` (budget.ts).
- Produces (`nature.ts`):
  - `export type BySide = Record<Nature, Cents>`
  - `export interface NatureTotals { entrada: BySide; saida: BySide; fundosEntrada: Cents; fundosSaida: Cents }`
  - `export function natureTotals(byArea: Record<string, Cents>, areas: Area[]): NatureTotals` (áreas neutras ficam fora de tudo)
  - `export interface NatureMonth extends NatureTotals { month: Month; preliminary: boolean }`
  - `export function monthlyByNature(months: MonthSummary[], areas: Area[]): NatureMonth[]` (todos os meses, em ordem)
  - `export const sumOf = (s: BySide, sel: Nature[]): Cents`
  - `export const sobraNormal = (t: NatureTotals): Cents` = entrada fixo+recorrente − saída fixo+recorrente
  - `export function budgetByNature(b: BudgetData, areas: Area[], monthIdx: number): NatureTotals` — valores do orçamento no mês; `saida.imprevisto = max(orçado nas áreas imprevisto, round((saida.fixo + saida.recorrente) * b.imprevistosPct / 100))`
  - `export function metaSentence(sobraMediaCents: Cents, metaCents: Cents): string` — "Sobra normal projetada de R$ X por mês; faltam R$ Y para a meta de R$ Z." ou "…; R$ Y acima da meta de R$ Z." (formatBRL de `domain/money`)
- Produces (`budget.ts`): `BudgetData.metaSobraCents?: Cents` (validado como `isCents` em `parseData`); `export const DEFAULT_META_SOBRA = 500000`; `export function splitSavedBudget(saved: BudgetData, areas: Area[], months: MonthSummary[], now: Month): BudgetData` — para cada par `SPLITS = [['doacoes-dizimos','doacoes'],['eventos-vendas','promocoes-entrada'],['taxas','cartao'],['taxas','taxas-municipais'],['manutencao','manutencao-predial'],['eventos','promocoes-saida']]` em que `saved.months` tem a origem e não tem o destino: participação do destino = soma realizada do destino ÷ (origem + destino) nos últimos 12 meses fechados (`m.month < now`, não prévio); destino recebe `Math.round(orig[i] * share)` e a origem fica com o resto, mês a mês; sem histórico, share = 0.

- [ ] **Step 1: Write the failing tests** (`nature.test.ts`, com `MonthSummary` mínimos montados como nos testes de `history.test.ts`):
  - `natureTotals` de um mês com Mensalidades 7.303,92, Energia 614,81, Taxas Diversas 1.437,31, Fundo de Participação 1.610,22 (entrada e saída) → `entrada.fixo === 730392`, `saida.fixo === 61481`, `saida.planejado === 143731`, `fundosEntrada === 161022`.
  - Soma de todas as naturezas + fundos + neutros de um mês = total de linhas folha (linha sem código entra em `outras-saidas` → imprevisto).
  - `sobraNormal` e `sumOf(t.saida, ['fixo','recorrente'])` com valores conhecidos.
  - `budgetByNature`: orçamento com `manutencao-predial` 10000 e fixo+recorrente 100000, `imprevistosPct: 10` → `saida.imprevisto === 10000`; com `manutencao-predial` 5000 → `10000`.
  - `metaSentence(401323, 500000)` contém "faltam R$ 986,77" e "R$ 5.000,00".
  - `budget.test.ts`: `splitSavedBudget` com `doacoes-dizimos` [1000×12] e histórico 25% doações → `doacoes` [250×12], `doacoes-dizimos` [750×12]; orçamento que já tem `doacoes` não muda; `parseBudget` aceita `metaSobraCents: 500000` e rejeita `-1`.
- [ ] **Step 2: Run** `npx vitest run src/domain/nature.test.ts src/domain/budget.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** as funções nos arquivos acima.
- [ ] **Step 4: Run** os mesmos testes — Expected: PASS; `npx vitest run` todo verde.
- [ ] **Step 5: Commit** `feat(natureza): somas por natureza, meta de sobra e divisão do orçamento salvo`.

### Task 3: Persistência das áreas (migração, desfazer) e registro da IA

**Files:**
- Modify: `src/data/repo.ts`, `firestore.rules`
- Test: `tests/rules/` (arquivo de regras existente; acrescentar casos)

**Interfaces:**
- Consumes: `migrateAreas`, `AREAS_VERSION` (T1).
- Produces:
  - `settings/areas` = `{ list: Area[]; version: number; previous?: Area[]; updatedAt?: string; updatedBy?: string }`.
  - `getAreas(): Promise<Area[]>` aplica `migrateAreas(list, doc.version ?? 1)` e, se mudou, grava `{list, version: 2}` (falha na gravação não impede a leitura, como `getHealthSettings`).
  - `saveAreas(list: Area[]): Promise<void>` grava `{list, version: AREAS_VERSION, previous: <lista atual>, updatedAt, updatedBy}`.
  - `undoAreas(): Promise<Area[] | null>`.
  - `logAi(entry: { prompt: string; ops: unknown[]; message: string }): Promise<void>` → `addDoc(col('aiLog'), { ...entry, at: serverTimestamp(), byEmail })`.
- Rules: `match /aiLog/{id}` só cria (chaves exatas `prompt, ops, message, at, byEmail`; `prompt is string && prompt.size() <= 2000`; `byEmail == request.auth.token.email`; `at == request.time`), lê admin, nunca altera/apaga; curinga exclui `aiLog`.

- [ ] **Step 1: Write the failing rules tests**: admin cria `aiLog` válido (permitido); com `byEmail` de outro (negado); update (negado); escrita genérica em `aiLog` via curinga com chave extra (negado).
- [ ] **Step 2: Run** `npx vitest run -c vitest.emulator.config.ts` (com emulador, como o projeto já faz) — Expected: FAIL nos casos novos.
- [ ] **Step 3: Implement** regras e funções do repo.
- [ ] **Step 4: Run** emulador e `npx vitest run` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(repo): áreas versionadas com desfazer e registro de auditoria da IA`.

### Task 4: Histórico — gráficos por natureza; Configurações — seletor de natureza

**Files:**
- Create: `src/pages/history/NatureCharts.tsx`
- Modify: `src/pages/History.tsx` (carregar `getBudget(ano)` e renderizar `<NatureCharts>` antes de "Entrou e saiu por mês"), `src/pages/Settings.tsx` (`BudgetAreas`: select de natureza em todas as áreas com natureza, junto do nome; áreas novas aparecem), `src/components/ui.tsx` (cores `NATURE_COLOR: Record<Nature,string>` com tokens existentes de `CHART`: fixo `CHART.ink`, recorrente `CHART.accent`, planejado `CHART.blue`, imprevisto `CHART.red`), `e2e/smoke.spec.ts`.

**Interfaces:**
- Consumes: `monthlyByNature`, `sumOf`, `sobraNormal`, `NATURES`, `NATURE_LABEL`, `DEFAULT_META_SOBRA`.
- Produces: `export function parseNatureParams(sp: URLSearchParams): { sel: Nature[]; range: 12 | 0; repasses: boolean }` e `export function natureParams(v): URLSearchParams` em `NatureCharts.tsx` (padrão: todas marcadas, 12 meses, repasses desligado; `n=` vazio = nenhuma).

Conteúdo do card "Fixo, recorrente e extraordinário" (título), nota "Marque o que quer ver. A sobra considera só o que está marcado.":
- Grupo de botões (`aria-pressed`, estilo `pill`): Fixo, Recorrente, Planejado, Imprevisto, atalho "Extraordinário" (liga/desliga planejado+imprevisto juntos), "Repasses"; período 12 meses / Tudo.
- Gráfico 1 "Saídas por mês": `BarChart` empilhado (`stackId="s"`), uma `Bar` por natureza marcada, cor `NATURE_COLOR`; repasses como barra cinza extra quando ligado.
- Gráfico 2 "Entradas por mês": idem.
- Gráfico 3 "Sobra do que está marcado": barras (entradas marcadas − saídas marcadas) com `ReferenceLine` na meta (`metaSobraCents ?? DEFAULT_META_SOBRA`) rotulada "Meta R$ 5 mil".
- Linha de resumo: "Média por mês: entradas R$ X · saídas R$ Y · sobra R$ Z" do período.
- Mês prévio: tooltip mostra "(prévio)".
- Nenhuma natureza marcada: no lugar dos gráficos, "Marque ao menos uma natureza."
- `<details>` com a tabela mês a mês das colunas visíveis.

- [ ] **Step 1: Write the failing tests**: unidade de `parseNatureParams`/`natureParams` (ida e volta; `n=` vazio → `[]`; parâmetro inválido ignorado); E2E em `smoke.spec.ts` "natureza": abre `/historico`, desmarca Imprevisto e Planejado, a URL contém `n=fixo,recorrente`, o texto "Média por mês" continua visível; desmarca todas → aparece "Marque ao menos uma natureza."; Configurações mostra select "Natureza" para "Manutenção predial".
- [ ] **Step 2: Run** `npx vitest run src/pages/history` e `npx playwright test -g natureza` — Expected: FAIL.
- [ ] **Step 3: Implement** componente, integração e seletor.
- [ ] **Step 4: Run** typecheck, lint, unit e o E2E — Expected: PASS.
- [ ] **Step 5: Commit** `feat(historico): gráficos de fixo, recorrente, planejado e imprevisto com filtros`.

### Task 5: Futuro e meta de sobra limpa

**Files:**
- Modify: `src/domain/future.ts` (aplicar `splitSavedBudget` aos orçamentos salvos dentro de `withSuggestion`), `src/pages/Budget.tsx` (aplicar `splitSavedBudget` ao carregar; campo "Meta de sobra limpa por mês" ao lado da meta de obra, gravado em `metaSobraCents`; `dataOf` preserva o campo), `src/pages/Future.tsx` (card novo), `e2e/smoke.spec.ts`.

**Interfaces:**
- Consumes: `budgetByNature`, `monthlyByNature`, `sobraNormal`, `metaSentence`, `splitSavedBudget`, `DEFAULT_META_SOBRA`.
- Produces: `planFuture` passa a devolver também `natureza: { realized: NatureMonth[]; projected: (NatureTotals & { month: Month })[]; sobraMedia: Cents; meta: Cents; sentence: string }` — `realized` = 6 últimos meses fechados; `projected` = 12 meses a partir do mês corrente, pelo orçamento do ano de cada mês; `sobraMedia` = média de `sobraNormal` dos 12 projetados; `sentence = metaSentence(sobraMedia, meta)`.

Card "Sobra normal e meta" no Futuro: frase em destaque; barras empilhadas de saídas por natureza (realizado + projetado, projetado com `fillOpacity` menor e legenda "projetado"); linha da sobra normal e `ReferenceLine` da meta; abaixo, "Depois dos imprevistos: R$ W por mês".

- [ ] **Step 1: Write the failing tests**: `future` (teste de domínio existente ou novo `future.test.ts`): com meses fixture e orçamento salvo, `natureza.projected.length === 12`, `natureza.meta === 500000` sem meta salva, `=== 600000` com `metaSobraCents: 600000`, `sentence` contém "meta"; E2E "futuro meta": tela Futuro mostra "para a meta de R$ 5.000,00" ou "acima da meta".
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** unit + E2E — Expected: PASS.
- [ ] **Step 5: Commit** `feat(futuro): sobra normal por natureza e meta de sobra limpa`.

### Task 6: Slide v3 "Como se divide o que entra e o que sai"

**Files:**
- Modify: `src/domain/types.ts` (`PresentationSnapshotV3.natureza?: { months: { month: Month; entradas: BySide; saidas: BySide }[]; sentence: string }`), `src/domain/snapshot.ts` (`buildSnapshotV3` preenche com os 12 meses até o mês da apresentação e `metaSentence`), `src/presentation/slides/v3.tsx` (`export function Natureza({ s })`), `src/pages/Presentation.tsx` (slide depois de "Como foi o ano"; omitido quando `s.natureza` ausente — snapshots antigos continuam abrindo), `src/domain/snapshot.test.ts`.

- [ ] **Step 1: Write the failing test**: `buildSnapshotV3` com fixture devolve `natureza.months.length <= 12`, cada mês com as 4 chaves nos dois lados, e o JSON do snapshot não contém nenhum nome de sócio da fixture.
- [ ] **Step 2: Run** `npx vitest run src/domain/snapshot.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** campo, builder e slide (barras empilhadas de saídas, título = `sentence`, sub "Fixo e recorrente são o dia a dia; planejado e imprevisto são extraordinários. Sem os fundos.").
- [ ] **Step 4: Run** unit + typecheck — Expected: PASS.
- [ ] **Step 5: Commit** `feat(apresentacao): slide de natureza dos custos e receitas`.

### Task 7: Sugestão de naturezas pelo histórico

**Files:**
- Create: `src/domain/suggestNature.ts`, `src/domain/suggestNature.test.ts`
- Modify: `src/pages/Settings.tsx` (botão "Sugerir naturezas" no card de áreas; aplica e salva direto com `saveAreas`; mostra lista "o que mudou" com motivo e botão "Desfazer" → `undoAreas`).

**Interfaces:**
- Consumes: `areaMonthly` (history.ts), `natureOf`.
- Produces: `export interface NatureSuggestion { id: string; name: string; from: Nature | null; to: Nature; reason: string }`; `export function suggestNatures(months: MonthSummary[], areas: Area[], now: Month): NatureSuggestion[]` — só devolve áreas cuja natureza muda. Regras, nos 12 últimos meses fechados da área: grupo `investimento` ou id `contrib-obra` → planejado ("é obra ou bem"); presente (valor ≠ 0) em ≥ 10 meses e coeficiente de variação ≤ 0,25 → fixo ("quase o mesmo valor em N de 12 meses"); presente em ≥ 8 meses → recorrente ("aparece em N de 12 meses"); presente em ≥ 1 mês → imprevisto ("apareceu em só N de 12 meses"); sem valor → sem sugestão. Fundos e neutros nunca.

- [ ] **Step 1: Write the failing tests**: área com 12 meses de 17990 → fixo com motivo contendo "12 de 12"; área com 9 meses variando muito → recorrente; área com 2 meses → imprevisto; área já com a natureza sugerida → ausente da lista; `fundos-entrada` ausente.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** função e botão.
- [ ] **Step 4: Run** unit + typecheck — Expected: PASS.
- [ ] **Step 5: Commit** `feat(config): sugerir naturezas pelo histórico`.

### Task 8: Assistente de configuração com o Claude

**Files:**
- Create: `worker/src/ai.ts`, `worker/src/ai.test.ts`, `src/domain/aiOps.ts`, `src/domain/aiOps.test.ts`, `src/data/ai.ts`, `src/pages/settings/Assistant.tsx`
- Modify: `worker/src/index.ts` (rota `POST /ai/config`, CORS com `POST`), `worker/package.json` (`@anthropic-ai/sdk`), `worker/wrangler.toml` (comentário: segredo `ANTHROPIC_API_KEY` via `wrangler secret put`), `src/pages/Settings.tsx` (card "Assistente" no topo das áreas), `src/pages/Budget.tsx` (link "Pedir ao assistente" para `/configuracoes#assistente`).

**Interfaces:**
- Operações (mesmo tipo nos dois lados; definir em `src/domain/aiOps.ts` e duplicar o schema JSON em `worker/src/ai.ts`):
  ```ts
  export type AiOp =
    | { op: 'set_nature'; areaId: string; nature: Nature }
    | { op: 'move_account'; code: string; kind: 'receita' | 'despesa'; areaId: string }
    | { op: 'create_area'; id: string; name: string; side: 'entrada' | 'saida'; nature: Nature }
    | { op: 'rename_area'; areaId: string; name: string }
    | { op: 'set_budget'; year: number; areaId: string; fromMonth: number; toMonth: number; cents: Cents }
    | { op: 'set_imprevistos_pct'; year: number; pct: number }
    | { op: 'set_meta_sobra'; year: number; cents: Cents }
    | { op: 'set_meta_obra'; year: number; nome: string; cents: Cents };
  export interface AiState { areas: Area[]; budgets: Record<number, BudgetData> }
  export function applyOps(state: AiState, ops: AiOp[]): { ok: true; state: AiState; touchedYears: number[]; areasChanged: boolean } | { ok: false; error: string }
  export function aiContext(areas: Area[], months: MonthSummary[], budgets: Record<number, BudgetData>, now: Month): object
  ```
  `applyOps` valida tudo antes (área existe e é do lado certo, `1 ≤ fromMonth ≤ toMonth ≤ 12`, centavos inteiros ≥ 0, `0 ≤ pct ≤ 50`, ano entre ano corrente −1 e +1, id novo `^[a-z0-9-]{2,40}$` e único, natureza válida); qualquer erro → `{ok:false}` e nada aplicado. `set_budget` em ano sem orçamento salvo parte da sugestão (`suggestBudget`). `aiContext` = áreas (id, nome, lado, natureza), contas por área (código, nome, média mensal 12m em centavos), orçamento médio por área do ano, metas; nunca recibos, sócios ou nomes de pessoas.
- Worker: `export async function aiConfig(body: { prompt: string; context: object }, apiKey: string, client?: AnthropicLike): Promise<{ ops: AiOp[]; message: string }>` — uma chamada `client.beta.messages.create({ model: 'claude-opus-5-5', max_tokens: 16000, output_config: { effort: 'medium' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', system: <regras: só configura o painel; responde em pt-BR em uma frase; usa as ferramentas para cada mudança; nunca inventa área ou conta fora do contexto>, tools: <uma ferramenta por op, strict: true, additionalProperties: false>, tool_choice: { type: 'auto' }, messages: [{ role: 'user', content: JSON contexto + pedido }] })`; junta os `tool_use` em `ops` (sem executar laço: as operações são aplicadas pelo app) e o texto em `message`; `stop_reason === 'refusal'` → `{ops: [], message: 'Não consegui atender esse pedido.'}`. Rota: exige token como `/files`; `prompt` string 1–2000 chars; sem `ANTHROPIC_API_KEY` → 503 `{error: 'assistente não configurado'}`.
- App: `src/data/ai.ts` `askAssistant(prompt: string, context: object): Promise<{ ops: AiOp[]; message: string }>` (usa `VITE_FILES_URL` e o mesmo cabeçalho de auth de `files.ts`). `Assistant.tsx`: textarea + botão "Fazer"; resposta → `applyOps` → `saveAreas`/`saveBudget` do que mudou → `logAi` → mostra a frase e a lista de mudanças, com "Desfazer" (`undoAreas`/`undoBudget`). Sem `VITE_FILES_URL` ou 503 → aviso "Assistente ainda não configurado; a sugestão pelo histórico funciona." 

- [ ] **Step 1: Write the failing tests**:
  - `aiOps.test.ts`: `set_budget` cartao 2026 meses 11–12 63000 altera só esses meses; `set_budget` 2027 meses 1–7 em ano sem orçamento cria o ano a partir da sugestão; lote com uma op inválida (`fromMonth: 13`) → `{ok:false}` e estado intacto; `create_area` com id repetido → erro; `set_nature` com `'x'` → erro; `aiContext` serializado não contém nome de sócio da fixture.
  - `worker/src/ai.test.ts`: com `client` falso que devolve dois `tool_use` e um `text`, `aiConfig` devolve 2 ops e a frase; com `stop_reason: 'refusal'` devolve `ops: []`; a requisição enviada tem `model: 'claude-opus-5-5'`, `tool_choice.type === 'auto'` e toda ferramenta com `strict: true`. Rota: sem token → 401; sem chave → 503; `prompt` vazio → 400.
- [ ] **Step 2: Run** `npx vitest run src/domain/aiOps.test.ts` e `cd worker && npx vitest run` — Expected: FAIL.
- [ ] **Step 3: Implement** (instalar `@anthropic-ai/sdk` no worker com pnpm).
- [ ] **Step 4: Run** os dois conjuntos + typecheck do app e do worker — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ia): assistente de configuração que aplica mudanças com auditoria e desfazer`.

### Task 9: Docs, design e verificação final

**Files:**
- Modify: `docs/README.md` (parágrafo "Natureza (2026-12-08)": quatro naturezas, áreas divididas, migração automática, meta de sobra, IA configura com auditoria; o que o usuário precisa fazer: `cd worker && pnpm wrangler secret put ANTHROPIC_API_KEY`, `pnpm wrangler deploy`, `npm run build && firebase deploy --only hosting,firestore:rules -P prod`), spec com status "implementado".

- [ ] **Step 1:** Fluxo impeccable nas telas Histórico (card novo), Futuro (card novo) e Configurações (assistente), com screenshots em dados fictícios; ajustar até nota ≥ 36/40.
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm run build && npx vitest run`, emulador de regras, `npx playwright test`, `cd worker && npx vitest run` — tudo verde (a falha pré-existente "importar: cartão do mês recusa arquivo…" é registrada, não escondida).
- [ ] **Step 3:** Revisão de toda a branch por um revisor novo (modelo mais capaz); corrigir o que for real.
- [ ] **Step 4: Commit** `docs: natureza de custos e receitas`.
