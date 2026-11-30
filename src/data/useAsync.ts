import { useEffect, useRef, useState } from 'react';

/** Carrega dados assíncronos; `deps` (serializáveis) reiniciam a leitura, `reload` refaz sem esconder os dados atuais. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const key = JSON.stringify(deps);
  const [tick, setTick] = useState(0);
  const [st, set] = useState<{ key: string; id: string; data?: T; error?: string }>({ key, id: '' });
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });
  const id = `${key}:${tick}`;
  useEffect(() => {
    let live = true;
    fnRef.current().then(
      data => live && set({ key, id, data }),
      e => live && set({ key, id, error: (e as Error).message.slice(0, 160) }),
    );
    return () => { live = false; };
  }, [key, id]);
  const same = st.key === key;
  return { data: same ? st.data : undefined, error: same ? st.error : undefined, loading: st.id !== id, reload: () => setTick(t => t + 1) };
}
