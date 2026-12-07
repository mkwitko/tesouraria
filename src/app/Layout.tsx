import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { ArrowDownToLine, ArrowUpFromLine, CalendarDays, ChevronRight, FolderOpen, History, Landmark, LayoutGrid, LogOut, Menu, Presentation, Settings, Telescope, Upload, Users, Wallet, X, type LucideIcon } from 'lucide-react';
import { auth } from '../data/firebase';
import { listMonths } from '../data/repo';
import { MonthSelect, btnPrimary } from '../components/ui';
import type { MonthSummary } from '../domain/types';
import { isMonth, monthRange } from '../import/coverage';

const GROUPS: [string, [string, string, LucideIcon][]][] = [
  ['Principal', [['/', 'Hoje', LayoutGrid], ['/historico', 'Histórico', History], ['/orcamento', 'Orçamento', Wallet], ['/futuro', 'Futuro', Telescope], ['/socios', 'Sócios', Users]]],
  ['Dados', [['/importar', 'Importar', Upload], ['/apresentacoes', 'Apresentações', Presentation], ['/configuracoes', 'Configurações', Settings]]],
];
/** Detalhes fora do menu: só para o título/caminho do cabeçalho. */
const DETAIL: [string, string, LucideIcon][] = [['/meses', 'Mês em detalhe', CalendarDays], ['/receitas', 'Receitas', ArrowDownToLine], ['/despesas', 'Despesas', ArrowUpFromLine], ['/documentos', 'Documentos', FolderOpen]];
const ALL = [...GROUPS.flatMap(([, l]) => l), ...DETAIL];
const item = 'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors';
/** Rotas cuja tela lê o mês do cabeçalho. */
const MONTHLY = ['/', '/receitas', '/despesas', '/meses', '/importar'];

function Nav({ onGo }: { onGo?: () => void }) {
  return (
    <nav aria-label="Principal" className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
      {GROUPS.map(([g, links]) => (
        <div key={g}>
          <p className="px-3 pb-1.5 text-xs font-medium text-muted">{g}</p>
          <ul className="space-y-0.5">
            {links.map(([to, label, Icon]) => (
              <li key={to}><NavLink to={to} end={to === '/'} onClick={onGo} className={({ isActive }) => `${item} ${isActive ? 'bg-night text-white shadow-card' : 'text-ink hover:bg-canvas'}`}><Icon aria-hidden className="size-[1.125rem]" strokeWidth={1.75} />{label}</NavLink></li>
            ))}
            {g === 'Geral' && <li><button onClick={() => signOut(auth)} className={`${item} w-full text-ink hover:bg-canvas`}><LogOut aria-hidden className="size-[1.125rem]" strokeWidth={1.75} />Sair</button></li>}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Wordmark() {
  return (
    <Link to="/" className="flex items-center gap-3 rounded-xl">
      <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-accent to-accent-strong text-white shadow-card"><Landmark className="size-5" strokeWidth={1.75} /></span>
      <span className="leading-tight"><span className="block text-lg font-semibold tracking-tight">Tesouraria</span><span className="block text-xs text-muted">Núcleo Mestre José Carvalho</span></span>
    </Link>
  );
}

function TopMonth({ pathname, months }: { pathname: string; months: MonthSummary[] }) {
  const [sp, setSp] = useSearchParams();
  const go = useNavigate();
  const pre = months.filter(m => m.balancete.preliminary).map(m => m.month);
  if (pathname.startsWith('/importar')) { // linha do tempo da importação: todos os meses desde jan/2024, inclusive os vazios
    const m = sp.get('month'), all = monthRange();
    return <MonthSelect inline label="Mês da importação" months={all} preliminary={pre} placeholder="Todos os meses" value={isMonth(m) && all.includes(m) ? m : ''} onChange={v => setSp(v ? { month: v } : {})} />;
  }
  if (!months.length) return null;
  const list = months.map(m => m.month);
  const fromPath = pathname.startsWith('/meses/') ? pathname.slice(7) : null;
  const value = [fromPath, sp.get('month')].find(v => v && list.includes(v)) ?? list[list.length - 1];
  return <MonthSelect inline label="Mês exibido" months={list} preliminary={pre} value={value} onChange={m => (pathname.startsWith('/meses') ? go(`/meses/${m}`) : setSp({ month: m }))} />;
}

export function Layout() {
  const { pathname } = useLocation();
  const drawer = useRef<HTMLDialogElement>(null);
  const page = ALL.filter(([to]) => (to === '/' ? pathname === '/' : pathname.startsWith(to))).at(-1);
  const sub = pathname.startsWith('/socios/') ? 'Sócio' : pathname.startsWith('/meses/') ? 'Detalhe' : null;
  const monthly = MONTHLY.some(r => (r === '/' ? pathname === '/' : pathname.startsWith(r)));
  const [months, setMonths] = useState<MonthSummary[] | null>(null);
  useEffect(() => { let live = true; listMonths().then(m => { if (live) setMonths(m); }, () => undefined); return () => { live = false; }; }, [pathname]);
  // sem mês importado não há o que apresentar; na própria tela de apresentações o botão da página basta
  const cta = !!months?.length && !pathname.startsWith('/apresentacoes');

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[17rem_1fr]">
      <aside className="hidden border-r border-line bg-white lg:block">
        <div className="sticky top-0 flex h-screen flex-col gap-6 pt-6">
          <div className="px-6"><Wordmark /></div>
          <Nav />
        </div>
      </aside>

      <dialog ref={drawer} className="drawer bg-white" aria-label="Menu" onClick={e => { if (e.target === drawer.current) drawer.current.close(); }}>
        <div className="flex h-full flex-col gap-6 pt-5">
          <div className="flex items-center justify-between px-5"><Wordmark /><button onClick={() => drawer.current?.close()} className="grid size-10 place-items-center rounded-xl border border-line" aria-label="Fechar menu"><X aria-hidden className="size-5" /></button></div>
          <Nav onGo={() => drawer.current?.close()} />
        </div>
      </dialog>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
          <div className="flex min-h-16 items-center gap-3 px-4 sm:px-8">
            <button onClick={() => drawer.current?.showModal()} className="grid size-10 shrink-0 place-items-center rounded-xl border border-line lg:hidden" aria-label="Abrir menu"><Menu aria-hidden className="size-5" /></button>
            <nav aria-label="Trilha" className="min-w-0 flex-1">
              <ol className="flex min-w-0 items-center gap-1.5 text-sm max-sm:sr-only">
                <li className="hidden text-muted sm:block">Tesouraria</li>
                {page && <li className="hidden sm:block" aria-hidden><ChevronRight className="size-4 text-muted" /></li>}
                {page && <li className={`min-w-0 truncate ${sub ? 'hidden text-muted sm:block' : 'font-medium'}`}>{sub ? <Link to={page[0]} className="hover:underline">{page[1]}</Link> : <span aria-current="page">{page[1]}</span>}</li>}
                {sub && <><li aria-hidden className="hidden sm:block"><ChevronRight className="size-4 text-muted" /></li><li className="min-w-0 truncate font-medium" aria-current="page">{sub}</li></>}
              </ol>
            </nav>
            {monthly && months && <TopMonth pathname={pathname} months={months} />}
            {cta && <Link to="/apresentacoes" className={`${btnPrimary} shrink-0`} aria-label="Gerar apresentação"><Presentation aria-hidden className="size-4" /><span className="hidden md:inline">Gerar apresentação</span></Link>}
          </div>
        </header>
        <main className="mx-auto max-w-[90rem] px-4 pb-16 pt-6 sm:px-8 sm:pt-8"><Outlet /></main>
      </div>
    </div>
  );
}
