import { parseBalanceteText } from './balancete';
import { sha256, type ParsedFile } from './bundle';
import { parseOfx } from './ofx';
import { pdfToLines } from './pdfText';
import * as XLSX from 'xlsx';
import { parseBalanceteSheet } from './balanceteXlsx';
import { isDuesWorkbook, parseDuesWorkbook } from './dues';
import { parsePagamentosSheet } from './pagamentos';
import { parseDespesasSheet, parseReceitasSheet, readWorkbook } from './xlsx';

const rowsOf = (ws: XLSX.WorkSheet) => XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true });

/** Identifica o XLSX: Mensalidades (aba Composição), Receitas/Despesas (nome da aba) ou, pelo cabeçalho, Balancete / Forma de pagamento. */
function parseWorkbookFile(buf: ArrayBuffer): { kind: 'balancete' | 'receitas' | 'despesas' | 'pagamentos' | 'mensalidades'; data: unknown } {
  const wb = XLSX.read(buf, { type: 'array' });
  if (isDuesWorkbook(wb)) return { kind: 'mensalidades', data: parseDuesWorkbook(wb) };
  if (wb.Sheets['Receitas'] || wb.Sheets['Despesas']) {
    const { kind, rows } = readWorkbook(buf);
    return { kind, data: kind === 'receitas' ? parseReceitasSheet(rows) : parseDespesasSheet(rows) };
  }
  const rows = rowsOf(wb.Sheets[wb.SheetNames[0]] ?? {});
  const head = rows.slice(0, 8).map(r => String(r[0] ?? '')).join('\n');
  if (/BALANCETE/i.test(head)) return { kind: 'balancete', data: parseBalanceteSheet(rows) };
  if (/FORMA DE PAGAMENTO/i.test(head)) return { kind: 'pagamentos', data: parsePagamentosSheet(rows) };
  throw new Error('Planilha não reconhecida (esperado: Balancete, Receitas, Despesas, Forma de pagamento ou Mensalidades)');
}

/** Lê um arquivo solto e identifica o tipo. PDFs que não são balancete viram anexos. */
export async function parseFile(file: File): Promise<ParsedFile> {
  const buf = await file.arrayBuffer();
  const base = { name: file.name, sha256: await sha256(buf), month: null, buf };
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx') {
    return { ...base, ...parseWorkbookFile(buf) };
  }
  if (ext === 'ofx') return { ...base, kind: 'ofx', data: parseOfx(new TextDecoder('windows-1252').decode(buf)) };
  if (ext === 'pdf') {
    const lines = await pdfToLines(buf);
    if (lines.some(l => /^BALANCETE/i.test(l.trim()))) return { ...base, kind: 'balancete', data: parseBalanceteText(lines) };
  }
  return { ...base, kind: 'anexo' };
}

export const mimeOf = (name: string) => {
  const e = name.split('.').pop()?.toLowerCase();
  return e === 'pdf' ? 'application/pdf' : e === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : e === 'ofx' ? 'application/x-ofx' : 'application/octet-stream';
};
