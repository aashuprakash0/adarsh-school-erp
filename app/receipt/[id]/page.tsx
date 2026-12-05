'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { jsPDF } from 'jspdf';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel } from '@/lib/format';

const SCHOOL_NAME = 'ADARSH AVASIYA SCHOOL';
const SCHOOL_ADDRESS = 'Laukahi, Madhubani (Bihar) - 847108';

function pdfCurrency(val: number | string) {
  const num = Number(val || 0);
  return (
    'Rs. ' +
    num.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function formatWhatsAppPhone(rawPhone?: string | null): string {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return '';
}

async function loadLogoDataUrl(
  src: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function getCoveredStudents(receiptData: any) {
  const allocs: any[] = receiptData?.allocations || [];
  const distinctMap = new Map<string, any>();

  // Put primary student first if present in allocations
  if (receiptData?.student?.id) {
    const primaryInAlloc = allocs.find((a) => a.student_id === receiptData.student.id);
    if (primaryInAlloc) {
      distinctMap.set(primaryInAlloc.student_id, {
        name: primaryInAlloc.student_name,
        admission_no: primaryInAlloc.admission_no,
        section: primaryInAlloc.section,
        class_name: primaryInAlloc.class_name,
      });
    }
  }

  for (const a of allocs) {
    if (a.student_id && !distinctMap.has(a.student_id)) {
      distinctMap.set(a.student_id, {
        name: a.student_name,
        admission_no: a.admission_no,
        section: a.section,
        class_name: a.class_name,
      });
    }
  }

  if (distinctMap.size > 0) {
    return Array.from(distinctMap.values());
  }
  return receiptData?.student ? [receiptData.student] : [];
}

export default function Receipt() {
  const { id } = useParams<{ id: string }>();
  const [p, setP] = useState<any>(null);
  const [logoAvailable, setLogoAvailable] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [autoDownloaded, setAutoDownloaded] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [err, setErr] = useState('');
  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('get_receipt_by_id', {
        p_receipt_id: id,
      });
      if (error) {
        setErr(error.message);
        return;
      }
      if (!data) {
        setErr('Receipt not found.');
        return;
      }
      setP(data);
    })();
  }, [id]);

  async function buildReceiptPdf(receiptData: any): Promise<{ doc: jsPDF; fileName: string }> {
    const allocs: any[] = receiptData.allocations || [];
    const coveredStudents = getCoveredStudents(receiptData);
    const hasMultipleStudents = coveredStudents.length > 1;

    const st = receiptData.student || {};
    const primaryName = st.name || 'Student';
    const fullAddress = [st.address, st.area].filter(Boolean).join(', ');
    const when = new Date(receiptData.paid_at).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
    });

    const fileName = `${receiptData.receipt_no}_${primaryName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 16;
    const contentW = pageW - margin * 2;
    let y = 15;

    // 1. Centered Logo
    const logo = await loadLogoDataUrl('/logo.png');
    if (logo) {
      const maxH = 19;
      const ratio = logo.width / logo.height || 1;
      const drawH = maxH;
      const drawW = Math.min(40, drawH * ratio);
      doc.addImage(logo.dataUrl, 'PNG', (pageW - drawW) / 2, y, drawW, drawH);
      y += drawH + 4;
    }

    // 2. Centered Big School Header + School Address + Fee Receipt Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(15, 23, 42);
    doc.text(SCHOOL_NAME, pageW / 2, y + 5, { align: 'center' });
    y += 10;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    doc.text(SCHOOL_ADDRESS, pageW / 2, y + 2, { align: 'center' });
    y += 7;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 58, 95);
    doc.text('Fee Receipt', pageW / 2, y + 2, { align: 'center' });
    y += 6;

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageW - margin, y);
    y += 6.5;

    // 3. Receipt No & Date Row
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'normal');
    doc.text('Receipt No: ', margin, y);
    doc.setFont('helvetica', 'bold');
    doc.text(String(receiptData.receipt_no), margin + 21, y);

    doc.setFont('helvetica', 'normal');
    doc.text(`Date: ${when}`, pageW - margin, y, { align: 'right' });
    y += 6.5;

    // 4. Organized Student(s) & Parent Info Box (each student on its own line)
    const studentLines = coveredStudents.map((s: any, idx: number) => {
      const cls = `${s.class_name || ''} ${s.section || ''}`.trim() || '-';
      const prefix = hasMultipleStudents ? `Student ${idx + 1}: ` : 'Student: ';
      return `${prefix}${s.name}   |   Class: ${cls}   |   Adm No: ${s.admission_no || '-'}`;
    });

    const parentLines: string[] = [
      `Parent / Guardian: ${st.guardian_name || '-'}`,
      `Mobile: ${st.phone || '-'}`,
      `Address: ${fullAddress || '-'}`,
    ];

    const allBoxLines = [...studentLines, ...parentLines];
    let totalWrapped = 0;
    allBoxLines.forEach((line) => {
      totalWrapped += doc.splitTextToSize(line, contentW - 8).length;
    });
    const boxH = totalWrapped * 5.6 + (hasMultipleStudents ? 9 : 7);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD');

    let boxY = y + 6;
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);

    studentLines.forEach((line: string) => {
      doc.setFont('helvetica', 'bold');
      const wrapped = doc.splitTextToSize(line, contentW - 8);
      doc.text(wrapped, margin + 4, boxY);
      boxY += wrapped.length * 5.6;
    });

    // Subtle divider between student lines and parent details
    doc.setDrawColor(226, 232, 240);
    doc.line(margin + 4, boxY - 1.5, pageW - margin - 4, boxY - 1.5);
    boxY += 3;

    doc.setTextColor(51, 65, 85);
    parentLines.forEach((line: string) => {
      doc.setFont('helvetica', 'normal');
      const wrapped = doc.splitTextToSize(line, contentW - 8);
      doc.text(wrapped, margin + 4, boxY);
      boxY += wrapped.length * 5.6;
    });

    y += boxH + 7;

    // 5. Fee Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    if (hasMultipleStudents) {
      doc.text('Student (Class)', margin + 3, y + 5.5);
      doc.text('Fee Head', margin + 62, y + 5.5);
      doc.text('Month', margin + 114, y + 5.5);
      doc.text('Amount', pageW - margin - 3, y + 5.5, { align: 'right' });
    } else {
      doc.text('Fee Head', margin + 3, y + 5.5);
      doc.text('Month', margin + 88, y + 5.5);
      doc.text('Amount', pageW - margin - 3, y + 5.5, { align: 'right' });
    }
    y += 8;

    // 6. Fee Table Rows
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    allocs.forEach((a: any) => {
      if (y > 265) {
        doc.addPage();
        y = 20;
      }
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y + 7.5, pageW - margin, y + 7.5);
      doc.setTextColor(30, 41, 59);
      if (hasMultipleStudents) {
        const cls = `${a.class_name || ''} ${a.section || ''}`.trim();
        const stLabel = a.student_name ? `${a.student_name} (${cls})` : '-';
        doc.text(stLabel, margin + 3, y + 5.2);
        doc.text(String(a.fee_head_name || 'Fee'), margin + 62, y + 5.2);
        doc.text(a.period ? monthLabel(a.period) : '-', margin + 114, y + 5.2);
      } else {
        doc.text(String(a.fee_head_name || 'Fee'), margin + 3, y + 5.2);
        doc.text(a.period ? monthLabel(a.period) : '-', margin + 88, y + 5.2);
      }
      doc.text(pdfCurrency(a.amount), pageW - margin - 3, y + 5.2, { align: 'right' });
      y += 8;
    });

    // 7. Total Row
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Total Received', margin + 3, y + 6);
    doc.text(pdfCurrency(receiptData.amount), pageW - margin - 3, y + 6, { align: 'right' });
    y += 14;

    // 8. Payment Mode, Collector & Notes
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Payment Mode: ${String(receiptData.payment_mode || '').toUpperCase()}${
        receiptData.reference ? ` (Ref: ${receiptData.reference})` : ''
      }`,
      margin,
      y
    );
    y += 5.5;
    doc.text(`Collected By: ${receiptData.collector_name || '-'}`, margin, y);
    y += 6;

    if (receiptData.notes) {
      doc.setTextColor(100, 116, 139);
      const noteLines = doc.splitTextToSize(`Note: ${receiptData.notes}`, contentW);
      doc.text(noteLines, margin, y);
      y += noteLines.length * 5 + 4;
    }

    // 9. Authorized Signature
    y += 10;
    doc.setDrawColor(148, 163, 184);
    doc.line(pageW - margin - 52, y, pageW - margin, y);
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Authorized Signature', pageW - margin - 26, y + 4.5, { align: 'center' });

    // Outer Frame
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin - 4, 11, contentW + 8, y - 1);

    return { doc, fileName };
  }

  useEffect(() => {
    if (!p || autoTriggeredRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('pdf') === '1') {
      autoTriggeredRef.current = true;
      (async () => {
        setPdfBusy(true);
        try {
          const { doc, fileName } = await buildReceiptPdf(p);
          doc.save(fileName);
          setAutoDownloaded(true);
        } finally {
          setPdfBusy(false);
        }
      })();
    }
  }, [p]);

  if (err) return <p className="err">{err}</p>;
  if (!p) return <p>Loading…</p>;

  const allocs: any[] = p.allocations || [];
  const when = new Date(p.paid_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const coveredStudents = getCoveredStudents(p);
  const hasMultipleStudents = coveredStudents.length > 1;

  const st = p.student || {};
  const fullAddress = [st.address, st.area].filter(Boolean).join(', ');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const autoPdfLink = `${origin}/receipt/${p.id}?pdf=1`;

  const waText = [
    `*${SCHOOL_NAME}*`,
    `${SCHOOL_ADDRESS}`,
    `*Fee Receipt*`,
    `Receipt No: *${p.receipt_no}* | Date: ${when}`,
    ...coveredStudents.map((s: any, idx: number) => {
      const cls = `${s.class_name || ''} ${s.section || ''}`.trim() || '-';
      const prefix = hasMultipleStudents ? `Student ${idx + 1}: ` : 'Student: ';
      return `${prefix}*${s.name}* | Class: ${cls} | Adm No: ${s.admission_no || '-'}`;
    }),
    `Parent: ${st.guardian_name || '-'} | Mobile: ${st.phone || '-'}`,
    ...allocs.map((a: any) => {
      const cls = `${a.class_name || ''} ${a.section || ''}`.trim();
      const prefix =
        hasMultipleStudents && a.student_name ? `${a.student_name} (${cls}) - ` : '';
      return `• ${prefix}${a.fee_head_name || 'Fee'}${
        a.period ? ` (${monthLabel(a.period)})` : ''
      }: ${inr(a.amount)}`;
    }),
    `*Total Received: ${inr(p.amount)}* (${String(p.payment_mode || '').toUpperCase()})`,
    p.notes ? `Note: ${p.notes}` : '',
    ``,
    `Download Official PDF Receipt:`,
    autoPdfLink,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  const waPhone = formatWhatsAppPhone(st.phone);
  const waUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waText)}`
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  async function handleDownloadPdf() {
    setPdfBusy(true);
    setShareNote('');
    try {
      const { doc, fileName } = await buildReceiptPdf(p);
      doc.save(fileName);
    } finally {
      setPdfBusy(false);
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(autoPdfLink);
      setShareNote(`Copied auto-download PDF link: ${autoPdfLink}`);
    } catch {
      setShareNote(`PDF link: ${autoPdfLink}`);
    }
  }

  async function handleSharePdfWhatsApp() {
    setPdfBusy(true);
    setShareNote('');
    try {
      const { doc, fileName } = await buildReceiptPdf(p);
      const pdfBlob = doc.output('blob');
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

      const nav = navigator as any;
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

      if (isMobile && nav.canShare && nav.canShare({ files: [pdfFile] })) {
        await nav.share({
          title: `${p.receipt_no} - ${SCHOOL_NAME}`,
          text: waText,
          files: [pdfFile],
        });
        return;
      }

      window.open(waUrl, '_blank', 'noopener,noreferrer');
      setShareNote(
        'WhatsApp opened with the receipt summary and the one-tap auto-download PDF link.'
      );
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        setErr(e?.message || 'Could not share receipt.');
      }
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div>
      <div className="row noprint" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => window.print()}>
          Print receipt
        </button>
        <button
          className="btn secondary"
          type="button"
          disabled={pdfBusy}
          onClick={handleDownloadPdf}
        >
          {pdfBusy ? 'Generating PDF…' : 'Download PDF'}
        </button>
        <button
          type="button"
          disabled={pdfBusy}
          onClick={handleSharePdfWhatsApp}
          style={{
            padding: '8px 14px',
            borderRadius: 6,
            border: 'none',
            background: '#16a34a',
            color: '#ffffff',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {pdfBusy ? 'Preparing…' : 'Share PDF Link on WhatsApp'}
        </button>
        <button className="btn secondary" type="button" onClick={handleCopyLink}>
          Copy PDF Link
        </button>
      </div>

      {autoDownloaded && (
        <p
          className="noprint"
          style={{
            marginTop: 8,
            padding: '8px 12px',
            borderRadius: 6,
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            color: '#1e3a8a',
            fontSize: 13,
          }}
        >
          Official PDF receipt downloaded automatically. Click <strong>Download PDF</strong> above if you need another copy.
        </p>
      )}

      {shareNote && (
        <p
          className="noprint"
          style={{
            marginTop: 8,
            padding: '8px 12px',
            borderRadius: 6,
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            fontSize: 13,
          }}
        >
          {shareNote}
        </p>
      )}

      <div className="receipt">
        {/* Centered Logo & Big School Header */}
        <div style={{ textAlign: 'center', marginBottom: 12 }}>
          {logoAvailable && (
            <div style={{ marginBottom: 6 }}>
              <img
                src="/logo.png"
                alt="Adarsh Avasiya School Logo"
                onError={() => setLogoAvailable(false)}
                style={{ maxHeight: 72, width: 'auto', display: 'inline-block' }}
              />
            </div>
          )}
          <div
            style={{
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: '0.5px',
              color: '#0f172a',
              lineHeight: 1.25,
            }}
          >
            {SCHOOL_NAME}
          </div>
          <div
            style={{
              fontSize: 13,
              color: '#334155',
              marginTop: 2,
            }}
          >
            {SCHOOL_ADDRESS}
          </div>
          <div
            style={{
              display: 'inline-block',
              marginTop: 6,
              padding: '2px 12px',
              borderRadius: 999,
              background: '#f1f5f9',
              color: '#1e3a5f',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            Fee Receipt
          </div>
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '10px 0' }} />

        {/* Receipt No & Date */}
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <span>
            Receipt No: <strong>{p.receipt_no}</strong>
          </span>
          <span>Date: {when}</span>
        </div>

        {/* Organized Student(s) & Parent Details Box */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            marginBottom: 12,
            fontSize: 14,
            lineHeight: 1.65,
          }}
        >
          {coveredStudents.map((s: any, idx: number) => {
            const cls = `${s.class_name || ''} ${s.section || ''}`.trim() || '—';
            return (
              <div key={idx} style={{ color: '#0f172a' }}>
                <span className="muted">
                  {hasMultipleStudents ? `Student ${idx + 1}: ` : 'Student: '}
                </span>
                <strong>{s.name}</strong>
                {' · '}
                <span className="muted">Class: </span>
                <strong>{cls}</strong>
                {' · '}
                <span className="muted">Adm No: </span>
                <strong>{s.admission_no || '—'}</strong>
              </div>
            );
          })}

          <div
            style={{
              borderTop: '1px solid #e2e8f0',
              marginTop: 6,
              paddingTop: 6,
              color: '#334155',
            }}
          >
            <div>
              <span className="muted">Parent / Guardian: </span>
              <strong>{st.guardian_name || '—'}</strong>
            </div>
            <div>
              <span className="muted">Mobile: </span>
              <strong>{st.phone || '—'}</strong>
            </div>
            <div>
              <span className="muted">Address: </span>
              <span>{fullAddress || '—'}</span>
            </div>
          </div>
        </div>

        {/* Fee Breakdown Table */}
        <table>
          <thead>
            <tr>
              {hasMultipleStudents && <th>Student (Class)</th>}
              <th>Fee</th>
              <th>Month</th>
              <th className="right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {allocs.map((a: any, i: number) => {
              const cls = `${a.class_name || ''} ${a.section || ''}`.trim();
              return (
                <tr key={i}>
                  {hasMultipleStudents && (
                    <td>
                      {a.student_name} ({cls})
                    </td>
                  )}
                  <td>{a.fee_head_name}</td>
                  <td>{a.period ? monthLabel(a.period) : ''}</td>
                  <td className="right">{inr(a.amount)}</td>
                </tr>
              );
            })}
            <tr>
              <td colSpan={hasMultipleStudents ? 3 : 2}>
                <strong>Total received</strong>
              </td>
              <td className="right">
                <strong>{inr(p.amount)}</strong>
              </td>
            </tr>
          </tbody>
        </table>

        <p>
          Mode: {String(p.payment_mode || '').toUpperCase()}
          {p.reference ? ` (${p.reference})` : ''}
          <br />
          Collected by: {p.collector_name}
        </p>
        {p.notes && <p className="muted">Note: {p.notes}</p>}
      </div>
    </div>
  );
}