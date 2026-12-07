import { describe, expect, it } from 'vitest';
import { fixedCents, migrateHealth, monthHealth } from './health';
import { DEFAULT_HEALTH, FUND_DESPESA_CODES, type BalanceteLine, type MonthSummary } from './types';

const L = (code: string, kind: 'receita' | 'despesa', cents: number): BalanceteLine => ({ code, name: code, level: code.split('.').length, kind, cents });
const month = (m: string, lines: BalanceteLine[], accounts: number): MonthSummary => {
  const sum = (k: string) => lines.filter(l => l.kind === k && l.level === 4).reduce((s, l) => s + l.cents, 0);
  return { month: m, balancete: { month: m, openingCents: 0, lines, totalReceitasCents: sum('receita'), totalDespesasCents: sum('despesa'), resultCents: 0, accounts: [], totalAccountsCents: accounts }, receitasByCashbox: {}, despesasByCashbox: {}, receiptCount: 0, memberTotals: {}, check: { xlsxReceitasCents: 0, xlsxDespesasCents: 0, receitasMatch: true, despesasMatch: true }, importedAt: '', sourceHashes: {} };
};
// despesa 900: repasse 200 + adiantamento 100 + folha fixa 600 (folha nível 5)
const base = (accounts: number) => month('2026-10', [
  L('1.1.1.01', 'receita', 80000), L('1.1.1.02', 'receita', 20000),
  L('2.1.1.02', 'despesa', 20000), L('2.1.1.02.0001', 'despesa', 20000), L('2.1.1.05', 'despesa', 10000), L('2.1.1.03', 'despesa', 60000), L('2.1.1.03.0001', 'despesa', 60000),
], accounts);

describe('monthHealth', () => {
  it('receita/despesa próprias e superávit', () => {
    const h = monthHealth(base(0), [], DEFAULT_HEALTH);
    expect(h).toMatchObject({ ownReceitaCents: 80000, ownDespesaCents: 60000, surplusCents: 20000, fixedAvgCents: 60000 });
  });
  it('reserva 3 meses e superávit positivo é saudável', () => {
    const h = monthHealth(base(180000), [], DEFAULT_HEALTH);
    expect(h.reserveMonths).toBe(3);
    expect(h.status).toBe('saudavel');
  });
  it('superávit negativo com reserva na meta é atenção', () => {
    const m = month('2026-10', [L('1.1.1.01', 'receita', 10000), L('2.1.1.03', 'despesa', 100000), L('2.1.1.03.0001', 'despesa', 100000)], 300000);
    const h = monthHealth(m, [], DEFAULT_HEALTH);
    expect(h.surplusCents).toBeLessThan(0);
    expect(h.reserveMonths).toBe(3);
    expect(h.status).toBe('atencao');
  });
  it('reserva abaixo de 1 mês é crítico; código excluído não conta como fixo', () => {
    const m = month('2026-10', [L('2.1.1.03', 'despesa', 100000), L('2.1.1.03.0001', 'despesa', 70000), L('2.1.1.03.0029', 'despesa', 30000)], 10000);
    const h = monthHealth(m, [], DEFAULT_HEALTH);
    expect(h.fixedAvgCents).toBe(70000);
    expect(h.status).toBe('critico');
  });
  it('média fixa dos últimos 12 meses até o mês (inclusive)', () => {
    const hist = Array.from({ length: 14 }, (_, i) => month(`2025-${String(i + 1).padStart(2, '0')}`.replace('2025-13', '2026-01').replace('2025-14', '2026-02'), [L('2.1.1.03', 'despesa', 100), L('2.1.1.03.0001', 'despesa', i < 2 ? 9999 : 100)], 0));
    const h = monthHealth(hist[13], hist, DEFAULT_HEALTH);
    expect(h.fixedAvgCents).toBe(100); // os 2 primeiros meses ficam fora da janela
  });
  it('média fixa 0 → reserveMonths null sem exceção', () => {
    const h = monthHealth(month('2026-10', [L('1.1.1.01', 'receita', 100)], 5000), [], DEFAULT_HEALTH);
    expect(h.reserveMonths).toBeNull();
    expect(h.status).toBe('atencao'); // superávit > 0, mas reserva não comprovada
  });
  it('status: superávit > 0 com reserva baixa é atenção', () => {
    expect(monthHealth(base(60000), [], DEFAULT_HEALTH).status).toBe('atencao');
  });
  it('status: superávit exatamente 0 com reserva atendida é atenção', () => {
    const m = month('2026-10', [L('1.1.1.01', 'receita', 60000), L('2.1.1.03', 'despesa', 60000), L('2.1.1.03.0001', 'despesa', 60000)], 180000);
    const h = monthHealth(m, [], DEFAULT_HEALTH);
    expect(h.surplusCents).toBe(0);
    expect(h.status).toBe('atencao');
  });
  it('status: superávit <= 0 e reserva baixa é crítico', () => {
    const m = month('2026-10', [L('2.1.1.03', 'despesa', 60000), L('2.1.1.03.0001', 'despesa', 60000)], 60000);
    expect(monthHealth(m, [], DEFAULT_HEALTH).status).toBe('critico');
  });
});

describe('repasse só nos fundos', () => {
  const m = month('2026-10', [L('2.1.1.02', 'despesa', 80000), L('2.1.1.02.0001', 'despesa', 50000), L('2.1.1.02.0011', 'despesa', 30000)], 0);
  it('eventos contam como despesa própria; só o fundo sai', () => {
    expect(monthHealth(m, [], DEFAULT_HEALTH).ownDespesaCents).toBe(30000);
  });
  it('prefixo antigo do grupo inteiro soma por folha sem duplicar pai e filha', () => {
    expect(monthHealth(m, [], { ...DEFAULT_HEALTH, passThroughDespesaPrefixes: ['2.1.1.02'] }).ownDespesaCents).toBe(0);
  });
});

describe('migrateHealth', () => {
  it('troca o padrão antigo pelos códigos dos fundos', () => {
    const r = migrateHealth({ ...DEFAULT_HEALTH, passThroughDespesaPrefixes: ['2.1.1.02'] });
    expect(r.changed).toBe(true);
    expect(r.settings.passThroughDespesaPrefixes).toEqual(FUND_DESPESA_CODES);
  });
  it('alimentação passa a contar na reserva; eventos continuam fora', () => {
    const r = migrateHealth({ ...DEFAULT_HEALTH, fixedExcludeCodes: ['2.1.1.03.0024', '2.1.1.03.0029'] });
    expect(r.changed).toBe(true);
    expect(r.settings.fixedExcludeCodes).toEqual(['2.1.1.03.0029', '2.1.1.03.0030']);
    expect(migrateHealth(DEFAULT_HEALTH).changed).toBe(false);
  });
  it('exclusões personalizadas ficam', () => {
    expect(migrateHealth({ ...DEFAULT_HEALTH, fixedExcludeCodes: ['2.1.1.03.0024'] }).changed).toBe(false);
  });
  it('reserva: alimentação entra; eventos e departamentos ficam fora', () => {
    const m = month('2026-10', [L('2.1.1.03', 'despesa', 150), L('2.1.1.03.0024', 'despesa', 100), L('2.1.1.03.0030', 'despesa', 50), L('2.1.1.02', 'despesa', 30), L('2.1.1.02.0012', 'despesa', 30)], 0);
    expect(fixedCents(m, DEFAULT_HEALTH)).toBe(100);
  });
  it('não mexe em valor personalizado', () => {
    const r = migrateHealth({ ...DEFAULT_HEALTH, passThroughDespesaPrefixes: ['2.1.1.02', '2.1.1.09'] });
    expect(r.changed).toBe(false);
    expect(r.settings.passThroughDespesaPrefixes).toEqual(['2.1.1.02', '2.1.1.09']);
  });
});

describe('Adiantamento Organ (alimentação)', () => {
  const m = month('2026-10', [
    L('1.1.1.01', 'receita', 80000),
    L('2.1.1.05', 'despesa', 50000), L('2.1.1.05.0003', 'despesa', 30000), L('2.1.1.05.0009', 'despesa', 20000),
  ], 0);
  it('conta como despesa própria e fixa; outros adiantamentos seguem fora', () => {
    expect(monthHealth(m, [], DEFAULT_HEALTH)).toMatchObject({ ownDespesaCents: 30000, fixedAvgCents: 30000 });
  });
  it('configuração salva com os fixos antigos ganha o Organ', () => {
    expect(migrateHealth({ ...DEFAULT_HEALTH, fixedPrefixes: ['2.1.1.03', '2.1.1.04'] }).settings.fixedPrefixes).toEqual(['2.1.1.03', '2.1.1.04', '2.1.1.05.0003']);
  });
});
