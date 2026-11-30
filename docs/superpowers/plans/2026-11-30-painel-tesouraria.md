# Painel da Tesouraria Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Painel web somente leitura que importa os relatórios mensais do Real Valor, mostra situação por conta/caixa/sócio, mede saúde financeira, projeta 12 meses e gera apresentação interativa.

**Architecture:** SPA React sem servidor de aplicação. Parsers puros (testáveis) transformam XLSX/PDF/OFX em tipos de domínio; funções puras calculam caixas, saúde e projeção; Firestore guarda dados com regras allow-list; um Cloudflare Worker com binding R2 guarda arquivos originais após validar o ID token do Firebase.

**Tech Stack:** pnpm, Vite, React 18, TypeScript strict, React Router, Tailwind v4 (`@tailwindcss/vite`), Recharts, Firebase JS SDK v11 (Auth e-mail/senha, Firestore), SheetJS (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, não a versão npm 0.18), `pdfjs-dist`, Vitest, `@firebase/rules-unit-testing`, Playwright, Cloudflare Workers + `jose`.

**Spec:** `docs/superpowers/specs/2026-11-30-painel-tesouraria-design.md`

## Global Constraints

- Dinheiro: `Cents = number` inteiro seguro (`Number.isSafeInteger`); nunca float em cálculo; arredondar só na conversão de texto/XLSX (`Math.round(valor * 100)`).
- Mês: string `YYYY-MM`; data: `YYYY-MM-DD`; fuso America/Sao_Paulo; exibição pt-BR (`Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'})`).
- Saldo de conta e saldo de caixa nunca somados entre si.
- Importação idempotente: IDs = mês (`months`), número do recibo (`receipts`), número da despesa (`expenses`), FITID (`bankTx`), SHA-256 (`documents`). Reimportação preserva `manualCashbox`.
- Allow-list inicial: `tes.mestrejosecarvalho@udv.org.br`; exigir `email_verified`.
- Apresentação: zero dados de sócio; contagens de pessoas só se ≥ 5; fornecedores não aparecem.
- Sem dados reais no repositório (fixtures sintéticas). Arquivos reais só em `~/Downloads`, lidos por script local.
- Interface em pt-BR, mobile-first, contraste AA, navegável por teclado.
- Logs/console sem nomes, valores individuais ou tokens.

## Review Focus

- XLSX de Receitas com recibo de vários beneficiários e linha de beneficiário igual ao pagador → itens atribuídos ao beneficiário certo (teste em Task 2).
- Valores com vírgula/milhar (`"1.437,31"`), número float do XLSX (`62.8`) e negativos `-R$ 52,42` → centavos exatos (teste em Task 1).
- Mesmo mês importado duas vezes, com caixa manual alterada entre as importações → sem duplicata e caixa manual preservada (teste em Task 5).
- Usuário logado com e-mail fora da allow-list ou não verificado → nega leitura e escrita; snapshot não pode ser alterado (teste em Task 7).
- Histórico com menos de 12 meses ou sem ano anterior → projeção usa média disponível, sem divisão por zero e sem fator sazonal (teste em Task 6).

---

### Task 1: Scaffold, dinheiro, tipos de domínio e documentação do novo rumo

**Files:**
- Create: `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.gitignore`, `.env.example`, `eslint.config.js`, `src/main.tsx`, `src/App.tsx`, `src/index.css`
- Create: `src/domain/types.ts`, `src/domain/money.ts`, `src/domain/money.test.ts`
- Create: `docs/architecture/adr/007-painel-somente-leitura-firebase.md`
- Modify: `docs/README.md`, `docs/architecture/adr/README.md`, `docs/superpowers/plans/README.md`, `CLAUDE.md` (seção "Rumo atual" apontando para o design e ADR-007)

**Interfaces:**
- Produces (`src/domain/types.ts`):
  ```ts
  export type Cents = number;
  export type Month = string; // YYYY-MM
  export interface ReceiptItem { beneficiary: string; memberSlug: string; description: string; category: string; complement: string; cents: Cents; cashboxId?: string; manualCashbox?: boolean }
  export interface Receipt { number: string; date: string; month: Month; payer: string; totalCents: Cents; items: ReceiptItem[]; memberSlugs: string[] }
  export interface Expense { number: string; date: string; month: Month; category: string; docType: string; docNumber: string; supplier: string; cents: Cents; notes: string; cashboxId?: string; manualCashbox?: boolean }
  export interface BalanceteLine { code: string; name: string; level: number; kind: 'receita' | 'despesa'; cents: Cents }
  export interface Balancete { month: Month; openingCents: Cents; lines: BalanceteLine[]; totalReceitasCents: Cents; totalDespesasCents: Cents; resultCents: Cents; accounts: { name: string; cents: Cents }[]; totalAccountsCents: Cents }
  export interface BankTx { fitid: string; date: string; month: Month; cents: Cents; type: 'CREDIT' | 'DEBIT'; memo: string }
  export interface Cashbox { id: string; name: string; color: string; active: boolean; isDefault: boolean; openingCents: Cents }
  export interface CashboxRule { id: string; kind: 'receita' | 'despesa'; category: string; complementContains?: string; cashboxId: string; priority: number }
  export interface MonthSummary { month: Month; balancete: Balancete; receitasByCashbox: Record<string, Cents>; despesasByCashbox: Record<string, Cents>; receiptCount: number; memberTotals: Record<string, Cents>; check: { xlsxReceitasCents: Cents; xlsxDespesasCents: Cents; receitasMatch: boolean; despesasMatch: boolean }; importedAt: string; sourceHashes: Record<string, string> }
  export interface HealthSettings { reserveMonths: number; passThroughReceitaPrefixes: string[]; passThroughDespesaPrefixes: string[]; advancePrefixes: string[]; fixedPrefixes: string[]; fixedExcludeCodes: string[] }
  export const DEFAULT_HEALTH: HealthSettings = { reserveMonths: 3, passThroughReceitaPrefixes: ['1.1.1.02'], passThroughDespesaPrefixes: ['2.1.1.02'], advancePrefixes: ['2.1.1.05'], fixedPrefixes: ['2.1.1.03', '2.1.1.04'], fixedExcludeCodes: ['2.1.1.03.0024', '2.1.1.03.0029'] };
  export interface ForecastItem { id: string; description: string; kind: 'receita' | 'despesa'; cents: Cents; startMonth: Month; endMonth?: Month; recurring: boolean; scenarios: ('conservador' | 'base' | 'otimista')[] }
  ```
- Produces (`src/domain/money.ts`): `parseBRL(text: string): Cents` (aceita `R$ 1.437,31`, `-R$ 52,42`, `+R$ 23,50`, `1.437,31`); `fromNumber(n: number): Cents`; `formatBRL(c: Cents): string`; `assertCents(c: number): Cents` (lança se não for inteiro seguro).

- [ ] **Step 1:** `pnpm create vite . --template react-ts`, adicionar deps da Tech Stack, scripts `dev`, `build`, `test` (`vitest run`), `lint`, `typecheck` (`tsc -b --noEmit`). `.gitignore` inclui `node_modules`, `dist`, `.env*` (exceto `.env.example`), `.firebase`, `*.local`, `samples/`.
- [ ] **Step 2: Teste falho** `src/domain/money.test.ts`:
  ```ts
  expect(parseBRL('R$ 1.437,31')).toBe(143731);
  expect(parseBRL('-R$ 52,42')).toBe(-5242);
  expect(parseBRL('+R$ 23,50')).toBe(2350);
  expect(parseBRL('3.490,96')).toBe(349096);
  expect(fromNumber(62.8)).toBe(6280);
  expect(fromNumber(0.1 + 0.2)).toBe(30);
  expect(formatBRL(143731)).toBe('R$ 1.437,31');
  expect(() => parseBRL('abc')).toThrow();
  expect(() => assertCents(1.5)).toThrow();
  ```
- [ ] **Step 3:** `pnpm test src/domain/money.test.ts` → FAIL.
- [ ] **Step 4:** Implementar `money.ts` e `types.ts`.
- [ ] **Step 5:** `pnpm test && pnpm typecheck && pnpm lint && pnpm build` → tudo verde.
- [ ] **Step 6:** Escrever ADR-007 (contexto, opções A/B/C, decisão, consequências, status Aceito) resumindo "Mudança de rumo" do design; marcar planos 01–05 em `plans/README.md` como "suspensos pelo ADR-007"; atualizar `docs/README.md` e `CLAUDE.md` com ponteiro para design e ADR-007 (sem remover invariantes; anotar quais não se aplicam ao MVP).
- [ ] **Step 7:** Commit `feat: scaffold app, money utilities and ADR-007`.

### Task 2: Parsers XLSX de Receitas e Despesas

**Files:**
- Create: `src/import/xlsx.ts`, `src/import/xlsx.test.ts`, `src/domain/members.ts`, `src/domain/members.test.ts`

**Interfaces:**
- Consumes: tipos e `fromNumber` da Task 1.
- Produces: `parseReceitasSheet(rows: unknown[][]): Receipt[]`; `parseDespesasSheet(rows: unknown[][]): Expense[]`; `readWorkbook(buf: ArrayBuffer): { kind: 'receitas' | 'despesas'; rows: unknown[][] }` (detecta pela aba `Receitas`/`Despesas`); `memberSlug(name: string): string` (minúsculas, sem acento, espaços únicos, trim, hifens no lugar de espaço); `splitDescription(d: string): { category: string; complement: string }` (divide no primeiro `' - '`).

Formato de Receitas (aba `Receitas`, linha 1 cabeçalho `Data|Número|Nome|Descrição|Valor`): linha com Data preenchida e Descrição `Total` abre recibo (pagador = Nome); linha só com Nome = beneficiário atual; linha só com Descrição+Valor = item do beneficiário atual (padrão = pagador); linha vazia fecha. Data `DD/MM/YYYY` → `YYYY-MM-DD`. Despesas (aba `Despesas`): `Número da despesa|Data|Categoria|Tipo Doc|Nº Doc|Fornecedor|Valor|Documentos|Observações`; `-` vira `''`.

- [ ] **Step 1: Testes falhos** com linhas sintéticas (nomes fictícios):
  ```ts
  const rows = [['Data','Número','Nome','Descrição','Valor'],
    ['01/10/2026','0001-2026','Ana Teste','Total',265],
    ['','','Ana Teste','',''],['','','','Mensalidade',130],['','','','Mensalidade Novo Encanto',5],
    ['','','Beto Teste','',''],['','','','Mensalidade',130],['','','','',''],
    ['02/10/2026','0002-2026','Caio Teste','Total',45],['','','','Bazar - brecho',45],['','','','','']];
  const r = parseReceitasSheet(rows);
  expect(r).toHaveLength(2);
  expect(r[0]).toMatchObject({ number: '0001-2026', date: '2026-10-01', month: '2026-10', payer: 'Ana Teste', totalCents: 26500 });
  expect(r[0].items.map(i => [i.beneficiary, i.cents])).toEqual([['Ana Teste',13000],['Ana Teste',500],['Beto Teste',13000]]);
  expect(r[0].memberSlugs).toEqual(['ana-teste','beto-teste']);
  expect(r[1].items[0]).toMatchObject({ beneficiary: 'Caio Teste', category: 'Bazar', complement: 'brecho', cents: 4500 });
  expect(memberSlug('  José  da Silva ')).toBe('jose-da-silva');
  ```
  Teste de Despesas: linha `['D0001-2026','05/10/2026','Taxas Diversas','Extrato','N/A','Banco X',1437.31,'Abrir','-']` → `{ number:'D0001-2026', date:'2026-10-05', cents:143731, notes:'' }`. Teste: recibo cuja soma dos itens ≠ Total lança erro com número do recibo.
- [ ] **Step 2:** `pnpm test src/import/xlsx.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: parse Real Valor receitas and despesas spreadsheets`.

### Task 3: Parsers do Balancete (PDF) e OFX + verificação local com arquivos reais

**Files:**
- Create: `src/import/balancete.ts`, `src/import/balancete.test.ts`, `src/import/pdfText.ts`, `src/import/ofx.ts`, `src/import/ofx.test.ts`, `scripts/check-real.ts`

**Interfaces:**
- Produces: `parseBalanceteText(lines: string[]): Balancete`; `pdfToLines(buf: ArrayBuffer): Promise<string[]>` (pdf.js; agrupa itens por página e `transform[5]` arredondado, ordena por x, junta com dois espaços); `parseOfx(text: string): { accountId: string; start: string; end: string; txs: BankTx[] }`. Detecção de mês fica em `groupFilesByMonth` (Task 4).

Regras do balancete: mês de `"<Mês> de <AAAA>"` após `BALANCETE`; `SALDO ANTERIOR ... R$ x`; linhas `^\s*(\d(\.\d+)+)\s+(.+?)\s+R\$\s*([\d.,]+)$` viram `BalanceteLine` (level = número de segmentos; kind por prefixo `1.` receita / `2.` despesa); `RECEITAS OPERACIONAIS` e `DESPESAS` dão totais; `RESULTADO DO PERÍODO`; bloco após `SALDO FINAL EM CONTAS` até `TOTAL`: linhas com nome em maiúsculas/título seguidas de `R$` que não são cabeçalho de grupo (`Contas Bancárias`, `Conta Transitória`, `Carteira` são grupos; conta = linha seguinte com valor) — guardar pares (nome da linha de detalhe, valor). Ignorar rodapés `Página x de y` e `Emitido em`. Validar: soma das linhas de nível 4 (`x.x.x.xx`) de receita = total de receitas, idem despesas; saldo anterior + resultado = TOTAL; senão lança erro descritivo.

OFX: SGML sem fechamento obrigatório; ler `<TAG>valor` por regex; `DTPOSTED` `YYYYMMDD...` → data; `TRNAMT` via `fromNumber(Number(...))`.

- [ ] **Step 1: Testes falhos** com texto sintético no layout do balancete (2 grupos de receita, 1 de despesa, 3 contas finais) verificando `openingCents`, `lines.length`, `totalReceitasCents`, `accounts` e `totalAccountsCents`; teste de erro quando a soma não fecha. OFX sintético com 2 `STMTTRN` (crédito 160.00, débito -62.80) → `cents` 16000 e -6280, `month` `2026-10`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** `scripts/check-real.ts <pasta>` (rodar com `pnpm tsx`): lê todos os arquivos da pasta, roda os parsers, imprime só contagens e totais (sem nomes). Rodar em `~/Downloads/drive-download-20261129T164422Z-1-001` e nos XLSX de out/2026. Esperado: balancete receitas `R$ 16.933,68`, despesas `R$ 15.018,53`, total contas `R$ 5.925,72`; XLSX receitas 141 recibos somando `R$ 16.933,68`; despesas 33 somando `R$ 15.018,53`; OFX 178 transações.
- [ ] **Step 6:** Commit `feat: parse balancete PDF and OFX statements`.

### Task 4: Regras de caixa, resumo mensal e lote de importação

**Files:**
- Create: `src/domain/cashboxes.ts`, `src/domain/cashboxes.test.ts`, `src/domain/summary.ts`, `src/domain/summary.test.ts`, `src/import/bundle.ts`, `src/import/bundle.test.ts`

**Interfaces:**
- Produces:
  - `DEFAULT_CASHBOXES: Cashbox[]` (ids `nucleo` padrão, `jovens`, `brecho`, `feirinha`) e `DEFAULT_RULES: CashboxRule[]` (as 3 regras do design).
  - `resolveCashbox(kind, category, complement, rules, defaultId): string` — normaliza sem acento/minúsculas; maior `priority` vence; empate = primeira.
  - `applyRules(receipts, expenses, rules, defaultId): { receipts; expenses }` — não altera itens com `manualCashbox`.
  - `buildMonthSummary(b: Balancete, receipts: Receipt[], expenses: Expense[], hashes: Record<string,string>, now: string): MonthSummary`.
  - `groupFilesByMonth(files: ParsedFile[]): Map<Month, MonthBundle>` onde `ParsedFile = { name: string; sha256: string; kind: 'balancete'|'receitas'|'despesas'|'ofx'|'anexo'; month: Month | null; data?: unknown; buf: ArrayBuffer }` e `MonthBundle = { month; balancete?; receipts?; expenses?; bank?; attachments: ParsedFile[]; problems: string[] }`. Mês: balancete pelo título; XLSX pelo mês predominante das datas; OFX por `DTSTART`; anexo pelo nome (`<Mês> <AAAA>`), senão `null` → problema "escolha o mês".
  - `sha256(buf: ArrayBuffer): Promise<string>` (Web Crypto).

- [ ] **Step 1: Testes falhos:** `Bazar` → `brecho`; `Outras Receitas de Associados` + `feirinha ( Comissão)` → `feirinha`; `Outras Receitas de Associados` sem complemento → `nucleo`; `Cantina Jovens` → `jovens`; `Cantina jóvens` (acento/caixa) → `jovens`; item `manualCashbox` mantém caixa; `buildMonthSummary` com totais iguais → `receitasMatch: true`, diferentes → `false`; `memberTotals` soma por `memberSlug`; `groupFilesByMonth` com balancete sem receitas gera problema "faltam Receitas".
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: cashbox rules, month summary and import bundling`.

### Task 5: Firebase, regras de segurança e camada de dados

**Files:**
- Create: `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`, `tests/rules/firestore.rules.test.ts`, `src/data/firebase.ts`, `src/data/repo.ts`, `src/data/repo.test.ts` (emulador)

**Interfaces:**
- Consumes: tipos, `buildMonthSummary`, `applyRules`.
- Produces (`src/data/repo.ts`):
  `saveMonthBundle(b: MonthBundle, summary: MonthSummary): Promise<void>` (lotes ≤ 450 operações; lê `manualCashbox` existente e preserva; grava `members/{slug}` com `name`); `listMonths(): Promise<MonthSummary[]>`; `getMonth(m)`; `listReceipts(filter: { month?: Month; memberSlug?: string })` (`array-contains` em `memberSlugs`); `listExpenses(month?)`; `listBankTx(month)`; `listMembers()`; `mergeMember(from: string, to: string)` (grava `aliases/{from} = { to }`); `listCashboxes()`; `saveCashbox(c)`; `listRules()`; `saveRule(r)`; `deleteRule(id)`; `reapplyAllRules(): Promise<{ changed: number }>` (reescreve itens e recalcula `receitasByCashbox`/`despesasByCashbox` de cada mês); `getHealthSettings()`/`saveHealthSettings()`; `listForecastItems()`/`saveForecastItem()`/`deleteForecastItem()`; `createSnapshot(s: PresentationSnapshot): Promise<string>`; `getSnapshot(id)`; `listSnapshots()`; `seedDefaults()` (cria caixas/regras/settings se não existirem).

`firestore.rules`:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function isAdmin() {
      return request.auth != null && request.auth.token.email_verified == true
        && request.auth.token.email in ['tes.mestrejosecarvalho@udv.org.br'];
    }
    match /snapshots/{id} { allow read, create: if isAdmin(); allow update, delete: if false; }
    match /{document=**} { allow read, write: if isAdmin(); }
  }
}
```

- [ ] **Step 1:** Criar projeto (confirmar com o usuário antes): `firebase projects:create central-tesouraria-mjc --display-name "Central da Tesouraria"`; `firebase firestore:databases:create "(default)" --location southamerica-east1 --project central-tesouraria-mjc`; habilitar provedor e-mail/senha no console (passo manual do usuário se o CLI não permitir); `firebase apps:create web` e copiar config para `.env.local` (`VITE_FIREBASE_*`).
- [ ] **Step 2: Testes falhos de regras** (emulador): anônimo nega; e-mail admin não verificado nega; e-mail fora da lista nega; admin verificado lê/escreve `months`; admin cria `snapshots` mas `update` e `delete` negam.
- [ ] **Step 3:** `firebase emulators:exec --only firestore,auth "pnpm vitest run tests/rules"` → FAIL; escrever regras → PASS.
- [ ] **Step 4: Testes falhos do repo** (emulador): `saveMonthBundle` duas vezes → mesmo número de docs; item com `manualCashbox` alterado antes da 2ª importação mantém caixa; `reapplyAllRules` após nova regra muda `receitasByCashbox`.
- [ ] **Step 5:** Implementar `repo.ts`; PASS.
- [ ] **Step 6:** Commit `feat: firestore rules and data repository`.

### Task 6: Saúde financeira e projeção

**Files:**
- Create: `src/domain/health.ts`, `src/domain/health.test.ts`, `src/domain/projection.ts`, `src/domain/projection.test.ts`

**Interfaces:**
- Produces:
  - `monthHealth(m: MonthSummary, history: MonthSummary[], s: HealthSettings): { ownReceitaCents; ownDespesaCents; surplusCents; fixedAvgCents; reserveMonths: number | null; status: 'saudavel' | 'atencao' | 'critico' }`. Receita própria = total receitas − linhas nível 4 com prefixo de repasse; despesa própria = total despesas − repasse − adiantamento; fixa = soma de linhas folha (maior nível) com prefixo fixo e código não excluído; `fixedAvgCents` = média dos últimos 12 meses do histórico até `m` (inclusive; menos se não houver); `reserveMonths = totalAccountsCents / fixedAvgCents` (null se média 0).
  - `ScenarioParams = { name: 'conservador'|'base'|'otimista'; receitaPct: number; despesaPct: number }`; `DEFAULT_SCENARIOS` = conservador (−10, +10), base (0, 0), otimista (+10, −5).
  - `project(history: MonthSummary[], items: ForecastItem[], sc: ScenarioParams, horizon = 12): ProjectionPoint[]` com `ProjectionPoint = { month; receitaCents; despesaCents; saldoCents }`. Base por código folha = média dos últimos 12 meses; fator sazonal do mês-alvo = valor do mesmo mês do ano anterior ÷ média daquele ano, só se houver ≥ 24 meses; aplica % do cenário; soma itens manuais ativos no mês e no cenário; saldo parte de `totalAccountsCents` do último mês; `Math.round` por linha.
  - `monthsToGoal(points, fixedAvgCents, reserveMonths): Month | null`.

- [ ] **Step 1: Testes falhos:** caso com receitas 1.000,00 (200,00 repasse) e despesas 900,00 (200,00 repasse, 100,00 adiantamento) → própria 800,00 × 600,00, superávit 200,00; reserva com contas 3.000,00 e fixa média 1.000,00 → 3 e status `saudavel`; superávit negativo + reserva 3 → `atencao`; histórico de 3 meses → projeção usa média de 3 sem sazonal; 24 meses com dezembro dobrado → dezembro projetado ≈ 2× base; cenário conservador reduz receita 10%; item manual recorrente de 500,00 aparece em todos os meses do intervalo; média fixa 0 → `reserveMonths` null sem exceção.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: financial health and 12-month projection`.

### Task 7: Worker de arquivos (Cloudflare R2)

**Files:**
- Create: `worker/wrangler.toml`, `worker/src/index.ts`, `worker/src/auth.ts`, `worker/src/index.test.ts`, `worker/package.json`; `src/data/files.ts`

**Interfaces:**
- Produces (Worker): `PUT /files/:month/:sha256/:filename` (corpo = arquivo; `Content-Type` em `application/pdf`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `application/x-ofx`, `application/octet-stream`, `text/plain`; ≤ 20 MB) → `{ key }`; `GET /files/:key+` → stream do arquivo com `Content-Disposition: attachment`. Ambos exigem `Authorization: Bearer <Firebase ID token>`. `verifyFirebaseToken(token, projectId, allow: string[]): Promise<{ email: string }>` com `jose.createRemoteJWKSet('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')`, `issuer = https://securetoken.google.com/<projectId>`, `audience = projectId`, `email_verified === true`, e-mail na lista. Vars: `FIREBASE_PROJECT_ID`, `ALLOWED_EMAILS`, `ALLOWED_ORIGINS`; binding `FILES` (bucket `tesouraria-docs`).
- Produces (app): `uploadFile(month, sha256, file: File): Promise<string>`; `downloadFile(key): Promise<void>`; grava `documents/{sha256}`.

- [ ] **Step 1: Testes falhos** (Vitest com `verifyFirebaseToken` injetado/mocado): sem token → 401; token de e-mail fora da lista → 403; tipo não permitido → 415; > 20 MB → 413; origem fora de `ALLOWED_ORIGINS` sem cabeçalho CORS; upload válido chama `FILES.put` com a chave `month/sha256/filename`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS.
- [ ] **Step 5:** (confirmar com o usuário; R2 exige cartão na conta) `wrangler r2 bucket create tesouraria-docs`; `wrangler deploy`.
- [ ] **Step 6:** Commit `feat: R2 file worker with Firebase token check`.

### Task 8: Login, layout e tela de importação

**Files:**
- Create: `src/app/AuthGate.tsx`, `src/app/Layout.tsx`, `src/app/routes.tsx`, `src/pages/Login.tsx`, `src/pages/Import.tsx`, `src/components/Money.tsx`

**Interfaces:**
- Consumes: parsers (Tasks 2–3), `groupFilesByMonth`, `applyRules`, `buildMonthSummary`, `saveMonthBundle`, `uploadFile`.
- Produces: rotas `/login`, `/` (Painel), `/importar`, `/meses/:month`, `/receitas`, `/despesas`, `/socios`, `/socios/:slug`, `/caixas`, `/projecao`, `/configuracoes`, `/documentos`, `/apresentacoes`, `/apresentacao/:id`. `<Money cents>` formata BRL com `aria-label`.

- [ ] **Step 1:** Login e-mail/senha com `signInWithEmailAndPassword`; sem tela de cadastro; botão "Esqueci a senha" (`sendPasswordResetEmail`); `AuthGate` redireciona não logados; se e-mail não verificado mostra aviso e botão reenviar verificação.
- [ ] **Step 2:** Importar: área de soltar múltiplos arquivos → parse → `groupFilesByMonth` → tabela por mês (arquivos, totais XLSX vs balancete, problemas, seletor de mês para anexos sem mês) → "Importar N meses" em sequência com barra de progresso; mês com problema bloqueante (sem balancete ou erro de parse) fica desmarcado.
- [ ] **Step 3:** Verificar no emulador com fixtures sintéticas: `pnpm dev` + `firebase emulators:start`; importar duas vezes; contagem de docs igual.
- [ ] **Step 4:** Commit `feat: auth gate and batch month import`.

### Task 9: Telas de leitura (Painel, Meses, Receitas, Despesas, Sócios, Caixas, Projeção, Configurações, Documentos)

**Files:**
- Create: `src/pages/Dashboard.tsx`, `src/pages/MonthDetail.tsx`, `src/pages/Receipts.tsx`, `src/pages/Expenses.tsx`, `src/pages/Members.tsx`, `src/pages/MemberDetail.tsx`, `src/pages/Cashboxes.tsx`, `src/pages/Projection.tsx`, `src/pages/Settings.tsx`, `src/pages/Documents.tsx`, `src/domain/memberStats.ts`, `src/domain/memberStats.test.ts`

**Interfaces:**
- Produces: `memberStats(receipts: Receipt[], slug: string, months: Month[]): { totalCents; byMonth: Record<Month, Cents>; byCategory: Record<string, Cents>; monthsWithout: Month[]; lastDate: string | null }` (considera aliases já resolvidos pelo chamador).

- [ ] **Step 1: Teste falho** de `memberStats`: meses sem contribuição listados; soma por categoria; ignora itens de outros beneficiários do mesmo recibo. → FAIL → implementar → PASS.
- [ ] **Step 2:** Painel: card de status de saúde do último mês; saldos por conta (soma das contas); saldos por caixa (abertura + receitas − despesas acumuladas) em bloco separado com aviso "caixa ≠ conta"; gráfico receitas × despesas próprias 12–36 meses; alerta de conferência XLSX ≠ balancete; alerta de saldo negativo em conta ou caixa.
- [ ] **Step 3:** Meses (balancete por código com comparação ao mês anterior e mesmo mês do ano anterior); Receitas/Despesas (filtro por mês, categoria, caixa; troca manual de caixa grava `manualCashbox`); Fornecedores agregados na tela de Despesas.
- [ ] **Step 4:** Sócios: lista com total 12 meses, última contribuição, meses sem contribuição; ficha com gráfico mensal e por categoria; mesclar duplicados.
- [ ] **Step 5:** Caixas: criar/editar/desativar caixa (nome, cor, saldo inicial jan/2024, padrão único), editar regras com prévia de quantos itens cada regra pega, botão "Reaplicar regras".
- [ ] **Step 6:** Projeção: seletor de cenário, edição dos percentuais, premissas manuais (CRUD), gráfico de saldo projetado com linha da meta (`reserveMonths × fixedAvgCents`), texto "meta atingida em <mês>" ou "superávit mensal necessário: R$ x". Configurações: `HealthSettings` editável. Documentos: lista por mês com download.
- [ ] **Step 7:** `pnpm test && pnpm typecheck && pnpm lint && pnpm build` verde; checagem manual em 375 px de largura.
- [ ] **Step 8:** Commit `feat: dashboard, members, cashboxes and projection screens`.

### Task 10: Apresentação interativa

**Files:**
- Create: `src/domain/snapshot.ts`, `src/domain/snapshot.test.ts`, `src/pages/Presentations.tsx`, `src/pages/Presentation.tsx`, `src/presentation/slides/*.tsx`

**Interfaces:**
- Produces: `PresentationSnapshot = { id?: string; month: Month; createdAt: string; summary: { receitaCents; despesaCents; ownReceitaCents; ownDespesaCents; surplusCents; accountsCents }; byCashbox: { name; color; receitaCents; despesaCents }[]; topCategories: { name; kind; cents }[]; series: { month; ownReceitaCents; ownDespesaCents; accountsCents }[]; health: { status; reserveMonths: number | null; goalMonths: number }; projection: Record<'conservador'|'base'|'otimista', ProjectionPoint[]>; contributorsCount: number | null; notes: string }`; `buildSnapshot(month, months, health, projections, notes, contributorsCount): PresentationSnapshot` (`contributorsCount` vira `null` se < 5; nenhum campo com nome de pessoa ou fornecedor).

- [ ] **Step 1: Teste falho:** snapshot serializado (`JSON.stringify`) não contém nenhum `payer`, `beneficiary`, `supplier` nem slug de sócio do histórico de entrada; `contributorsCount` 4 → `null`, 12 → 12; `topCategories` limitado a 8 por tipo. → FAIL → implementar → PASS.
- [ ] **Step 2:** Botão "Gerar apresentação" (escolhe mês + notas) → `createSnapshot` → abre `/apresentacao/:id`.
- [ ] **Step 3:** Tela cheia (`requestFullscreen`), setas/espaço/toque para navegar, indicador de slide, slides do design (resumo; receitas × despesas; por caixa; principais categorias; evolução; saúde; projeção por cenário com alternância; próximos passos). Gráficos Recharts animados, fonte grande, tema escuro, `prefers-reduced-motion` respeitado.
- [ ] **Step 4:** Commit `feat: interactive monthly presentation from immutable snapshot`.

### Task 11: E2E de fumaça e publicação

**Files:**
- Create: `e2e/smoke.spec.ts`, `playwright.config.ts`, `e2e/fixtures/*` (sintéticos), `docs/operations/runbook-painel.md`

- [ ] **Step 1:** E2E no emulador: cria usuário admin verificado via Admin REST do emulador; login; importa mês sintético; painel mostra total; gera apresentação; navega até o último slide. `firebase emulators:exec --only auth,firestore "pnpm playwright test"` → PASS.
- [ ] **Step 2:** (confirmar com o usuário) Criar conta admin no projeto real e enviar e-mail de verificação; `firebase deploy --only firestore:rules,hosting`; adicionar domínio do Hosting em `ALLOWED_ORIGINS` do Worker e redeploy.
- [ ] **Step 3:** Runbook: importar mês, adicionar admin (editar allow-list em `firestore.rules` e `ALLOWED_EMAILS`), backup: não há backup do Firestore por decisão do usuário (arquivos originais no R2 permitem reimportar; ajustes manuais podem se perder), troca de layout do Real Valor (rodar `scripts/check-real.ts`).
- [ ] **Step 4:** Commit `chore: e2e smoke test, deploy and runbook`.
