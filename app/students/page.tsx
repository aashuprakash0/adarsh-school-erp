'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { supabase } from '@/lib/supabase';

const empty = { admission_no: '', name: '', class_id: '', section: '', guardian_name: '', phone: '', address: '', area: '', is_hosteller: false, vehicle_route_id: '' };

export default function Students() {
  const [students, setStudents] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<any>(empty);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    const [s, c, r] = await Promise.all([
      supabase.from('students').select('*, classes(name), vehicle_routes(name)').order('name').range(0, 4999),
      supabase.from('classes').select('*').order('sort_order'),
      supabase.from('vehicle_routes').select('*').eq('is_active', true).order('name'),
    ]);
    setStudents(s.data || []); setClasses(c.data || []); setRoutes(r.data || []);
    if (s.error) setErr(s.error.message);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e: any) {
    e.preventDefault(); setErr(''); setMsg('');
    const row = { ...form, vehicle_route_id: form.is_hosteller ? null : (form.vehicle_route_id || null) };
    const { error } = await supabase.from('students').insert(row);
    if (error) setErr(error.message.includes('duplicate') ? 'This admission number already exists.' : error.message);
    else { setMsg('Student added.'); setForm(empty); load(); }
  }

  async function onFile(e: any) {
    const f = e.target.files?.[0];
    if (!f) return;
    setErr(''); setMsg(''); setPreview(null);
    const wb = XLSX.read(await f.arrayBuffer());
    const rows: any[] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
    if (!rows.length) { setErr('The file has no rows.'); return; }
    const cols = Object.keys(rows[0]).map((k) => k.trim().toLowerCase());
    const missing = ['admission_no', 'name', 'class'].filter((c) => !cols.includes(c));
    if (missing.length) { setErr('Missing required columns: ' + missing.join(', ')); return; }

    const { data: existing } = await supabase.from('students').select('admission_no').range(0, 4999);
    const existingSet = new Set((existing || []).map((x: any) => String(x.admission_no).toLowerCase()));
    const classMap = new Map(classes.map((c) => [c.name.trim().toLowerCase(), c.id]));
    const routeMap = new Map(routes.map((r) => [r.name.trim().toLowerCase(), r.id]));
    const seen = new Set<string>();
    const valid: any[] = [], errors: any[] = [], skipped: any[] = [];

    rows.forEach((raw, i) => {
      const r: any = {};
      Object.keys(raw).forEach((k) => { r[k.trim().toLowerCase()] = typeof raw[k] === 'string' ? raw[k].trim() : raw[k]; });
      const line = i + 2;
      const adm = String(r.admission_no ?? '').trim();
      const probs: string[] = [];
      if (!adm) probs.push('admission_no missing');
      if (!String(r.name || '').trim()) probs.push('name missing');
      const classId = classMap.get(String(r.class || '').trim().toLowerCase());
      if (!classId) probs.push(`unknown class "${r.class}"`);
      const host = /^(y|yes|true|1)$/i.test(String(r.hostel || '').trim());
      const routeName = String(r.vehicle_route || '').trim();
      let routeId: any = null;
      if (routeName) { routeId = routeMap.get(routeName.toLowerCase()) || null; if (!routeId) probs.push(`unknown route "${routeName}"`); }
      if (host && routeName) probs.push('hosteller cannot have a vehicle route');
      if (adm && seen.has(adm.toLowerCase())) probs.push('duplicate admission_no in file');
      if (adm) seen.add(adm.toLowerCase());
      if (probs.length) { errors.push({ line, adm, probs: probs.join('; ') }); return; }
      if (existingSet.has(adm.toLowerCase())) { skipped.push({ line, adm }); return; }
      valid.push({
        admission_no: adm, name: String(r.name).trim(), class_id: classId, section: String(r.section || ''),
        guardian_name: String(r.guardian_name || ''), phone: String(r.phone || ''), address: String(r.address || ''),
        area: String(r.area || ''), is_hosteller: host, vehicle_route_id: routeId,
      });
    });
    setPreview({ valid, errors, skipped });
  }

  async function confirmImport() {
    setImporting(true); setErr('');
    for (let i = 0; i < preview.valid.length; i += 100) {
      const { error } = await supabase.from('students').insert(preview.valid.slice(i, i + 100));
      if (error) { setErr(`Import stopped at batch starting row ${i + 1}: ${error.message}`); setImporting(false); load(); return; }
    }
    setMsg(`Imported ${preview.valid.length} students.`); setPreview(null); setImporting(false); load();
  }

  function template() {
    const ws = XLSX.utils.aoa_to_sheet([
      ['admission_no', 'name', 'class', 'section', 'guardian_name', 'phone', 'address', 'area', 'hostel', 'vehicle_route'],
      ['1001', 'Sample Student', 'UKG', 'A', 'Parent Name', '9999999999', 'Village', 'Area', 'No', ''],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, 'students_template.xlsx');
  }

  const shown = students.filter((s) => !q || (s.name + ' ' + s.admission_no).toLowerCase().includes(q.toLowerCase()));
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });

  return (
    <div>
      <h1>Students ({students.length})</h1>
      {err && <p className="err">{err}</p>}{msg && <p className="ok">{msg}</p>}

      <div className="card">
        <h2>Add student</h2>
        <form onSubmit={add}>
          <div className="row">
            <label className="f">Admission no<input required value={form.admission_no} onChange={(e) => set('admission_no', e.target.value)} /></label>
            <label className="f">Name<input required value={form.name} onChange={(e) => set('name', e.target.value)} /></label>
            <label className="f">Class
              <select required value={form.class_id} onChange={(e) => set('class_id', e.target.value)}>
                <option value="">Select</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
            <label className="f">Section<input value={form.section} onChange={(e) => set('section', e.target.value)} style={{ width: 70 }} /></label>
          </div>
          <div className="row">
            <label className="f">Parent / guardian<input value={form.guardian_name} onChange={(e) => set('guardian_name', e.target.value)} /></label>
            <label className="f">Phone<input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></label>
            <label className="f">Address<input value={form.address} onChange={(e) => set('address', e.target.value)} /></label>
            <label className="f">Area<input value={form.area} onChange={(e) => set('area', e.target.value)} /></label>
          </div>
          <div className="row">
            <label><input type="checkbox" checked={form.is_hosteller} onChange={(e) => set('is_hosteller', e.target.checked)} /> Hosteller</label>
            <label className="f">Vehicle route
              <select disabled={form.is_hosteller} value={form.is_hosteller ? '' : form.vehicle_route_id} onChange={(e) => set('vehicle_route_id', e.target.value)}>
                <option value="">No vehicle</option>{routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select></label>
            <button className="btn">Add student</button>
          </div>
        </form>
      </div>

      <div className="card">
        <h2>Import from Excel</h2>
        <p className="muted">Columns: admission_no, name, class, section, guardian_name, phone, address, area, hostel (Yes/No), vehicle_route. Classes and routes must already exist in Setup. Existing admission numbers are skipped, never overwritten.</p>
        <div className="row"><input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} /><button className="btn secondary" onClick={template}>Download template</button></div>
        {preview && (
          <div>
            <p><span className="ok">{preview.valid.length} ready to import</span> · {preview.skipped.length} already exist (skipped) · <span className="err">{preview.errors.length} with errors</span></p>
            {preview.errors.length > 0 && (
              <div className="scroll"><table><thead><tr><th>Row</th><th>Admission no</th><th>Problem</th></tr></thead>
                <tbody>{preview.errors.slice(0, 50).map((x: any) => <tr key={x.line}><td>{x.line}</td><td>{x.adm}</td><td className="err">{x.probs}</td></tr>)}</tbody></table></div>
            )}
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn" disabled={!preview.valid.length || importing} onClick={confirmImport}>{importing ? 'Importing…' : `Import ${preview.valid.length} valid students`}</button>
              <button className="btn secondary" onClick={() => setPreview(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      <div className="card scroll">
        <div className="row"><input placeholder="Filter list" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <table>
          <thead><tr><th>Adm no</th><th>Name</th><th>Class</th><th>Type</th><th>Route</th><th>Status</th></tr></thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.id}>
                <td>{s.admission_no}</td>
                <td><Link href={`/students/${s.id}`}>{s.name}</Link></td>
                <td>{s.classes?.name} {s.section}</td>
                <td>{s.is_hosteller ? 'Hosteller' : 'Day scholar'}</td>
                <td>{s.vehicle_routes?.name || '-'}</td>
                <td><span className="tag">{s.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
