'use client';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel, todayIST } from '@/lib/format';

function formatWhatsAppPhone(rawPhone?: string | null): string {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length >= 10) return `91${digits.slice(-10)}`;
  return '';
}

function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const waPhone = formatWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return waPhone
    ? `https://wa.me/${waPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export default function ClassStudentsPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const initialYear = searchParams.get('year') || '';

  const [cls, setCls] = useState<any>(null);
  const [years, setYears] = useState<any[]>([]);
  const [yearId, setYearId] = useState<string>(initialYear);
  const [students, setStudents] = useState<any[]>([]);
  const [charges, setCharges] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [onlyDue, setOnlyDue] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    supabase
      .from('classes')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => setCls(data));

    supabase
      .from('academic_years')
      .select('*')
      .order('start_date', { ascending: false })
      .then(({ data }) => {
        const list = data || [];
        setYears(list);
        if (!initialYear) {
          const cur = list.find((y: any) => y.is_current) || list[0];
          if (cur) setYearId(cur.id);
        }
      });
  }, [id, initialYear]);

  useEffect(() => {
    if (!id || !yearId) return;
    (async () => {
      setLoading(true);
      setErr('');

      const { data: stRows, error: stErr } = await supabase
        .from('students')
        .select('*, vehicle_routes(name)')
        .eq('class_id', id)
        .eq('status', 'active')
        .order('section', { ascending: true })
        .order('name', { ascending: true });

      if (stErr) {
        setErr(stErr.message);
        setLoading(false);
        return;
      }

      const list = stRows || [];
      setStudents(list);

      if (list.length > 0) {
        const { data: chRows, error: chErr } = await supabase
          .from('charge_balances')
          .select('*')
          .eq('academic_year_id', yearId)
          .in(
            'student_id',
            list.map((s: any) => s.id)
          );

        if (chErr) {
          setErr(chErr.message);
        } else {
          setCharges(chRows || []);
        }
      } else {
        setCharges([]);
      }

      setLoading(false);
    })();
  }, [id, yearId]);

  const today = todayIST();
  const monthStart = today.slice(0, 8) + '01';
  const currentMonthLabel = monthLabel(monthStart);

  const enrichedStudents = useMemo(() => {
    return students.map((s) => {
      const stCharges = charges.filter((c) => c.student_id === s.id);
      const dueTillCurrent = stCharges.filter((c) => c.period <= monthStart);

      const billedTillMonth = dueTillCurrent.reduce((a, c) => a + Number(c.net_amount), 0);
      const paidTillMonth = dueTillCurrent.reduce((a, c) => a + Number(c.paid), 0);
      const backDues = dueTillCurrent
        .filter((c) => c.period < monthStart)
        .reduce((a, c) => a + Number(c.balance), 0);
      const currentMonthDue = dueTillCurrent
        .filter((c) => c.period === monthStart)
        .reduce((a, c) => a + Number(c.balance), 0);
      const totalDueTillMonth = dueTillCurrent.reduce((a, c) => a + Number(c.balance), 0);

      return {
        ...s,
        billedTillMonth,
        paidTillMonth,
        backDues,
        currentMonthDue,
        totalDueTillMonth,
      };
    });
  }, [students, charges, monthStart]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedStudents.filter((s) => {
      if (onlyDue && s.totalDueTillMonth <= 0) return false;
      if (!q) return true;
      return (
        String(s.name || '').toLowerCase().includes(q) ||
        String(s.admission_no || '').toLowerCase().includes(q) ||
        String(s.roll_no || '').toLowerCase().includes(q) ||
        String(s.guardian_name || '').toLowerCase().includes(q) ||
        String(s.phone || '').toLowerCase().includes(q) ||
        String(s.area || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedStudents, search, onlyDue]);

  const classTotals = useMemo(() => {
    return enrichedStudents.reduce(
      (acc, s) => {
        acc.billed += s.billedTillMonth;
        acc.paid += s.paidTillMonth;
        acc.back += s.backDues;
        acc.due += s.totalDueTillMonth;
        return acc;
      },
      { billed: 0, paid: 0, back: 0, due: 0 }
    );
  }, [enrichedStudents]);

  function getStudentDuesWhatsAppUrl(s: any) {
    const clsLine = `${cls?.name || ''} ${s.section || ''}`.trim();
    const lines = [
      `*ADARSH AVASIYA SCHOOL*`,
      `Laukahi, Madhubani (Bihar) - 847108`,
      ``,
      `Dear ${s.guardian_name || 'Parent'},`,
      `Fee dues reminder for *${s.name}* (Adm #${s.admission_no}${clsLine ? ` · Class: ${clsLine}` : ''}):`,
      s.backDues > 0 ? `• Back Dues (before ${currentMonthLabel}): ${inr(s.backDues)}` : '',
      s.currentMonthDue > 0 ? `• Current Month (${currentMonthLabel}): ${inr(s.currentMonthDue)}` : '',
      `*Total Payable Till ${currentMonthLabel}: ${inr(s.totalDueTillMonth)}*`,
      ``,
      `Kindly clear the pending school fees at the earliest.`,
      `Thank you.`,
    ].filter((line, idx, arr) => line !== '' || (arr[idx - 1] !== '' && idx < arr.length - 1));

    return buildWhatsAppUrl(s.phone, lines.join('\n'));
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div>
          <Link
            href="/"
            style={{ color: '#1d4ed8', textDecoration: 'none', fontSize: 14, fontWeight: 500 }}
          >
            ← Back to Dashboard
          </Link>
          <h1 style={{ margin: '4px 0 0' }}>
            {cls?.name || 'Class'} — Students &amp; Fees (Till {currentMonthLabel})
          </h1>
        </div>

        {years.length > 0 && (
          <label className="f">
            Academic year
            <select value={yearId} onChange={(e) => setYearId(e.target.value)}>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {err && <p className="err">{err}</p>}

      <div className="grid">
        <div className="stat">
          <div className="muted">Total active students</div>
          <div className="v">{enrichedStudents.length}</div>
        </div>
        <div className="stat">
          <div className="muted">Billed till {currentMonthLabel}</div>
          <div className="v">{inr(classTotals.billed)}</div>
        </div>
        <div className="stat">
          <div className="muted">Paid till {currentMonthLabel}</div>
          <div className="v" style={{ color: '#15803d' }}>
            {inr(classTotals.paid)}
          </div>
        </div>
        <div className="stat">
          <div className="muted">Balance due till {currentMonthLabel}</div>
          <div className="v" style={{ color: classTotals.due > 0 ? '#b91c1c' : '#15803d' }}>
            {inr(classTotals.due)}
          </div>
        </div>
      </div>

      <div className="card">
        <div
          className="row"
          style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}
        >
          <input
            type="text"
            placeholder="Search student name, roll no, adm no, parent, mobile, or area…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1, minWidth: 240 }}
          />
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={onlyDue}
              onChange={(e) => setOnlyDue(e.target.checked)}
            />
            Show only students with pending dues
          </label>
        </div>

        {loading ? (
          <p>Loading students…</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Adm No</th>
                  <th>Student Name</th>
                  <th>Parent &amp; Mobile</th>
                  <th>Address</th>
                  <th>Type / Route</th>
                  <th className="right">Billed (Till {currentMonthLabel})</th>
                  <th className="right">Paid</th>
                  <th className="right">Back Dues</th>
                  <th className="right">Due Till {currentMonthLabel}</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((s) => {
                  const fullAddress = [s.address, s.area].filter(Boolean).join(', ');
                  const collectHref = `/collect?student=${s.id}&year=${yearId}`;
                  return (
                    <tr key={s.id}>
                      <td>
                        <strong>#{s.admission_no}</strong>
                      </td>
                      <td>
                        <Link
                          href={collectHref}
                          style={{
                            color: '#0f172a',
                            fontWeight: 700,
                            textDecoration: 'underline',
                          }}
                        >
                          {s.name}
                        </Link>
                        {s.section && (
                          <div className="muted" style={{ fontSize: 12 }}>
                            Section {s.section}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{s.guardian_name || '—'}</div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {s.phone || '—'}
                        </div>
                      </td>
                      <td style={{ maxWidth: 200 }}>{fullAddress || '—'}</td>
                      <td>
                        {s.is_hosteller ? (
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#fef3c7',
                              color: '#92400e',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            Hosteller
                          </span>
                        ) : (
                          <span style={{ fontSize: 13 }}>
                            Day Scholar
                            {s.vehicle_routes?.name ? ` · ${s.vehicle_routes.name}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="right">{inr(s.billedTillMonth)}</td>
                      <td className="right" style={{ color: '#15803d', fontWeight: 600 }}>
                        {inr(s.paidTillMonth)}
                      </td>
                      <td
                        className="right"
                        style={{ color: s.backDues > 0 ? '#b91c1c' : undefined }}
                      >
                        {inr(s.backDues)}
                      </td>
                      <td className="right">
                        {s.totalDueTillMonth > 0 ? (
                          <strong style={{ color: '#b91c1c' }}>{inr(s.totalDueTillMonth)}</strong>
                        ) : (
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#dcfce7',
                              color: '#15803d',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            Paid (₹0)
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
                          <Link
                            href={collectHref}
                            style={{
                              display: 'inline-block',
                              padding: '5px 10px',
                              borderRadius: 6,
                              background: '#1e3a5f',
                              color: '#ffffff',
                              fontSize: 12,
                              fontWeight: 600,
                              textDecoration: 'none',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            Collect Fee
                          </Link>
                          {s.totalDueTillMonth > 0 && (
                            <a
                              href={getStudentDuesWhatsAppUrl(s)}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                display: 'inline-block',
                                padding: '5px 10px',
                                borderRadius: 6,
                                background: '#16a34a',
                                color: '#ffffff',
                                fontSize: 12,
                                fontWeight: 600,
                                textDecoration: 'none',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              Send Dues
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!filteredStudents.length && (
                  <tr>
                    <td colSpan={10} className="muted">
                      No students found in this class.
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