import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { monthLong } from '../components/format';
import { Alert, Card, Empty, Loading, MonthSelect, PageHeader, btnPrimary, field } from '../components/ui';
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
        <Card title="Gerar apresentação">
          <div className="space-y-3">
            <MonthSelect months={months.map(m => m.month)} value={month} onChange={setPick} />
            <label className="block text-sm font-medium">Próximos passos (texto do último slide)
              <textarea className={`${field} mt-1 min-h-28`} value={notes} onChange={e => setNotes(e.target.value)} />
              <span className="mt-1 block text-xs font-normal text-muted">Não inclua nomes de pessoas — a apresentação é pública para a diretoria.</span>
            </label>
            {err && <Alert tone="bad">{err}</Alert>}
            <button className={btnPrimary} disabled={busy} onClick={generate}>{busy ? 'Gerando…' : 'Gerar apresentação'}</button>
          </div>
        </Card>
        <Card title="Geradas">
          {snaps.length === 0 ? <p className="text-sm text-muted">Nenhuma ainda.</p> : (
            <ul className="divide-y divide-line text-sm">
              {snaps.map(s => <li key={s.id} className="flex items-center justify-between gap-3 py-2"><span>{monthLong(s.month)} <span className="text-muted">· gerada em {new Date(s.createdAt).toLocaleString('pt-BR')}</span></span><Link className="font-medium text-accent underline" to={`/apresentacao/${s.id}`}>Abrir</Link></li>)}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
