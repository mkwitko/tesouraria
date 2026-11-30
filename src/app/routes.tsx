import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthGate } from './AuthGate';
import { Layout } from './Layout';
import EmConstrucao from '../pages/EmConstrucao';
import Cashboxes from '../pages/Cashboxes';
import Dashboard from '../pages/Dashboard';
import Documents from '../pages/Documents';
import Expenses from '../pages/Expenses';
import Import from '../pages/Import';
import MemberDetail from '../pages/MemberDetail';
import Members from '../pages/Members';
import MonthDetail from '../pages/MonthDetail';
import Projection from '../pages/Projection';
import Receipts from '../pages/Receipts';
import Settings from '../pages/Settings';
import Login from '../pages/Login';

// Apresentações (Task 10) segue como placeholder
const stub: [string, string][] = [['/apresentacoes', 'Apresentações']];

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<AuthGate />}>
          <Route element={<Layout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/meses" element={<MonthDetail />} />
            <Route path="/meses/:month" element={<MonthDetail />} />
            <Route path="/receitas" element={<Receipts />} />
            <Route path="/despesas" element={<Expenses />} />
            <Route path="/socios" element={<Members />} />
            <Route path="/socios/:slug" element={<MemberDetail />} />
            <Route path="/caixas" element={<Cashboxes />} />
            <Route path="/projecao" element={<Projection />} />
            <Route path="/configuracoes" element={<Settings />} />
            <Route path="/documentos" element={<Documents />} />
            <Route path="/importar" element={<Import />} />
            {stub.map(([p, t]) => <Route key={p} path={p} element={<EmConstrucao titulo={t} />} />)}
          </Route>
          <Route path="/apresentacao/:id" element={<EmConstrucao titulo="Apresentação" />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
