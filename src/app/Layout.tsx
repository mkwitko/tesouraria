import { NavLink, Outlet } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { auth } from '../data/firebase';

const links: [string, string][] = [['/', 'Painel'], ['/importar', 'Importar'], ['/receitas', 'Receitas'], ['/despesas', 'Despesas'], ['/caixas', 'Caixas'], ['/projecao', 'Projeção'], ['/documentos', 'Documentos'], ['/apresentacoes', 'Apresentações'], ['/configuracoes', 'Configurações']];

export function Layout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2">
          <span className="font-semibold">Tesouraria</span>
          <button onClick={() => signOut(auth)} className="rounded border border-slate-400 px-3 py-1 text-sm">Sair</button>
        </div>
        <nav aria-label="Principal" className="mx-auto max-w-5xl overflow-x-auto px-4">
          <ul className="flex gap-1 whitespace-nowrap pb-2">
            {links.map(([to, label]) => (
              <li key={to}><NavLink to={to} end={to === '/'} className={({ isActive }) => `block rounded px-3 py-1 text-sm ${isActive ? 'bg-slate-800 text-white' : 'hover:bg-slate-200'}`}>{label}</NavLink></li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl p-4"><Outlet /></main>
    </div>
  );
}
