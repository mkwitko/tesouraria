import { NavLink, Outlet } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { auth } from '../data/firebase';
import { btnGhost } from '../components/ui';

const links: [string, string][] = [['/', 'Painel'], ['/meses', 'Meses'], ['/receitas', 'Receitas'], ['/despesas', 'Despesas'], ['/socios', 'Sócios'], ['/caixas', 'Caixas'], ['/projecao', 'Projeção'], ['/importar', 'Importar'], ['/documentos', 'Documentos'], ['/apresentacoes', 'Apresentações'], ['/configuracoes', 'Configurações']];

export function Layout() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2.5">
          <span className="flex items-center gap-2 font-semibold tracking-tight"><span aria-hidden className="grid size-7 place-items-center rounded-lg bg-accent text-sm text-white">T</span>Tesouraria</span>
          <button onClick={() => signOut(auth)} className={`${btnGhost} py-1`}>Sair</button>
        </div>
        <nav aria-label="Principal" className="mx-auto max-w-6xl overflow-x-auto px-4">
          <ul className="flex gap-1 whitespace-nowrap pb-2">
            {links.map(([to, label]) => (
              <li key={to}><NavLink to={to} end={to === '/'} className={({ isActive }) => `block rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:bg-canvas hover:text-ink'}`}>{label}</NavLink></li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl p-4 pb-16"><Outlet /></main>
    </div>
  );
}
