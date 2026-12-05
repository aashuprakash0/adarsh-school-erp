'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { inr } from '@/lib/format';

export default function Dashboard() {
  const [years, setYears] = useState<any[]>([]);
  const [yearId, setYearId] = useState<string>('');
  const [stats, setStats] = useState<any>(null);
  const [classIdMap, setClassIdMap] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');

  useEffect(() => {
    supabase
      .from('classes')
      .select('id, name')
      .then(({ data }) => {
        setClassIdMap(Object.fromEntries((data || []).map((c: any) => [c.name, c.id])));
      });

    supabase
      .from('academic_years')
      .select('*')
      .order('start_date', { ascending: false })
      .then(({ data }) => {
        const list = data || [];
        setYears(list);
        const cur = list.find((y: any) => y.is_current) || list[0];
        if (cur) setYearId(cur.id);
      });
  }, []);

  useEffect(() => {
    if (!yearId) return;
    setErr('');
    supabase.rpc('dashboard_stats', { p_year: yearId }).then(({ data, error }) => {
      if (error) {
        setErr(error.message);
        return;
      }
      setStats(data);
    });
  }, [yearId]);

  return (
    <div>
      <div className="row" style={{ alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <h1 style={{ margin: 0 }}>Dashboard</h1>
        {years.length > 0 && (
          <select value={yearId} onChange={(e) => setYearId(e.target.value)}>
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {err && <p className="err">{err}</p>}
      {!stats && !err && <p>Loading…</p>}

      {stats && (
        <>
          <div className="grid">
            <div className="stat">
              <div className="muted">Total expected (all billed months)</div>
              <div className="v">{inr(stats.expected)}</div>
            </div>
            <div className="stat">
              <div className="muted">Total collected</div>
              <div className="v">{inr(stats.collected)}</div>
            </div>
            <div className="stat">
              <div className="muted">Outstanding (due till today)</div>
              <div className="v">{inr(stats.outstanding)}</div>
            </div>
            <div className="stat">
              <div className="muted">Back dues (before this month)</div>
              <div className="v">{inr(stats.back_dues)}</div>
            </div>
            <div className="stat">
              <div className="muted">Today&apos;s collection</div>
              <div className="v">{inr(stats.today)}</div>
            </div>
            <div className="stat">
              <div className="muted">This month&apos;s collection</div>
              <div className="v">{inr(stats.month)}</div>
            </div>
            <div className="stat">
              <div className="muted">Cash collected</div>
              <div className="v">{inr(stats.cash)}</div>
            </div>
            <div className="stat">
              <div className="muted">UPI collected</div>
              <div className="v">{inr(stats.upi)}</div>
            </div>
          </div>

          <div className="card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <h2 style={{ margin: 0 }}>Class wise</h2>
              <span className="muted" style={{ fontSize: 13 }}>
                Click any class to view students &amp; collect fees
              </span>
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Class</th>
                    <th className="right">Expected</th>
                    <th className="right">Collected</th>
                    <th className="right">Outstanding (due)</th>
                    <th className="right">Students</th>
                  </tr>
                </thead>
                <tbody>
                  {(stats.by_class || []).map((c: any) => {
                    const clsId = classIdMap[c.name];
                    const href = clsId ? `/class/${clsId}?year=${yearId}` : '#';
                    return (
                      <tr key={c.name}>
                        <td>
                          {clsId ? (
                            <Link
                              href={href}
                              style={{
                                color: '#1d4ed8',
                                fontWeight: 600,
                                textDecoration: 'underline',
                              }}
                            >
                              {c.name}
                            </Link>
                          ) : (
                            c.name
                          )}
                        </td>
                        <td className="right">{inr(c.expected)}</td>
                        <td className="right">{inr(c.collected)}</td>
                        <td
                          className="right"
                          style={{
                            fontWeight: Number(c.outstanding) > 0 ? 600 : 400,
                            color: Number(c.outstanding) > 0 ? '#b91c1c' : undefined,
                          }}
                        >
                          {inr(c.outstanding)}
                        </td>
                        <td className="right">
                          {clsId && (
                            <Link
                              href={href}
                              style={{
                                display: 'inline-block',
                                padding: '4px 10px',
                                borderRadius: 6,
                                background: '#eff6ff',
                                border: '1px solid #bfdbfe',
                                color: '#1e3a8a',
                                fontSize: 12,
                                fontWeight: 600,
                                textDecoration: 'none',
                              }}
                            >
                              Open Class →
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}