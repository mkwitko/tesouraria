export type Cents = number;
export type Month = string; // YYYY-MM
// legacyCategory: nome do Real Valor antigo ainda sem conta atual (category ''); some quando o mapeamento dá a conta
export interface ReceiptItem { beneficiary: string; memberSlug: string; description: string; category: string; complement: string; cents: Cents; cashboxId?: string; manualCashbox?: boolean; legacyCategory?: string }
export interface Payment { method: string; cents: Cents }
export interface Receipt { number: string; date: string; month: Month; payer: string; totalCents: Cents; items: ReceiptItem[]; memberSlugs: string[]; payments?: Payment[] }
export interface Expense { number: string; date: string; month: Month; category: string; docType: string; docNumber: string; supplier: string; cents: Cents; notes: string; cashboxId?: string; manualCashbox?: boolean; payments?: Payment[]; legacyCategory?: string }
export interface BalanceteLine { code: string; name: string; level: number; kind: 'receita' | 'despesa'; cents: Cents }
export interface Balancete { month: Month; openingCents: Cents; lines: BalanceteLine[]; totalReceitasCents: Cents; totalDespesasCents: Cents; resultCents: Cents; accounts: { name: string; cents: Cents }[]; totalAccountsCents: Cents; preliminary?: boolean }
export interface BankTx { fitid: string; date: string; month: Month; cents: Cents; type: 'CREDIT' | 'DEBIT'; memo: string }
export interface Cashbox { id: string; name: string; color: string; active: boolean; isDefault: boolean; openingCents: Cents }
export interface CashboxRule { id: string; kind: 'receita' | 'despesa'; category: string; complementContains?: string; cashboxId: string; priority: number }
export interface MonthSummary { month: Month; balancete: Balancete; receitasByCashbox: Record<string, Cents>; despesasByCashbox: Record<string, Cents>; receiptCount: number; memberTotals: Record<string, Cents>; receitasByMethod?: Record<string, Cents>; despesasByMethod?: Record<string, Cents>; check: { xlsxReceitasCents: Cents; xlsxDespesasCents: Cents; receitasMatch: boolean; despesasMatch: boolean }; importedAt: string; sourceHashes: Record<string, string>; overrides?: MonthOverride[]; importedAtByKind?: Record<string, string>; paymentsScope?: 'receitas' | 'despesas' | 'ambos' } // importedAtByKind: data da última importação de cada tipo de arquivo; paymentsScope: forma de pagamento só de receitas (A7), só de despesas (C3) ou ambos (Real Valor antigo)
/** Substituição confirmada pelo usuário na importação (ex.: prévio sobre final); fica registrada no mês. */
export interface MonthOverride { kind: string; reason: string; at: string }
export interface HealthSettings { reserveMonths: number; passThroughReceitaPrefixes: string[]; passThroughDespesaPrefixes: string[]; advancePrefixes: string[]; fixedPrefixes: string[]; fixedExcludeCodes: string[] }
export const DEFAULT_HEALTH: HealthSettings = { reserveMonths: 3, passThroughReceitaPrefixes: ['1.1.1.02'], passThroughDespesaPrefixes: ['2.1.1.02'], advancePrefixes: ['2.1.1.05'], fixedPrefixes: ['2.1.1.03', '2.1.1.04'], fixedExcludeCodes: ['2.1.1.03.0024', '2.1.1.03.0029'] };
export interface ForecastItem { id: string; description: string; kind: 'receita' | 'despesa'; cents: Cents; startMonth: Month; endMonth?: Month; recurring: boolean; scenarios: ('conservador' | 'base' | 'otimista')[] }
export interface ProjectionPoint { month: Month; receitaCents: Cents; despesaCents: Cents; saldoCents: Cents }
export interface PresentationSnapshot {
  id?: string; month: Month; createdAt: string;
  summary: { receitaCents: Cents; despesaCents: Cents; ownReceitaCents: Cents; ownDespesaCents: Cents; surplusCents: Cents; accountsCents: Cents };
  byCashbox: { name: string; color: string; receitaCents: Cents; despesaCents: Cents }[];
  topCategories: { name: string; kind: 'receita' | 'despesa'; cents: Cents }[];
  series: { month: Month; ownReceitaCents: Cents; ownDespesaCents: Cents; accountsCents: Cents }[];
  health: { status: 'saudavel' | 'atencao' | 'critico'; reserveMonths: number | null; goalMonths: number; goalCents?: Cents }; // goalCents: meta de reserva em centavos (snapshots antigos não têm)
  projection: Record<'conservador' | 'base' | 'otimista', ProjectionPoint[]>;
  contributorsCount: number | null; notes: string;
  dues?: { month: Month; rate: number; openCents: Cents }; // só agregados: sem nomes nem contagem de devedores
}

export interface DuesItem { month: Month; charge: string; origin: string; installment: string; cents: Cents; paidCents: Cents; openCents: Cents; status: string }
export interface DuesDoc { name: string; items: DuesItem[]; updatedAt: string }
export interface DuesMonthly { month: Month; expectedCents: Cents; paidCents: Cents; openCents: Cents; membersWithOpen: number; chargedCount: number }

/** Simulador (admin): ajuste por categoria do plano de contas (código ou prefixo), em % ou R$/mês, com período opcional. */
/** `duesTargetBp`: atalho de mensalidades; o valor em R$ é recalculado a partir da adimplência alvo (pontos-base). */
export interface ScenarioAdjustment { code: string; kind: 'receita' | 'despesa'; mode: 'pct' | 'cents'; value: number; startMonth?: Month; endMonth?: Month; duesTargetBp?: number }
export interface ScenarioItem { month: Month; kind: 'receita' | 'despesa'; cents: Cents; description: string }
/** Documento scenarios/{id}; nunca entra em snapshot. */
export interface Scenario { id: string; name: string; adjustments: ScenarioAdjustment[]; items: ScenarioItem[]; horizon: number; updatedAt: string }
