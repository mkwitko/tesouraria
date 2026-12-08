import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { AssistantUnavailable, aiEnabled, askAssistant } from '../../data/ai';
import { deleteBudget, getAreas, getBudget, getHealthSettings, listAliases, listDues, logAi, saveAreas, saveBudget, undoAreas, undoBudget } from '../../data/repo';
import { aiContext, applyOps, knownCodes, type AiOp } from '../../domain/aiOps';
import { NATURE_LABEL, type Area } from '../../domain/areas';
import { duesSuggestion, splitSavedBudget, suggestBudget, type BudgetData } from '../../domain/budget';
import { currentMonth } from '../../domain/memberAnalytics';
import { formatBRL } from '../../domain/money';
import type { MonthSummary } from '../../domain/types';
import { Alert, Card, btnGhost, btnPrimary, field } from '../../components/ui';

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const NOT_CONFIGURED = 'Assistente ainda não configurado; a sugestão pelo histórico funciona.';

/** Frase curta de cada operação, na linguagem do tesoureiro. */
function describe(o: AiOp, areas: Area[]): string {
  const n = (id: string) => areas.find(a => a.id === id)?.name ?? id;
  switch (o.op) {
    case 'set_nature': return `${n(o.areaId)}: natureza ${NATURE_LABEL[o.nature]}`;
    case 'move_account': return `Conta ${o.code} vai para ${n(o.areaId)}`;
    case 'create_area': return `Nova área: ${o.name} (${NATURE_LABEL[o.nature]})`;
    case 'rename_area': return `${n(o.areaId)} passa a se chamar ${o.name}`;
    case 'set_budget': return `${n(o.areaId)} ${o.year}: ${formatBRL(o.cents)} por mês, de ${MES[o.fromMonth - 1]} a ${MES[o.toMonth - 1]}`;
    case 'set_imprevistos_pct': return `Imprevistos ${o.year}: ${o.pct}%`;
    case 'set_meta_sobra': return `Meta de sobra ${o.year}: ${formatBRL(o.cents)}`;
    case 'set_meta_obra': return `Meta de obra ${o.year}: ${o.nome}, ${formatBRL(o.cents)}`;
  }
}

/** Pede mudanças em linguagem natural; o app valida, grava com auditoria e permite desfazer. A IA só propõe. */
export default function Assistant({ months, onAreas }: { months: MonthSummary[]; onAreas: (a: Area[]) => void }) {
  const [prompt, setPrompt] = useState(''), [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [done, setDone] = useState<{ lines: string[]; areas: boolean; years: number[]; fresh: number[] } | null>(null);
  const enabled = aiEnabled();

  async function fazer() {
    const text = prompt.trim();
    if (!text || busy) return;
    setBusy(true); setMsg(null); setDone(null);
    try {
      const now = currentMonth(), year = Number(now.slice(0, 4)), years = [year - 1, year, year + 1];
      const [areas, settings, dues, aliases, ...saved] = await Promise.all([getAreas(), getHealthSettings(), listDues(), listAliases(), ...years.map(getBudget)]);
      const budgets: Record<number, BudgetData> = {};
      years.forEach((y, i) => { const b = saved[i]; if (b) budgets[y] = splitSavedBudget({ months: b.months, imprevistosPct: b.imprevistosPct, metaObra: b.metaObra, metaSobraCents: b.metaSobraCents }, areas, months, now); });
      const { ops, message } = await askAssistant(text, aiContext(areas, months, budgets, now));
      const r = applyOps({ areas, budgets, codes: knownCodes(months, now) }, ops, y => suggestBudget(months, settings, areas, y, now, duesSuggestion(months, dues, aliases)), now);
      const note = r.ok ? message : `${message} Não apliquei nada: ${r.error}.`.trim();
      await logAi({ prompt: text.slice(0, 2000), ops: ops.slice(0, 50), message: note.slice(0, 5000) });
      if (!r.ok) { setMsg({ ok: false, t: note }); return; }
      if (!ops.length) { setMsg({ ok: true, t: message || 'Nada a mudar.' }); return; }
      const lines = ops.map(o => describe(o, r.state.areas));
      const fresh = r.touchedYears.filter(y => !budgets[y]);
      // cada gravação que dá certo entra no estado de desfazer na hora: se a próxima falhar, o que já foi gravado ainda pode ser desfeito
      const written = { lines, areas: false, years: [] as number[], fresh: [] as number[] };
      try {
        if (r.areasChanged) { await saveAreas(r.state.areas); written.areas = true; setDone({ ...written }); onAreas(r.state.areas); }
        for (const y of r.touchedYears) {
          await saveBudget({ year: y, ...r.state.budgets[y] });
          written.years.push(y); if (fresh.includes(y)) written.fresh.push(y);
          setDone({ ...written, years: [...written.years], fresh: [...written.fresh] });
        }
      } catch (e) {
        setMsg({ ok: false, t: `Aplicado só em parte: ${(e as Error).message.slice(0, 120)}. Use Desfazer para voltar ao que era.` });
        return;
      }
      setMsg({ ok: true, t: message || 'Mudanças aplicadas.' });
      setPrompt('');
    } catch (e) {
      setMsg({ ok: false, t: e instanceof AssistantUnavailable ? NOT_CONFIGURED : `Não foi possível concluir: ${(e as Error).message.slice(0, 120)}` });
    } finally { setBusy(false); }
  }
  async function desfazer() {
    if (!done) return;
    setBusy(true);
    try {
      const failed: string[] = [];
      if (done.areas) { const a = await undoAreas(); if (a) onAreas(a); else failed.push('áreas'); }
      for (const y of done.years) {
        if (done.fresh.includes(y)) await deleteBudget(y);
        else if (!(await undoBudget(y))) failed.push(`orçamento ${y}`);
      }
      if (failed.length) { setMsg({ ok: false, t: `Não foi possível desfazer (sem versão anterior): ${failed.join(', ')}.` }); setBusy(false); return; }
      setDone(null); setMsg({ ok: true, t: 'Mudanças desfeitas.' });
    } catch (e) { setMsg({ ok: false, t: `Não foi possível desfazer: ${(e as Error).message.slice(0, 120)}` }); }
    setBusy(false);
  }
  return (
    <section id="assistente" className="mt-5 scroll-mt-6">
      <Card icon={Sparkles} title="Assistente" note="Peça mudanças em áreas, naturezas e orçamento. Só agregados por área e conta são enviados; nada de sócios ou recibos. Tudo fica registrado e dá para desfazer.">
        {!enabled ? <Alert tone="info">{NOT_CONFIGURED}</Alert> : (
          <>
            <label htmlFor="ai-prompt" className="block text-sm font-medium">O que mudar?</label>
            <textarea id="ai-prompt" rows={3} maxLength={2000} className={`${field} mt-1.5 w-full`} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Ex.: o cartão de crédito vai custar R$ 630 por mês em novembro e dezembro" />
            <div className="mt-3"><button type="button" className={btnPrimary} disabled={busy || !prompt.trim()} onClick={() => void fazer()}>{busy ? 'Pensando…' : 'Fazer'}</button></div>
          </>
        )}
        {msg && <div className="mt-4"><Alert tone={msg.ok ? 'info' : 'bad'}>{msg.t}</Alert></div>}
        {done && (
          <div className="mt-3">
            <p className="text-sm font-medium">O que mudou (já salvo)</p>
            <ul className="mt-1 space-y-0.5 text-sm">{done.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
            <button type="button" className={`${btnGhost} mt-3`} disabled={busy} onClick={() => void desfazer()}>Desfazer</button>
          </div>
        )}
      </Card>
    </section>
  );
}
