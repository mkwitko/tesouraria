import { describe, expect, it } from 'vitest';
import { capacitySentence, capacitySeries, monthReaching } from './capacity';
import type { SimPoint } from './simulator';

const P = (month: string, balanceCents: number, fixedAvgCents = 100000): SimPoint =>
  ({ month, balanceCents, fixedAvgCents, ownReceitaCents: 0, ownDespesaCents: 0, surplusCents: 0, reserveMonths: null, status: 'saudavel', cappedCents: 0 });
const cap = capacitySeries([P('2027-01', 250000), P('2027-02', 350000), P('2027-03', 450000)], 3);

describe('capacidade', () => {
  it('reserva = meses × gasto médio; livre = saldo − reserva', () => {
    expect(cap[0]).toEqual({ month: '2027-01', balanceCents: 250000, reserveCents: 300000, livreCents: -50000 });
    expect(capacitySeries([P('2027-01', 0, 33333)], 1.5)[0].reserveCents).toBe(50000);
  });
  it('mês em que o livre alcança o alvo; null se não alcança', () => {
    expect(monthReaching(cap, 50000)).toBe('2027-02');
    expect(monthReaching(cap, 999999)).toBeNull();
  });
  it('livre negativo: faltam para a reserva, nunca valor negativo', () => {
    expect(capacitySentence({ livreHoje: -50000, cap, sobraMensal: 100000 })).toBe('Faltam R$ 500,00 para completar a reserva. Seguindo o orçamento, ela fica completa em fevereiro de 2027.');
    expect(capacitySentence({ livreHoje: -50000, cap: [cap[0]], sobraMensal: 0 })).toBe('Faltam R$ 500,00 para completar a reserva.');
  });
  it('com meta: data ou quanto haverá', () => {
    expect(capacitySentence({ livreHoje: 0, cap, meta: { nome: 'Cozinha', cents: 150000 }, sobraMensal: 1 })).toBe('Obra "Cozinha" (R$ 1.500,00): dinheiro disponível em março de 2027.');
    expect(capacitySentence({ livreHoje: 0, cap, meta: { nome: 'Cozinha', cents: 999999 }, sobraMensal: 1 })).toBe('Obra "Cozinha" (R$ 9.999,99): não chega em 3 meses; em março de 2027 haverá R$ 1.500,00 livre.');
  });
  it('meta já coberta hoje', () => {
    expect(capacitySentence({ livreHoje: 200000, cap, meta: { nome: '', cents: 150000 }, sobraMensal: 1 })).toBe('Obra de R$ 1.500,00: o dinheiro já está disponível, acima da reserva.');
  });
  it('sem meta: livre no fim e quanto dá por mês', () => {
    expect(capacitySentence({ livreHoje: 0, cap, sobraMensal: 100000 })).toBe('Seguindo o orçamento, em março de 2027 o núcleo terá R$ 1.500,00 livre para obra. Dá para investir até R$ 1.000,00/mês.');
    expect(capacitySentence({ livreHoje: 0, cap, sobraMensal: -5 })).toMatch(/O orçamento não deixa sobra para obra\.$/);
  });
});
