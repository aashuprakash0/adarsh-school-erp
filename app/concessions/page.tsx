'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useYears } from '@/lib/hooks';
import { inr } from '@/lib/format';
import YearSelect from '@/components/YearSelect';
import StudentPicker from '@/components/StudentPicker';

const emptyF = { fee_head_id: '', type: 'fixed', value: '', reason: '', effective_from: '', effective_to: '' };

export default function Concessions() {
  const { years, yearId, setYearId, year } = useYears();
  const [student, setStudent] = useState<any>(null);
  const [heads, setHeads] = useState<any[]>([]);
  const [list, setList] = useState<any[]>([]);
  const [f, setF] = useState<any>(emptyF);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    if (!yearId) return;
    const { data } = await supabase.from('concessions')
      .select('*, students(name,admission_no), fee_heads(name)').eq('academic_year_id', yearId).order('created_at', { ascending: false });
    setList(data || []);
  }, [yearId]);
  useEffect(() => { supabase.from('fee_heads').select('*').eq('is_active', true).order('name').then(({ data }) => setHeads(data || [])); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (year && !f.effective_from) setF((p: any) => ({ ...p, effective_from: year.start_date })); }, [year]);

  async function save(e: any) {
    e.preventDefault(); setErr(''); setMsg('');
    if (!student) { setErr('Select a student first.'); return; }
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('concessions').insert({
      student_id: student.id, academic_year_id: yearId, fee_head_id: f.fee_head_id, type: f.type, value: Number(f.value),
      reason: f.reason, effective_from: f.effective_from, effective_to: f.effective_to || null, approved_by: user?.id,
    });
    if (error) setErr(error.message);
    else {
      await supabase.from('audit_log').insert({ user_id: user?.id, action: 'add_concession', entity: 'concessions', details: { student: student.id, ...f } });
      setMsg('Concession saved. It applies to charges generated from now on; already generated charges are not changed.');
      setF({ ...emptyF, effective_from: year?.start_date || '' }); setStudent(null); load();
    }
  }

  return (
    <div>
      <div className="row"><h1 style={{ margin: 0 }}>Concessions</h1><YearSelect years={years} yearId={yearId} setYearId={setYearId} /></div>
      <div className="card">
        <h2>Add concession</h2>
        <StudentPicker onPick={setStudent} />
        {student && <p><strong>{student.name}</strong> <span className="muted">#{student.admission_no} · {student.classes?.name}</span></p>}
        <form onSubmit={save}>
          <div className="row">
            <label className="f">Fee head<select required value={f.fee_head_id} onChange={(e) => setF({ ...f, fee_head_id: e.target.value })}>
              <option value="">Select</option>{heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
            <label className="f">Type<select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="fixed">Fixed (₹)</option><option value="percent">Percentage (%)</option></select></label>
            <label className="f">Value<input required type="number" min="0.01" step="0.01" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></label>
          </div>
          <div className="row">
            <label className="f">From<input required type="date" value={f.effective_from} onChange={(e) => setF({ ...f, effective_from: e.target.value })} /></label>
            <label className="f">To (optional)<input type="date" value={f.effective_to} onChange={(e) => setF({ ...f, effective_to: e.target.value })} /></label>
            <label className="f" style={{ flex: 1 }}>Reason<input required value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
            <button className="btn">Save</button>
          </div>
          {err && <p className="err">{err}</p>}{msg && <p className="ok">{msg}</p>}
        </form>
      </div>
      <div className="card scroll">
        <table>
          <thead><tr><th>Student</th><th>Fee head</th><th>Concession</th><th>From</th><th>To</th><th>Reason</th></tr></thead>
          <tbody>{list.map((c) => (
            <tr key={c.id}><td>{c.students?.name} <span className="muted">#{c.students?.admission_no}</span></td><td>{c.fee_heads?.name}</td>
              <td>{c.type === 'fixed' ? inr(c.value) : `${c.value}%`}</td><td>{c.effective_from}</td><td>{c.effective_to || '-'}</td><td>{c.reason}</td></tr>))}
            {!list.length && <tr><td colSpan={6} className="muted">No concessions for this year.</td></tr>}</tbody>
        </table>
      </div>
    </div>
  );
}
