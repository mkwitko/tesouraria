import { PDFDocument, StandardFonts } from 'pdf-lib';
import { mkdirSync, writeFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

export const EMAIL = 'tes.mestrejosecarvalho@udv.org.br';
export const PASSWORD = 'senha-e2e-123';
export const OUT = 'e2e/.generated';
const AUTH = 'http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1';
const PROJECT = 'demo-tesouraria';

// Balancete sintético (nomes fictícios), mesmo layout que o parser lê.
const BALANCETE = [
  'BALANCETE PRÉVIO', 'Outubro de 2026',
  'SALDO ANTERIOR  R$ 1.000,00',
  '1.1.1.01 Receitas de Associados  R$ 300,00',
  '1.1.1.02 Receitas Repassadas  R$ 50,00',
  'RECEITAS OPERACIONAIS  R$ 350,00',
  '2.1.1.03 Despesas Fixas  R$ 120,00',
  'DESPESAS  R$ 120,00',
  'RESULTADO DO PERÍODO  R$ 230,00',
  'SALDO FINAL EM CONTAS',
  'Contas Bancárias  R$ 1.000,00',
  'BANCO TESTE S.A.  R$ 1.000,00',
  'Conta Transitória  R$ 0,00', 'Conta Transitória  R$ 0,00',
  'Carteira  R$ 230,00', 'Carteira  R$ 230,00',
  'TOTAL  R$ 1.230,00',
];

// Real Valor antigo (PDFs de mar/2024, nomes fictícios): "Taxa de Inscrição" não existe no plano atual e fica pendente.
const H = ['01/04/2024, 10:00', 'Real Valor - Sistema Financeiro UDV'];
const LEGACY = {
  'legado-balancete-2024-03.pdf': [H, ['BALANCETE (PRÉVIO) DE VERIFICAÇÃO - MÊS:', 'mar/2024'], ['SALDO ANTERIOR', 'VALOR'], ['Saldo em caixa', '100,00'], ['Saldo em banco', '900,00'], ['Saldo Total Anterior', '1.000,00'],
    ['ENTRADAS', 'VALOR'], ['Taxa de Inscrição', '100,00'], ['Fundo de Saúde', '20,00'], ['Total Entradas', '120,00'], ['SAÍDAS', 'VALOR'], ['Fundo de Saúde', '20,00'], ['Total Saídas', '20,00'],
    ['Entradas do Mês - Saídas do Mês', '100,00'], ['SALDO CAIXA (valor em mãos)', '200,00'], ['SALDO BANCO', '900,00'], ['Saldo Total em:', 'mar/2024', '1.100,00']],
  'legado-entradas-2024-03.pdf': [H, ['Receitas - mes:', '03/2024'], ['Recibo', 'Tipo de Entrada', 'Valor'], ['Nº: 0001/2024', 'SÓCIO TESTE'], ['Taxa de Inscrição', '100,00'], ['Fundo de Saúde', '20,00'],
    ['Em: 05/03/2024', 'Total do Recibo:', '120,00'], ['Total Geral:', '120,00']],
  'legado-saidas-2024-03.pdf': [H, ['Despesas - mes:', '03/2024'], ['Tipo de Despesa', 'Data', 'Número', 'Fornecedor', 'Valor'],
    ['Fundo de Saúde', '10/03/2024', 'Boleto', '-', 'Diretoria Teste', '20,00'], ['Total do Grupo:', '20,00'], ['Total Geral:', '20,00']],
};
async function pdfOf(rows: string[][]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([842, 595]);
  rows.forEach((r, i) => r.forEach((t, j) => page.drawText(t, { x: 30 + j * 150, y: 560 - i * 20, size: 9, font })));
  return pdf.save();
}

const book = (name: string, rows: unknown[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(`${AUTH}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`auth emulator ${path}: ${r.status}`);
  return (await r.json()) as Record<string, string>;
}

export default async function globalSetup() {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/receitas-2026-10.xlsx`, book('Receitas', [
    ['Data', 'Número', 'Nome', 'Descrição', 'Valor'],
    ['01/10/2026', '0001-2026', 'Ana Teste', 'Total', 300],
    ['', '', 'Ana Teste', '', ''], ['', '', '', 'Mensalidade', 200],
    ['', '', 'Beto Teste', '', ''], ['', '', '', 'Mensalidade', 100], ['', '', '', '', ''],
    ['02/10/2026', '0002-2026', 'Caio Teste', 'Total', 50], ['', '', '', 'Bazar - brecho', 50], ['', '', '', '', ''],
  ]));
  writeFileSync(`${OUT}/despesas-2026-10.xlsx`, book('Despesas', [
    ['Número da despesa', 'Data', 'Categoria', 'Tipo Doc', 'Nº Doc', 'Fornecedor', 'Valor', 'Documentos', 'Observações'],
    ['D0001-2026', '05/10/2026', 'Despesas Fixas', 'Extrato', 'N/A', 'Fornecedor Teste', 120, 'Abrir', '-'],
  ]));
  // Mensalidades sintéticas (nomes fictícios): Composição + RESUMO da Visão mensal, que precisam bater.
  const dues: [string, string, number, number][] = [];
  for (const [n, nome] of ['Ana Teste', 'Beto Teste', 'Caio Teste', 'Dora Teste', 'Eva Teste', 'Fábio Teste'].entries())
    for (const [k, mes] of ['ago/2026', 'set/2026', 'out/2026'].entries()) dues.push([nome, mes, 150, (n + k) % 4 === 3 ? 0 : 150]);
  const sum = (f: (r: (typeof dues)[number]) => number) => dues.reduce((t, r) => t + f(r), 0);
  const duesBook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(duesBook, XLSX.utils.aoa_to_sheet([
    ['Nome', 'Mês', 'Cobrança', 'Origem', 'Parcela', 'Valor', 'Pago', 'Falta', 'Situação'],
    ...dues.map(([nome, mes, v, pago]) => [nome, mes, 'Mensalidade', 'Mensal', '1/1', v, pago, v - pago, pago ? 'Pago' : 'Em aberto']),
  ]), 'Composição');
  XLSX.utils.book_append_sheet(duesBook, XLSX.utils.aoa_to_sheet([
    ['Agosto a Outubro de 2026'], ['Previsto no período:', sum(r => r[2])], ['Recebido:', sum(r => r[3])], ['Em aberto:', sum(r => r[2] - r[3])],
  ]), 'Visão mensal');
  writeFileSync(`${OUT}/mensalidades-2026.xlsx`, XLSX.write(duesBook, { type: 'buffer', bookType: 'xlsx' }) as Buffer);
  // Extrato corrompido (transação sem data): vira linha "erro de leitura" no mês do nome do arquivo.
  writeFileSync(`${OUT}/extrato-2026-10.ofx`, '<OFX><BANKTRANLIST><STMTTRN><TRNAMT>-10.00<FITID>1</STMTTRN></BANKTRANLIST></OFX>');

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595, 842]);
  BALANCETE.forEach((l, i) => page.drawText(l, { x: 40, y: 800 - i * 20, size: 10, font }));
  writeFileSync(`${OUT}/balancete-2026-10.pdf`, await pdf.save());

  for (const [name, rows] of Object.entries(LEGACY)) writeFileSync(`${OUT}/${name}`, await pdfOf(rows));

  // admin verificado via REST do emulador (a Auth API pública não verifica e-mail)
  const u = await post('/accounts:signUp?key=demo', { email: EMAIL, password: PASSWORD, returnSecureToken: true });
  await post(`/projects/${PROJECT}/accounts:update`, { localId: u.localId, emailVerified: true }, { Authorization: 'Bearer owner' });
}
