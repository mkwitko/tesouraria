import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
const nav = 'grid size-12 place-items-center rounded-full border border-white/15 bg-white/5 text-2xl text-white transition-colors hover:bg-white/15 disabled:opacity-30 sm:size-14';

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
    return <div className="grid min-h-screen place-items-center bg-[#0b1220] p-6 text-center text-slate-300">
      {loading ? <p role="status">Carregando…</p> : <p role="alert">{error ? `Erro: ${error}` : 'Apresentação não encontrada.'} <Link to="/apresentacoes" className="underline">Voltar</Link></p>}
    </div>;
  }
  const Cur = SLIDES[i];
  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,#13233a,#0b1220_60%)] text-slate-100" onTouchStart={e => { touch.current = e.touches[0].clientX; }} onTouchEnd={onEnd}>
      <div className="h-1.5 w-full bg-white/10" role="progressbar" aria-label="Progresso da apresentação" aria-valuemin={1} aria-valuemax={SLIDES.length} aria-valuenow={i + 1}>
        <div className="h-full bg-teal-400 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${((i + 1) / SLIDES.length) * 100}%` }} />
      </div>
      <main className="min-h-0 flex-1 overflow-y-auto" aria-live="polite" aria-label={NAMES[i]}><Cur key={i} s={s} /></main>
      <footer className="flex items-center justify-between gap-3 px-4 pb-4 sm:px-10">
        <Link to="/apresentacoes" className="text-sm text-slate-400 underline">Sair</Link>
        <div className="flex items-center gap-3 sm:gap-5">
          <button className={nav} onClick={() => step(-1)} disabled={i === 0} aria-label="Slide anterior">‹</button>
          <span className="min-w-24 text-center text-sm tabular-nums text-slate-300 sm:text-base">{i + 1} / {SLIDES.length}<span className="hidden sm:inline"> · {NAMES[i]}</span></span>
          <button className={nav} onClick={() => step(1)} disabled={i === last} aria-label="Próximo slide">›</button>
        </div>
        <button className="text-sm text-slate-400 underline" onClick={fullscreen}>Tela cheia</button>
      </footer>
    </div>
  );
}
