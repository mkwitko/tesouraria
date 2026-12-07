# Futuro e capacidade de investimento (parte 2): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tela Futuro: saldo projetado seguindo o orçamento, reserva mínima, "livre para obra", data da meta e um "e se?" por área.

**Architecture:**
- `simulate()` ganha uma entrada opcional de orçamento: cada conta recebe o valor da sua área, repartido na proporção da base.
- O novo módulo `domain/capacity.ts` lê os pontos simulados e calcula o livre para obra, a data da meta e o efeito do "e se".
- A reserva mínima passa a ser 3 meses do gasto do dia a dia. Eventos, departamentos e doações ficam fora, por decisão do usuário em 2026-12-07. A regra muda só por configuração e migração, sem fórmula nova.

**Tech Stack:** React 19 + TS, Recharts, Vitest, Playwright (emuladores Firebase).

**Spec:** `docs/superpowers/specs/2026-12-07-orcamento-e-simplificacao-design.md` (seção 3 e "Regras de cálculo")

## Global Constraints

- Dinheiro em centavos inteiros.
- Uma só fonte de cálculo: Futuro usa `simulate()` + `budgetTotals()`, nunca conta paralela.
- Repasses (fundos) seguem neutros na projeção. Investimento projetado = 0. Imprevistos entram como despesa própria (`imprevistosPct` × dia a dia orçado).
- Saldo de partida = `totalAccountsCents` do último mês fechado.
- Reserva mínima = `reserveMonths` × média de 12 meses do gasto do dia a dia.
  - Entram `2.1.1.03` e `2.1.1.04`, com Alimentação e Manutenção.
  - Ficam fora as contas de eventos `2.1.1.03.0029` e `2.1.1.03.0030`. Departamentos e doações já ficam fora, porque estão em `2.1.1.02`.
- Projeção e Simulador continuam no ar até a parte 3.
- pt-BR, linguagem para leigos, DESIGN.md (regra do campo verde único).

## Review Focus

- Ano da projeção sem orçamento salvo: usar o orçamento salvo do ano anterior mais próximo. Sem nenhum salvo, usar a sugestão. Nunca zerar receitas. Teste na Tarefa 2.
- Sem nenhum mês fechado (`baseline` nulo): a tela mostra o vazio sem quebrar. Teste e2e na Tarefa 4.
- Livre hoje negativo: a frase diz "faltam R$ X para a reserva", nunca "R$ −X livre". Teste na Tarefa 3.
- Meta nunca alcançada no horizonte: a frase diz "não chega em 24 meses" e informa quanto faltará. Teste na Tarefa 3.
- Gasto recente em Obras (2.1.1.06/07) não pode virar gasto projetado. Teste na Tarefa 2.

---

### Task 1: Reserva = todo o dia a dia

**Files:**
- Modify: `src/domain/types.ts` (`DEFAULT_HEALTH`)
- Modify: `src/domain/health.ts` (`migrateHealth`)
- Modify: textos "despesa fixa" em `src/pages/Dashboard.tsx`, `src/pages/Settings.tsx`, `src/pages/Projection.tsx`, `src/pages/Simulator.tsx` e `src/domain/snapshot.ts:219`
- Test: `src/domain/health.test.ts`

**Interfaces:**
- Produces: `DEFAULT_HEALTH.fixedPrefixes = ['2.1.1.03', '2.1.1.04']` (sem mudança) e `DEFAULT_HEALTH.fixedExcludeCodes = ['2.1.1.03.0029', '2.1.1.03.0030']`.

- [ ] **Step 1: Teste**

```ts
it('alimentação passa a contar na reserva; eventos continuam fora', () => {
  const r = migrateHealth({ ...DEFAULT_HEALTH, fixedExcludeCodes: ['2.1.1.03.0024', '2.1.1.03.0029'] });
  expect(r.changed).toBe(true);
  expect(r.settings.fixedExcludeCodes).toEqual(['2.1.1.03.0029', '2.1.1.03.0030']);
});
it('exclusões personalizadas ficam', () => {
  expect(migrateHealth({ ...DEFAULT_HEALTH, fixedExcludeCodes: ['2.1.1.03.0024'] }).changed).toBe(false);
});
it('fixedCents: alimentação 100 entra, eventos 0030 50 e departamentos 2.1.1.02.0012 30 ficam fora', () => {
  // mês com 2.1.1.03.0024 = 100, 2.1.1.03.0030 = 50 e 2.1.1.02.0012 = 30 → 100
});
```

- [ ] **Step 2:** Rodar `npx vitest run src/domain/health.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
  - `migrateHealth` aplica as duas migrações de forma independente. `changed` fica true se qualquer uma mudar.
  - Testes antigos que contavam com Alimentação fora da reserva: ajustar o valor esperado e citar no commit.
  - Textos: "despesa fixa" vira "gasto do dia a dia".
  - Settings: rótulos "Gasto do dia a dia (prefixos)" e "Códigos fora da reserva".
  - Slides v1/v2 congelados (`Saude.tsx`) não mudam.
- [ ] **Step 4:** Rodar `npx vitest run`. Esperado: tudo verde.
- [ ] **Step 5:** Commit `feat(saude): reserva mínima inclui alimentação; eventos, departamentos e doações ficam fora`. Adicionar uma linha no release note em `docs/README.md`.

### Task 2: `simulate()` seguindo o orçamento

**Files:**
- Modify: `src/domain/simulator.ts`
- Test: `src/domain/simulator.test.ts`

**Interfaces:**
- Consumes: `Area`, `areaOf`, `budgeted` (areas.ts); `BudgetData`, `budgetTotals` (budget.ts).
- Produces:
  - `ScenarioInput` ganha o campo opcional `budget?: { areas: Area[]; byYear: Record<number, BudgetData>; fallback: BudgetData; scale?: Record<string, number> }`.
  - `scale` é um fator por área, por exemplo `{ alimentacao: 0.9 }`, usado pelo "e se".
  - Novo export: `budgetFor(byYear, fallback, year): BudgetData`. Usa o ano exato; senão, o maior ano anterior; senão, o menor ano posterior; senão, `fallback`.

Regras, aplicadas antes dos ajustes e itens existentes:
1. Linha cuja área não é orçável (investimento, neutro) recebe 0.
2. Para cada área orçável fora de `fundos`, o valor do mês é `budget.months[id][mes-1]` × `scale[id] ?? 1`, arredondado. Esse valor é repartido entre as linhas da área na proporção da base, com o resto na última linha (mesma regra do modo `cents`, mas como total e não como delta).
3. Área sem linha base: o valor entra numa linha com `code = area.prefixes[0] ?? 'area.' + id`.
4. Linha `{ code: 'imprevistos', kind: 'despesa' }` com valor `budgetTotals(budgetDoMes, areas, mes-1).imprevistos`. Esse valor já usa o dia a dia sem escala. Com escala, recalcular sobre os valores escalados: `Math.round((recorrente+naoRecorrente escalados) * pct / 100)`.

- [ ] **Step 1: Testes** (reaproveitar `month()` do arquivo e `DEFAULT_AREAS`)

```ts
describe('simulate com orçamento', () => {
  const hist = Array.from({ length: 12 }, (_, i) => month(ym(24 + i))); // 2026-01..12
  const b = baseline(hist, S, '2027-01')!;
  const bud = (alim: number, rec: number): BudgetData => ({ imprevistosPct: 10, months: { mensalidades: Array(12).fill(rec), alimentacao: Array(12).fill(alim), 'contas-casa': Array(12).fill(30000) } });
  it('cada área vale o orçado; imprevistos sobre o dia a dia', () => {
    const p = simulate(b, S, { adjustments: [], items: [], budget: { areas: DEFAULT_AREAS, byYear: { 2027: bud(10000, 200000) }, fallback: bud(0, 0) } }, 1)[0];
    expect(p.ownReceitaCents).toBe(200000);
    expect(p.ownDespesaCents).toBe(10000 + 30000 + 4000);
    expect(p.balanceCents).toBe(300000 + 200000 - 44000);
  });
  it('ano sem orçamento usa o ano anterior salvo', () => {
    const pts = simulate(b, S, { adjustments: [], items: [], budget: { areas: DEFAULT_AREAS, byYear: { 2027: bud(10000, 200000) }, fallback: bud(0, 0) } }, 13);
    expect(pts[12].month).toBe('2028-01');
    expect(pts[12].ownReceitaCents).toBe(200000);
  });
  it('gasto recente em obra não é projetado', () => {
    const h2 = hist.map(m => ({ ...m, balancete: { ...m.balancete, lines: [...m.balancete.lines, L('2.1.1.07.0001', 'despesa', 99999)] } }));
    const p = simulate(baseline(h2, S, '2027-01')!, S, { adjustments: [], items: [], budget: { areas: DEFAULT_AREAS, byYear: { 2027: bud(10000, 200000) }, fallback: bud(0, 0) } }, 1)[0];
    expect(p.ownDespesaCents).toBe(44000);
  });
  it('scale reduz só a área', () => {
    const p = simulate(b, S, { adjustments: [], items: [], budget: { areas: DEFAULT_AREAS, byYear: { 2027: bud(10000, 200000) }, fallback: bud(0, 0), scale: { alimentacao: 0.8 } } }, 1)[0];
    expect(p.ownDespesaCents).toBe(8000 + 30000 + 3800);
  });
  it('budgetFor: exato, anterior, posterior, fallback', () => { /* 4 expects */ });
});
```

- [ ] **Step 2:** Rodar `npx vitest run src/domain/simulator.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Testes antigos do simulate sem `budget` não mudam.
- [ ] **Step 4:** Rodar `npx vitest run`. Esperado: tudo verde.
- [ ] **Step 5:** Commit `feat(futuro): simulate segue o orçamento por área`.

### Task 3: Capacidade de investimento

**Files:**
- Create: `src/domain/capacity.ts`, `src/domain/capacity.test.ts`

**Interfaces:**
- Consumes: `SimPoint` (simulator.ts).
- Produces:
```ts
export interface CapPoint { month: Month; balanceCents: Cents; reserveCents: Cents; livreCents: Cents }
/** reserveCents = round(reserveMonths × fixedAvgCents); livre = saldo − reserva (pode ser negativo). */
export function capacitySeries(pts: SimPoint[], reserveMonths: number): CapPoint[]
/** Primeiro mês com livre ≥ alvo; null se não chega. */
export function monthReaching(cap: CapPoint[], targetCents: Cents): Month | null
/** Frase-resumo para leigos. */
export function capacitySentence(o: { livreHoje: Cents; cap: CapPoint[]; meta?: { nome: string; cents: Cents }; sobraMensal: Cents }): string
```

Textos (exatos; `R$` via `formatBRL`, mês via `monthShort`):
- Livre hoje < 0: `Faltam R$ X para completar a reserva.` Se completa no horizonte, acrescentar: ` Seguindo o orçamento, ela fica completa em <mês>.`
- Com meta, alcançada: `Obra "<nome>" (R$ Y): dinheiro disponível em <mês>.`
- Com meta, não alcançada: `Obra "<nome>" (R$ Y): não chega em <n> meses; em <último mês> haverá R$ Z livre.`
- Sem meta: `Seguindo o orçamento, em <último mês> o núcleo terá R$ Z livre para obra. Dá para investir até R$ S/mês.` Se a sobra for ≤ 0, a frase termina com ` O orçamento não deixa sobra para obra.`

- [ ] **Step 1:** Testes: um para cada frase acima, mais `monthReaching` com null e `capacitySeries` com reserva arredondada.
- [ ] **Step 2:** Rodar `npx vitest run src/domain/capacity.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(futuro): capital livre, data da meta e frase-resumo`.

### Task 4: Tela Futuro

**Files:**
- Create: `src/pages/Future.tsx`
- Modify: `src/app/routes.tsx` (rota `/futuro`), `src/app/Layout.tsx` (item "Futuro" logo após Orçamento, ícone `TrendingUp`)
- Modify: `e2e/smoke.spec.ts`

**Interfaces:**
- Consumes:
  - `baseline`, `simulate`, `budgetFor` (Tarefa 2).
  - `capacitySeries`, `monthReaching`, `capacitySentence` (Tarefa 3).
  - `getBudget(year)`, `getAreas`, `getHealthSettings`, `listMonths`, `listDues`, `listAliases`.
  - `suggestBudget` + mensalidades por `duesBasis`, igual ao Budget.tsx. Extrair a conta das mensalidades para `budget.ts` como `mensalidadesSuggestion(months, dues, aliases)` e usar nas duas telas.
- Dados: orçamentos salvos do ano atual e do próximo. O fallback é a sugestão do ano atual, mesclada sob o salvo do mesmo jeito que o Budget faz.

Layout (Operate; DESIGN.md):
1. Topo: frase-resumo em destaque. Ao lado, números grandes com "Saldo hoje", "Reserva mínima" e "Livre para obra hoje" (ou "Falta para a reserva").
2. Gráfico Recharts de 24 meses:
   - Área do saldo.
   - Faixa sombreada de 0 até a reserva, com o rótulo "Reserva mínima".
   - Acima da reserva, a área verde "Livre para obra".
   - Com `metaObra`, linha tracejada na reserva + meta.
   - `role="img"` com um aria-label que resume o gráfico.
3. Card "E se?":
   - Uma linha por área de saída do dia a dia com valor orçado > 0, com pills `0%`, `−10%` e `−20%`.
   - Estado local, sem salvar.
   - Resultado: "A obra fica pronta N meses antes" (com meta) ou "+R$ X livre em <último mês>" (sem meta).
   - Botão "Limpar".
4. Sem orçamento salvo: Alert "Projeção pela sugestão; aprove o orçamento em Orçamento" com link.
5. Sem mês fechado: `Empty`.

- [ ] **Step 1:** Teste e2e: `futuro: abre com a frase-resumo`. Abrir `/futuro` e esperar o heading "Futuro" e o texto "livre" (timeout 15s).
- [ ] **Step 2:** Implementar a página, a rota e o menu.
- [ ] **Step 3:** Rodar `npm run lint && npx tsc -b && npx vitest run && npm run build`. Esperado: tudo verde. Depois, rodar o e2e do Futuro.
- [ ] **Step 4:** Revisar o design com impeccable critique em `src/pages/Future.tsx` (meta ≥ 36/40), corrigir e tirar screenshot.
- [ ] **Step 5:** Commit `feat(futuro): tela Futuro com reserva, livre para obra e e se`.

### Task 5: Revisão final

- [ ] Revisão do branch inteiro com um revisor novo (opus). Corrigir os pontos importantes.
- [ ] Atualizar `docs/README.md`.
- [ ] Relatório ao usuário e comando de deploy.
