import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Linhas de texto do PDF: itens agrupados por página e y arredondado, ordenados por x, unidos com dois espaços. */
export async function pdfToLines(buf: ArrayBuffer): Promise<string[]> {
  // no navegador o pdf.js precisa do worker empacotado pelo Vite; no Node (scripts/testes) usa o fake worker
  if (typeof window !== 'undefined' && !GlobalWorkerOptions.workerSrc) {
    GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  }
  const doc = await getDocument({ data: new Uint8Array(buf.slice(0)), verbosity: 0 }).promise;
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const y = Math.round(it.transform[5]);
      (rows.get(y) ?? rows.set(y, []).get(y)!).push({ x: it.transform[4], s: it.str.trim() });
    }
    [...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, r]) => out.push(r.sort((a, b) => a.x - b.x).map(i => i.s).join('  ')));
  }
  return out;
}
