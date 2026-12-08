import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type TouchEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FileDown, Maximize2 } from 'lucide-react';
import { getSnapshot } from '../data/repo';
import { useAsync } from '../data/useAsync';
import type { PresentationSnapshot, PresentationSnapshotV1, PresentationSnapshotV2, PresentationSnapshotV3 } from '../domain/types';
import Categorias from '../presentation/slides/Categorias';
import Evolucao from '../presentation/slides/Evolucao';
import PorCaixa from '../presentation/slides/PorCaixa';
import Projecao from '../presentation/slides/Projecao';
import Proximos from '../presentation/slides/Proximos';
import ReceitasDespesas from '../presentation/slides/ReceitasDespesas';
import Resumo from '../presentation/slides/Resumo';
import Saude from '../presentation/slides/Saude';
import { Atencao, Comparacoes, Drill, Repasses, ResumoV2, Tabela, type Open } from '../presentation/slides/v2';
import { Ano, Fluxo, Futuro, Natureza, Onde, Orcamento } from '../presentation/slides/v3';

type SlideDef = [name: string, C: ComponentType<{ open: Open }>];
/** v1 (snapshots antigos, sem `version`): os oito slides de antes, intactos. */
const v1 = (s: PresentationSnapshotV1): SlideDef[] => [
  ['Resumo', () => <Resumo s={s} />], ['Receitas × despesas', () => <ReceitasDespesas s={s} />], ['Por caixa', () => <PorCaixa s={s} />],
  ['Principais categorias', () => <Categorias s={s} />], ['Evolução', () => <Evolucao s={s} />], ['Saúde financeira', () => <Saude s={s} />],
  ['Projeção', () => <Projecao s={s} />], ['Próximos passos', () => <Proximos s={s} />],
];
/** v2: tabelas completas com drill-down por categoria; o slide por caixa sai da apresentação. */
const v2 = (s: PresentationSnapshotV2): SlideDef[] => [
  ['Resumo', () => <ResumoV2 s={s} />], ['Entradas', ({ open }) => <Tabela s={s} kind="receita" open={open} />], ['Saídas', ({ open }) => <Tabela s={s} kind="despesa" open={open} />],
  ['Repasses', () => <Repasses s={s} />], ['Comparações', () => <Comparacoes s={s} />], ['Evolução', () => <Evolucao s={s} />], ['Saúde financeira', () => <Saude s={s} />],
  ['Projeção', () => <Projecao s={s} />], ['Pontos de atenção', () => <Atencao s={s} />], ['Próximos passos', () => <Proximos s={s} />],
];
/** v3: um slide por pergunta; as tabelas com drill-down ficam no fim, para quem quiser o detalhe. */
const v3 = (s: PresentationSnapshotV3): SlideDef[] => [
  ['Onde estamos', () => <Onde s={s} />], ['De onde vem e para onde vai', () => <Fluxo s={s} />], ['Como foi o ano', () => <Ano s={s} />],
  ...(s.natureza ? [['Como se divide o que entra e o que sai', () => <Natureza s={s} />] as SlideDef] : []),
  ['Orçamento × realizado', () => <Orcamento s={s} />], ['Para onde vamos', () => <Futuro s={s} />],
  ...(s.attention.length ? [['Pontos de atenção', () => <Atencao s={s} />] as SlideDef] : []),
  ...(s.notes.trim() ? [['Próximos passos', () => <Proximos s={s} />] as SlideDef] : []),
  ['Detalhe das entradas', ({ open }) => <Tabela s={s} kind="receita" open={open} />], ['Detalhe das saídas', ({ open }) => <Tabela s={s} kind="despesa" open={open} />],
];
const slidesOf = (s: PresentationSnapshot) => (s.version === 3 ? v3(s) : s.version === 2 ? v2(s) : v1(s));
const nav = 'grid size-12 place-items-center rounded-full border-2 border-line-strong bg-white text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-35 sm:size-14';
type Step = { kind: 'receita' | 'despesa'; code: string };

export default function Presentation() {
  const { id = '' } = useParams();
  const go = useNavigate();
  const { data: s, error, loading } = useAsync(() => getSnapshot(id), [id]);
  if (!s) {
    return <div className="grid min-h-screen place-items-center bg-white p-6 text-center text-xl text-ink">
      {loading ? <p role="status">Carregando…</p> : <p role="alert">{error ? `Erro: ${error}` : 'Apresentação não encontrada.'} <Link to="/apresentacoes" className="underline">Voltar</Link></p>}
    </div>;
  }
  return <Deck s={s} id={id} onExit={() => go('/apresentacoes')} />;
}

/** Os slides em tela cheia. `preview`: rascunho em memória (Revisar → Ver prévia), sem id, nada gravado. */
export function Deck({ s, id, onExit, preview = false }: { s: PresentationSnapshot; id?: string; onExit: () => void; preview?: boolean }) {
  const [i, setI] = useState(0);
  const [drill, setDrill] = useState<Step[]>([]);
  const touch = useRef<number | null>(null);
  const main = useRef<HTMLElement>(null);
  const slides = useMemo(() => slidesOf(s), [s]); // identidade estável: o slide não remonta a cada render
  const count = Math.max(1, slides.length);
  const last = count - 1;
  const step = useCallback((d: number) => setI(v => Math.max(0, Math.min(last, v + d))), [last]);
  const fullscreen = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
  const restore = useRef('');
  const open: Open = (kind, code) => setDrill(d => [...d, { kind, code }]);
  const back = useCallback(() => setDrill(d => { restore.current = d[d.length - 1]?.code ?? ''; return d.slice(0, -1); }), []);

  // no detalhe: foco no "Voltar"; ao voltar: foco na conta que abriu o detalhe (o teclado segue de onde estava)
  useEffect(() => {
    const el = drill.length ? main.current?.querySelector<HTMLElement>('[data-drill-back]') : main.current?.querySelector<HTMLElement>(`[data-open="${restore.current}"]`);
    el?.focus();
    if (drill.length) main.current?.scrollTo(0, 0);
  }, [drill]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const onControl = (e.target as HTMLElement).closest?.('button, a, input, textarea, select');
      if (drill.length) {
        if (e.key === 'Escape' || e.key === 'Backspace' || (e.key === 'ArrowLeft' && !onControl)) { e.preventDefault(); back(); }
        return;
      }
      if (onControl && (e.key === ' ' || e.key === 'Enter')) return; // espaço/enter acionam o botão focado, não avançam
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); step(-1); }
      else if (e.key === 'Home') setI(0);
      else if (e.key === 'End') setI(last);
      else if (e.key === 'Escape') { if (!document.fullscreenElement) onExit(); }
      else if (e.key === 'f' || e.key === 'F') fullscreen();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [step, last, onExit, drill.length, back]);

  const onEnd = (e: TouchEvent) => {
    const dx = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
    touch.current = null;
    if (Math.abs(dx) > 50 && !drill.length) step(dx < 0 ? 1 : -1);
  };

  const [name, Cur] = slides[i];
  const top = drill[drill.length - 1];
  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-white text-ink" onTouchStart={e => { touch.current = e.touches[0].clientX; }} onTouchEnd={onEnd}>
      <div className="h-2 w-full bg-line" role="progressbar" aria-label="Progresso da apresentação" aria-valuemin={1} aria-valuemax={count} aria-valuenow={i + 1}>
        <div className="h-full bg-accent transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${((i + 1) / count) * 100}%` }} />
      </div>
      <main ref={main} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite" aria-label={top ? `Detalhe de ${name}` : name}>
        {top && s.version ? <Drill key={top.code} s={s} kind={top.kind} code={top.code} open={open} back={back} /> : <Cur key={i} open={open} />}
      </main>
      <footer className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-10">
        <span className="flex items-center gap-5">
          <button type="button" onClick={onExit} className="rounded text-base font-medium text-ink underline">{preview ? 'Fechar prévia' : 'Sair'}</button>
          {preview && <span className="rounded-full bg-warn-soft px-3 py-1 text-sm font-semibold text-warn">Prévia: não gravada</span>}
          {s.version && id && <Link to={`/apresentacao/${id}/pdf`} className="hidden items-center gap-2 rounded text-base font-medium text-ink underline sm:inline-flex"><FileDown aria-hidden className="size-4" />PDF</Link>}
        </span>
        <div className="flex items-center gap-3 sm:gap-5">
          <button className={nav} onClick={() => step(-1)} disabled={i === 0 || !!top} aria-label="Slide anterior"><ChevronLeft aria-hidden className="size-7" /></button>
          <span className="min-w-24 text-center text-base font-semibold tabular-nums text-ink sm:text-xl">{i + 1} / {count}<span className="hidden sm:inline"> · {name}{top && ' · detalhe'}</span></span>
          <button className={nav} onClick={() => step(1)} disabled={i === last || !!top} aria-label="Próximo slide"><ChevronRight aria-hidden className="size-7" /></button>
        </div>
        <button className="inline-flex items-center gap-2 rounded text-base font-medium text-ink underline" onClick={fullscreen}><Maximize2 aria-hidden className="size-4" />Tela cheia</button>
      </footer>
    </div>
  );
}
