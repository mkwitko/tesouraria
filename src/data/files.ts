import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';

const base = () => import.meta.env.VITE_FILES_URL as string | undefined;
export const filesEnabled = () => !!base();

async function authHeader() {
  const t = await auth.currentUser?.getIdToken();
  if (!t) throw new Error('Não autenticado');
  return { Authorization: `Bearer ${t}` };
}

/** Envia o arquivo ao Worker (R2) e registra documents/{sha256}. Retorna a chave. */
export async function uploadFile(month: string, sha256: string, file: File): Promise<string> {
  const url = base();
  if (!url) throw new Error('VITE_FILES_URL não configurada');
  const r = await fetch(`${url}/files/${month}/${sha256}/${encodeURIComponent(file.name)}`, {
    method: 'PUT', headers: { ...(await authHeader()), 'Content-Type': file.type || 'application/octet-stream' }, body: file,
  });
  if (!r.ok) throw new Error(`Falha no envio (${r.status})`);
  const { key } = (await r.json()) as { key: string };
  await setDoc(doc(db, 'documents', sha256), { name: file.name, month, key, size: file.size }, { merge: true });
  return key;
}

export async function downloadFile(key: string): Promise<void> {
  const url = base();
  if (!url) throw new Error('VITE_FILES_URL não configurada');
  const r = await fetch(`${url}/files/${key.split('/').map(encodeURIComponent).join('/')}`, { headers: await authHeader() });
  if (!r.ok) throw new Error(`Falha no download (${r.status})`);
  const href = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement('a'), { href, download: key.split('/').pop() });
  a.click();
  URL.revokeObjectURL(href);
}
