import { expect, it } from 'vitest';
import { parseOfx } from './ofx';

const ofx = `OFXHEADER:100
DATA:OFXSGML

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>748<ACCTID>12345-6</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20261001000000[-3:BRT]
<DTEND>20261031000000[-3:BRT]
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261002120000[-3:BRT]<TRNAMT>160.00<FITID>F1<MEMO>PIX RECEBIDO TESTE</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261005120000[-3:BRT]<TRNAMT>-62.80<FITID>F2<MEMO>PAGAMENTO TESTE</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

it('lê transações OFX', () => {
  const r = parseOfx(ofx);
  expect(r).toMatchObject({ accountId: '12345-6', start: '2026-10-01', end: '2026-10-31' });
  expect(r.txs).toEqual([
    { fitid: 'F1', date: '2026-10-02', month: '2026-10', cents: 16000, type: 'CREDIT', memo: 'PIX RECEBIDO TESTE' },
    { fitid: 'F2', date: '2026-10-05', month: '2026-10', cents: -6280, type: 'DEBIT', memo: 'PAGAMENTO TESTE' },
  ]);
});

it('erro descritivo quando STMTTRN não tem TRNAMT, DTPOSTED ou FITID', () => {
  const mk = (b: string) => `<ACCTID>1<DTSTART>20261001<DTEND>20261031<STMTTRN>${b}</STMTTRN></BANKTRANLIST>`;
  expect(() => parseOfx(mk('<DTPOSTED>20261002<FITID>F1'))).toThrow(/TRNAMT/);
  expect(() => parseOfx(mk('<TRNAMT>1.00<FITID>F1'))).toThrow(/DTPOSTED/);
  expect(() => parseOfx(mk('<DTPOSTED>20261002<TRNAMT>1.00'))).toThrow(/FITID/);
});

it('aceita valor com vírgula decimal (OFX de alguns bancos)', () => {
  const ofx = '<OFX><BANKTRANLIST><DTSTART>20240101<DTEND>20240131' +
    '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20240102000000[-03:BRT]<TRNAMT>115,00<FITID>A</STMTTRN>' +
    '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20240102000000[-03:BRT]<TRNAMT>-1.700,30<FITID>B</STMTTRN></BANKTRANLIST></OFX>';
  expect(parseOfx(ofx).txs.map(t => t.cents)).toEqual([11500, -170030]);
});

it('extrato salvo sem extensão é reconhecido pelo conteúdo', async () => {
  const { parseFile } = await import('./parseFile');
  const r = await parseFile(new File([ofx], 'A2 - Extrato OFX Dezembro'));
  expect(r.kind).toBe('ofx');
});
