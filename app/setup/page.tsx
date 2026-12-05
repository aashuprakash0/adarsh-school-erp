'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel, todayIST } from '@/lib/format';

const MONTH_OPTIONS = [
  { value: 4, label: 'April (Month 4)' },
  { value: 5, label: 'May (Month 5)' },
  { value: 6, label: 'June (Month 6)' },
  { value: 7, label: 'July (Month 7)' },
  { value: 8, label: 'August (Month 8)' },
  { value: 9, label: 'September (Month 9)' },
  { value: 10, label: 'October (Month 10)' },
  { value: 11, label: 'November (Month 11)' },
  { value: 12, label: 'December (Month 12)' },
  { value: 1, label: 'January (Month 1)' },
  { value: 2, label: 'February (Month 2)' },
  { value: 3, label: 'March (Month 3)' },
];

function getAcademicMonths(startDate: string, endDate: string): string[] {
  const [sy, sm] = startDate.split('-').map(Number);
  const [ey, em] = endDate.split('-').map(Number);
  const months: string[] = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    months.push(`${y}-${String(m).padStart(2, '0')}-01`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

export default function SetupPage() {
  // Sessions / Academic Years
  const [years, setYears] = useState<any[]>([]);
  const [yearId, setYearId] = useState<string>('');
  const [newYearName, setNewYearName] = useState('');
  const [newYearStart, setNewYearStart] = useState('');
  const [newYearEnd, setNewYearEnd] = useState('');
  const [makeNewYearActive, setMakeNewYearActive] = useState(true);

  // Master Reference Data
  const [classes, setClasses] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [feeHeads, setFeeHeads] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [structures, setStructures] = useState<any[]>([]);

  // Fee Structure Form State
  const [fsHeadId, setFsHeadId] = useState('');
  const [fsClassId, setFsClassId] = useState('');
  const [fsRouteId, setFsRouteId] = useState('');
  const [fsAppliesTo, setFsAppliesTo] = useState<'all' | 'day_scholar' | 'hosteller'>('all');
  const [fsFrequency, setFsFrequency] = useState<'monthly' | 'annual' | 'one_time'>('monthly');
  const [fsBillingMonth, setFsBillingMonth] = useState<number>(4);
  const [fsAmount, setFsAmount] = useState('');

  // Quick-add Master Data Inputs
  const [newHeadName, setNewHeadName] = useState('');
  const [newHeadCat, setNewHeadCat] = useState<'school' | 'hostel' | 'vehicle' | 'special'>('special');
  const [newRouteName, setNewRouteName] = useState('');
  const [newAccountName, setNewAccountName] = useState('');

  // Included Billing State
  const [charges, setCharges] = useState<any[]>([]);
  const [showUpcoming, setShowUpcoming] = useState(false);

  // Status & Busy Flags
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function loadMasterData() {
    const [{ data: yrRows }, { data: clsRows }, { data: rtRows }, { data: fhRows }, { data: accRows }] =
      await Promise.all([
        supabase.from('academic_years').select('*').order('start_date', { ascending: false }),
        supabase.from('classes').select('*').order('sort_order', { ascending: true }),
        supabase.from('vehicle_routes').select('*').order('name', { ascending: true }),
        supabase.from('fee_heads').select('*').order('name', { ascending: true }),
        supabase.from('collection_accounts').select('*').order('name', { ascending: true }),
      ]);

    const yrList = yrRows || [];
    setYears(yrList);
    setYearId((prev) => {
      if (prev && yrList.some((y: any) => y.id === prev)) return prev;
      const cur = yrList.find((y: any) => y.is_current) || yrList[0];
      return cur ? cur.id : '';
    });

    setClasses(clsRows || []);
    setRoutes(rtRows || []);
    const headsList = fhRows || [];
    setFeeHeads(headsList);
    if (headsList[0]) {
      setFsHeadId((prev) => prev || headsList[0].id);
    }
    setAccounts(accRows || []);
  }

  async function loadSessionDetails(targetYearId: string, autoSync = true) {
    if (!targetYearId) return;
    setErr('');

    if (autoSync) {
      await supabase.rpc('ensure_year_bills_generated', { p_year: targetYearId });
    }

    const [{ data: fsRows, error: fsErr }, { data: chRows, error: chErr }] = await Promise.all([
      supabase
        .from('fee_structures')
        .select('*, fee_heads(name, category), classes(name, sort_order), vehicle_routes(name)')
        .eq('academic_year_id', targetYearId)
        .order('amount', { ascending: true }),
      supabase
        .from('charge_balances')
        .select('student_id, period, net_amount, paid, balance')
        .eq('academic_year_id', targetYearId),
    ]);

    if (fsErr) setErr(fsErr.message);
    if (chErr) setErr(chErr.message);

    const sortedStructures = (fsRows || []).sort((a: any, b: any) => {
      const headDiff = String(a.fee_heads?.name || '').localeCompare(
        String(b.fee_heads?.name || '')
      );
      if (headDiff !== 0) return headDiff;
      const clsDiff = (a.classes?.sort_order ?? 999) - (b.classes?.sort_order ?? 999);
      if (clsDiff !== 0) return clsDiff;
      const rtDiff = String(a.vehicle_routes?.name || '').localeCompare(
        String(b.vehicle_routes?.name || '')
      );
      if (rtDiff !== 0) return rtDiff;
      return Number(a.amount) - Number(b.amount);
    });

    setStructures(sortedStructures);
    setCharges(chRows || []);
  }

  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    if (yearId) {
      loadSessionDetails(yearId, true);
    }
  }, [yearId]);

  const activeYear = useMemo(
    () => years.find((y) => y.id === yearId) || null,
    [years, yearId]
  );

  const previousYear = useMemo(() => {
    if (!activeYear) return null;
    const older = years
      .filter((y) => y.end_date < activeYear.start_date)
      .sort((a, b) => b.end_date.localeCompare(a.end_date));
    return older[0] || null;
  }, [years, activeYear]);

  const isSessionLocked = Boolean(activeYear?.is_locked);

  // Session Actions: Create, Set Active, Lock / Unlock
  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!newYearName.trim() || !newYearStart || !newYearEnd) {
      setErr('Enter session name, start date, and end date.');
      return;
    }
    setBusy(true);
    const { data: created, error } = await supabase
      .from('academic_years')
      .insert({
        name: newYearName.trim(),
        start_date: newYearStart,
        end_date: newYearEnd,
        is_current: false,
      })
      .select('*')
      .single();

    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }

    if (makeNewYearActive && created?.id) {
      await supabase.rpc('set_active_session', { p_year: created.id });
    }

    setNewYearName('');
    setNewYearStart('');
    setNewYearEnd('');
    await loadMasterData();
    if (created?.id) {
      setYearId(created.id);
      await loadSessionDetails(created.id, true);
    }
    setBusy(false);
    setMsg(`Session ${created.name} created and back dues synced.`);
  }

  async function handleSetActiveSession(targetId: string, name: string) {
    setBusy(true);
    setErr('');
    setMsg('');
    const { error } = await supabase.rpc('set_active_session', { p_year: targetId });
    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }
    await loadMasterData();
    setYearId(targetId);
    setBusy(false);
    setMsg(`${name} is now set as the single active session.`);
  }

  async function handleToggleSessionLock(targetYear: any) {
    const nextLocked = !targetYear.is_locked;
    setBusy(true);
    setErr('');
    setMsg('');
    const { error } = await supabase.rpc('toggle_session_lock', {
      p_year: targetYear.id,
      p_locked: nextLocked,
    });
    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }
    await loadMasterData();
    setBusy(false);
    setMsg(
      nextLocked
        ? `Session ${targetYear.name} is now LOCKED. Fee rates cannot be changed until unlocked.`
        : `Session ${targetYear.name} is now UNLOCKED for fee setup edits.`
    );
  }

  // Fee Structure Actions
  const selectedHeadObj = feeHeads.find((h) => h.id === fsHeadId);
  const isVehicleHead = selectedHeadObj?.category === 'vehicle';
  const isSpecialHead = selectedHeadObj?.category === 'special';

  async function handleAddFeeStructure(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!yearId) return;
    if (isSessionLocked) {
      setErr('This session is locked. Unlock the session first to add or modify fee rates.');
      return;
    }
    const amt = Number(fsAmount);
    if (!fsHeadId || !(amt >= 0)) {
      setErr('Select a fee head and enter a valid amount.');
      return;
    }
    if (isVehicleHead && !fsRouteId) {
      setErr('Select a vehicle route for Vehicle Fee.');
      return;
    }

    const effectiveFreq = isSpecialHead && fsFrequency === 'monthly' ? 'annual' : fsFrequency;

    setBusy(true);
    const { error } = await supabase.from('fee_structures').insert({
      academic_year_id: yearId,
      fee_head_id: fsHeadId,
      class_id: isVehicleHead ? null : fsClassId || null,
      route_id: isVehicleHead ? fsRouteId : null,
      applies_to: isVehicleHead ? 'day_scholar' : fsAppliesTo,
      amount: amt,
      frequency: effectiveFreq,
      billing_month: effectiveFreq === 'monthly' ? null : Number(fsBillingMonth),
      is_active: true,
    });

    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }

    setFsAmount('');
    await loadSessionDetails(yearId, true);
    setBusy(false);
    setMsg('Fee rate added and full-year monthly bills updated automatically.');
  }

  async function handleDeleteFeeStructure(id: string) {
    if (isSessionLocked) {
      setErr('This session is locked. Unlock the session first to remove fee rules.');
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    const { error } = await supabase.from('fee_structures').delete().eq('id', id);
    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }
    await loadSessionDetails(yearId, false);
    setBusy(false);
    setMsg('Fee structure rule removed.');
  }

  // Billing Sync & Back-Dues Carry Forward
  async function handleResyncBills() {
    if (!yearId) return;
    setBusy(true);
    setErr('');
    setMsg('');
    const { data: createdCount, error } = await supabase.rpc('ensure_year_bills_generated', {
      p_year: yearId,
    });
    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }
    await loadSessionDetails(yearId, false);
    setBusy(false);
    setMsg(
      Number(createdCount) > 0
        ? `Generated ${createdCount} new bill line(s) for ${activeYear?.name}.`
        : `All monthly bills for ${activeYear?.name} are already up to date.`
    );
  }

  async function handleCarryForwardBackDues() {
    if (!previousYear || !activeYear) return;
    setBusy(true);
    setErr('');
    setMsg('');
    const { data: updatedCount, error } = await supabase.rpc('carry_forward_backdues', {
      p_from_year: previousYear.id,
      p_to_year: activeYear.id,
    });
    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }
    await loadSessionDetails(activeYear.id, false);
    setBusy(false);
    setMsg(
      `Carried forward & updated back dues from ${previousYear.name} into ${activeYear.name} (${updatedCount || 0} student(s) updated).`
    );
  }

  // Master Data Add Helpers
  async function handleAddFeeHead(e: React.FormEvent) {
    e.preventDefault();
    if (!newHeadName.trim()) return;
    setErr('');
    const { error } = await supabase
      .from('fee_heads')
      .insert({ name: newHeadName.trim(), category: newHeadCat });
    if (error) {
      setErr(error.message);
      return;
    }
    setNewHeadName('');
    await loadMasterData();
    setMsg('Fee head added.');
  }

  async function handleAddRoute(e: React.FormEvent) {
    e.preventDefault();
    if (!newRouteName.trim()) return;
    setErr('');
    const { error } = await supabase
      .from('vehicle_routes')
      .insert({ name: newRouteName.trim() });
    if (error) {
      setErr(error.message);
      return;
    }
    setNewRouteName('');
    await loadMasterData();
    setMsg('Vehicle route added.');
  }

  async function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!newAccountName.trim()) return;
    setErr('');
    const { error } = await supabase
      .from('collection_accounts')
      .insert({ name: newAccountName.trim() });
    if (error) {
      setErr(error.message);
      return;
    }
    setNewAccountName('');
    await loadMasterData();
    setMsg('Collection account added.');
  }

  // Monthly Billing Table Calculations
  const today = todayIST();
  const currentMonthStart = today.slice(0, 8) + '01';
  const currentMonthText = monthLabel(currentMonthStart);

  const monthRows = useMemo(() => {
    if (!activeYear) return [];
    const allMonths = getAcademicMonths(activeYear.start_date, activeYear.end_date);
    const visibleMonths = showUpcoming
      ? allMonths
      : allMonths.filter((m) => m <= currentMonthStart);

    return visibleMonths.map((m) => {
      const mCharges = charges.filter((c) => c.period === m);
      const studentSet = new Set(mCharges.map((c) => c.student_id));
      const expected = mCharges.reduce((a, c) => a + Number(c.net_amount), 0);
      const paid = mCharges.reduce((a, c) => a + Number(c.paid), 0);
      const balance = mCharges.reduce((a, c) => a + Number(c.balance), 0);

      return {
        period: m,
        studentCount: studentSet.size,
        expected,
        paid,
        balance,
        isCurrent: m === currentMonthStart,
        isUpcoming: m > currentMonthStart,
      };
    });
  }, [activeYear, charges, showUpcoming, currentMonthStart]);

  const billingTotals = useMemo(() => {
    return monthRows.reduce(
      (acc, r) => {
        acc.expected += r.expected;
        acc.paid += r.paid;
        acc.balance += r.balance;
        return acc;
      },
      { expected: 0, paid: 0, balance: 0 }
    );
  }, [monthRows]);

  return (
    <div>
      {/* Header + Selected Session Switcher & Lock Controls */}
      <div
        className="row"
        style={{
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div className="row" style={{ alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0 }}>Setup &amp; Billing</h1>
          {years.length > 0 && (
            <select value={yearId} onChange={(e) => setYearId(e.target.value)}>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.is_current ? '★ Active' : '(Back / Archive)'}
                </option>
              ))}
            </select>
          )}
          {activeYear && (
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                background: isSessionLocked ? '#fef3c7' : '#dcfce7',
                color: isSessionLocked ? '#92400e' : '#15803d',
                border: `1px solid ${isSessionLocked ? '#fde68a' : '#bbf7d0'}`,
              }}
            >
              {isSessionLocked ? '🔒 Session Locked' : '🔓 Session Unlocked'}
            </span>
          )}
        </div>

        {activeYear && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {!activeYear.is_current && (
              <button
                type="button"
                className="btn secondary"
                disabled={busy}
                onClick={() => handleSetActiveSession(activeYear.id, activeYear.name)}
              >
                Set {activeYear.name} Active
              </button>
            )}
            <button
              type="button"
              className={isSessionLocked ? 'btn secondary' : 'btn'}
              disabled={busy}
              onClick={() => handleToggleSessionLock(activeYear)}
            >
              {isSessionLocked ? '🔓 Unlock Session Setup' : '🔒 Fix / Lock Session Setup'}
            </button>
          </div>
        )}
      </div>

      {msg && (
        <p
          style={{
            padding: '8px 12px',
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

      {/* 1. Academic Sessions & Lock Manager */}
      <div className="card">
        <h2>Academic Sessions (Lock / Unlock &amp; Active Control)</h2>
        <p className="muted" style={{ fontSize: 13 }}>
          Only one session is active at a time. Lock a session once its fee rates are finalized so setup cannot be changed accidentally; past sessions remain permanently recorded and unpaid back dues carry forward automatically into the next session.
        </p>

        <div className="scroll" style={{ marginBottom: 14 }}>
          <table>
            <thead>
              <tr>
                <th>Session</th>
                <th>Period</th>
                <th>Active Status</th>
                <th>Setup Lock Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {years.map((y) => (
                <tr
                  key={y.id}
                  style={{ background: y.id === yearId ? '#eff6ff' : undefined }}
                >
                  <td>
                    <strong>{y.name}</strong>
                  </td>
                  <td>
                    {y.start_date} to {y.end_date}
                  </td>
                  <td>
                    {y.is_current ? (
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: '#dbeafe',
                          color: '#1e3a8a',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        Active Session ★
                      </span>
                    ) : (
                      <span className="muted" style={{ fontSize: 13 }}>
                        Recorded / Back Session
                      </span>
                    )}
                  </td>
                  <td>
                    {y.is_locked ? (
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
                        🔒 Locked
                      </span>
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
                        🔓 Unlocked
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {y.id !== yearId && (
                        <button
                          type="button"
                          onClick={() => setYearId(y.id)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 5,
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          Manage
                        </button>
                      )}
                      {!y.is_current && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSetActiveSession(y.id, y.name)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 5,
                            border: '1px solid #1e3a8a',
                            background: '#eff6ff',
                            color: '#1e3a8a',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Set Active
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleSessionLock(y)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 5,
                          border: `1px solid ${y.is_locked ? '#15803d' : '#b45309'}`,
                          background: y.is_locked ? '#f0fdf4' : '#fffbeb',
                          color: y.is_locked ? '#15803d' : '#b45309',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {y.is_locked ? 'Unlock' : 'Lock'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Add Next Session Form */}
        <form onSubmit={handleCreateSession} className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
          <label className="f">
            New session name
            <input
              placeholder="e.g. 2027-28"
              value={newYearName}
              onChange={(e) => setNewYearName(e.target.value)}
            />
          </label>
          <label className="f">
            Start date
            <input
              type="date"
              value={newYearStart}
              onChange={(e) => setNewYearStart(e.target.value)}
            />
          </label>
          <label className="f">
            End date
            <input
              type="date"
              value={newYearEnd}
              onChange={(e) => setNewYearEnd(e.target.value)}
            />
          </label>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              paddingBottom: 8,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={makeNewYearActive}
              onChange={(e) => setMakeNewYearActive(e.target.checked)}
            />
            Make active &amp; carry forward back dues
          </label>
          <button className="btn secondary" disabled={busy}>
            Add Session
          </button>
        </form>
      </div>

      {/* 2. Fee Structure for Selected Session */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 8,
          }}
        >
          <h2 style={{ margin: 0 }}>Fee Structure — {activeYear?.name || ''}</h2>
          {isSessionLocked && (
            <span style={{ fontSize: 13, color: '#92400e', fontWeight: 600 }}>
              🔒 Locked — Unlock session above to add or delete rates
            </span>
          )}
        </div>

        {!isSessionLocked && (
          <form
            onSubmit={handleAddFeeStructure}
            className="row"
            style={{ alignItems: 'flex-end', gap: 8, marginBottom: 14 }}
          >
            <label className="f">
              Fee head
              <select
                value={fsHeadId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setFsHeadId(nextId);
                  const h = feeHeads.find((x) => x.id === nextId);
                  if (h?.category === 'special') setFsFrequency('annual');
                  else setFsFrequency('monthly');
                }}
              >
                {feeHeads.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>

            {isVehicleHead ? (
              <label className="f">
                Vehicle route
                <select value={fsRouteId} onChange={(e) => setFsRouteId(e.target.value)}>
                  <option value="">Select route…</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label className="f">
                  Class
                  <select value={fsClassId} onChange={(e) => setFsClassId(e.target.value)}>
                    <option value="">All classes</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="f">
                  Applies to
                  <select
                    value={fsAppliesTo}
                    onChange={(e) => setFsAppliesTo(e.target.value as any)}
                  >
                    <option value="all">All students</option>
                    <option value="day_scholar">Day scholars only</option>
                    <option value="hosteller">Hostellers only</option>
                  </select>
                </label>
              </>
            )}

            <label className="f">
              Frequency
              <select
                value={fsFrequency}
                onChange={(e) => setFsFrequency(e.target.value as any)}
              >
                {!isSpecialHead && <option value="monthly">Monthly</option>}
                <option value="annual">Annual (specific month)</option>
                <option value="one_time">One-time (specific month)</option>
              </select>
            </label>

            {fsFrequency !== 'monthly' && (
              <label className="f">
                Billing month
                <select
                  value={fsBillingMonth}
                  onChange={(e) => setFsBillingMonth(Number(e.target.value))}
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="f">
              Amount (₹)
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="e.g. 800"
                value={fsAmount}
                onChange={(e) => setFsAmount(e.target.value)}
              />
            </label>

            <button className="btn" disabled={busy}>
              Add Fee Rate
            </button>
          </form>
        )}

        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Fee Head</th>
                <th>Class / Route</th>
                <th>Applies To</th>
                <th>Frequency</th>
                <th className="right">Amount</th>
                {!isSessionLocked && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {structures.map((s) => {
                const mObj = MONTH_OPTIONS.find((m) => m.value === s.billing_month);
                return (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.fee_heads?.name}</strong>
                    </td>
                    <td>
                      {s.vehicle_routes?.name
                        ? s.vehicle_routes.name
                        : s.classes?.name || 'All classes'}
                    </td>
                    <td>
                      {s.applies_to === 'hosteller'
                        ? 'Hostellers'
                        : s.applies_to === 'day_scholar'
                        ? 'Day scholars'
                        : 'All students'}
                    </td>
                    <td>
                      {s.frequency === 'monthly'
                        ? 'Monthly (All 12 months)'
                        : `${s.frequency === 'annual' ? 'Annual' : 'One-time'} · ${
                            mObj?.label || `Month ${s.billing_month}`
                          }`}
                    </td>
                    <td className="right">
                      <strong>{inr(s.amount)}</strong>
                    </td>
                    {!isSessionLocked && (
                      <td>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteFeeStructure(s.id)}
                          style={{
                            padding: '3px 8px',
                            borderRadius: 5,
                            border: '1px solid #fecaca',
                            background: '#fef2f2',
                            color: '#b91c1c',
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {!structures.length && (
                <tr>
                  <td colSpan={isSessionLocked ? 5 : 6} className="muted">
                    No fee structure configured yet for {activeYear?.name}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Included Billing Section (Automatic Full-Year Monthly Billing) */}
      <div className="card">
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
          <div>
            <h2 style={{ margin: 0 }}>
              Bill Generation — {activeYear?.name || ''}{' '}
              <span style={{ fontSize: 13, fontWeight: 500, color: '#15803d' }}>
                (Auto-generated for whole year · Shown up to {currentMonthText})
              </span>
            </h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
              Monthly bills generate automatically for all active students across the full session and appear up to the current month in Collect Fees.
            </p>
          </div>

          <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={showUpcoming}
                onChange={(e) => setShowUpcoming(e.target.checked)}
              />
              Show upcoming future months
            </label>

            {previousYear && activeYear && (
              <button
                type="button"
                className="btn secondary"
                disabled={busy}
                onClick={handleCarryForwardBackDues}
              >
                Sync Back Dues from {previousYear.name}
              </button>
            )}

            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={handleResyncBills}
            >
              {busy ? 'Syncing…' : 'Re-sync Full Year Bills'}
            </button>
          </div>
        </div>

        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>Status</th>
                <th className="right">Billed Students</th>
                <th className="right">Total Billed</th>
                <th className="right">Collected</th>
                <th className="right">Balance Due</th>
              </tr>
            </thead>
            <tbody>
              {monthRows.map((r) => (
                <tr
                  key={r.period}
                  style={{ background: r.isCurrent ? '#eff6ff' : undefined }}
                >
                  <td style={{ fontWeight: r.isCurrent ? 700 : 500 }}>
                    {monthLabel(r.period)}
                  </td>
                  <td>
                    {r.isCurrent ? (
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: '#dbeafe',
                          color: '#1e3a8a',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        Current Month
                      </span>
                    ) : r.isUpcoming ? (
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: '#f1f5f9',
                          color: '#475569',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        Upcoming (Pre-billed)
                      </span>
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
                        Active / Due
                      </span>
                    )}
                  </td>
                  <td className="right">{r.studentCount}</td>
                  <td className="right">{inr(r.expected)}</td>
                  <td className="right" style={{ color: '#15803d' }}>
                    {inr(r.paid)}
                  </td>
                  <td
                    className="right"
                    style={{
                      fontWeight: r.balance > 0 ? 600 : 400,
                      color: r.balance > 0 ? '#b91c1c' : undefined,
                    }}
                  >
                    {inr(r.balance)}
                  </td>
                </tr>
              ))}
              {monthRows.length > 0 && (
                <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                  <td colSpan={3}>
                    Total ({showUpcoming ? 'Full Year' : `Up to ${currentMonthText}`})
                  </td>
                  <td className="right">{inr(billingTotals.expected)}</td>
                  <td className="right" style={{ color: '#15803d' }}>
                    {inr(billingTotals.paid)}
                  </td>
                  <td
                    className="right"
                    style={{ color: billingTotals.balance > 0 ? '#b91c1c' : undefined }}
                  >
                    {inr(billingTotals.balance)}
                  </td>
                </tr>
              )}
              {!monthRows.length && (
                <tr>
                  <td colSpan={6} className="muted">
                    No billing months in range for this session yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Master Lists: Fee Heads, Vehicle Routes & Collection Accounts */}
      <div className="grid">
        <div className="card">
          <h3>Fee Heads</h3>
          <form onSubmit={handleAddFeeHead} className="row" style={{ gap: 6, marginBottom: 10 }}>
            <input
              placeholder="e.g. 1st Mid Term"
              value={newHeadName}
              onChange={(e) => setNewHeadName(e.target.value)}
              style={{ flex: 1 }}
            />
            <select
              value={newHeadCat}
              onChange={(e) => setNewHeadCat(e.target.value as any)}
            >
              <option value="special">Special / one-off</option>
              <option value="school">School</option>
              <option value="hostel">Hostel</option>
              <option value="vehicle">Vehicle</option>
            </select>
            <button className="btn secondary" type="submit">
              Add
            </button>
          </form>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {feeHeads.map((h) => (
              <span
                key={h.id}
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: '#f1f5f9',
                  fontSize: 13,
                }}
              >
                {h.name} <span className="muted">({h.category})</span>
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>Vehicle Routes</h3>
          <form onSubmit={handleAddRoute} className="row" style={{ gap: 6, marginBottom: 10 }}>
            <input
              placeholder="e.g. Route 6"
              value={newRouteName}
              onChange={(e) => setNewRouteName(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="btn secondary" type="submit">
              Add
            </button>
          </form>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {routes.map((r) => (
              <span
                key={r.id}
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: '#f1f5f9',
                  fontSize: 13,
                }}
              >
                {r.name}
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>Collection Accounts</h3>
          <form onSubmit={handleAddAccount} className="row" style={{ gap: 6, marginBottom: 10 }}>
            <input
              placeholder="e.g. Cashier"
              value={newAccountName}
              onChange={(e) => setNewAccountName(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="btn secondary" type="submit">
              Add
            </button>
          </form>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {accounts.map((a) => (
              <span
                key={a.id}
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: '#f1f5f9',
                  fontSize: 13,
                }}
              >
                {a.name}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}