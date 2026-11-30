import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../data/firebase';

export default function Login() {
  const [email, setEmail] = useState(''), [senha, setSenha] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const nav = useNavigate();
  if (auth.currentUser) return <Navigate to="/" replace />;

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try { await signInWithEmailAndPassword(auth, email.trim(), senha); nav('/', { replace: true }); }
    catch { setMsg('E-mail ou senha incorretos.'); }
    finally { setBusy(false); }
  }
  async function esqueci() {
    if (!email.trim()) { setMsg('Informe o e-mail para receber o link de redefinição.'); return; }
    try { await sendPasswordResetEmail(auth, email.trim()); } catch { /* resposta neutra: não revela se a conta existe */ }
    setMsg('Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
  }
  const input = 'mt-1 w-full rounded border border-slate-400 px-3 py-2 focus-visible:outline-2 focus-visible:outline-slate-900';
  return (
    <main className="mx-auto max-w-sm p-6">
      <h1 className="mb-4 text-xl font-semibold">Painel da Tesouraria</h1>
      <form onSubmit={entrar} className="space-y-4">
        <label className="block text-sm font-medium">E-mail
          <input className={input} type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">Senha
          <input className={input} type="password" autoComplete="current-password" required value={senha} onChange={e => setSenha(e.target.value)} />
        </label>
        <button disabled={busy} className="w-full rounded bg-slate-800 px-4 py-2 text-white disabled:opacity-60">Entrar</button>
        <button type="button" onClick={esqueci} className="text-sm underline">Esqueci a senha</button>
        <p role="status" className="text-sm text-slate-800">{msg}</p>
      </form>
    </main>
  );
}
