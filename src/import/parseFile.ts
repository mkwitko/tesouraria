import { parseBalanceteText } from './balancete';
import { legacyKind, legacyTitleMonth, parseLegacyBalancete, parseLegacyEntradas, parseLegacyPagamentos, parseLegacySaidas } from './legacy';
import { monthFromName, sha256, type ParsedFile } from './bundle';
import { guessKind, type ReadError } from './checklist';
import { parseOfx } from './ofx';
import { pdfToLines } from './pdfText';
import * as XLSX from 'xlsx';
import { parseBalanceteSheet } from './balanceteXlsx';
import { isDuesWorkbook, parseDuesWorkbook } from './dues';
import { parsePagamentosSheet } from './pagamentos';
import { parseDespesasSheet, parseReceitasSheet } from './xlsx';

const rowsOf = (ws: XLSX.WorkSheet) => XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true });

/** Identifica o XLSX: Mensalidades (aba Composição), Receitas/Despesas (nome da aba) ou, pelo cabeçalho, Balancete / Forma de pagamento. */
function parseWorkbookFile(buf: ArrayBuffer): { kind: 'balancete' | 'receitas' | 'despesas' | 'pagamentos' | 'mensalidades'; data: unknown } {
  const wb = XLSX.read(buf, { type: 'array' });
  if (isDuesWorkbook(wb)) return { kind: 'mensalidades', data: parseDuesWorkbook(wb) };
  if (wb.Sheets['Receitas'] || wb.Sheets['Despesas']) {
    const kind = wb.Sheets['Receitas'] ? 'receitas' : 'despesas';
    const rows = rowsOf(wb.Sheets[kind === 'receitas' ? 'Receitas' : 'Despesas']);
    return { kind, data: kind === 'receitas' ? parseReceitasSheet(rows) : parseDespesasSheet(rows) };
  }
  const rows = rowsOf(wb.Sheets[wb.SheetNames[0]] ?? {});
  const head = rows.slice(0, 8).map(r => String(r[0] ?? '')).join('\n');
  if (/BALANCETE/i.test(head)) return { kind: 'balancete', data: parseBalanceteSheet(rows) };
  if (/FORMA DE PAGAMENTO/i.test(head)) return { kind: 'pagamentos', data: parsePagamentosSheet(rows) };
  throw new Error('Planilha não reconhecida (esperado: Balancete, Receitas, Despesas, Forma de pagamento ou Mensalidades)');
}

/** Lê um arquivo solto e identifica o tipo. PDFs que não são balancete nem relatório do Real Valor antigo viram anexos. */
export async function parseFile(file: File): Promise<ParsedFile> {
  const buf = await file.arrayBuffer();
  const base = { name: file.name, sha256: await sha256(buf), month: null, buf };
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx') {
    return { ...base, ...parseWorkbookFile(buf) };
  }
  const isOfx = ext === 'ofx' || (ext !== 'pdf' && ext !== 'xlsx' && /^\s*(OFXHEADER|<OFX>)/i.test(new TextDecoder().decode(buf.slice(0, 64)))); // extrato salvo sem extensão
  if (isOfx) return { ...base, kind: 'ofx', data: parseOfx(new TextDecoder('windows-1252').decode(buf)) };
  if (ext === 'pdf') {
    const lines = await pdfToLines(buf);
    const legacy = legacyKind(lines); // Real Valor antigo: mesmos espaços do mês que os XLSX atuais
    if (legacy) return { ...base, ...((legacy === 'receitas' || legacy === 'despesas') && { month: legacyTitleMonth(lines) }), kind: legacy, data: legacy === 'balancete' ? parseLegacyBalancete(lines) : legacy === 'receitas' ? parseLegacyEntradas(lines) : legacy === 'pagamentos' ? parseLegacyPagamentos(lines) : parseLegacySaidas(lines) };
    if (lines.some(l => /^BALANCETE/i.test(l.trim()))) return { ...base, kind: 'balancete', data: parseBalanceteText(lines) };
  }
  return { ...base, kind: 'anexo' };
}

const MONTH_NAMES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const plainText = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Tipo e mês de um arquivo que falhou na leitura: pelo conteúdo (título/abas) primeiro, pelo nome só como reserva. */
export async function sniffFile(file: File): Promise<Pick<ReadError, 'kind' | 'month'>> {
  let kind: ReadError['kind'] = null, month: ReadError['month'] = null;
  try {
    if (/\.xlsx$/i.test(file.name)) {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const rows = rowsOf(wb.Sheets[wb.SheetNames[0]] ?? {}).slice(0, 12);
      const head = rows.map(r => String(r[0] ?? '')).join('\n');
      kind = isDuesWorkbook(wb) ? 'mensalidades' : /FORMA DE PAGAMENTO/i.test(head) ? 'pagamentos' : /BALANCETE/i.test(head) ? 'balancete' : wb.Sheets['Receitas'] ? 'receitas' : wb.Sheets['Despesas'] ? 'despesas' : null;
      const t = /^(\p{L}+)\s*\/\s*(\d{4})$/u.exec(rows.map(r => String(r[0] ?? '').trim()).find(x => /^(\p{L}+)\s*\/\s*\d{4}$/u.test(x) && MONTH_NAMES.includes(plainText(x.split('/')[0].trim()))) ?? '');
      if (t) month = `${t[2]}-${String(MONTH_NAMES.indexOf(plainText(t[1])) + 1).padStart(2, '0')}`;
      else { // Receitas/Despesas: mês pela primeira data dd/mm/aaaa
        const d = rowsOf(wb.Sheets['Receitas'] ?? wb.Sheets['Despesas'] ?? {}).flat().map(String).map(x => /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(x)).find(Boolean);
        if (d) month = `${d[3]}-${d[2]}`;
      }
    }
  } catch { /* sem conteúdo legível: usa o nome */ }
  return { kind: kind ?? guessKind(file.name), month: month ?? monthFromName(file.name) };
}

export const mimeOf = (name: string) => {
  const e = name.split('.').pop()?.toLowerCase();
  return e === 'pdf' ? 'application/pdf' : e === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : e === 'ofx' ? 'application/x-ofx' : 'application/octet-stream';
};
