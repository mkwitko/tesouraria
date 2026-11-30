import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import { auth } from '../data/firebase';

const btn = 'rounded bg-slate-800 px-4 py-2 text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900';

export function AuthGate() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [msg, setMsg] = useState('');
  const [, setTick] = useState(0);
  // As regras leem email_verified do token; após verificar, o token antigo ainda diz false até ser renovado.
  const sync = async (u: User | null) => {
    if (u?.emailVerified && (await u.getIdTokenResult()).claims.email_verified !== true) await u.getIdToken(true);
    setUser(u);
    setTick(t => t + 1);
  };
  useEffect(() => onAuthStateChanged(auth, u => void sync(u)), []);

  if (user === undefined) return <p className="p-6" role="status">Carregando…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.emailVerified) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-6">
        <h1 className="text-xl font-semibold">Confirme seu e-mail</h1>
        <p>O e-mail da conta ainda não foi verificado. Abra a mensagem de verificação e depois recarregue.</p>
        <div className="flex flex-wrap gap-2">
          <button className={btn} onClick={() => sendEmailVerification(user).then(() => setMsg('Verificação reenviada.'), () => setMsg('Não foi possível reenviar agora.'))}>Reenviar verificação</button>
          <button className={btn} onClick={() => user.reload().then(() => sync(auth.currentUser))}>Já verifiquei</button>
          <button className="rounded border border-slate-400 px-4 py-2" onClick={() => signOut(auth)}>Sair</button>
        </div>
        <p role="status" className="text-sm text-slate-700">{msg}</p>
      </main>
    );
  }
  return <Outlet />;
}
