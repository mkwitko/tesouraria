import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, FolderOpen } from 'lucide-react';
import { monthLong } from '../components/format';
import { Alert, Card, EmptyState, Loading, PageHeader, btnGhost, btnPrimary } from '../components/ui';
import { downloadFile, filesEnabled } from '../data/files';
import { listDocuments } from '../data/repo';
import { useAsync } from '../data/useAsync';

export default function Documents() {
  const { data, error, loading } = useAsync(listDocuments);
  const [err, setErr] = useState('');
  const byMonth = new Map<string, NonNullable<typeof data>>();
  for (const d of [...(data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))) byMonth.set(d.month, [...(byMonth.get(d.month) ?? []), d]);
  return (
    <>
      <PageHeader title="Documentos" sub="Arquivos originais importados, por mês. O download exige login." />
      {!filesEnabled() && <div className="mb-4"><Alert tone="warn">Downloads indisponíveis: o armazenamento não foi configurado. A importação de dados funciona normalmente.</Alert></div>}
      {err && <div className="mb-4"><Alert tone="bad">{err}</Alert></div>}
      <Loading loading={loading} error={error} />
      {data && !data.length && (
        <Card>
          <EmptyState icon={FolderOpen} title="Nenhum documento ainda" action={<Link to="/importar" className={btnPrimary}>Ir para Importar</Link>}>
            Os arquivos originais de cada mês (balancete, planilhas, extrato e anexos) aparecem aqui, agrupados por mês, depois da importação.
          </EmptyState>
        </Card>
      )}
      <div className="space-y-4">
        {[...byMonth].sort((a, b) => b[0].localeCompare(a[0])).map(([m, docs]) => (
          <Card key={m} icon={FileText} title={monthLong(m)} note={`${docs.length} arquivo(s)`}>
            <ul className="divide-y divide-line text-sm">
              {docs.map(d => (
                <li key={d.sha256} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">{d.name}{d.kind && <span className="ml-2 text-xs text-muted">{d.kind}</span>}</span>
                  {d.key && filesEnabled()
                    ? <button className={btnGhost} onClick={() => { setErr(''); downloadFile(d.key!).catch(e => setErr((e as Error).message)); }} aria-label={`Baixar ${d.name}`}>Baixar</button>
                    : <span className="text-xs text-muted">não enviado</span>}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
