import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { brand } from '../brand';
import Logo from '../components/Logo';

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ login: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { await login(form.login, form.password); nav(params.get('next') || '/'); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card auth-page glow">
      <div className="center mb"><Logo size={54} /><h1 style={{ marginTop: 8 }}>Sign in to {brand.name}</h1></div>
      <form onSubmit={submit}>
        <div className="field"><label htmlFor="login">Username or email</label><input id="login" autoComplete="username" value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} required /></div>
        <div className="field"><label htmlFor="pw">Password</label><input id="pw" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></div>
        {err && <div className="error">{err}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
      </form>
      <p className="center mt dim">New here? <Link to={`/register${params.get('next') ? `?next=${params.get('next')}` : ''}`}>Create a free account</Link></p>
    </div>
  );
}

export function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ username: '', email: '', password: '', agree: false });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.agree) return setErr('Please agree to play fairly and be respectful.');
    setBusy(true);
    setErr('');
    try { await register(form.username, form.email, form.password); nav(params.get('next') || '/'); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card auth-page glow">
      <div className="center mb"><Logo size={54} /><h1 style={{ marginTop: 8 }}>Join {brand.name}</h1><p className="dim">Free forever. No ads.</p></div>
      <form onSubmit={submit}>
        <div className="field"><label htmlFor="u">Username</label><input id="u" autoComplete="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} minLength={2} maxLength={20} pattern="[a-zA-Z0-9_\-]+" title="Letters, numbers, _ and -" required /></div>
        <div className="field"><label htmlFor="e">Email</label><input id="e" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
        <div className="field"><label htmlFor="p">Password (at least 8 characters)</label><input id="p" type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></div>
        <label className="check"><input type="checkbox" checked={form.agree} onChange={(e) => setForm({ ...form, agree: e.target.checked })} /> I will play fairly (no engines) and be respectful in chat.</label>
        {err && <div className="error">{err}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Creating account...' : 'Create account'}</button>
      </form>
      <p className="center mt dim">Already have an account? <Link to="/login">Sign in</Link></p>
    </div>
  );
}
