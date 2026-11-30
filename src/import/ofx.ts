import { fromNumber } from '../domain/money';
import type { BankTx } from '../domain/types';

const tag = (s: string, t: string) => new RegExp(`<${t}>([^<\\r\\n]*)`, 'i').exec(s)?.[1].trim() ?? '';
const day = (v: string) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;

export function parseOfx(text: string): { accountId: string; start: string; end: string; txs: BankTx[] } {
  const txs = [...text.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)].map(([, b]) => {
    for (const t of ['TRNAMT', 'DTPOSTED', 'FITID']) if (!tag(b, t)) throw new Error(`OFX inválido: transação sem ${t}`);
    const date = day(tag(b, 'DTPOSTED'));
    const cents = fromNumber(Number(tag(b, 'TRNAMT')));
    return { fitid: tag(b, 'FITID'), date, month: date.slice(0, 7), cents, type: cents >= 0 ? 'CREDIT' : 'DEBIT', memo: tag(b, 'MEMO') } as BankTx;
  });
  return { accountId: tag(text, 'ACCTID'), start: day(tag(text, 'DTSTART')), end: day(tag(text, 'DTEND')), txs };
}
