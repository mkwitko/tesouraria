# Orçamento — Parte 1 (áreas, repasses, tela Orçamento) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agrupar as contas do Real Valor em áreas (fundos dos dois lados; dia a dia recorrente e não recorrente), corrigir os prefixos de repasse e entregar a tela Orçamento, com valor por área ajustável, sugestão pelo histórico, orçado × realizado e sobra para investimento.

**Architecture:** O domínio puro fica em `src/domain/areas.ts` (classificação de conta → área) e `src/domain/budget.ts` (sugestão, totais, orçado × realizado). A persistência usa `settings/areas` e `budgets/{ano}` em `src/data/repo.ts`. A tela fica em `src/pages/Budget.tsx`, e o editor de áreas fica em Configurações. A sugestão reusa `baseline()` do simulador: média de 12 meses fechados e fator sazonal com ≥ 24 meses.

**Tech Stack:** React 19 + TypeScript, Vite, Tailwind, Recharts, Firebase (Auth/Firestore), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-orcamento-e-simplificacao-design.md` (seções 1 e 2, "Regras de cálculo")

## Global Constraints

- Dinheiro em centavos inteiros (`Cents`), nunca float persistido. Arredonde com `Math.round` só na saída de médias e rateios.
- pt-BR em toda a interface. Use `formatBRL`/`parseBRL` (`src/domain/money.ts`) e `monthShort`/`monthLong` (`src/components/format.ts`).
- Painel somente leitura sobre o Real Valor. O orçamento é configuração do admin. Nenhuma dependência nova.
- Firestore: a regra-curinga já restringe a escrita ao admin. `budgets` e `settings` não precisam de regra nova.
- UI segue `DESIGN.md` e componentes de `src/components/ui.tsx` (`Card`, `PageHeader`, `Table`, `Alert`, `btnPrimary`, `btnGhost`, `field`, `pill`). WCAG AA. Mobile-first para consulta. Meta impeccable ≥ 36/40.
- Fundos aparecem como entrada e como saída (área "Fundos e repasses" dos dois lados). A sobra não exclui fundos, porque eles se anulam.
- Dia a dia se divide em recorrente e não recorrente. Eventos, Departamentos e Doações (saída) são não recorrentes.
- Investimento (2.1.1.06, 2.1.1.07) e Adiantamentos (2.1.1.05) não são orçados.

## Review Focus

1. **Mês antigo com linha sem código resolvido (`code === ''`)**: o valor cai em "Outras" do seu lado e a tela avisa "N contas antigas sem correspondência". Nunca some do total. Teste na Task 1 (`areaOf`) e na Task 3 (`actualByArea`).
2. **Status de saúde em meses passados muda com a correção**: com os novos prefixos, Eventos, Departamentos e Doações (saída) passam a contar como despesa própria. O repasse precisa somar só as folhas dos fundos, não as linhas de nível 4. Teste na Task 2.
3. **`settings/health` já personalizado pelo usuário**: a migração só troca `['2.1.1.02']` exato e não mexe em outro valor. Teste na Task 2.
4. **Editar o valor mensal de uma área sazonal**: o valor escala os 12 meses na proporção atual e não achata a sazonalidade. Com tudo zero, distribui igual, e o resto de arredondamento vai para dezembro. Teste na Task 3 (`scaleMonths`).
5. **Sem meses fechados ou ano sem orçamento salvo**: a tela mostra a sugestão com o aviso "Ainda não aprovado" e não quebra com zero meses. `suggestBudget` retorna zeros. Teste na Task 3.

---

### Task 1: Áreas — modelo, padrão e classificação

**Files:**
- Create: `src/domain/areas.ts`
- Test: `src/domain/areas.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type AreaSide = 'entrada' | 'saida';
  export type AreaGroup = 'fundos' | 'receita' | 'dia-a-dia' | 'investimento' | 'neutro';
  export interface Area { id: string; name: string; side: AreaSide; group: AreaGroup; recorrente?: boolean; prefixes: string[]; linkedTo?: string }
  export const DEFAULT_AREAS: Area[];
  export const OUTRAS_ENTRADAS = 'outras-entradas', OUTRAS_SAIDAS = 'outras-saidas';
  export function areaOf(code: string, kind: 'receita' | 'despesa', areas: Area[]): Area; // maior prefixo; sem casamento ou code '' → Outras do lado
  export const budgeted = (a: Area) => a.group !== 'investimento' && a.group !== 'neutro';
  export function parseAreas(raw: unknown): Area[] | null; // valida forma; inválido → null
  ```

`DEFAULT_AREAS` (id, nome, lado, grupo, recorrente, prefixos, linkedTo):

| id | nome | lado | grupo | rec. | prefixos | linkedTo |
|---|---|---|---|---|---|---|
| fundos-entrada | Fundos e repasses | entrada | fundos | | 1.1.1.02 | |
| mensalidades | Mensalidades | entrada | receita | | 1.1.1.01.0001 | |
| doacoes-dizimos | Doações e dízimos | entrada | receita | | 1.1.1.01.0002, 1.1.1.01.0003 | |
| outras-associados | Outras de associados | entrada | receita | | 1.1.1.01.0009 | |
| contrib-alimentacao | Contribuição Alimentação | entrada | receita | | 1.1.1.01.0006 | alimentacao |
| contrib-festividades | Contribuição Festividades | entrada | receita | | 1.1.1.01.0005 | eventos |
| contrib-preparo | Contribuição Preparo e Plantio | entrada | receita | | 1.1.1.01.0004, 1.1.1.01.0007 | preparo |
| contrib-obra | Contribuição Obra | entrada | receita | | 1.1.1.01.0010 | investimento |
| eventos-vendas | Eventos e vendas | entrada | receita | | 1.1.1.03 | |
| outras-entradas | Outras entradas | entrada | receita | | (nenhum) | |
| fundos-saida | Fundos e repasses | saida | fundos | | 2.1.1.02.0001 … 2.1.1.02.0007 (7 códigos) | |
| alimentacao | Alimentação | saida | dia-a-dia | sim | 2.1.1.03.0024, 2.1.1.03.0036 | |
| contas-casa | Contas da casa | saida | dia-a-dia | sim | 2.1.1.03.0001, .0005, .0012, .0014 | |
| limpeza-consumo | Limpeza e consumo | saida | dia-a-dia | sim | 2.1.1.03.0006, .0007, .0022, .0023 | |
| taxas | Taxas e tarifas | saida | dia-a-dia | sim | 2.1.1.04 | |
| preparo | Preparo e plantio | saida | dia-a-dia | sim | 2.1.1.03.0026, 2.1.1.03.0027 | |
| manutencao | Manutenção | saida | dia-a-dia | não | 2.1.1.03.0018, .0019, .0020 | |
| eventos | Eventos e festividades | saida | dia-a-dia | não | 2.1.1.02.0011, 2.1.1.03.0029, 2.1.1.03.0030 | |
| departamentos | Departamentos | saida | dia-a-dia | não | 2.1.1.02.0012 | |
| doacoes-saida | Doações e repasses próprios | saida | dia-a-dia | não | 2.1.1.02.0008, 2.1.1.02.0009 | |
| outras-saidas | Outras despesas | saida | dia-a-dia | não | 2.1.1.03 | |
| investimento | Obras e bens | saida | investimento | | 2.1.1.06, 2.1.1.07 | |
| adiantamentos | Adiantamentos | saida | neutro | | 2.1.1.05 | |

(".0005" = mesmo grupo do código anterior: escreva o código completo.)

- [ ] **Step 1: Write the failing tests** (`areas.test.ts`)
  - `areaOf('2.1.1.03.0024','despesa',DEFAULT_AREAS).id === 'alimentacao'`
  - `areaOf('2.1.1.02.0011','despesa',…).id === 'eventos'` e `.recorrente === false`
  - `areaOf('2.1.1.02.0003','despesa',…).id === 'fundos-saida'`; `areaOf('1.1.1.02.0003','receita',…).id === 'fundos-entrada'`
  - maior prefixo vence: `areaOf('2.1.1.03.0039','despesa',…).id === 'outras-saidas'` e `areaOf('2.1.1.03.0018',…).id === 'manutencao'`
  - `areaOf('','despesa',…).id === OUTRAS_SAIDAS`; `areaOf('9.9','receita',…).id === OUTRAS_ENTRADAS`
  - `areaOf('2.1.1.07.0001','despesa',…).group === 'investimento'` e `budgeted(...) === false`
  - todo código folha de `realValorTipos.json` cai numa área do mesmo lado do `kind` ('entrada'→receita) e nenhum código de despesa conhecido cai em `outras-saidas`, exceto 2.1.1.03.0009, .0010, .0025 e .0039
  - `parseAreas([{ id: 'x' }]) === null`; `parseAreas(DEFAULT_AREAS)` deep-equals `DEFAULT_AREAS`
- [ ] **Step 2:** `pnpm vitest run src/domain/areas.test.ts`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** Implemente `src/domain/areas.ts` com as interfaces acima. `areaOf` filtra as áreas do lado (`receita`→`entrada`), escolhe o maior prefixo com `code === p || code.startsWith(p + '.')` e, sem casamento, cai no fallback.
- [ ] **Step 4:** Rode o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(orcamento): áreas do orçamento sobre o plano de contas`

### Task 2: Repasse só nos fundos (saúde) + migração de `settings/health`

**Files:**
- Modify: `src/domain/types.ts:17` (`DEFAULT_HEALTH`)
- Modify: `src/domain/health.ts:4-5,23-24`
- Modify: `src/data/repo.ts:220` (`getHealthSettings`)
- Test: `src/domain/health.test.ts`

**Interfaces:**
- Produces: `export const FUND_DESPESA_CODES: string[]` (2.1.1.02.0001…0007) em `types.ts`; `export function migrateHealth(s: HealthSettings): { settings: HealthSettings; changed: boolean }` em `health.ts`.
- `DEFAULT_HEALTH.passThroughDespesaPrefixes = FUND_DESPESA_CODES`. Os demais campos não mudam.

- [ ] **Step 1: Write the failing tests** (em `health.test.ts`)
  - `migrateHealth({...DEFAULT_HEALTH, passThroughDespesaPrefixes: ['2.1.1.02']})` → `changed: true` e `settings.passThroughDespesaPrefixes` igual a `FUND_DESPESA_CODES`
  - `migrateHealth({...DEFAULT_HEALTH, passThroughDespesaPrefixes: ['2.1.1.02', '2.1.1.09']})` → `changed: false`, valor intacto
  - mês com linhas `2.1.1.02` (nível 4, 80000), `2.1.1.02.0001` (50000) e `2.1.1.02.0011` (30000), `totalDespesasCents` 80000 e prefixos novos: `monthHealth(...).ownDespesaCents === 30000` (Eventos conta como próprio; só o fundo sai)
  - o mesmo mês com o prefixo antigo `['2.1.1.02']` continua dando `ownDespesaCents === 0` (soma por folha não duplica pai e filha)
- [ ] **Step 2:** `pnpm vitest run src/domain/health.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Em `health.ts`, troque `sumLevel4` por uma soma sobre `leafLines(lines)` com `starts(code, prefixes)`. Adicione `migrateHealth`. Em `repo.ts`, `getHealthSettings` aplica `migrateHealth` e, se `changed`, grava com `saveHealthSettings` antes de retornar.
- [ ] **Step 4:** `pnpm test`. Esperado: PASS em todo o projeto. Se um teste existente de simulator, snapshot ou summary mudar de valor por causa da regra nova, atualize o valor esperado e explique no commit.
- [ ] **Step 5:** Commit: `fix(saude): repasse só nos fundos; eventos, departamentos e doações contam como gasto próprio`

### Task 3: Orçamento — domínio

**Files:**
- Create: `src/domain/budget.ts`
- Test: `src/domain/budget.test.ts`

**Interfaces:**
- Consumes: `Area`, `areaOf`, `budgeted` (Task 1); `baseline` (`src/domain/simulator.ts`); `leafLines` (`health.ts`).
- Produces:
  ```ts
  export interface BudgetData { months: Record<string, Cents[]>; imprevistosPct: number; metaObra?: { nome: string; cents: Cents } } // 12 valores por área (jan..dez)
  export interface Budget extends BudgetData { year: number; updatedAt: string; updatedBy: string; previous?: BudgetData & { updatedAt: string; updatedBy: string } }
  export const DEFAULT_IMPREVISTOS_PCT = 10;
  export function actualByArea(m: MonthSummary, areas: Area[]): { byArea: Record<string, Cents>; unmapped: number } // folhas; unmapped = linhas com code ''
  export function suggestBudget(months: MonthSummary[], s: HealthSettings, areas: Area[], year: number, now: Month, opts?: { mensalidadesCents?: Cents }): Record<string, Cents[]>
  export function scaleMonths(arr: Cents[], monthlyAvg: Cents): Cents[]
  export const avgMonthly = (arr: Cents[]): Cents
  export interface BudgetTotals { entradas: Cents; fundosEntrada: Cents; fundosSaida: Cents; recorrente: Cents; naoRecorrente: Cents; imprevistos: Cents; sobra: Cents }
  export function budgetTotals(b: BudgetData, areas: Area[], monthIdx?: number): BudgetTotals // sem monthIdx = média mensal do ano
  export function ytd(months: MonthSummary[], b: BudgetData, areas: Area[], year: number): Record<string, { orcado: Cents; realizado: Cents }> // só meses fechados importados do ano
  export function parseBudget(raw: unknown): Budget | null
  export function withPrevious(old: Budget | null, next: Omit<Budget, 'previous'>): Budget
  ```

Regras:
- `suggestBudget`: chama `baseline(months, { ...s, passThroughReceitaPrefixes: [], passThroughDespesaPrefixes: [] }, now)` para os fundos entrarem. Para cada área orçável e cada mês `year-01..year-12`, soma `valueAt(code, mês)` dos códigos de `b.codes` cuja `areaOf` é a área. Com `opts.mensalidadesCents`, a área `mensalidades` recebe esse valor nos 12 meses. Sem baseline, todas as áreas ficam com 12 zeros.
- `scaleMonths`: mantém a proporção. Se a soma for 0, distribui igual. O resto do arredondamento vai para o índice 11. Resultado inteiro ≥ 0, e a soma é exatamente `monthlyAvg * 12`.
- `budgetTotals`: `entradas` = soma das áreas do lado entrada, incluindo fundos. `recorrente` e `naoRecorrente` = dia a dia por flag. `imprevistos = Math.round((recorrente + naoRecorrente) * pct / 100)`. `sobra = entradas − fundosSaida − recorrente − naoRecorrente − imprevistos`.
- `withPrevious`: `previous` = dados de `old` sem o `previous` dele (um nível).

- [ ] **Step 1: Write the failing tests** (`budget.test.ts`, reuse o fixture `month()` de `simulator.test.ts` copiando-o, com a linha `2.1.1.02.0011`)
  - `scaleMonths([100,100,200,…(12)], 300)` mantém a proporção, e a soma é igual a 3600
  - `scaleMonths(Array(12).fill(0), 1000)` → onze de 1000 e o último ajustado; soma 12000. `scaleMonths([...], 0)` → todos 0
  - `budgetTotals` com entradas 10000 (fundos-entrada 3000 incluídos), fundos-saida 3000, alimentacao 2000, eventos 1000, pct 10 → `imprevistos 300`, `sobra 3700`
  - `suggestBudget` sobre 12 meses do fixture (rec 100000, energia 30000, alim 20000, pass 50000) → `mensalidades` 12 × 100000, `alimentacao` 12 × 20000, `contas-casa` 12 × 30000, `fundos-saida` 12 × 50000; `investimento` e `adiantamentos` ausentes
  - `suggestBudget([], …)` → todas as áreas orçáveis com 12 zeros
  - `suggestBudget(…, { mensalidadesCents: 777 })` → `mensalidades` 12 × 777
  - `actualByArea` de mês com linha `{ code: '', cents: 500, kind: 'despesa' }` → `byArea['outras-saidas']` inclui 500 e `unmapped === 1`
  - `ytd` com meses 2027-01 e 2027-02 importados e orçamento de alimentacao 2000/mês → `{ orcado: 4000, realizado: <soma real> }`; mês prévio não entra
  - `parseBudget({ year: 2027, months: { a: [1.5] } })` → `null` (não inteiro / não 12 itens); um `Budget` válido volta igual
  - `withPrevious(b1, b2).previous` = dados de `b1` sem `previous`; `withPrevious(null, b2).previous === undefined`
- [ ] **Step 2:** `pnpm vitest run src/domain/budget.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implemente `src/domain/budget.ts`.
- [ ] **Step 4:** Rode o teste. Esperado: PASS.
- [ ] **Step 5:** Commit: `feat(orcamento): sugestão pelo histórico, totais, orçado × realizado`

### Task 4: Persistência

**Files:**
- Modify: `src/data/repo.ts` (junto de `getHealthSettings`)
- Test: `src/data/repo.test.ts` (se cobrir o emulador; senão, só typecheck)

**Interfaces:**
- Produces:
  ```ts
  export const getAreas: () => Promise<Area[]>              // settings/areas.list via parseAreas; ausente ou inválido → DEFAULT_AREAS
  export const saveAreas: (a: Area[]) => Promise<void>      // settings/areas { list }
  export const getBudget: (year: number) => Promise<Budget | null> // budgets/{year} via parseBudget
  export const saveBudget: (next: BudgetData & { year: number }) => Promise<Budget> // lê o atual, aplica withPrevious, grava updatedAt ISO e updatedBy = auth.currentUser.email (sem e-mail → erro 'Sessão sem e-mail: entre novamente')
  export const undoBudget: (year: number) => Promise<Budget | null> // troca pelo previous; sem previous → null
  ```
- [ ] **Step 1:** Implemente no padrão de `getHealthSettings`/`setSnapshotArchived`. Grave objetos limpos com `JSON.parse(JSON.stringify(...))`, como `saveScenario`.
- [ ] **Step 2:** `pnpm typecheck`. Esperado: sem erros.
- [ ] **Step 3:** Commit: `feat(orcamento): budgets/{ano} e settings/areas`

### Task 5: Tela Orçamento

**Files:**
- Create: `src/pages/Budget.tsx`
- Modify: `src/app/routes.tsx` (rota `/orcamento`)
- Modify: `src/app/Layout.tsx:11-16` (item "Orçamento", ícone `Wallet` do lucide, no grupo Principal, logo após Painel)
- Test: `e2e/smoke.spec.ts` (a rota abre e mostra o título "Orçamento")

**Interfaces:**
- Consumes: Tasks 1, 3 e 4; `listMonths`, `getHealthSettings`, `listDues`, `listAliases`, `listMembers`; `duesBasis(overview(memberIndex(months, dues, aliases), 24))` como em `src/pages/Simulator.tsx:63`, cujo valor mensal (`expectedCents × rateBp / 10000`, arredondado) vira `opts.mensalidadesCents`.

Conteúdo, de cima para baixo:
1. `PageHeader` com título "Orçamento". Seletor de ano: ano corrente e seguinte, mais os anos com orçamento salvo. Ações: "Usar sugestão", "Desfazer" (só com `previous`) e "Salvar orçamento {ano}" (primário, desabilitado sem mudanças).
2. Sem orçamento salvo: `Alert` "Ainda não aprovado: valores sugeridos pela média dos últimos 12 meses."
3. Com `unmapped > 0` na janela: `Alert` "N contas antigas sem correspondência entram em Outras" e link para `/configuracoes`.
4. Faixa-resumo (`budgetTotals` sem `monthIdx`), em linha no desktop e empilhada no celular: Entradas − Fundos (saída) − Dia a dia recorrente − Não recorrente − Imprevistos ({pct}%, campo numérico 0–50) = **Sobra para investimento por mês**. Sobra negativa usa tom ruim, sinal de menos e o texto "falta". Nunca só cor.
5. Quatro `Card`s: **Entradas**, **Fundos e repasses** (entrada e saída lado a lado, mais a diferença), **Dia a dia recorrente**, **Dia a dia não recorrente**. Cada linha: nome da área, "média 12m" (`avgMonthly` da sugestão), campo "orçado/mês" (R$, `parseBRL`; ao sair do campo aplica `scaleMonths`), "no ano: realizado de orçado" com uma barra horizontal fina (realizado/orçado, rótulo em texto, acima de 100% em tom ruim) e a variação vs. média em %. Áreas de contribuição com `linkedTo` mostram "ajuda {nome da área}" abaixo do nome.
6. Estado editado fica em memória até "Salvar". Ao sair com mudanças não salvas, mostra `confirm` nativo.

- [ ] **Step 1:** Escreva o teste e2e: navegar a `/orcamento` logado, esperar o heading "Orçamento" e o texto "Sobra para investimento".
- [ ] **Step 2:** `pnpm test:e2e`. Esperado: FAIL.
- [ ] **Step 3:** Implemente a página, a rota e o item de menu.
- [ ] **Step 4:** `pnpm test:e2e && pnpm lint && pnpm typecheck`. Esperado: PASS.
- [ ] **Step 5:** Rode o app (`pnpm dev`) com dados reais e confira com o usuário: totais batem com os balancetes do ano, e um ajuste muda a sobra na hora. Rode o fluxo impeccable (critique + polish) até ≥ 36/40.
- [ ] **Step 6:** Commit: `feat(orcamento): tela Orçamento com áreas ajustáveis e sobra para investimento`

### Task 6: Editor de áreas em Configurações

**Files:**
- Modify: `src/pages/Settings.tsx` (novo `Card` "Áreas do orçamento")

**Interfaces:**
- Consumes: `getAreas`, `saveAreas`, `DEFAULT_AREAS`, `areaOf`; `leafAccounts(chartOf(...), kind)` de `accounts.ts` para listar as contas.

Conteúdo: tabela das áreas de saída do dia a dia com nome editável e caixa "recorrente". Abaixo, tabela de contas folha (código, nome) com `select` da área do mesmo lado. Mudar o select move o código: tira de `prefixes` da área antiga quando ele está lá literalmente, senão adiciona o código exato na nova (o maior prefixo vence). Botões "Salvar áreas" e "Restaurar padrão". Este último usa `confirm`.

- [ ] **Step 1:** Implemente.
- [ ] **Step 2:** `pnpm lint && pnpm typecheck && pnpm test`. Esperado: PASS.
- [ ] **Step 3:** Confira manualmente: mover "Gás de Cozinha" para "Contas da casa" muda o Orçamento depois de salvar.
- [ ] **Step 4:** Commit: `feat(orcamento): editar áreas e marca recorrente em Configurações`

### Task 7: Verificação e publicação

- [ ] **Step 1:** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:emulator && pnpm build`. Tudo PASS.
- [ ] **Step 2:** Revisão de código do branch inteiro (`/code-review`).
- [ ] **Step 3:** Atualize `docs/README.md` ou a seção de telas com "Orçamento" e a nota de versão: "repasse agora é só fundos; números próprios de meses passados mudam".
- [ ] **Step 4:** Peça confirmação ao usuário e publique com `firebase deploy -P prod --only hosting`.
