import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthGate } from './AuthGate';
import { Layout } from './Layout';
import BudgetPage from '../pages/Budget';
import Dashboard from '../pages/Dashboard';
import Documents from '../pages/Documents';
import Expenses from '../pages/Expenses';
import Future from '../pages/Future';
import History from '../pages/History';
import Import from '../pages/Import';
import MemberDetail from '../pages/MemberDetail';
import Members from '../pages/Members';
import MonthDetail from '../pages/MonthDetail';
import Presentation from '../pages/Presentation';
import PresentationPdf from '../pages/PresentationPdf';
import Presentations from '../pages/Presentations';
import Receipts from '../pages/Receipts';
import Settings from '../pages/Settings';
import Login from '../pages/Login';

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<AuthGate />}>
          <Route element={<Layout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/orcamento" element={<BudgetPage />} />
            <Route path="/futuro" element={<Future />} />
            <Route path="/meses" element={<MonthDetail />} />
            <Route path="/meses/:month" element={<MonthDetail />} />
            <Route path="/receitas" element={<Receipts />} />
            <Route path="/despesas" element={<Expenses />} />
            <Route path="/socios" element={<Members />} />
            <Route path="/socios/:slug" element={<MemberDetail />} />
            <Route path="/historico" element={<History />} />
            <Route path="/projecao" element={<Navigate to="/futuro" replace />} />
            <Route path="/simulador" element={<Navigate to="/futuro" replace />} />
            <Route path="/configuracoes" element={<Settings />} />
            <Route path="/documentos" element={<Documents />} />
            <Route path="/importar" element={<Import />} />
            <Route path="/apresentacoes" element={<Presentations />} />
          </Route>
          <Route path="/apresentacao/:id" element={<Presentation />} />
          <Route path="/apresentacao/:id/pdf" element={<PresentationPdf />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
