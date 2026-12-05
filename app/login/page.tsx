'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: any) {
    e.preventDefault();
    setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    router.push('/'); router.refresh();
  }

  return (
    <div className="card" style={{ maxWidth: 380, margin: '60px auto' }}>
      <h1>Adarsh Avasiya School</h1>
      <p className="muted">Fee management portal. Authorised staff only.</p>
      <form onSubmit={submit}>
        <div className="row"><input style={{ width: '100%' }} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div className="row"><input style={{ width: '100%' }} type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {err && <p className="err">{err}</p>}
      </form>
    </div>
  );
}
