'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel, todayIST } from '@/lib/format';

type ParsedImportRow = {
  rowNum: number;
  admission_no: string;
  roll_no: string;
  name: string;
  class_name: string;
  class_id: string | null;
  section: string;
  guardian_name: string;
  phone: string;
  address: string;
  area: string;
  is_hosteller: boolean;
  route_name: string;
  vehicle_route_id: string | null;
  back_dues: number;
  error: string | null;
};

function getNextMonthStartIST(): { iso: string; label: string } {
  const today = todayIST();
  const [yStr, mStr] = today.split('-');
  let y = Number(yStr);
  let m = Number(mStr) + 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  const iso = `${y}-${String(m).padStart(2, '0')}-01`;
  return { iso, label: monthLabel(iso) };
}

export default function StudentsPage() {
  const [students, setStudents] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [dueByStudent, setDueByStudent] = useState<Record<string, number>>({});
  const [activeYear, setActiveYear] = useState<any>(null);

  // Directory filters
  const [classFilter, setClassFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);

  // Single Student Add Form
  const [admNo, setAdmNo] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [name, setName] = useState('');
  const [classId, setClassId] = useState('');
  const [section, setSection] = useState('');
  const [guardian, setGuardian] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState('');
  const [isHosteller, setIsHosteller] = useState(false);
  const [routeId, setRouteId] = useState('');
  const [singleBackDues, setSingleBackDues] = useState('');
  const [singleBillingMode, setSingleBillingMode] = useState<'next_month' | 'full_year'>('next_month');

  // Excel Bulk Import State
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importBillingMode, setImportBillingMode] = useState<'next_month' | 'full_year'>('next_month');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const nextMonth = useMemo(() => getNextMonthStartIST(), []);

  async function loadAll() {
    setLoading(true);
    const [{ data: clsRows }, { data: rtRows }, { data: yrRows }, { data: stRows }] =
      await Promise.all([
        supabase.from('classes').select('*').order('sort_order', { ascending: true }),
        supabase.from('vehicle_routes').select('*').eq('is_active', true).order('name'),
        supabase.from('academic_years').select('*').order('start_date', { ascending: false }),
        supabase
          .from('students')
          .select('*, classes(name, sort_order), vehicle_routes(name)')
          .order('name', { ascending: true }),
      ]);

    const clsList = clsRows || [];
    setClasses(clsList);
    if (clsList[0]) setClassId((prev) => prev || clsList[0].id);
    setRoutes(rtRows || []);

    const curYr = (yrRows || []).find((y: any) => y.is_current) || (yrRows || [])[0] || null;
    setActiveYear(curYr);

    const sortedStudents = (stRows || []).sort((a: any, b: any) => {
      const orderDiff = (a.classes?.sort_order ?? 999) - (b.classes?.sort_order ?? 999);
      if (orderDiff !== 0) return orderDiff;
      const secDiff = String(a.section || '').localeCompare(String(b.section || ''));
      if (secDiff !== 0) return secDiff;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    setStudents(sortedStudents);

    if (curYr?.id) {
      const curMonth = todayIST().slice(0, 8) + '01';
      const { data: balRows } = await supabase
        .from('charge_balances')
        .select('student_id, balance')
        .eq('academic_year_id', curYr.id)
        .lte('period', curMonth)
        .gt('balance', 0);

      const totals: Record<string, number> = {};
      for (const r of balRows || []) {
        totals[r.student_id] = (totals[r.student_id] || 0) + Number(r.balance);
      }
      setDueByStudent(totals);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  // Download sample Excel template including the back_dues column
  function handleDownloadTemplate() {
    const sampleRows = [
      {
        admission_no: '1001',
        roll_no: '1',
        name: 'Aarav Kumar',
        class: classes[2]?.name || 'UKG',
        section: 'A',
        guardian_name: 'Rajesh Kumar',
        phone: '9835012345',
        address: 'Ward No. 4, Laukahi',
        area: 'Laukahi Bazaar',
        hostel: 'No',
        vehicle_route: routes[0]?.name || 'Route 1',
        back_dues: 1600,
      },
      {
        admission_no: '1002',
        roll_no: '2',
        name: 'Nandini Kumari',
        class: classes[9]?.name || 'Class 7',
        section: 'B',
        guardian_name: 'Pankaj Mandal',
        phone: '9631089012',
        address: 'Main Road, Khutauna',
        area: 'Khutauna',
        hostel: 'Yes',
        vehicle_route: '',
        back_dues: 3500,
      },
      {
        admission_no: '1003',
        roll_no: '3',
        name: 'Ananya Kumari',
        class: classes[3]?.name || 'Class 1',
        section: 'A',
        guardian_name: 'Suresh Prasad',
        phone: '9431223456',
        address: 'Village Narahia',
        area: 'Narahia',
        hostel: 'No',
        vehicle_route: routes[1]?.name || 'Route 2',
        back_dues: 0,
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, 'students_import_with_backdues_template.xlsx');
  }

  // Parse uploaded Excel file and validate every row including back_dues
  function handleExcelFile(e: React.ChangeEvent<HTMLInputElement>) {
    setErr('');
    setMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const rawList = XLSX.utils.sheet_to_json<Record<string, any>>(
          workbook.Sheets[sheetName],
          { defval: '' }
        );

        const existingAdmSet = new Set(
          students.map((s) => String(s.admission_no || '').trim().toLowerCase())
        );
        const seenInFile = new Set<string>();

        const classByName = new Map<string, any>();
        for (const c of classes) {
          classByName.set(String(c.name).trim().toLowerCase(), c);
        }

        const routeByName = new Map<string, any>();
        for (const r of routes) {
          routeByName.set(String(r.name).trim().toLowerCase(), r);
        }

        const parsed: ParsedImportRow[] = rawList.map((raw, idx) => {
          // Normalize column keys so variations like "Back Dues", "backdues", "back_dues" all work
          const norm: Record<string, any> = {};
          for (const [k, v] of Object.entries(raw)) {
            const cleanKey = String(k).trim().toLowerCase().replace(/[\s-]+/g, '_');
            norm[cleanKey] = v;
          }

          const admission_no = String(norm.admission_no ?? norm.adm_no ?? '').trim();
          const roll_no = String(norm.roll_no ?? norm.roll ?? '').trim();
          const studentName = String(norm.name ?? norm.student_name ?? '').trim();
          const rawClass = String(norm.class ?? norm.class_name ?? '').trim();
          const sectionVal = String(norm.section ?? '').trim();
          const guardian_name = String(norm.guardian_name ?? norm.parent_name ?? norm.father_name ?? '').trim();
          const phoneVal = String(norm.phone ?? norm.mobile ?? norm.mobile_no ?? '').trim();
          const addressVal = String(norm.address ?? '').trim();
          const areaVal = String(norm.area ?? norm.village ?? '').trim();

          const hostelStr = String(norm.hostel ?? norm.is_hosteller ?? 'no').trim().toLowerCase();
          const is_hosteller = ['yes', 'y', 'true', '1', 'hosteller'].includes(hostelStr);

          const rawRoute = String(norm.vehicle_route ?? norm.route ?? '').trim();

          // Parse back_dues (supports back_dues, backdues, back_due, previous_dues, opening_dues, dues)
          const rawBackDues =
            norm.back_dues ??
            norm.backdues ??
            norm.back_due ??
            norm.previous_dues ??
            norm.opening_dues ??
            norm.dues ??
            0;
          const cleanedBackStr = String(rawBackDues).replace(/[₹,\s]/g, '').trim();
          const parsedBackDues = cleanedBackStr === '' ? 0 : Number(cleanedBackStr);

          const errors: string[] = [];

          if (!admission_no) errors.push('Missing admission_no');
          if (!studentName) errors.push('Missing name');

          const admKey = admission_no.toLowerCase();
          if (admission_no && existingAdmSet.has(admKey)) {
            errors.push(`Adm #${admission_no} already exists`);
          }
          if (admission_no && seenInFile.has(admKey)) {
            errors.push(`Duplicate Adm #${admission_no} in file`);
          }
          if (admission_no) seenInFile.add(admKey);

          // Match class (supports exact "Class 1" or shorthand "1" -> "Class 1")
          let matchedClass = classByName.get(rawClass.toLowerCase());
          if (!matchedClass && /^\d+$/.test(rawClass)) {
            matchedClass = classByName.get(`class ${rawClass}`);
          }
          if (!matchedClass) {
            errors.push(`Unknown class "${rawClass}"`);
          }

          let matchedRoute: any = null;
          if (is_hosteller && rawRoute) {
            errors.push('Hosteller cannot have vehicle_route');
          } else if (!is_hosteller && rawRoute) {
            matchedRoute = routeByName.get(rawRoute.toLowerCase());
            if (!matchedRoute) {
              errors.push(`Unknown route "${rawRoute}"`);
            }
          }

          if (Number.isNaN(parsedBackDues) || parsedBackDues < 0) {
            errors.push(`Invalid back_dues "${rawBackDues}"`);
          }

          return {
            rowNum: idx + 2,
            admission_no,
            roll_no,
            name: studentName,
            class_name: matchedClass?.name || rawClass,
            class_id: matchedClass?.id || null,
            section: sectionVal,
            guardian_name,
            phone: phoneVal,
            address: addressVal,
            area: areaVal,
            is_hosteller,
            route_name: matchedRoute?.name || rawRoute,
            vehicle_route_id: matchedRoute?.id || null,
            back_dues: Number.isNaN(parsedBackDues) ? 0 : Math.max(0, parsedBackDues),
            error: errors.length > 0 ? errors.join('; ') : null,
          };
        });

        setImportRows(parsed);
      } catch (parseErr: any) {
        setErr(parseErr?.message || 'Could not read Excel file.');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  const validImportRows = useMemo(
    () => importRows.filter((r) => !r.error),
    [importRows]
  );
  const invalidImportRows = useMemo(
    () => importRows.filter((r) => Boolean(r.error)),
    [importRows]
  );
  const totalImportBackDues = useMemo(
    () => validImportRows.reduce((acc, r) => acc + r.back_dues, 0),
    [validImportRows]
  );

  async function handleConfirmImport() {
    if (validImportRows.length === 0) return;
    setBusy(true);
    setErr('');
    setMsg('');

    const payload = validImportRows.map((r) => ({
      admission_no: r.admission_no,
      roll_no: r.roll_no,
      name: r.name,
      class_id: r.class_id,
      section: r.section,
      guardian_name: r.guardian_name,
      phone: r.phone,
      address: r.address,
      area: r.area,
      is_hosteller: r.is_hosteller,
      vehicle_route_id: r.is_hosteller ? null : r.vehicle_route_id,
      back_dues: r.back_dues,
    }));

    const billedFromParam =
      importBillingMode === 'next_month' ? nextMonth.iso : null;

    const { data: importedCount, error } = await supabase.rpc(
      'import_students_with_backdues',
      {
        p_rows: payload,
        p_billed_from: billedFromParam,
      }
    );

    setBusy(false);

    if (error) {
      setErr(error.message);
      return;
    }

    setImportRows([]);
    setImportFileName('');
    await loadAll();
    setMsg(
      `Imported ${importedCount || validImportRows.length} student(s) with ${inr(
        totalImportBackDues
      )} total back dues. ${
        importBillingMode === 'next_month'
          ? `Regular monthly billing starts automatically from ${nextMonth.label}.`
          : 'Full-session monthly bills generated.'
      }`
    );
  }

  // Add Single Student Manually (with optional Opening Back Dues)
  async function handleAddSingleStudent(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!admNo.trim() || !name.trim() || !classId) {
      setErr('Admission No, Name, and Class are required.');
      return;
    }

    const backVal = Math.max(0, Number(singleBackDues) || 0);
    setBusy(true);

    const { data: importedCount, error } = await supabase.rpc(
      'import_students_with_backdues',
      {
        p_rows: [
          {
            admission_no: admNo.trim(),
            roll_no: rollNo.trim(),
            name: name.trim(),
            class_id: classId,
            section: section.trim(),
            guardian_name: guardian.trim(),
            phone: phone.trim(),
            address: address.trim(),
            area: area.trim(),
            is_hosteller: isHosteller,
            vehicle_route_id: isHosteller ? null : routeId || null,
            back_dues: backVal,
          },
        ],
        p_billed_from:
          backVal > 0 && singleBillingMode === 'next_month' ? nextMonth.iso : null,
      }
    );

    setBusy(false);

    if (error) {
      setErr(error.message);
      return;
    }

    setAdmNo('');
    setRollNo('');
    setName('');
    setSection('');
    setGuardian('');
    setPhone('');
    setAddress('');
    setArea('');
    setIsHosteller(false);
    setRouteId('');
    setSingleBackDues('');
    await loadAll();
    setMsg(
      `Student added${
        backVal > 0 ? ` with ${inr(backVal)} back dues` : ''
      } (${importedCount || 1} record).`
    );
  }

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'all' && s.class_id !== classFilter) return false;
      if (!q) return true;
      return (
        String(s.name || '').toLowerCase().includes(q) ||
        String(s.admission_no || '').toLowerCase().includes(q) ||
        String(s.roll_no || '').toLowerCase().includes(q) ||
        String(s.guardian_name || '').toLowerCase().includes(q) ||
        String(s.phone || '').toLowerCase().includes(q)
      );
    });
  }, [students, classFilter, search]);

  return (
    <div>
      <h1>Students</h1>

      {msg && (
        <p
          style={{
            padding: '10px 14px',
            borderRadius: 6,
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#15803d',
            fontWeight: 600,
            marginBottom: 12,
          }}
        >
          {msg}
        </p>
      )}
      {err && <p className="err">{err}</p>}

      {/* 1. Import Students + Back Dues from Excel */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 8,
          }}
        >
          <div>
            <h2 style={{ margin: 0 }}>Import Students &amp; Back Dues from Excel</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
              Upload your Excel file with the <strong><code>back_dues</code></strong> column so previous pending balances are loaded immediately and regular monthly billing starts cleanly from <strong>{nextMonth.label}</strong>.
            </p>
          </div>

          <button
            type="button"
            className="btn secondary"
            onClick={handleDownloadTemplate}
          >
            Download Excel Template (with back_dues)
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
            padding: '10px 12px',
            borderRadius: 8,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            marginBottom: 12,
          }}
        >
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelFile}
          />

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <strong>Monthly Billing Start:</strong>
            <select
              value={importBillingMode}
              onChange={(e) => setImportBillingMode(e.target.value as any)}
            >
              <option value="next_month">
                Start regular monthly billing from next month ({nextMonth.label}) — Recommended
              </option>
              <option value="full_year">
                Bill full session from session start ({activeYear?.name || 'Apr'}) + add back_dues
              </option>
            </select>
          </label>
        </div>

        <div className="muted" style={{ fontSize: 12, marginBottom: importRows.length ? 10 : 0 }}>
          Supported Excel columns:{' '}
          <code>
            admission_no, roll_no, name, class, section, guardian_name, phone, address, area, hostel, vehicle_route, back_dues
          </code>
        </div>

        {importRows.length > 0 && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
                marginBottom: 10,
              }}
            >
              <div style={{ fontSize: 14 }}>
                <strong>File:</strong> {importFileName} ·{' '}
                <span style={{ color: '#15803d', fontWeight: 700 }}>
                  {validImportRows.length} ready to import
                </span>
                {invalidImportRows.length > 0 && (
                  <>
                    {' · '}
                    <span style={{ color: '#b91c1c', fontWeight: 700 }}>
                      {invalidImportRows.length} with errors
                    </span>
                  </>
                )}
                {' · '}
                <span>
                  Total Back Dues: <strong>{inr(totalImportBackDues)}</strong>
                </span>
              </div>

              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    setImportRows([]);
                    setImportFileName('');
                  }}
                >
                  Clear Preview
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || validImportRows.length === 0}
                  onClick={handleConfirmImport}
                >
                  {busy
                    ? 'Importing…'
                    : `Import ${validImportRows.length} Valid Student(s)`}
                </button>
              </div>
            </div>

            <div className="scroll" style={{ maxHeight: 320, overflowY: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Adm No</th>
                    <th>Name</th>
                    <th>Class</th>
                    <th>Parent &amp; Phone</th>
                    <th>Type / Route</th>
                    <th className="right">Back Dues</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {importRows.map((r) => (
                    <tr
                      key={r.rowNum}
                      style={{ background: r.error ? '#fef2f2' : undefined }}
                    >
                      <td>{r.rowNum}</td>
                      <td>
                        <strong>{r.admission_no || '—'}</strong>
                        {r.roll_no && <div className="muted">Roll: {r.roll_no}</div>}
                      </td>
                      <td>
                        <strong>{r.name || '—'}</strong>
                        {r.section && <span className="muted"> ({r.section})</span>}
                      </td>
                      <td>{r.class_name || '—'}</td>
                      <td>
                        <div>{r.guardian_name || '—'}</div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {r.phone || '—'}
                        </div>
                      </td>
                      <td>
                        {r.is_hosteller
                          ? 'Hosteller'
                          : r.route_name
                          ? `Day Scholar · ${r.route_name}`
                          : 'Day Scholar'}
                      </td>
                      <td className="right">
                        <strong style={{ color: r.back_dues > 0 ? '#b91c1c' : undefined }}>
                          {inr(r.back_dues)}
                        </strong>
                      </td>
                      <td>
                        {r.error ? (
                          <span style={{ color: '#b91c1c', fontSize: 12, fontWeight: 600 }}>
                            {r.error}
                          </span>
                        ) : (
                          <span style={{ color: '#15803d', fontSize: 12, fontWeight: 600 }}>
                            Ready
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 2. Add Single Student Manually */}
      <form className="card" onSubmit={handleAddSingleStudent}>
        <h2>Add Single Student</h2>
        <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
          <label className="f">
            Admission No *
            <input
              required
              placeholder="e.g. 1011"
              value={admNo}
              onChange={(e) => setAdmNo(e.target.value)}
            />
          </label>
          <label className="f">
            Roll No
            <input
              placeholder="e.g. 12"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
            />
          </label>
          <label className="f" style={{ flex: 1 }}>
            Student Name *
            <input
              required
              placeholder="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="f">
            Class *
            <select value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="f">
            Section
            <input
              placeholder="A"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              style={{ width: 70 }}
            />
          </label>
        </div>

        <div className="row" style={{ alignItems: 'flex-end', gap: 8, marginTop: 8 }}>
          <label className="f">
            Parent / Guardian
            <input
              placeholder="Parent name"
              value={guardian}
              onChange={(e) => setGuardian(e.target.value)}
            />
          </label>
          <label className="f">
            Mobile No
            <input
              placeholder="10-digit mobile"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label className="f" style={{ flex: 1 }}>
            Address
            <input
              placeholder="Village / Ward"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <label className="f">
            Area
            <input
              placeholder="Area"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
          </label>
        </div>

        <div className="row" style={{ alignItems: 'flex-end', gap: 10, marginTop: 8 }}>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              paddingBottom: 8,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={isHosteller}
              onChange={(e) => {
                setIsHosteller(e.target.checked);
                if (e.target.checked) setRouteId('');
              }}
            />
            Hosteller
          </label>

          {!isHosteller && (
            <label className="f">
              Vehicle Route
              <select value={routeId} onChange={(e) => setRouteId(e.target.value)}>
                <option value="">No vehicle</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="f">
            Opening Back Dues (₹)
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="0"
              value={singleBackDues}
              onChange={(e) => setSingleBackDues(e.target.value)}
            />
          </label>

          {Number(singleBackDues) > 0 && (
            <label className="f">
              Monthly Billing Start
              <select
                value={singleBillingMode}
                onChange={(e) => setSingleBillingMode(e.target.value as any)}
              >
                <option value="next_month">From next month ({nextMonth.label})</option>
                <option value="full_year">From session start ({activeYear?.name})</option>
              </select>
            </label>
          )}

          <button className="btn" disabled={busy}>
            {busy ? 'Saving…' : 'Add Student'}
          </button>
        </div>
      </form>

      {/* 3. Active Student Directory */}
      <div className="card">
        <div
          className="row"
          style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 }}
        >
          <h2 style={{ margin: 0 }}>All Students ({filteredStudents.length})</h2>
          <div className="row" style={{ gap: 8 }}>
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              placeholder="Search name, adm no, roll no, phone…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <p>Loading students…</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Adm / Roll</th>
                  <th>Name</th>
                  <th>Class</th>
                  <th>Parent &amp; Phone</th>
                  <th>Type / Route</th>
                  <th className="right">Due Till Now</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((s) => {
                  const due = dueByStudent[s.id] || 0;
                  return (
                    <tr key={s.id}>
                      <td>
                        <strong>#{s.admission_no}</strong>
                        {s.roll_no && <div className="muted">Roll: {s.roll_no}</div>}
                      </td>
                      <td>
                        <Link
                          href={`/students/${s.id}`}
                          style={{ color: '#0f172a', fontWeight: 700, textDecoration: 'underline' }}
                        >
                          {s.name}
                        </Link>
                        {s.section && <span className="muted"> ({s.section})</span>}
                      </td>
                      <td>{s.classes?.name}</td>
                      <td>
                        <div>{s.guardian_name || '—'}</div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {s.phone || '—'}
                        </div>
                      </td>
                      <td>
                        {s.is_hosteller
                          ? 'Hosteller'
                          : s.vehicle_routes?.name
                          ? `Day Scholar · ${s.vehicle_routes.name}`
                          : 'Day Scholar'}
                      </td>
                      <td className="right">
                        {due > 0 ? (
                          <strong style={{ color: '#b91c1c' }}>{inr(due)}</strong>
                        ) : (
                          <span style={{ color: '#15803d' }}>₹0.00</span>
                        )}
                      </td>
                      <td>
                        <div className="row" style={{ gap: 6 }}>
                          <Link
                            href={`/collect?student=${s.id}`}
                            style={{
                              padding: '4px 10px',
                              borderRadius: 5,
                              background: '#1e3a5f',
                              color: '#ffffff',
                              fontSize: 12,
                              fontWeight: 600,
                              textDecoration: 'none',
                            }}
                          >
                            Collect Fee
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!filteredStudents.length && (
                  <tr>
                    <td colSpan={7} className="muted">
                      No students found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}