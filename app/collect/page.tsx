'use client';
import {
  buildFamilyDuesWhatsAppUrl,
  buildSingleDuesWhatsAppUrl,
  type WhatsAppLang,
} from '@/lib/whatsapp';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel, todayIST } from '@/lib/format';

type ExtraFeeItem = {
  key: string;
  student_id: string;
  student_name: string;
  fee_head_id: string;
  name: string;
  amount: number;
};

type SiblingInfo = {
  id: string;
  admission_no: string;
  name: string;
  class_id: string;
  class_name: string;
  section: string | null;
  guardian_name: string | null;
  phone: string | null;
  address: string | null;
  area: string | null;
  is_hosteller: boolean;
  vehicle_route_id: string | null;
  route_name: string | null;
  status: string;
};

function formatDateIST(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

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

export default function Collect() {
  const router = useRouter();
  const preloadedRef = useRef(false);

  // Classwise directory & search state
  const [classes, setClasses] = useState<any[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [dueByStudent, setDueByStudent] = useState<Record<string, number>>({});
  const [backDueByStudent, setBackDueByStudent] = useState<Record<string, number>>({});
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showDirectory, setShowDirectory] = useState<boolean>(true);
  const [loadingDirectory, setLoadingDirectory] = useState<boolean>(true);

  // Selected student & sibling billing state
  const [student, setStudent] = useState<any>(null);
  const [siblings, setSiblings] = useState<SiblingInfo[]>([]);
  const [selectedSiblingIds, setSelectedSiblingIds] = useState<string[]>([]);
  const [familyCharges, setFamilyCharges] = useState<any[]>([]);
  const [allocMap, setAllocMap] = useState<Record<string, any[]>>({});
  const [feeHeads, setFeeHeads] = useState<any[]>([]);
  const [heads, setHeads] = useState<Record<string, string>>({});
  const [accounts, setAccounts] = useState<any[]>([]);
  const [years, setYears] = useState<any[]>([]);
  const [yearId, setYearId] = useState<string>('');
  const [filter, setFilter] = useState<'all' | 'back' | 'due' | 'paid' | 'upcoming'>('all');

  // Month selection, extra fees & on-the-spot concession state
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [includeBackDues, setIncludeBackDues] = useState<boolean>(false);
  const [extraFees, setExtraFees] = useState<ExtraFeeItem[]>([]);
  const [extraTargetStudentId, setExtraTargetStudentId] = useState<string>('');
  const [extraHeadId, setExtraHeadId] = useState<string>('');
  const [customHeadName, setCustomHeadName] = useState<string>('');
  const [extraAmount, setExtraAmount] = useState<string>('');

  // Immediate concession in the same section
  const [concessionAmount, setConcessionAmount] = useState<string>('');
  const [concessionReason, setConcessionReason] = useState<string>('');

  // Actual money given by parent
  const [amount, setAmount] = useState('');
  const [amountEdited, setAmountEdited] = useState<boolean>(false);
  const [mode, setMode] = useState('cash');
  const [account, setAccount] = useState('');
  const [ref, setRef] = useState('');
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadFeeHeads() {
    const { data } = await supabase
      .from('fee_heads')
      .select('id,name,category,is_active')
      .eq('is_active', true)
      .order('name');
    const list = data || [];
    setFeeHeads(list);
    setHeads(Object.fromEntries(list.map((x: any) => [x.id, x.name])));
    const specialList = list.filter((x: any) => x.category === 'special');
    if (specialList[0]) {
      setExtraHeadId((prev) => prev || specialList[0].id);
    }
  }

  useEffect(() => {
    loadFeeHeads();
    supabase
      .from('classes')
      .select('id, name, sort_order')
      .order('sort_order', { ascending: true })
      .then(({ data }) => setClasses(data || []));

    supabase
      .from('students')
      .select('*, classes(name, sort_order), vehicle_routes(name)')
      .eq('status', 'active')
      .order('name', { ascending: true })
      .then(({ data }) => {
        const list = (data || []).sort((a: any, b: any) => {
          const orderDiff = (a.classes?.sort_order ?? 999) - (b.classes?.sort_order ?? 999);
          if (orderDiff !== 0) return orderDiff;
          const secDiff = String(a.section || '').localeCompare(String(b.section || ''));
          if (secDiff !== 0) return secDiff;
          if (a.roll_no && b.roll_no) {
            return String(a.roll_no).localeCompare(String(b.roll_no), undefined, { numeric: true });
          }
          return String(a.name || '').localeCompare(String(b.name || ''));
        });
        setAllStudents(list);
        setLoadingDirectory(false);
      });

    supabase
      .from('collection_accounts')
      .select('*')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => {
        setAccounts(data || []);
        if (data?.[0]) setAccount(data[0].id);
      });

    supabase
      .from('academic_years')
      .select('*')
      .order('start_date', { ascending: false })
      .then(({ data }) => {
        const list = data || [];
        setYears(list);
        const current = list.find((y: any) => y.is_current) || list[0];
        if (current) setYearId(current.id);
      });
  }, []);

  // Load unpaid dues till current month per student for the selected academic year
  useEffect(() => {
    if (!yearId) return;
    const today = todayIST();
    const curMonth = today.slice(0, 8) + '01';
    supabase
      .from('charge_balances')
      .select('student_id, period, balance')
      .eq('academic_year_id', yearId)
      .lte('period', curMonth)
      .gt('balance', 0)
      .then(({ data }) => {
        const totals: Record<string, number> = {};
        const backs: Record<string, number> = {};
        for (const row of data || []) {
          const bal = Number(row.balance);
          totals[row.student_id] = (totals[row.student_id] || 0) + bal;
          if (row.period < curMonth) {
            backs[row.student_id] = (backs[row.student_id] || 0) + bal;
          }
        }
        setDueByStudent(totals);
        setBackDueByStudent(backs);
      });
  }, [yearId]);

  // Auto-load student when navigated from Dashboard -> Class -> Collect Fee (?student=...&year=...)
  useEffect(() => {
    if (preloadedRef.current || years.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const preStudentId = params.get('student');
    const preYearId = params.get('year');
    if (!preStudentId) return;

    preloadedRef.current = true;
    const fallbackYr = (years.find((y: any) => y.is_current) || years[0])?.id || '';
    const targetYr = preYearId || yearId || fallbackYr;
    if (targetYr && targetYr !== yearId) {
      setYearId(targetYr);
    }

    supabase
      .from('students')
      .select('*, classes(name), vehicle_routes(name)')
      .eq('id', preStudentId)
      .single()
      .then(({ data }) => {
        if (data) {
          if (data.class_id) setSelectedClassId(data.class_id);
          setShowDirectory(false);
          loadStudentAndSiblings(data, targetYr);
        }
      });
  }, [years]);

  // Classwise + multi-field (Name, Roll No, Mobile No, Admission No) filtered student list
  const directoryStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');

    return allStudents.filter((s) => {
      if (selectedClassId !== 'all' && s.class_id !== selectedClassId) {
        return false;
      }
      if (!q) return true;

      const nameMatch = String(s.name || '').toLowerCase().includes(q);
      const rollMatch = String(s.roll_no || '').toLowerCase().includes(q);
      const admMatch = String(s.admission_no || '').toLowerCase().includes(q);
      const guardianMatch = String(s.guardian_name || '').toLowerCase().includes(q);
      const rawPhone = String(s.phone || '');
      const phoneMatch =
        rawPhone.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && rawPhone.replace(/\D/g, '').includes(qDigits));

      return nameMatch || rollMatch || admMatch || phoneMatch || guardianMatch;
    });
  }, [allStudents, selectedClassId, searchQuery]);

  const studentCountByClass = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of allStudents) {
      counts[s.class_id] = (counts[s.class_id] || 0) + 1;
    }
    return counts;
  }, [allStudents]);

  const activeYear = useMemo(
    () => years.find((y) => y.id === yearId) || null,
    [years, yearId]
  );

  const academicMonths = useMemo(() => {
    if (!activeYear) return [];
    return getAcademicMonths(activeYear.start_date, activeYear.end_date);
  }, [activeYear]);

  async function loadStudentAndSiblings(s: any, targetYearId: string, preserveMonth?: string) {
    setErr('');
    setExtraFees([]);
    setExtraAmount('');
    setCustomHeadName('');
    setConcessionAmount('');
    setConcessionReason('');
    setAmountEdited(false);

    if (targetYearId) {
      await supabase.rpc('ensure_year_bills_generated', { p_year: targetYearId });
    }

    const [{ data: fullStudent }, { data: sibRows }] = await Promise.all([
      supabase
        .from('students')
        .select('*, classes(name), vehicle_routes(name)')
        .eq('id', s.id)
        .single(),
      supabase.rpc('get_siblings_by_student', { p_student_id: s.id }),
    ]);

    const currentStudent = fullStudent || s;
    setStudent(currentStudent);
    setExtraTargetStudentId(currentStudent.id);

    const detectedSiblings: SiblingInfo[] =
      sibRows && sibRows.length > 0
        ? sibRows
        : [
            {
              id: currentStudent.id,
              admission_no: currentStudent.admission_no,
              name: currentStudent.name,
              class_id: currentStudent.class_id,
              class_name: currentStudent.classes?.name || '',
              section: currentStudent.section || null,
              guardian_name: currentStudent.guardian_name || null,
              phone: currentStudent.phone || null,
              address: currentStudent.address || null,
              area: currentStudent.area || null,
              is_hosteller: Boolean(currentStudent.is_hosteller),
              vehicle_route_id: currentStudent.vehicle_route_id || null,
              route_name: currentStudent.vehicle_routes?.name || null,
              status: currentStudent.status || 'active',
            },
          ];

    setSiblings(detectedSiblings);
    setSelectedSiblingIds([currentStudent.id]);

    const allIds = detectedSiblings.map((x) => x.id);
    let q = supabase
      .from('charge_balances')
      .select('*')
      .in('student_id', allIds)
      .order('period', { ascending: true })
      .order('fee_head_id', { ascending: true });

    if (targetYearId) {
      q = q.eq('academic_year_id', targetYearId);
    }

    const { data: chargeRows } = await q;
    const allChargesList = chargeRows || [];
    setFamilyCharges(allChargesList);

    const chargeIds = allChargesList.map((c: any) => c.id);
    if (chargeIds.length > 0) {
      const { data: allocRows } = await supabase
        .from('payment_allocations')
        .select('charge_id, amount, payments(id, receipt_no, paid_at, payment_mode)')
        .in('charge_id', chargeIds);

      const grouped: Record<string, any[]> = {};
      for (const a of allocRows || []) {
        if (!grouped[a.charge_id]) grouped[a.charge_id] = [];
        grouped[a.charge_id].push(a);
      }
      setAllocMap(grouped);
    } else {
      setAllocMap({});
    }

    const activeStudentCharges = allChargesList.filter((c: any) => c.student_id === currentStudent.id);
    if (preserveMonth) {
      setSelectedMonth(preserveMonth);
    } else {
      const yr = years.find((y) => y.id === targetYearId);
      const months = yr ? getAcademicMonths(yr.start_date, yr.end_date) : [];
      const firstUnpaid = activeStudentCharges.find((c: any) => Number(c.balance) > 0);
      const today = todayIST();
      const currentMonth = today.slice(0, 8) + '01';
      const defaultMonth =
        firstUnpaid?.period ||
        (months.includes(currentMonth) ? currentMonth : months[0] || '');

      setSelectedMonth(defaultMonth);
      setIncludeBackDues(false);
    }
  }

  async function pick(s: any) {
    setMsg('');
    setStudent(s);
    setShowDirectory(false);
    await loadStudentAndSiblings(s, yearId);
  }

  async function switchActiveSibling(sib: SiblingInfo) {
    setMsg('');
    setErr('');
    setExtraFees([]);
    setExtraAmount('');
    setConcessionAmount('');
    setAmountEdited(false);

    const { data: fullStudent } = await supabase
      .from('students')
      .select('*, classes(name), vehicle_routes(name)')
      .eq('id', sib.id)
      .single();

    const nextStudent = fullStudent || {
      ...sib,
      classes: { name: sib.class_name },
      vehicle_routes: sib.route_name ? { name: sib.route_name } : null,
    };

    setStudent(nextStudent);
    setExtraTargetStudentId(sib.id);
    setSelectedSiblingIds([sib.id]);
  }

  function toggleSiblingInPayment(sibId: string) {
    setAmountEdited(false);
    setSelectedSiblingIds((prev) => {
      if (prev.includes(sibId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== sibId);
      }
      return [...prev, sibId];
    });
  }

  async function changeYear(nextYearId: string) {
    setMsg('');
    setYearId(nextYearId);
    if (student) {
      await loadStudentAndSiblings(student, nextYearId);
    }
  }

  const today = todayIST();
  const monthStart = today.slice(0, 8) + '01';
  const currentMonthText = monthLabel(monthStart);

  const charges = useMemo(
    () => familyCharges.filter((c) => c.student_id === student?.id),
    [familyCharges, student]
  );

  const billedTillCurrentCharges = charges.filter((c) => c.period <= monthStart);
  const totalBilled = billedTillCurrentCharges.reduce((a, c) => a + Number(c.net_amount), 0);
  const totalPaid = charges.reduce((a, c) => a + Number(c.paid), 0);
  const dueUnpaid = charges.filter((c) => c.period <= monthStart && Number(c.balance) > 0);
  const outstanding = dueUnpaid.reduce((a, c) => a + Number(c.balance), 0);
  const backDueRows = dueUnpaid.filter((c) => c.period < monthStart);
  const backDues = backDueRows.reduce((a, c) => a + Number(c.balance), 0);

  const familyTotals = useMemo(() => {
    const billed = familyCharges
      .filter((c) => c.period <= monthStart)
      .reduce((a, c) => a + Number(c.net_amount), 0);
    const paid = familyCharges.reduce((a, c) => a + Number(c.paid), 0);
    const back = familyCharges
      .filter((c) => c.period < monthStart && Number(c.balance) > 0)
      .reduce((a, c) => a + Number(c.balance), 0);
    const out = familyCharges
      .filter((c) => c.period <= monthStart && Number(c.balance) > 0)
      .reduce((a, c) => a + Number(c.balance), 0);
    return { billed, paid, back, out };
  }, [familyCharges, monthStart]);

  // WhatsApp Dues Reminder Links (Directory Row, Active Student Ledger, & Combined Siblings)
  function getDirectoryWhatsAppUrl(s: any, dueAmt: number) {
    const backAmt = backDueByStudent[s.id] || 0;
    const curAmt = Math.max(0, dueAmt - backAmt);
    const clsLine = `${s.classes?.name || ''} ${s.section || ''}`.trim();
    const lines = [
      `*ADARSH AVASIYA SCHOOL*`,
      `Laukahi, Madhubani (Bihar) - 847108`,
      ``,
      `Dear ${s.guardian_name || 'Parent'},`,
      `Fee dues reminder for *${s.name}* (Adm #${s.admission_no}${clsLine ? ` · Class: ${clsLine}` : ''}):`,
      backAmt > 0 ? `• Back Dues (before ${currentMonthText}): ${inr(backAmt)}` : '',
      curAmt > 0 ? `• Current Month (${currentMonthText}): ${inr(curAmt)}` : '',
      `*Total Payable Till ${currentMonthText}: ${inr(dueAmt)}*`,
      ``,
      `Kindly clear the pending school fees at the earliest.`,
      `Thank you.`,
    ].filter((line, idx, arr) => line !== '' || (arr[idx - 1] !== '' && idx < arr.length - 1));

    return buildWhatsAppUrl(s.phone, lines.join('\n'));
  }

  const studentDuesWhatsAppUrl = useMemo(() => {
    if (!student || outstanding <= 0) return '';
    const clsLine = `${student.classes?.name || ''} ${student.section || ''}`.trim();
    const itemLines = dueUnpaid.slice(0, 10).map(
      (c) => `• ${monthLabel(c.period)} (${heads[c.fee_head_id] || 'Fee'}): ${inr(c.balance)}`
    );
    if (dueUnpaid.length > 10) {
      itemLines.push(`• ...and ${dueUnpaid.length - 10} more item(s)`);
    }
    const lines = [
      `*ADARSH AVASIYA SCHOOL*`,
      `Laukahi, Madhubani (Bihar) - 847108`,
      ``,
      `Dear ${student.guardian_name || 'Parent'},`,
      `Fee dues statement for *${student.name}* (Adm #${student.admission_no}${clsLine ? ` · Class: ${clsLine}` : ''}):`,
      ...itemLines,
      backDues > 0 ? `Back Dues: ${inr(backDues)}` : '',
      `*Total Payable Till ${currentMonthText}: ${inr(outstanding)}*`,
      ``,
      `Kindly deposit the dues at the school counter or via UPI.`,
      `Thank you.`,
    ].filter((line, idx, arr) => line !== '' || (arr[idx - 1] !== '' && idx < arr.length - 1));

    return buildWhatsAppUrl(student.phone, lines.join('\n'));
  }, [student, outstanding, dueUnpaid, heads, backDues, currentMonthText]);

  const familyDuesWhatsAppUrl = useMemo(() => {
    if (!student || siblings.length <= 1 || familyTotals.out <= 0) return '';
    const sibLines = siblings
      .map((sib) => {
        const sibDue = familyCharges
          .filter((c) => c.student_id === sib.id && c.period <= monthStart && Number(c.balance) > 0)
          .reduce((a, c) => a + Number(c.balance), 0);
        if (sibDue <= 0) return '';
        return `• *${sib.name}* (${sib.class_name} ${sib.section || ''}) — Due: *${inr(sibDue)}*`;
      })
      .filter(Boolean);

    const lines = [
      `*ADARSH AVASIYA SCHOOL*`,
      `Laukahi, Madhubani (Bihar) - 847108`,
      ``,
      `Dear ${student.guardian_name || 'Parent'},`,
      `Combined family fee dues reminder up to *${currentMonthText}*:`,
      ...sibLines,
      `*Total Family Payable: ${inr(familyTotals.out)}*`,
      ``,
      `Kindly clear the pending dues at the earliest.`,
      `Thank you.`,
    ];

    return buildWhatsAppUrl(student.phone, lines.join('\n'));
  }, [student, siblings, familyCharges, familyTotals.out, monthStart, currentMonthText]);

  const siblingMap = useMemo(
    () => Object.fromEntries(siblings.map((s) => [s.id, s])),
    [siblings]
  );

  const effectivePayStudentIds = useMemo(
    () => (selectedSiblingIds.length > 0 ? selectedSiblingIds : student ? [student.id] : []),
    [selectedSiblingIds, student]
  );

  const selectedMonthCharges = useMemo(
    () =>
      familyCharges.filter(
        (c) => effectivePayStudentIds.includes(c.student_id) && c.period === selectedMonth
      ),
    [familyCharges, effectivePayStudentIds, selectedMonth]
  );

  const selectedMonthBaseDue = useMemo(
    () =>
      selectedMonthCharges
        .filter((c) => Number(c.balance) > 0)
        .reduce((a, c) => a + Number(c.balance), 0),
    [selectedMonthCharges]
  );

  const earlierBackDueForSelectedMonth = useMemo(
    () =>
      familyCharges
        .filter(
          (c) =>
            effectivePayStudentIds.includes(c.student_id) &&
            selectedMonth &&
            c.period < selectedMonth &&
            Number(c.balance) > 0
        )
        .reduce((a, c) => a + Number(c.balance), 0),
    [familyCharges, effectivePayStudentIds, selectedMonth]
  );

  const pendingExtraVal = Math.max(0, Number(extraAmount) || 0);
  const pendingMultiplier =
    extraTargetStudentId === '__all_checked__' ? effectivePayStudentIds.length : 1;
  const addedExtraFeesTotal = useMemo(
    () => extraFees.reduce((a, item) => a + Number(item.amount), 0),
    [extraFees]
  );
  const totalExtraFees = addedExtraFeesTotal + pendingExtraVal * pendingMultiplier;

  const grossPayable =
    selectedMonthBaseDue +
    totalExtraFees +
    (includeBackDues ? earlierBackDueForSelectedMonth : 0);

  const validConcession = Math.min(
    grossPayable,
    Math.max(0, Number(concessionAmount) || 0)
  );

  const netPayableAfterConcession = Math.max(0, grossPayable - validConcession);

  useEffect(() => {
    if (!amountEdited) {
      setAmount(netPayableAfterConcession > 0 ? String(netPayableAfterConcession) : '0');
    }
  }, [netPayableAfterConcession, amountEdited]);

  const actualMoneyGiven = Math.max(0, Number(amount) || 0);
  const remainingBalanceAfterPayment = Math.max(0, netPayableAfterConcession - actualMoneyGiven);

  const filteredCharges = charges.filter((c) => {
    const bal = Number(c.balance);
    const paid = Number(c.paid);
    if (filter === 'back') return c.period < monthStart && bal > 0;
    if (filter === 'due') return c.period <= monthStart && bal > 0;
    if (filter === 'paid') return paid > 0;
    if (filter === 'upcoming') return c.period > monthStart && bal > 0;
    return c.period <= monthStart || paid > 0;
  });

  const selectableMonths = useMemo(
    () => academicMonths.filter((m) => m <= monthStart || filter === 'upcoming'),
    [academicMonths, monthStart, filter]
  );

  async function resolveExtraFeeItems(
    targetChoice: string,
    headIdChoice: string,
    customName: string,
    amtValue: number,
    existingExtraList: ExtraFeeItem[]
  ): Promise<ExtraFeeItem[] | null> {
    let targetHeadId = headIdChoice;
    let targetHeadName = heads[headIdChoice] || '';

    if (headIdChoice === '__custom__') {
      const cleanName = customName.trim();
      if (!cleanName) {
        setErr('Enter the custom fee name.');
        return null;
      }
      const existing = feeHeads.find(
        (h) => h.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (existing) {
        targetHeadId = existing.id;
        targetHeadName = existing.name;
      } else {
        const { data: created, error: createErr } = await supabase
          .from('fee_heads')
          .insert({ name: cleanName, category: 'special' })
          .select('id, name')
          .single();
        if (createErr) {
          setErr(createErr.message);
          return null;
        }
        targetHeadId = created.id;
        targetHeadName = created.name;
        await loadFeeHeads();
      }
    }

    if (!targetHeadId) {
      setErr('Select a fee head.');
      return null;
    }

    const targetIds =
      targetChoice === '__all_checked__'
        ? effectivePayStudentIds
        : [targetChoice || student.id];

    const createdItems: ExtraFeeItem[] = [];
    for (const sid of targetIds) {
      const sName = siblingMap[sid]?.name || student?.name || 'Student';
      if (
        familyCharges.some(
          (c) => c.student_id === sid && c.period === selectedMonth && c.fee_head_id === targetHeadId
        )
      ) {
        setErr(`${targetHeadName} is already billed for ${sName} in ${monthLabel(selectedMonth)}.`);
        return null;
      }
      if (
        existingExtraList.some((f) => f.student_id === sid && f.fee_head_id === targetHeadId)
      ) {
        setErr(`${targetHeadName} is already added for ${sName}.`);
        return null;
      }
      createdItems.push({
        key: `${sid}_${targetHeadId}`,
        student_id: sid,
        student_name: sName,
        fee_head_id: targetHeadId,
        name: targetHeadName,
        amount: amtValue,
      });
    }

    return createdItems;
  }

  async function addExtraFee() {
    setErr('');
    const amt = Number(extraAmount);
    if (!(amt > 0)) {
      setErr('Enter a valid extra fee amount.');
      return;
    }

    const items = await resolveExtraFeeItems(
      extraTargetStudentId,
      extraHeadId,
      customHeadName,
      amt,
      extraFees
    );
    if (!items) return;

    if (extraHeadId === '__custom__') {
      setCustomHeadName('');
      setExtraHeadId(items[0].fee_head_id);
    }

    setExtraFees((prev) => [...prev, ...items]);
    setExtraAmount('');
    setAmountEdited(false);
  }

  function removeExtraFee(key: string) {
    setExtraFees((prev) => prev.filter((f) => f.key !== key));
    setAmountEdited(false);
  }

  async function pay(e: any) {
    e.preventDefault();
    setErr('');
    setMsg('');

    if (!selectedMonth) {
      setErr('Select a billing month.');
      return;
    }

    let finalExtraFees = [...extraFees];
    if (pendingExtraVal > 0) {
      const pendingItems = await resolveExtraFeeItems(
        extraTargetStudentId,
        extraHeadId,
        customHeadName,
        pendingExtraVal,
        finalExtraFees
      );
      if (!pendingItems) return;
      finalExtraFees = [...finalExtraFees, ...pendingItems];
      setExtraFees(finalExtraFees);
      setExtraAmount('');
      setCustomHeadName('');
    }

    const conc = Math.max(0, Number(concessionAmount) || 0);
    if (conc > grossPayable) {
      setErr(`Concession (${inr(conc)}) cannot exceed total due (${inr(grossPayable)}).`);
      return;
    }

    const amt = Math.max(0, Number(amount) || 0);
    if (amt <= 0 && conc <= 0) {
      setErr('Enter the amount given by parent or a concession.');
      return;
    }

    if (amt > netPayableAfterConcession) {
      setErr(
        `Amount given (${inr(amt)}) cannot exceed net payable (${inr(netPayableAfterConcession)}).`
      );
      return;
    }

    setBusy(true);
    const primaryId = effectivePayStudentIds.includes(student.id)
      ? student.id
      : effectivePayStudentIds[0];

    const { data, error } = await supabase.rpc('record_family_month_payment', {
      p_primary_student: primaryId,
      p_student_ids: effectivePayStudentIds,
      p_year: yearId,
      p_period: selectedMonth,
      p_amount: amt,
      p_mode: mode,
      p_account: account,
      p_extra_fees: finalExtraFees.map((f) => ({
        student_id: f.student_id,
        fee_head_id: f.fee_head_id,
        amount: f.amount,
      })),
      p_include_back_dues: includeBackDues,
      p_concession: conc,
      p_concession_reason: concessionReason.trim() || null,
      p_reference: ref || null,
      p_notes: notes || null,
    });
    setBusy(false);

    if (error) {
      setErr(error.message);
      return;
    }

    if (!data) {
      setMsg(`Concession of ${inr(conc)} applied for ${monthLabel(selectedMonth)}.`);
      await loadStudentAndSiblings(student, yearId, selectedMonth);
      return;
    }

    router.push(`/receipt/${data}`);
  }

  function statusBadge(c: any) {
    const bal = Number(c.balance);
    const paid = Number(c.paid);
    if (bal <= 0) {
      return { label: 'Paid', color: '#15803d', bg: '#dcfce7' };
    }
    if (paid > 0) {
      return { label: 'Partial', color: '#b45309', bg: '#fef3c7' };
    }
    if (c.period < monthStart) {
      return { label: 'Back Due', color: '#991b1b', bg: '#fee2e2' };
    }
    if (c.period <= monthStart) {
      return { label: 'Due', color: '#b91c1c', bg: '#fee2e2' };
    }
    return { label: 'Upcoming', color: '#475569', bg: '#f1f5f9' };
  }

  const specialHeads = feeHeads.filter((h) => h.category === 'special');
  const fullAddress = [student?.address, student?.area].filter(Boolean).join(', ');
  const hasSiblings = siblings.length > 1;
  const activeClassObj = classes.find((c) => c.id === selectedClassId);

  return (
    <div>
      <h1>Collect fees</h1>

      {/* Classwise Student Browser & Multi-Field Search */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <div>
            <strong style={{ fontSize: 15 }}>
              Select Class &amp; Search Student
            </strong>
            {selectedClassId !== 'all' && activeClassObj && (
              <span
                style={{
                  marginLeft: 8,
                  padding: '2px 10px',
                  borderRadius: 999,
                  background: '#dbeafe',
                  color: '#1e3a8a',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {activeClassObj.name}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {years.length > 0 && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <span className="muted">Academic year:</span>
                <select value={yearId} onChange={(e) => changeYear(e.target.value)}>
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {student && (
              <button
                type="button"
                onClick={() => setShowDirectory((prev) => !prev)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#0f172a',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {showDirectory ? 'Hide Class List ▲' : 'Show Class List ▼'}
              </button>
            )}
          </div>
        </div>

        {/* Classwise Filter Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          <button
            type="button"
            onClick={() => {
              setSelectedClassId('all');
              setShowDirectory(true);
            }}
            style={{
              padding: '5px 12px',
              borderRadius: 999,
              border: '1px solid #cbd5e1',
              background: selectedClassId === 'all' ? '#1e3a5f' : '#ffffff',
              color: selectedClassId === 'all' ? '#ffffff' : '#1e293b',
              fontSize: 13,
              fontWeight: selectedClassId === 'all' ? 600 : 400,
              cursor: 'pointer',
            }}
          >
            All Classes ({allStudents.length})
          </button>

          {classes.map((cls) => {
            const count = studentCountByClass[cls.id] || 0;
            const isSelected = selectedClassId === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => {
                  setSelectedClassId(cls.id);
                  setShowDirectory(true);
                }}
                style={{
                  padding: '5px 12px',
                  borderRadius: 999,
                  border: '1px solid #cbd5e1',
                  background: isSelected ? '#1e3a5f' : '#ffffff',
                  color: isSelected ? '#ffffff' : '#1e293b',
                  fontSize: 13,
                  fontWeight: isSelected ? 600 : 400,
                  cursor: 'pointer',
                }}
              >
                {cls.name} ({count})
              </button>
            );
          })}
        </div>

        {/* Search Input: Name, Roll No, Mobile No, Admission No */}
        <div className="row" style={{ alignItems: 'center', gap: 8 }}>
          <input
            type="text"
            placeholder={
              selectedClassId === 'all'
                ? 'Search by Name, Roll No, Mobile No, Admission No, or Parent…'
                : `Search inside ${activeClassObj?.name || 'class'} by Name, Roll No, Mobile No, or Admission No…`
            }
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowDirectory(true);
            }}
            style={{ flex: 1 }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{
                padding: '8px 12px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              Clear
            </button>
          )}
        </div>

        {/* Classwise Student Table */}
        {showDirectory && (
          <div className="scroll" style={{ marginTop: 12, maxHeight: 340, overflowY: 'auto' }}>
            {loadingDirectory ? (
              <p className="muted">Loading students…</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Roll / Adm No</th>
                    <th>Student Name</th>
                    <th>Class</th>
                    <th>Parent &amp; Mobile No</th>
                    <th>Type / Route</th>
                    <th className="right">Due Till {currentMonthText}</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {directoryStudents.map((s) => {
                    const dueAmt = dueByStudent[s.id] || 0;
                    const isCurrent = student?.id === s.id;
                    return (
                      <tr
                        key={s.id}
                        onClick={() => pick(s)}
                        style={{
                          cursor: 'pointer',
                          background: isCurrent ? '#eff6ff' : undefined,
                        }}
                      >
                        <td>
                          {s.roll_no && (
                            <div>
                              <strong>Roll: {s.roll_no}</strong>
                            </div>
                          )}
                          <span className="muted">Adm #{s.admission_no}</span>
                        </td>
                        <td>
                          <strong>{s.name}</strong>
                          {s.section && (
                            <span className="muted" style={{ marginLeft: 4 }}>
                              ({s.section})
                            </span>
                          )}
                        </td>
                        <td>{s.classes?.name || '—'}</td>
                        <td>
                          <div>{s.guardian_name || '—'}</div>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {s.phone || '—'}
                          </div>
                        </td>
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
                        <td className="right">
                          {dueAmt > 0 ? (
                            <strong style={{ color: '#b91c1c' }}>{inr(dueAmt)}</strong>
                          ) : (
                            <span style={{ color: '#15803d', fontWeight: 600 }}>₹0.00</span>
                          )}
                        </td>
                        <td>
                          <div
                            style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'nowrap' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => pick(s)}
                              style={{
                                padding: '5px 10px',
                                borderRadius: 6,
                                border: 'none',
                                background: '#1e3a5f',
                                color: '#ffffff',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              Collect Fee
                            </button>

                            {dueAmt > 0 && (
                              <a
                                href={getDirectoryWhatsAppUrl(s, dueAmt)}
                                target="_blank"
                                rel="noreferrer"
                                title={
                                  s.phone
                                    ? `Forward dues message to ${s.phone} on WhatsApp`
                                    : 'Forward dues message on WhatsApp'
                                }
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
                  {!directoryStudents.length && (
                    <tr>
                      <td colSpan={7} className="muted">
                        No students found matching your filter.
                        {selectedClassId !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setSelectedClassId('all')}
                            style={{
                              marginLeft: 8,
                              color: '#1d4ed8',
                              background: 'none',
                              border: 'none',
                              textDecoration: 'underline',
                              cursor: 'pointer',
                            }}
                          >
                            Search in All Classes
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {student && (
        <>
          {/* Automatic Sibling Detection Banner (by Parent Phone Number) */}
          {hasSiblings && (
            <div
              className="card"
              style={{
                border: '1px solid #93c5fd',
                background: '#f8fbff',
              }}
            >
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
                <div>
                  <strong style={{ color: '#1e3a8a', fontSize: 15 }}>
                    Siblings Detected ({siblings.length} children under Phone: {student.phone})
                  </strong>
                  <div className="muted" style={{ fontSize: 13 }}>
                    Each sibling is billed automatically according to their own Class &amp; Hostel/Route rates. Tick multiple siblings below to collect combined fees in one receipt, or click <strong>View Ledger</strong> to inspect individually.
                  </div>
                </div>
                <div style={{ fontSize: 13, textAlign: 'right' }}>
                  <div>
                    Family Outstanding till {currentMonthText}:{' '}
                    <strong style={{ color: '#b91c1c' }}>{inr(familyTotals.out)}</strong>
                  </div>
                  <div className="muted" style={{ marginBottom: 4 }}>
                    Billed Till {currentMonthText}: {inr(familyTotals.billed)} · Paid:{' '}
                    {inr(familyTotals.paid)}
                  </div>
                  {familyDuesWhatsAppUrl && (
                    <a
                      href={familyDuesWhatsAppUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        display: 'inline-block',
                        padding: '5px 12px',
                        borderRadius: 6,
                        background: '#16a34a',
                        color: '#ffffff',
                        fontSize: 12,
                        fontWeight: 600,
                        textDecoration: 'none',
                      }}
                    >
                      Forward Family Dues on WhatsApp
                    </a>
                  )}
                </div>
              </div>

              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Pay Together</th>
                      <th>Sibling Name</th>
                      <th>Class &amp; Type (Own Fee Structure)</th>
                      <th className="right">
                        {selectedMonth ? `${monthLabel(selectedMonth)} Due` : 'Month Due'}
                      </th>
                      <th className="right">Back Dues</th>
                      <th className="right">Due Till {currentMonthText}</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {siblings.map((sib) => {
                      const sibAllCharges = familyCharges.filter((c) => c.student_id === sib.id);
                      const sibMonthDue = sibAllCharges
                        .filter((c) => c.period === selectedMonth && Number(c.balance) > 0)
                        .reduce((a, c) => a + Number(c.balance), 0);
                      const sibBackDue = sibAllCharges
                        .filter((c) => c.period < monthStart && Number(c.balance) > 0)
                        .reduce((a, c) => a + Number(c.balance), 0);
                      const sibDueTillCur = sibAllCharges
                        .filter((c) => c.period <= monthStart && Number(c.balance) > 0)
                        .reduce((a, c) => a + Number(c.balance), 0);
                      const isCurrent = sib.id === student.id;
                      const isChecked = effectivePayStudentIds.includes(sib.id);

                      return (
                        <tr
                          key={sib.id}
                          style={{
                            background: isCurrent ? '#dbeafe' : isChecked ? '#eff6ff' : '#ffffff',
                          }}
                        >
                          <td>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSiblingInPayment(sib.id)}
                              title="Include this sibling in Record payment below"
                            />
                          </td>
                          <td>
                            <strong>{sib.name}</strong>{' '}
                            <span className="muted">#{sib.admission_no}</span>
                            {isCurrent && (
                              <span
                                style={{
                                  marginLeft: 6,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  background: '#1e3a8a',
                                  color: '#ffffff',
                                  fontSize: 11,
                                }}
                              >
                                Viewing
                              </span>
                            )}
                          </td>
                          <td>
                            <strong>
                              {sib.class_name} {sib.section || ''}
                            </strong>{' '}
                            <span className="muted">
                              ·{' '}
                              {sib.is_hosteller
                                ? 'Hosteller'
                                : sib.route_name
                                ? sib.route_name
                                : 'Day Scholar'}
                            </span>
                          </td>
                          <td className="right">
                            <strong>{inr(sibMonthDue)}</strong>
                          </td>
                          <td
                            className="right"
                            style={{ color: sibBackDue > 0 ? '#b91c1c' : undefined }}
                          >
                            {inr(sibBackDue)}
                          </td>
                          <td className="right">{inr(sibDueTillCur)}</td>
                          <td>
                            {!isCurrent ? (
                              <button
                                type="button"
                                onClick={() => switchActiveSibling(sib)}
                                style={{
                                  padding: '4px 10px',
                                  borderRadius: 5,
                                  border: '1px solid #1e3a8a',
                                  background: '#ffffff',
                                  color: '#1e3a8a',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                View Ledger
                              </button>
                            ) : (
                              <span className="muted" style={{ fontSize: 12 }}>
                                Active ledger
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Active Student Details & Ledger (Up to Current Month by Default) */}
          <div className="card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <h2 style={{ marginBottom: 4 }}>
                  {student.name}{' '}
                  <span className="muted">
                    {student.roll_no ? `Roll: ${student.roll_no} · ` : ''}
                    #{student.admission_no} · {student.classes?.name} {student.section || ''}
                    {student.is_hosteller
                      ? ' · Hosteller'
                      : student.vehicle_routes?.name
                      ? ` · ${student.vehicle_routes.name}`
                      : ' · Day Scholar'}
                  </span>
                </h2>
                <div style={{ fontSize: 14, color: '#334155', lineHeight: 1.6 }}>
                  <span>
                    <strong>Parent / Guardian:</strong> {student.guardian_name || '—'}
                  </span>
                  {' · '}
                  <span>
                    <strong>Phone:</strong> {student.phone || '—'}
                  </span>
                  <br />
                  <span>
                    <strong>Address:</strong> {fullAddress || '—'}
                  </span>
                </div>
              </div>

              {studentDuesWhatsAppUrl && (
                <a
                  href={studentDuesWhatsAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-block',
                    padding: '8px 14px',
                    borderRadius: 6,
                    background: '#16a34a',
                    color: '#ffffff',
                    fontSize: 13,
                    fontWeight: 600,
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Forward Dues on WhatsApp
                </a>
              )}
            </div>

            <div className="grid" style={{ marginTop: 14 }}>
              <div className="stat">
                <div className="muted">Total billed (till {currentMonthText})</div>
                <div className="v">{inr(totalBilled)}</div>
              </div>
              <div className="stat">
                <div className="muted">Total paid</div>
                <div className="v" style={{ color: '#15803d' }}>
                  {inr(totalPaid)}
                </div>
              </div>
              <div className="stat">
                <div className="muted">Back dues (before {currentMonthText})</div>
                <div className="v" style={{ color: backDues > 0 ? '#b91c1c' : undefined }}>
                  {inr(backDues)}
                </div>
              </div>
              <div className="stat">
                <div className="muted">Outstanding till {currentMonthText}</div>
                <div className="v">{inr(outstanding)}</div>
              </div>
            </div>

            <div className="row" style={{ marginTop: 14, marginBottom: 10, gap: 8 }}>
              {(
                [
                  ['all', `Till ${currentMonthText} (${billedTillCurrentCharges.length})`],
                  ['back', `Back dues (${backDueRows.length})`],
                  ['due', `Due now (${dueUnpaid.length})`],
                  ['paid', `Paid (${charges.filter((c) => Number(c.paid) > 0).length})`],
                  [
                    'upcoming',
                    `Upcoming (${
                      charges.filter((c) => c.period > monthStart && Number(c.balance) > 0).length
                    })`,
                  ],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    background: filter === key ? '#1e3a5f' : '#ffffff',
                    color: filter === key ? '#ffffff' : '#1e293b',
                    fontWeight: filter === key ? 600 : 400,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Fee</th>
                    <th>Status</th>
                    <th className="right">Charge</th>
                    <th className="right">Concession</th>
                    <th className="right">Paid</th>
                    <th>Paid on / Receipt</th>
                    <th className="right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCharges.map((c) => {
                    const st = statusBadge(c);
                    const isUpcoming = c.period > monthStart && Number(c.balance) > 0;
                    const isSelectedMonth = c.period === selectedMonth;
                    const rowAllocs = allocMap[c.id] || [];
                    return (
                      <tr
                        key={c.id}
                        className={isUpcoming ? 'future' : ''}
                        onClick={() => {
                          setSelectedMonth(c.period);
                          setConcessionAmount('');
                          setAmountEdited(false);
                        }}
                        style={{
                          cursor: 'pointer',
                          background: isSelectedMonth ? '#eff6ff' : undefined,
                        }}
                        title="Click row to select this month in Record payment"
                      >
                        <td style={{ fontWeight: isSelectedMonth ? 600 : 400 }}>
                          {monthLabel(c.period)}
                        </td>
                        <td>{heads[c.fee_head_id]}</td>
                        <td>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 12,
                              fontWeight: 600,
                              color: st.color,
                              background: st.bg,
                            }}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="right">{inr(c.original_amount)}</td>
                        <td className="right">{inr(c.concession_amount)}</td>
                        <td
                          className="right"
                          style={{ fontWeight: Number(c.paid) > 0 ? 600 : 400 }}
                        >
                          {inr(c.paid)}
                        </td>
                        <td>
                          {rowAllocs.length > 0 ? (
                            rowAllocs.map((a: any, idx: number) => (
                              <div key={idx} style={{ fontSize: 12 }}>
                                {a.payments?.paid_at ? formatDateIST(a.payments.paid_at) : ''} ·{' '}
                                <Link
                                  href={`/receipt/${a.payments?.id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  style={{ color: '#1d4ed8', textDecoration: 'underline' }}
                                >
                                  {a.payments?.receipt_no}
                                </Link>{' '}
                                ({inr(a.amount)})
                              </div>
                            ))
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="right">{inr(c.balance)}</td>
                      </tr>
                    );
                  })}
                  {!filteredCharges.length && (
                    <tr>
                      <td colSpan={8} className="muted">
                        No charges match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Record Payment Section */}
          <form className="card" onSubmit={pay}>
            <h2>
              Record payment{' '}
              {effectivePayStudentIds.length > 1 && (
                <span
                  style={{
                    fontSize: 13,
                    padding: '2px 10px',
                    borderRadius: 999,
                    background: '#dbeafe',
                    color: '#1e3a8a',
                    marginLeft: 6,
                  }}
                >
                  Combined Family Payment ({effectivePayStudentIds.length} Siblings)
                </span>
              )}
            </h2>
            <p className="muted">
              Select the month, add any extra fees, apply an immediate concession if needed, and enter the actual money given by the parent.
            </p>

            <div className="row" style={{ alignItems: 'flex-end' }}>
              <label className="f">
                Select month
                <select
                  value={selectedMonth}
                  onChange={(e) => {
                    setSelectedMonth(e.target.value);
                    setExtraFees([]);
                    setExtraAmount('');
                    setConcessionAmount('');
                    setAmountEdited(false);
                  }}
                >
                  {selectableMonths.map((m) => {
                    const mDue = familyCharges
                      .filter(
                        (c) =>
                          effectivePayStudentIds.includes(c.student_id) &&
                          c.period === m &&
                          Number(c.balance) > 0
                      )
                      .reduce((a, c) => a + Number(c.balance), 0);
                    const mHasCharges = familyCharges.some(
                      (c) => effectivePayStudentIds.includes(c.student_id) && c.period === m
                    );
                    const tag =
                      mDue > 0
                        ? `${inr(mDue)} due`
                        : mHasCharges
                        ? 'Paid'
                        : 'Not billed yet';
                    return (
                      <option key={m} value={m}>
                        {monthLabel(m)} — {tag}
                      </option>
                    );
                  })}
                </select>
              </label>

              {earlierBackDueForSelectedMonth > 0 && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    borderRadius: 6,
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={includeBackDues}
                    onChange={(e) => {
                      setIncludeBackDues(e.target.checked);
                      setAmountEdited(false);
                    }}
                  />
                  Also include earlier back dues ({inr(earlierBackDueForSelectedMonth)})
                </label>
              )}
            </div>

            {selectedMonth && (
              <div
                style={{
                  marginTop: 12,
                  padding: 12,
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 6, fontSize: 14 }}>
                  {monthLabel(selectedMonth)} — Fee Breakdown
                </div>

                {selectedMonthCharges.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                    {selectedMonthCharges.map((c) => {
                      const sib = siblingMap[c.student_id];
                      return (
                        <span
                          key={c.id}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            fontSize: 13,
                          }}
                        >
                          {effectivePayStudentIds.length > 1 && sib ? (
                            <strong>
                              {sib.name} ({sib.class_name}) ·{' '}
                            </strong>
                          ) : null}
                          {heads[c.fee_head_id]}: <strong>{inr(c.balance)}</strong>{' '}
                          <span className="muted">
                            ({Number(c.balance) <= 0 ? 'Paid' : 'Due'})
                          </span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="muted" style={{ fontSize: 13, marginBottom: 10 }}>
                    No monthly charges billed yet for {monthLabel(selectedMonth)}. You can still add extra fees below.
                  </p>
                )}

                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                  Add extra fee for {monthLabel(selectedMonth)} (auto-adds to total)
                </div>
                <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
                  {effectivePayStudentIds.length > 1 && (
                    <label className="f">
                      For student
                      <select
                        value={extraTargetStudentId}
                        onChange={(e) => setExtraTargetStudentId(e.target.value)}
                      >
                        {effectivePayStudentIds.map((sid) => {
                          const sib = siblingMap[sid];
                          return (
                            <option key={sid} value={sid}>
                              {sib ? `${sib.name} (${sib.class_name})` : sid}
                            </option>
                          );
                        })}
                        <option value="__all_checked__">
                          All {effectivePayStudentIds.length} checked siblings
                        </option>
                      </select>
                    </label>
                  )}

                  <label className="f">
                    Extra fee type
                    <select
                      value={extraHeadId}
                      onChange={(e) => setExtraHeadId(e.target.value)}
                    >
                      {specialHeads.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                      <option value="__custom__">+ Other / Custom fee...</option>
                    </select>
                  </label>

                  {extraHeadId === '__custom__' && (
                    <label className="f">
                      Custom fee name
                      <input
                        placeholder="e.g. 1st Term Exam"
                        value={customHeadName}
                        onChange={(e) => setCustomHeadName(e.target.value)}
                      />
                    </label>
                  )}

                  <label className="f">
                    Extra amount (₹)
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      placeholder="e.g. 200"
                      value={extraAmount}
                      onChange={(e) => {
                        setExtraAmount(e.target.value);
                        setAmountEdited(false);
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={addExtraFee}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 6,
                      border: '1px solid #1e3a5f',
                      background: '#ffffff',
                      color: '#1e3a5f',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    + Add fee
                  </button>
                </div>

                {extraFees.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                    {extraFees.map((f) => (
                      <span
                        key={f.key}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: '#dbeafe',
                          color: '#1e3a8a',
                          fontSize: 13,
                          fontWeight: 500,
                        }}
                      >
                        + {effectivePayStudentIds.length > 1 ? `${f.student_name} · ` : ''}
                        {f.name}: {inr(f.amount)}
                        <button
                          type="button"
                          onClick={() => removeExtraFee(f.key)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#1e3a8a',
                            fontWeight: 700,
                            cursor: 'pointer',
                            padding: 0,
                          }}
                          title="Remove"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 8,
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 14, color: '#166534', marginBottom: 8 }}>
                Immediate Concession / Discount &amp; Payable Summary
              </div>

              <div className="row" style={{ alignItems: 'flex-end', gap: 10 }}>
                <label className="f">
                  Concession / Discount (₹)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    max={grossPayable > 0 ? grossPayable : undefined}
                    placeholder="0"
                    value={concessionAmount}
                    onChange={(e) => {
                      setConcessionAmount(e.target.value);
                      setAmountEdited(false);
                    }}
                  />
                </label>

                <label className="f" style={{ flex: 1 }}>
                  Concession reason (optional)
                  <input
                    placeholder="e.g. Sibling discount / Director approval"
                    value={concessionReason}
                    onChange={(e) => setConcessionReason(e.target.value)}
                  />
                </label>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 16,
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid #bbf7d0',
                  fontSize: 14,
                }}
              >
                <div>
                  <span className="muted">Month + Back Dues:</span>{' '}
                  <strong>
                    {inr(
                      selectedMonthBaseDue +
                        (includeBackDues ? earlierBackDueForSelectedMonth : 0)
                    )}
                  </strong>
                </div>
                <div>
                  <span className="muted">+ Extra Fees:</span>{' '}
                  <strong>{inr(totalExtraFees)}</strong>
                </div>
                <div>
                  <span className="muted">− Concession:</span>{' '}
                  <strong style={{ color: '#15803d' }}>{inr(validConcession)}</strong>
                </div>
                <div style={{ fontSize: 15 }}>
                  <span className="muted">= Net Amount to Collect:</span>{' '}
                  <strong style={{ color: '#1e3a5f' }}>{inr(netPayableAfterConcession)}</strong>
                </div>
              </div>
            </div>

            <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
              <label className="f">
                Actual money given by parent (₹)
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    max={netPayableAfterConcession > 0 ? netPayableAfterConcession : undefined}
                    value={amount}
                    onChange={(e) => {
                      setAmountEdited(true);
                      setAmount(e.target.value);
                    }}
                  />
                  {amountEdited && netPayableAfterConcession > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAmountEdited(false);
                        setAmount(String(netPayableAfterConcession));
                      }}
                      style={{
                        padding: '0 10px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        fontSize: 12,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                      title="Reset to full Net Amount to Collect"
                    >
                      Full ({inr(netPayableAfterConcession)})
                    </button>
                  )}
                </div>
              </label>

              <label className="f">
                Mode
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                </select>
              </label>

              <label className="f">
                Collected by
                <select required value={account} onChange={(e) => setAccount(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {remainingBalanceAfterPayment > 0 && (
              <p style={{ fontSize: 13, color: '#b45309', marginTop: 6 }}>
                Remaining balance left due for {monthLabel(selectedMonth)} after this payment:{' '}
                <strong>{inr(remainingBalanceAfterPayment)}</strong>
              </p>
            )}

            <div className="row" style={{ marginTop: 8 }}>
              {mode === 'upi' && (
                <label className="f">
                  UPI reference
                  <input value={ref} onChange={(e) => setRef(e.target.value)} />
                </label>
              )}
              <label className="f" style={{ flex: 1 }}>
                Notes
                <input value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
              <button
                className="btn"
                disabled={busy || (netPayableAfterConcession <= 0 && validConcession <= 0)}
              >
                {busy
                  ? 'Saving…'
                  : actualMoneyGiven === 0 && validConcession > 0
                  ? 'Apply 100% Concession'
                  : 'Record payment'}
              </button>
            </div>
            {msg && <p style={{ color: '#15803d', fontWeight: 600, marginTop: 8 }}>{msg}</p>}
            {err && <p className="err">{err}</p>}
          </form>
        </>
      )}
    </div>
  );
}