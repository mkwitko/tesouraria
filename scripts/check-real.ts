// Uso: pnpm tsx scripts/check-real.ts <pasta|arquivo>...  (imprime contagens e totais; só nomes do plano de contas em topCategories)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { DuesImport } from '../src/domain/dues';
import type { Balancete } from '../src/domain/types';
import { parseFile } from '../src/import/parseFile';
import type { Pagamentos } from '../src/import/pagamentos';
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
console.log(`Outros PDFs (anexos): ${otherPdfs}; arquivos lidos: ${n}`);
