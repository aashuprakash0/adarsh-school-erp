'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel, todayIST } from '@/lib/format';

export default function StudentPage() {
  const { id } = useParams<{ id: string }>();
  const [st, setSt] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [classes, setClasses] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [charges, setCharges] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [heads, setHeads] = useState<Record<string, string>>({});
  const [years, setYears] = useState<Record<string, string>>({});
  const [recs, setRecs] = useState<Record<string, string[]>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const [s, c, r, ch, p, h, y] = await Promise.all([
      supabase.from('students').select('*, classes(name)').eq('id', id).single(),
      supabase.from('classes').select('*').order('sort_order'),
      supabase.from('vehicle_routes').select('*').order('name'),
      supabase.from('charge_balances').select('*').eq('student_id', id).order('due_date'),
      supabase.from('payments').select('*, collection_accounts(name)').eq('student_id', id).order('paid_at', { ascending: false }),
      supabase.from('fee_heads').select('id,name'),
      supabase.from('academic_years').select('id,name'),
    ]);
    setSt(s.data); setForm(s.data); setClasses(c.data || []); setRoutes(r.data || []);
    setCharges(ch.data || []); setPayments(p.data || []);
    setHeads(Object.fromEntries((h.data || []).map((x: any) => [x.id, x.name])));
    setYears(Object.fromEntries((y.data || []).map((x: any) => [x.id, x.name])));
    const ids = (ch.data || []).map((x: any) => x.id);
    if (ids.length) {
      const { data } = await supabase.from('payment_allocations').select('charge_id, payments(receipt_no)').in('charge_id', ids);
      const m: Record<string, string[]> = {};
      (data || []).forEach((a: any) => { (m[a.charge_id] ||= []).push(a.payments?.receipt_no); });
      setRecs(m);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function save(e: any) {
    e.preventDefault(); setErr(''); setMsg('');
    const { error } = await supabase.from('students').update({
      name: form.name, class_id: form.class_id, section: form.section, guardian_name: form.guardian_name,
      phone: form.phone, address: form.address, area: form.area, is_hosteller: form.is_hosteller,
      vehicle_route_id: form.is_hosteller ? null : (form.vehicle_route_id || null), status: form.status,
    }).eq('id', id);
    if (error) setErr(error.message); else { setMsg('Saved. Changes affect charges generated from now on; existing charges stay unchanged.'); load(); }
  }

  if (!st || !form) return <p>Loading…</p>;
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });
  const today = todayIST();
  const outstanding = charges.filter((c) => c.due_date <= today).reduce((a, c) => a + Number(c.balance), 0);

  return (
    <div>
      <h1>{st.name} <span className="muted">#{st.admission_no} · {st.classes?.name} {st.section}</span></h1>
      <div className="grid">
        <div className="stat"><div className="muted">Outstanding (due till today)</div><div className="v">{inr(outstanding)}</div></div>
        <div className="stat"><div className="muted">Total paid</div><div className="v">{inr(payments.reduce((a, p) => a + Number(p.amount), 0))}</div></div>
      </div>

      <div className="card scroll">
        <h2>Fee statement</h2>
        <table>
          <thead><tr><th>Year</th><th>Month</th><th>Fee head</th><th className="right">Charge</th><th className="right">Concession</th><th className="right">Net</th><th className="right">Paid</th><th className="right">Balance</th><th>Receipts</th></tr></thead>
          <tbody>
            {charges.map((c) => (
              <tr key={c.id} className={c.due_date > today ? 'future' : ''}>
                <td>{years[c.academic_year_id]}</td><td>{monthLabel(c.period)}{c.due_date > today ? ' (future)' : ''}</td><td>{heads[c.fee_head_id]}</td>
                <td className="right">{inr(c.original_amount)}</td><td className="right">{inr(c.concession_amount)}</td>
                <td className="right">{inr(c.net_amount)}</td><td className="right">{inr(c.paid)}</td><td className="right">{inr(c.balance)}</td>
                <td>{(recs[c.id] || []).join(', ')}</td>
              </tr>
            ))}
            {!charges.length && <tr><td colSpan={9} className="muted">No charges generated yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="card scroll">
        <h2>Payments</h2>
        <table>
          <thead><tr><th>Receipt</th><th>Date</th><th>Mode</th><th>Collector</th><th className="right">Amount</th></tr></thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}><td><Link href={`/receipt/${p.id}`}>{p.receipt_no}</Link></td>
                <td>{new Date(p.paid_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                <td>{p.payment_mode.toUpperCase()}</td><td>{p.collection_accounts?.name}</td><td className="right">{inr(p.amount)}</td></tr>
            ))}
            {!payments.length && <tr><td colSpan={5} className="muted">No payments yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Edit student</h2>
        <form onSubmit={save}>
          <div className="row">
            <label className="f">Name<input required value={form.name} onChange={(e) => set('name', e.target.value)} /></label>
            <label className="f">Class<select value={form.class_id} onChange={(e) => set('class_id', e.target.value)}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="f">Section<input style={{ width: 70 }} value={form.section || ''} onChange={(e) => set('section', e.target.value)} /></label>
            <label className="f">Status<select value={form.status} onChange={(e) => set('status', e.target.value)}><option>active</option><option>inactive</option><option>left</option></select></label>
          </div>
          <div className="row">
            <label className="f">Guardian<input value={form.guardian_name || ''} onChange={(e) => set('guardian_name', e.target.value)} /></label>
            <label className="f">Phone<input value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} /></label>
            <label className="f">Address<input value={form.address || ''} onChange={(e) => set('address', e.target.value)} /></label>
            <label className="f">Area<input value={form.area || ''} onChange={(e) => set('area', e.target.value)} /></label>
          </div>
          <div className="row">
            <label><input type="checkbox" checked={form.is_hosteller} onChange={(e) => set('is_hosteller', e.target.checked)} /> Hosteller</label>
            <label className="f">Vehicle route<select disabled={form.is_hosteller} value={form.is_hosteller ? '' : (form.vehicle_route_id || '')} onChange={(e) => set('vehicle_route_id', e.target.value)}>
              <option value="">No vehicle</option>{routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
            <button className="btn">Save</button>
          </div>
          {msg && <p className="ok">{msg}</p>}{err && <p className="err">{err}</p>}
        </form>
      </div>
    </div>
  );
}
