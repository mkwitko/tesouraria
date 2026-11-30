import { parseBalanceteText } from './balancete';
import { sha256, type ParsedFile } from './bundle';
import { parseOfx } from './ofx';
import { pdfToLines } from './pdfText';
import { parseDespesasSheet, parseReceitasSheet, readWorkbook } from './xlsx';

/** Lê um arquivo solto e identifica o tipo. PDFs que não são balancete viram anexos. */
export async function parseFile(file: File): Promise<ParsedFile> {
  const buf = await file.arrayBuffer();
  const base = { name: file.name, sha256: await sha256(buf), month: null, buf };
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx') {
    const { kind, rows } = readWorkbook(buf);
    return { ...base, kind, data: kind === 'receitas' ? parseReceitasSheet(rows) : parseDespesasSheet(rows) };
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
