// Uso: pnpm tsx scripts/check-real.ts <pasta|arquivo>...  (imprime contagens e totais; só nomes do plano de contas em topCategories)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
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
