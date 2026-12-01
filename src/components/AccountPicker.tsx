import { useState } from 'react';
import { Check } from 'lucide-react';
import { field } from './ui';
import { saveAccountCode } from '../data/repo';
import { leafAccounts, type AccountMapEntry } from '../domain/accounts';

export const KIND_LABEL = { receita: 'Entrada', despesa: 'Saída' } as const;

/**
 * Conta atual de um nome do Real Valor antigo: só contas analíticas do mesmo tipo; salva ao escolher (sem botão) e
 * mostra "Salvo" até a próxima escolha. Usado em Configurações e no painel do mês em Importar.
 */
export function AccountPicker({ id, entry, chart, onSaved }: { id: string; entry: AccountMapEntry; chart: Map<string, string>; onSaved: (code: string, prev: string) => void }) {
  const [st, setSt] = useState<{ ok: boolean; t: string } | null>(null);
  async function choose(code: string) {
    const prev = entry.code;
    setSt({ ok: true, t: 'Salvando…' });
    try { await saveAccountCode(id, code); setSt({ ok: true, t: 'Salvo' }); onSaved(code, prev); }
    catch (e) { setSt({ ok: false, t: `Não foi salvo (${(e as Error).message.slice(0, 80)}). Escolha de novo.` }); }
  }
  return (
    <div className="min-w-0">
      <select aria-label={`Conta atual para ${entry.name} (${KIND_LABEL[entry.kind]})`} className={`${field} w-full min-w-0 ${entry.code ? '' : 'border-warn'}`} value={entry.code} disabled={st?.t === 'Salvando…'} onChange={e => void choose(e.target.value)}>
        <option value="" disabled>Escolha a conta atual…</option>
        {leafAccounts(chart, entry.kind).map(a => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}
      </select>
      {st && <p role="status" className={`mt-1 flex items-center gap-1 text-xs ${st.ok ? (st.t === 'Salvo' ? 'font-medium text-ok' : 'text-muted') : 'font-medium text-bad'}`}>{st.t === 'Salvo' && <Check aria-hidden className="size-3.5" />}{st.t}</p>}
    </div>
  );
}
