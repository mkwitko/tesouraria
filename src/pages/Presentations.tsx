import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MonitorPlay, Presentation as PresentationIcon } from 'lucide-react';
import { monthLong } from '../components/format';
import { Alert, Card, Empty, EmptyState, Loading, MonthSelect, PageHeader, btnGhost, btnPrimary, field } from '../components/ui';
import { createSnapshot, getHealthSettings, listAliases, listCashboxes, listDuesMonthly, listForecastItems, listMonths, listSnapshots } from '../data/repo';
import { useAsync } from '../data/useAsync';
import { DEFAULT_SCENARIOS, project } from '../domain/projection';
import { contributorsCount } from '../domain/memberStats';
import { buildSnapshot } from '../domain/snapshot';

export default function Presentations() {
  const { data, error, loading } = useAsync(() => Promise.all([listMonths(), listSnapshots()]));
  const go = useNavigate();
  const [pick, setPick] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!data) return <><PageHeader title="Apresentações" /><Loading loading={loading} error={error} /></>;
  const [months, snaps] = data;
  if (!months.length) return <><PageHeader title="Apresentações" /><Empty /></>;
  const month = pick || months[months.length - 1].month;

  async function generate() {
    setBusy(true); setErr('');
    try {
      const [settings, boxes, items, aliases, dues] = await Promise.all([getHealthSettings(), listCashboxes(), listForecastItems(), listAliases(), listDuesMonthly()]);
      const upTo = months.filter(m => m.month <= month);
      const cur = upTo[upTo.length - 1];
      const count = contributorsCount(cur.memberTotals, aliases);
      const projection = Object.fromEntries(DEFAULT_SCENARIOS.map(p => [p.name, project(upTo, items, p, 12)])) as Parameters<typeof buildSnapshot>[3];
      const id = await createSnapshot(buildSnapshot(month, months, settings, projection, notes.trim(), count, boxes, undefined, dues.find(d => d.month === month)));
      go(`/apresentacao/${id}`);
    } catch (e) {
      setErr((e as Error).message.slice(0, 160)); setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Apresentações" sub="Cada apresentação é congelada na hora da geração: só agregados, sem nomes de sócios ou fornecedores." />
      <div className="space-y-4">
        <Card icon={PresentationIcon} title="Gerar apresentação" note="Oito slides em tela cheia: resumo, receitas × despesas, caixas, categorias, evolução, saúde, projeção e próximos passos.">
          <div className="space-y-5">
            <MonthSelect months={months.map(m => m.month)} value={month} onChange={setPick} />
            <Alert tone="info"><strong className="font-semibold">Não escreva nomes de pessoas.</strong> A apresentação é mostrada à diretoria e só leva agregados.</Alert>
            <label className="block text-sm font-medium">Próximos passos (texto do último slide)
              <textarea className={`${field} mt-1.5 block min-h-28 w-full`} value={notes} onChange={e => setNotes(e.target.value)} />
            </label>
            {err && <Alert tone="bad">{err}</Alert>}
            <button className={btnPrimary} disabled={busy} onClick={generate}>{busy ? 'Gerando…' : 'Gerar apresentação'}</button>
          </div>
        </Card>
        <Card icon={MonitorPlay} title="Geradas" note="Cada apresentação fica congelada como foi gerada.">
          {snaps.length === 0 ? (
            <EmptyState compact icon={MonitorPlay} title="Nenhuma apresentação gerada">
              Gere a primeira acima; ela aparece aqui para apresentar de novo quando quiser.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {snaps.map(s => <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span><span className="font-semibold">{monthLong(s.month)}</span> <span className="block text-muted sm:inline">· gerada em {new Date(s.createdAt).toLocaleString('pt-BR')}</span></span><Link className={btnGhost} to={`/apresentacao/${s.id}`}><MonitorPlay aria-hidden className="size-4" />Apresentar</Link></li>)}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
