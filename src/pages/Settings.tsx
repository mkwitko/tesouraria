import { useState, type FormEvent } from 'react';
import { Alert, Card, Loading, PageHeader, btnPrimary, field } from '../components/ui';
import { getHealthSettings, saveHealthSettings } from '../data/repo';
import { useAsync } from '../data/useAsync';
import type { HealthSettings } from '../domain/types';

const LISTS: [keyof HealthSettings, string, string][] = [
  ['passThroughReceitaPrefixes', 'Receitas de repasse (prefixos de código)', 'Excluídas da receita própria.'],
  ['passThroughDespesaPrefixes', 'Despesas de repasse (prefixos)', 'Excluídas da despesa própria.'],
  ['advancePrefixes', 'Adiantamentos (prefixos)', 'Excluídos da despesa própria.'],
  ['fixedPrefixes', 'Despesas fixas (prefixos)', 'Base da reserva e da meta da projeção.'],
  ['fixedExcludeCodes', 'Códigos excluídos das fixas', 'Códigos exatos (ex.: festividades).'],
];
const split = (t: string) => t.split(/[,\n]/).map(s => s.trim()).filter(Boolean);

function Form({ initial }: { initial: HealthSettings }) {
  const [reserve, setReserve] = useState(String(initial.reserveMonths));
  const [lists, setLists] = useState(() => Object.fromEntries(LISTS.map(([k]) => [k, (initial[k] as string[]).join(', ')])));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    const n = Number(reserve);
    if (!Number.isFinite(n) || n <= 0) { setMsg({ ok: false, t: 'A meta de reserva deve ser maior que zero.' }); return; }
    try {
      await saveHealthSettings({ reserveMonths: n, ...Object.fromEntries(LISTS.map(([k]) => [k, split(lists[k])])) } as unknown as HealthSettings);
      setMsg({ ok: true, t: 'Configurações salvas.' });
    } catch (x) { setMsg({ ok: false, t: (x as Error).message }); }
  }
  return (
    <form onSubmit={e => void save(e)} className="space-y-4">
      <Card title="Saúde financeira" note="Define receita/despesa própria, despesa fixa e a meta de reserva. Mudanças valem na próxima abertura das telas.">
        <label className="block text-sm font-medium">Meta de reserva (meses de despesa fixa)<input type="number" min="0.5" step="0.5" className={`${field} mt-1 w-32`} value={reserve} onChange={e => setReserve(e.target.value)} /></label>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {LISTS.map(([k, label, help]) => (
            <label key={k} className="block text-sm font-medium">{label}
              <input className={`${field} mt-1`} value={lists[k]} onChange={e => setLists({ ...lists, [k]: e.target.value })} aria-describedby={`h-${k}`} />
              <span id={`h-${k}`} className="text-xs font-normal text-muted">{help} Separe por vírgulas.</span>
            </label>
          ))}
        </div>
      </Card>
      <div className="flex items-center gap-3"><button className={btnPrimary}>Salvar</button>{msg && <div className="flex-1"><Alert tone={msg.ok ? 'info' : 'bad'}>{msg.t}</Alert></div>}</div>
    </form>
  );
}

export default function Settings() {
  const { data, error, loading } = useAsync(getHealthSettings);
  return <><PageHeader title="Configurações" />{data ? <Form initial={data} /> : <Loading loading={loading} error={error} />}</>;
}
