import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { getSnapshot } from '../data/repo';
import { useAsync } from '../data/useAsync';
import Categorias from '../presentation/slides/Categorias';
import Evolucao from '../presentation/slides/Evolucao';
import PorCaixa from '../presentation/slides/PorCaixa';
import Projecao from '../presentation/slides/Projecao';
import Proximos from '../presentation/slides/Proximos';
import ReceitasDespesas from '../presentation/slides/ReceitasDespesas';
import Resumo from '../presentation/slides/Resumo';
import Saude from '../presentation/slides/Saude';

const SLIDES = [Resumo, ReceitasDespesas, PorCaixa, Categorias, Evolucao, Saude, Projecao, Proximos];
const NAMES = ['Resumo', 'Receitas × despesas', 'Por caixa', 'Principais categorias', 'Evolução', 'Saúde financeira', 'Projeção', 'Próximos passos'];
const nav = 'grid size-12 place-items-center rounded-full border-2 border-line-strong bg-white text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-35 sm:size-14';

export default function Presentation() {
  const { id = '' } = useParams();
  const go = useNavigate();
  const { data: s, error, loading } = useAsync(() => getSnapshot(id), [id]);
  const [i, setI] = useState(0);
  const touch = useRef<number | null>(null);
  const last = SLIDES.length - 1;
  const step = useCallback((d: number) => setI(v => Math.max(0, Math.min(last, v + d))), [last]);
  const fullscreen = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); step(-1); }
      else if (e.key === 'Home') setI(0);
      else if (e.key === 'End') setI(last);
      else if (e.key === 'Escape') { if (!document.fullscreenElement) go('/apresentacoes'); }
      else if (e.key === 'f' || e.key === 'F') fullscreen();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [step, last, go]);

  const onEnd = (e: TouchEvent) => {
    const dx = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
    touch.current = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  };

  if (!s) {
    return <div className="grid min-h-screen place-items-center bg-white p-6 text-center text-xl text-ink">
      {loading ? <p role="status">Carregando…</p> : <p role="alert">{error ? `Erro: ${error}` : 'Apresentação não encontrada.'} <Link to="/apresentacoes" className="underline">Voltar</Link></p>}
    </div>;
  }
  const Cur = SLIDES[i];
  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-white text-ink" onTouchStart={e => { touch.current = e.touches[0].clientX; }} onTouchEnd={onEnd}>
      <div className="h-2 w-full bg-line" role="progressbar" aria-label="Progresso da apresentação" aria-valuemin={1} aria-valuemax={SLIDES.length} aria-valuenow={i + 1}>
        <div className="h-full bg-accent transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${((i + 1) / SLIDES.length) * 100}%` }} />
      </div>
      <main className="min-h-0 flex-1 overflow-y-auto" aria-live="polite" aria-label={NAMES[i]}><Cur key={i} s={s} /></main>
      <footer className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-10">
        <Link to="/apresentacoes" className="rounded text-base font-medium text-ink underline">Sair</Link>
        <div className="flex items-center gap-3 sm:gap-5">
          <button className={nav} onClick={() => step(-1)} disabled={i === 0} aria-label="Slide anterior"><ChevronLeft aria-hidden className="size-7" /></button>
          <span className="min-w-24 text-center text-base font-semibold tabular-nums text-ink sm:text-xl">{i + 1} / {SLIDES.length}<span className="hidden sm:inline"> · {NAMES[i]}</span></span>
          <button className={nav} onClick={() => step(1)} disabled={i === last} aria-label="Próximo slide"><ChevronRight aria-hidden className="size-7" /></button>
        </div>
        <button className="inline-flex items-center gap-2 rounded text-base font-medium text-ink underline" onClick={fullscreen}><Maximize2 aria-hidden className="size-4" />Tela cheia</button>
      </footer>
    </div>
  );
}
