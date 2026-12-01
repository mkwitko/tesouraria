// Uso: pnpm tsx scripts/check-real.ts <pasta|arquivo>...  (imprime contagens e totais; só nomes do plano de contas em topCategories e nas contas pendentes)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { DuesImport } from '../src/domain/dues';
import type { Balancete, Expense, Receipt } from '../src/domain/types';
import { chartOf, resolveLegacyBundle } from '../src/domain/accounts';
import { legacyKind } from '../src/import/legacy';
import { parseFile } from '../src/import/parseFile';
import { mergePayments, type Pagamentos } from '../src/import/pagamentos';
import { leafLines } from '../src/domain/health';
import { DEFAULT_HEALTH } from '../src/domain/types';
import { formatBRL } from '../src/domain/money';
import { parseBalanceteText } from '../src/import/balancete';
import { parseOfx } from '../src/import/ofx';
import { pdfToLines } from '../src/import/pdfText';
import { parseDespesasSheet, parseReceitasSheet, readWorkbook } from '../src/import/xlsx';

const ab = (p: string) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const files = process.argv.slice(2).flatMap(a => (statSync(a).isDirectory() ? readdirSync(a).map(f => join(a, f)) : [a]));
let otherPdfs = 0, n = 0;
// Real Valor antigo: conferência cruzada entre os PDFs do mesmo mês
const legacy: { balancete?: Balancete; receipts?: Receipt[]; expenses?: Expense[]; pagamentos?: Pagamentos } = {};
const c3s: Pagamentos[] = [], expensesByMonth = new Map<string, Expense[]>(); // C3 (saída por forma) e C1 de cada mês, para casar por mês do conteúdo

for (const f of files) {
  const ext = extname(f).toLowerCase();
  n++;
  try {
    if (ext === '.xlsx') {
      const pf = await parseFile(new File([ab(f)], basename(f)));
      if (pf.kind === 'balancete') {
        const b = pf.data as Balancete;
        const sum = (k: 'receita' | 'despesa') => b.lines.filter(l => l.level === 4 && l.kind === k).reduce((s, l) => s + l.cents, 0);
        console.log(`XLSX balancete ${b.month}${b.preliminary ? ' (PRÉVIO)' : ''}: ${b.lines.length} linhas, ${b.accounts.length} contas [${b.accounts.map(a => a.name.split(' ')[0]).join(', ')}]`);
        console.log(`  receitas total ${formatBRL(b.totalReceitasCents)} vs linhas ${formatBRL(sum('receita'))} ${sum('receita') === b.totalReceitasCents ? 'OK' : 'DIVERGE'}; despesas total ${formatBRL(b.totalDespesasCents)} vs linhas ${formatBRL(sum('despesa'))} ${sum('despesa') === b.totalDespesasCents ? 'OK' : 'DIVERGE'}`);
        console.log(`  saldo anterior ${formatBRL(b.openingCents)} + resultado ${formatBRL(b.resultCents)} = ${formatBRL(b.openingCents + b.resultCents)}; total contas ${formatBRL(b.totalAccountsCents)} ${b.openingCents + b.resultCents === b.totalAccountsCents ? 'OK' : 'DIVERGE'}`);
        continue;
      }
      if (pf.kind === 'pagamentos') {
        const p = pf.data as Pagamentos;
        const by: Record<string, number> = {}, nums = new Map<string, number>();
        for (const r of p.receitas) { by[r.method] = (by[r.method] ?? 0) + r.cents; nums.set(r.number, (nums.get(r.number) ?? 0) + r.cents); }
        const total = p.receitas.reduce((s, r) => s + r.cents, 0), dtot = p.despesas.reduce((s, r) => s + r.cents, 0);
        console.log(`XLSX forma de pagamento ${p.month}: ${nums.size} recibos, ${p.receitas.length} linhas; receitas ${formatBRL(total)} (${Object.entries(by).map(([k, v]) => `${k} ${formatBRL(v)}`).join(', ')}); despesas ${p.despesas.length} linhas ${formatBRL(dtot)}`);
        continue;
      }
      if (pf.kind === 'mensalidades') {
        const d = pf.data as DuesImport;
        const items = [...d.members.values()].flatMap(m => m.items);
        const bad = items.filter(i => i.cents - i.paidCents !== i.openCents && i.status === 'Em aberto').length;
        console.log(`XLSX mensalidades ${d.months[0]}..${d.months.at(-1)}: ${d.members.size} sócios, ${items.length} itens; Previsto ${formatBRL(d.totals.expectedCents)} / Recebido ${formatBRL(d.totals.paidCents)} / Em aberto ${formatBRL(d.totals.openCents)} (RESUMO confere com Composição: o parser bloqueia se divergir); itens com falta≠valor-pago: ${bad}`);
        continue;
      }
      const { kind, rows } = readWorkbook(ab(f));
      if (kind === 'receitas') {
        const r = parseReceitasSheet(rows);
        console.log(`XLSX receitas: ${r.length} recibos, ${r.reduce((s, x) => s + x.items.length, 0)} itens, total ${formatBRL(r.reduce((s, x) => s + x.totalCents, 0))}`);
      } else {
        const d = parseDespesasSheet(rows);
        console.log(`XLSX despesas: ${d.length} despesas, total ${formatBRL(d.reduce((s, x) => s + x.cents, 0))}`);
      }
    } else if (ext === '.ofx') {
      const o = parseOfx(readFileSync(f, 'latin1'));
      console.log(`OFX: ${o.txs.length} transações, ${o.start}..${o.end}, créditos ${formatBRL(o.txs.filter(t => t.cents > 0).reduce((s, t) => s + t.cents, 0))}, débitos ${formatBRL(o.txs.filter(t => t.cents < 0).reduce((s, t) => s + t.cents, 0))}`);
    } else if (ext === '.pdf') {
      const lines = await pdfToLines(ab(f));
      const lk = legacyKind(lines);
      if (lk) {
        const pf = await parseFile(new File([ab(f)], basename(f)));
        if (lk === 'balancete') { const b = legacy.balancete = pf.data as Balancete; console.log(`PDF antigo balancete ${b.month}: ${b.lines.length} linhas, entradas ${formatBRL(b.totalReceitasCents)}, saídas ${formatBRL(b.totalDespesasCents)}, saldo total ${formatBRL(b.totalAccountsCents)} [${b.accounts.map(a => `${a.name} ${formatBRL(a.cents)}`).join(', ')}]`); }
        if (lk === 'receitas') { const r = legacy.receipts = pf.data as Receipt[]; console.log(`PDF antigo entradas: ${r.length} recibos, ${r.reduce((s, x) => s + x.items.length, 0)} itens, total ${formatBRL(r.reduce((s, x) => s + x.totalCents, 0))}`); }
        if (lk === 'despesas') { const d = legacy.expenses = pf.data as Expense[]; const mm = new Map<string, number>(); for (const x of d) mm.set(x.month, (mm.get(x.month) ?? 0) + 1); expensesByMonth.set([...mm.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '?', d); console.log(`PDF antigo saídas: ${d.length} despesas, total ${formatBRL(d.reduce((s, x) => s + x.cents, 0))}`); }
        if (lk === 'pagamentos' && (pf.data as Pagamentos).scope === 'despesas') {
          const p = pf.data as Pagamentos; c3s.push(p); const by: Record<string, number> = {}; for (const r of p.despesas) by[r.method] = (by[r.method] ?? 0) + r.cents;
          console.log(`PDF antigo saída por forma de pagamento ${p.month}: ${p.despesas.length} linhas, ${Object.keys(by).length} formas (${Object.entries(by).map(([k, v]) => `${k} ${formatBRL(v)}`).join(', ')}), total ${formatBRL(p.despesas.reduce((s, r) => s + r.cents, 0))} (Total Geral e totais dos grupos conferem: o parser bloqueia se divergir)`);
        } else if (lk === 'pagamentos') { const p = legacy.pagamentos = pf.data as Pagamentos; const by: Record<string, number> = {}; for (const r of p.receitas) by[r.method] = (by[r.method] ?? 0) + r.cents; console.log(`PDF antigo entrada por forma de pagamento ${p.month}: ${p.receitas.length} linhas, ${Object.keys(by).length} formas (${Object.entries(by).map(([k, v]) => `${k} ${formatBRL(v)}`).join(', ')}), total ${formatBRL(p.receitas.reduce((s, r) => s + r.cents, 0))}`); }
        continue;
      }
      if (lines.some(l => /^BALANCETE/i.test(l.trim()))) {
        const b = parseBalanceteText(lines);
        console.log(`Balancete ${b.month}: ${b.lines.length} linhas, receitas ${formatBRL(b.totalReceitasCents)}, despesas ${formatBRL(b.totalDespesasCents)}, resultado ${formatBRL(b.resultCents)}, ${b.accounts.length} contas, total contas ${formatBRL(b.totalAccountsCents)}`);
        const tops = leafLines(b.lines).filter(l => l.cents > 0 && l.code && !DEFAULT_HEALTH.advancePrefixes.some(p => l.code.startsWith(p)));
        for (const k of ['receita', 'despesa'] as const) console.log(`  topCategories ${k}: ${tops.filter(l => l.kind === k).sort((x, y) => y.cents - x.cents).slice(0, 8).map(l => l.name).join(' | ')}`);
      } else otherPdfs++;
    }
  } catch (e) {
    console.log(`ERRO em arquivo #${n} (${ext}): ${(e as Error).message.slice(0, 200)}`);
  }
}
for (const p of c3s) {
  const c1 = expensesByMonth.get(p.month);
  if (!c1) { console.log(`Antigo: C3 ${p.month} sem C1 do mesmo mês entre os arquivos lidos`); continue; }
  const m = mergePayments(undefined, c1, p), hit = m.expenses!.filter(e => e.payments?.length).length;
  console.log(`Antigo: C3 ${p.month} x C1 ${p.month}: ${hit} de ${p.despesas.length} linhas da forma casaram com despesas (${c1.length} despesas no C1; ${m.expenses!.filter(e => e.payments?.length && e.payments.reduce((s, x) => s + x.cents, 0) !== e.cents).length} com soma ≠ valor); avisos ${m.warnings.length}`);
}
const { balancete: lb, receipts: lr, expenses: le, pagamentos: lp } = legacy;
const ok = (a: number, b: number) => `${formatBRL(a)} vs balancete ${formatBRL(b)} ${a === b ? 'OK' : 'DIVERGE'}`;
if (lb && lr) console.log(`Antigo: entradas (recibos) ${ok(lr.reduce((s, r) => s + r.totalCents, 0), lb.totalReceitasCents)}`);
if (lb && le) console.log(`Antigo: saídas (despesas) ${ok(le.reduce((s, e) => s + e.cents, 0), lb.totalDespesasCents)}`);
if (lb && lp) console.log(`Antigo: forma de pagamento ${ok(lp.receitas.reduce((s, r) => s + r.cents, 0), lb.totalReceitasCents)}`);
if (lr && lp) { const nums = new Set(lr.map(r => r.number)), miss = lp.receitas.filter(r => !nums.has(r.number)).length; console.log(`Antigo: recibos da forma de pagamento sem recibo nas Entradas: ${miss}; recibos das Entradas sem forma: ${lr.filter(r => !lp.receitas.some(p => p.number === r.number)).length}`); }
const fmtU = (u: { kind: string; name: string }[]) => `${u.length}: ${u.map(x => `${x.kind === 'receita' ? 'E' : 'S'}:${x.name}`).join(' | ')}`;
const part = (p: Parameters<typeof resolveLegacyBundle>[0]) => resolveLegacyBundle(p, {}, chartOf()).unmapped;
if (lb) console.log(`Antigo: balancete, contas sem conta atual (nome idêntico) ${fmtU(part({ balancete: lb }))}`);
if (lr) console.log(`Antigo: itens de recibo, categorias sem conta atual ${fmtU(part({ receipts: lr }))}`);
if (le) console.log(`Antigo: despesas, categorias sem conta atual ${fmtU(part({ expenses: le }))}`);
if (lb || lr || le) console.log(`Antigo: total de nomes distintos pendentes (balancete + itens + despesas): ${part({ balancete: lb, receipts: lr, expenses: le }).length}`);
console.log(`Outros PDFs (anexos): ${otherPdfs}; arquivos lidos: ${n}`);
