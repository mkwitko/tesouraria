import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { Eye, EyeOff, Landmark, Loader2 } from 'lucide-react';
import { auth } from '../data/firebase';
import { Alert, btnPrimary, field } from '../components/ui';

export default function Login() {
  const [email, setEmail] = useState(''), [senha, setSenha] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'bad' | 'info'; text: string } | null>(null);
  const nav = useNavigate();
  if (auth.currentUser) return <Navigate to="/" replace />;

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try { await signInWithEmailAndPassword(auth, email.trim(), senha); nav('/', { replace: true }); }
    catch { setMsg({ tone: 'bad', text: 'E-mail ou senha incorretos. Confira e tente de novo, ou use “Esqueci a senha”.' }); }
    finally { setBusy(false); }
  }
  async function esqueci() {
    if (!email.trim()) { setMsg({ tone: 'bad', text: 'Informe o e-mail para receber o link de redefinição.' }); return; }
    try { await sendPasswordResetEmail(auth, email.trim()); } catch { /* resposta neutra: não revela se a conta existe */ }
    setMsg({ tone: 'info', text: 'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.' });
  }
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-card">
        <div className="flex items-center gap-3 bg-[radial-gradient(120%_120%_at_100%_0%,var(--color-accent-glow)_0%,transparent_55%),linear-gradient(160deg,var(--color-accent)_0%,var(--color-accent-strong)_100%)] px-6 py-5 text-white sm:px-8">
          <span aria-hidden className="grid size-11 place-items-center rounded-xl border border-white/25 bg-white/15"><Landmark className="size-5" strokeWidth={1.75} /></span>
          <div><p className="text-lg font-semibold leading-tight">Tesouraria</p><p className="text-sm text-white/85">Núcleo Mestre José Carvalho</p></div>
        </div>
        <div className="p-6 sm:p-8">
          <h1 className="mb-1 text-2xl font-semibold tracking-tight">Entrar no painel</h1>
          <p className="mb-6 text-sm text-muted">Acesso restrito à tesouraria.</p>
          <form onSubmit={entrar} className="space-y-4">
            <label className="block text-sm font-medium">E-mail
              <input className={`${field} mt-1 min-h-11 w-full`} type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} aria-invalid={msg?.tone === 'bad' || undefined} />
            </label>
            <div>
              <label htmlFor="senha" className="block text-sm font-medium">Senha</label>
              <div className="relative mt-1">
                <input id="senha" className={`${field} min-h-11 w-full pr-12`} type={show ? 'text' : 'password'} autoComplete="current-password" required value={senha} onChange={e => setSenha(e.target.value)} aria-invalid={msg?.tone === 'bad' || undefined} />
                <button type="button" onClick={() => setShow(v => !v)} aria-pressed={show} title={show ? 'Ocultar a senha' : 'Mostrar a senha'} className="absolute inset-y-1 right-1 grid w-10 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
                  {show ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}<span className="sr-only">{show ? 'Ocultar' : 'Mostrar'}</span>
                </button>
              </div>
            </div>
            {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
            <button disabled={busy} className={`${btnPrimary} min-h-11 w-full`}>{busy ? <><Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />Entrando…</> : 'Entrar'}</button>
            <button type="button" onClick={esqueci} className="rounded text-sm font-medium text-accent underline">Esqueci a senha</button>
          </form>
        </div>
      </div>
    </main>
  );
}
