import type { BySide } from './nature';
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
/** Repasse de despesa: só os fundos e as mensalidades de outros núcleos (eventos, departamentos e doações do grupo 2.1.1.02 são gasto próprio). */
export const FUND_DESPESA_CODES = ['0001', '0002', '0003', '0004', '0005', '0006', '0007'].map(n => `2.1.1.02.${n}`);
/** Adiantamentos que são gasto de verdade (Adiantamento Organ = compra de alimentação): contam como despesa, mas seguem sem nome nas apresentações. */
export const SPENT_ADVANCE_CODES = ['2.1.1.05.0003'];
export const DEFAULT_HEALTH: HealthSettings = { reserveMonths: 3, passThroughReceitaPrefixes: ['1.1.1.02'], passThroughDespesaPrefixes: FUND_DESPESA_CODES, advancePrefixes: ['2.1.1.05'], fixedPrefixes: ['2.1.1.03', '2.1.1.04', ...SPENT_ADVANCE_CODES], fixedExcludeCodes: ['2.1.1.03.0029', '2.1.1.03.0030'] };
export interface ForecastItem { id: string; description: string; kind: 'receita' | 'despesa'; cents: Cents; startMonth: Month; endMonth?: Month; recurring: boolean; scenarios: ('conservador' | 'base' | 'otimista')[] }
export interface ProjectionPoint { month: Month; receitaCents: Cents; despesaCents: Cents; saldoCents: Cents }
/** Campos comuns às versões do snapshot (os slides reaproveitados leem só estes). */
export interface SnapshotBase {
  id?: string; month: Month; createdAt: string;
  summary: { receitaCents: Cents; despesaCents: Cents; ownReceitaCents: Cents; ownDespesaCents: Cents; surplusCents: Cents; accountsCents: Cents };
  series: { month: Month; ownReceitaCents: Cents | null; ownDespesaCents: Cents; accountsCents: Cents }[]; // null: mês com menos de 5 contribuintes (v2)
  health: { status: 'saudavel' | 'atencao' | 'critico'; reserveMonths: number | null; goalMonths: number; goalCents?: Cents }; // goalCents: meta de reserva em centavos (snapshots antigos não têm)
  projection: Record<'conservador' | 'base' | 'otimista', ProjectionPoint[]>;
  contributorsCount: number | null; notes: string;
  dues?: { month: Month; rate: number; openCents: Cents }; // só agregados: sem nomes nem contagem de devedores
}
/** v1 (sem `version`): slides por caixa e principais categorias. Só leitura: snapshots antigos continuam abrindo. */
export interface PresentationSnapshotV1 extends SnapshotBase {
  version?: undefined;
  byCashbox: { name: string; color: string; receitaCents: Cents; despesaCents: Cents }[];
  topCategories: { name: string; kind: 'receita' | 'despesa'; cents: Cents }[];
}
/**
 * Linha do plano de contas no snapshot v2: valor do mês, comparações, tendência (alinhada a `trendMonths`) e observação.
 * null = mês não importado ou valor suprimido (receita com menos de 5 contribuintes; ver AGRUPADAS).
 */
export interface SnapLine { code: string; name: string; level: number; cents: Cents | null; prevCents: Cents | null; yoyCents: Cents | null; trend: (Cents | null)[]; note?: string }
/** Despesa no drill-down: empresa com data e valor; o resto da conta somado numa linha "Pessoa física / não identificado" com date ''. */
export interface SnapExpense { code: string; date: string; supplier: string; cents: Cents }
export interface SnapResumo { month: Month; openingCents: Cents; receitaCents: Cents; despesaCents: Cents; resultCents: Cents; accounts: { name: string; cents: Cents }[]; totalAccountsCents: Cents; preliminary?: true }
export interface SnapCompare { month: Month; ownReceitaCents: Cents | null; ownDespesaCents: Cents; surplusCents: Cents | null; accountsCents: Cents; preliminary?: true }
/** v2: tabelas completas por categoria, repasses à parte, comparações, pontos de atenção. Só agregados e despesas de fornecedores. */
export interface PresentationSnapshotV2 extends SnapshotBase {
  version: 2; preliminary: boolean; trendMonths: Month[];
  resumo: { cur: SnapResumo; prev?: SnapResumo };
  receitas: SnapLine[]; despesas: SnapLine[]; expenses: SnapExpense[];
  repasses: { name: string; receitaCents: Cents | null; despesaCents: Cents | null }[]; // null: agrupado suprimido
  compare: { cur: SnapCompare; prev?: SnapCompare; yoy?: SnapCompare };
  attention: string[];
}
/** Valor por área no slide; null = suprimido (menos de 5 contribuintes). */
export interface SnapArea { name: string; cents: Cents | null }
/**
 * v3: um slide por pergunta (onde estamos, de onde vem e para onde vai, como foi o ano, orçamento × realizado, para onde
 * vamos, pontos de atenção). Carrega tudo da v2 para o drill-down; os campos novos são só agregados.
 */
export interface PresentationSnapshotV3 extends Omit<PresentationSnapshotV2, 'version'> {
  version: 3;
  onde: { saldoCents: Cents; reservaCents: Cents; livreCents: Cents };
  fluxo: { entradas: SnapArea[]; saidas: SnapArea[]; fundosEntradaCents: Cents | null; fundosSaidaCents: Cents | null };
  sazonal: string[]; // frases de meses fortes e fracos (entradas e saídas)
  orcamento: { name: string; orcadoCents: Cents | null; realizadoCents: Cents }[];
  futuro: { points: { month: Month; saldoCents: Cents; reservaCents: Cents }[]; sentence: string } | null;
  /** Até 12 meses até o mês da apresentação, saídas somadas por natureza (sem fundos; entradas ficam de fora por privacidade); ausente em snapshots antigos. */
  natureza?: { months: { month: Month; saidas: BySide }[]; sentence: string };
}
export type PresentationSnapshot = PresentationSnapshotV1 | PresentationSnapshotV2 | PresentationSnapshotV3;

export interface DuesItem { month: Month; charge: string; origin: string; installment: string; cents: Cents; paidCents: Cents; openCents: Cents; status: string }
export interface DuesDoc { name: string; items: DuesItem[]; updatedAt: string }
export interface DuesMonthly { month: Month; expectedCents: Cents; paidCents: Cents; openCents: Cents; membersWithOpen: number; chargedCount: number }

/** Simulador (admin): ajuste por categoria do plano de contas (código ou prefixo), em % ou R$/mês, com período opcional. */
/** `duesTargetBp`: atalho de mensalidades; o valor em R$ é recalculado a partir da adimplência alvo (pontos-base). */
export interface ScenarioAdjustment { code: string; kind: 'receita' | 'despesa'; mode: 'pct' | 'cents'; value: number; startMonth?: Month; endMonth?: Month; duesTargetBp?: number }
export interface ScenarioItem { month: Month; kind: 'receita' | 'despesa'; cents: Cents; description: string }
/** Documento scenarios/{id}; nunca entra em snapshot. */
export interface Scenario { id: string; name: string; adjustments: ScenarioAdjustment[]; items: ScenarioItem[]; horizon: number; updatedAt: string }
