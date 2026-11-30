import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthGate } from './AuthGate';
import { Layout } from './Layout';
import EmConstrucao from '../pages/EmConstrucao';
import Import from '../pages/Import';
import Login from '../pages/Login';

// telas das Tasks 9/10 entram como placeholder até serem implementadas
const stub: [string, string][] = [
  ['/', 'Painel'], ['/meses/:month', 'Mês'], ['/receitas', 'Receitas'], ['/despesas', 'Despesas'], ['/socios', 'Sócios'], ['/socios/:slug', 'Sócio'],
  ['/caixas', 'Caixas'], ['/projecao', 'Projeção'], ['/configuracoes', 'Configurações'], ['/documentos', 'Documentos'], ['/apresentacoes', 'Apresentações'],
];

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<AuthGate />}>
          <Route element={<Layout />}>
            <Route path="/importar" element={<Import />} />
            {stub.map(([p, t]) => <Route key={p} path={p} element={<EmConstrucao titulo={t} />} />)}
          </Route>
          <Route path="/apresentacao/:id" element={<EmConstrucao titulo="Apresentação" />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
