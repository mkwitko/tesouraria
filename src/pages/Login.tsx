import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { Landmark } from 'lucide-react';
import { auth } from '../data/firebase';
import { btnPrimary, field } from '../components/ui';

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
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-card sm:p-8">
      <span aria-hidden className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-accent to-accent-strong text-white"><Landmark className="size-5" strokeWidth={1.75} /></span>
      <h1 className="mb-1 mt-5 text-2xl font-semibold tracking-tight">Painel da Tesouraria</h1>
      <p className="mb-6 text-sm text-muted">Núcleo Mestre José Carvalho · acesso da tesouraria</p>
      <form onSubmit={entrar} className="space-y-4">
        <label className="block text-sm font-medium">E-mail
          <input className={`${field} mt-1 min-h-11`} type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">Senha
          <input className={`${field} mt-1 min-h-11`} type="password" autoComplete="current-password" required value={senha} onChange={e => setSenha(e.target.value)} />
        </label>
        <button disabled={busy} className={`${btnPrimary} min-h-11 w-full`}>Entrar</button>
        <button type="button" onClick={esqueci} className="rounded text-sm font-medium text-accent underline">Esqueci a senha</button>
        <p role="status" className="text-sm text-ink">{msg}</p>
      </form>
      </div>
    </main>
  );
}
