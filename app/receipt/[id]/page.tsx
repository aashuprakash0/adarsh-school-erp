'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { jsPDF } from 'jspdf';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel } from '@/lib/format';
import { formatWhatsAppPhone } from '@/lib/whatsapp';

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

async function loadImageDataUrl(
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

export default function Receipt() {
  const { id } = useParams<{ id: string }>();
  const autoPdfTriggered = useRef(false);
  const [receipt, setReceipt] = useState<any>(null);
  const [logoAvailable, setLogoAvailable] = useState(true);
  const [principalSignAvailable, setPrincipalSignAvailable] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [err, setErr] = useState('');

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
      setReceipt(data);
    })();
  }, [id]);

  // Auto-download PDF if parent opened ?pdf=1 link from WhatsApp
  useEffect(() => {
    if (!receipt || autoPdfTriggered.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('pdf') === '1') {
      autoPdfTriggered.current = true;
      handleDownloadPdf();
    }
  }, [receipt]);

  if (err) return <p className="err">{err}</p>;
  if (!receipt) return <p>Loading receipt…</p>;

  const student = receipt.student || {};
  const allocs: any[] = receipt.allocations || [];
  const remainingDue = Number(receipt.remaining_due || 0);
  const hasRemainingDue = remainingDue > 0.009;

  const uniqueStudentIds = Array.from(new Set(allocs.map((a) => a.student_id).filter(Boolean)));
  const isFamilyReceipt = uniqueStudentIds.length > 1;

  const when = new Date(receipt.paid_at).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
  });
  const studentName = student.name || 'Student';
  const rollNo = student.roll_no ? String(student.roll_no) : '—';
  const admNo = student.admission_no || '—';
  const classLine = `${student.class_name || ''} ${student.section || ''}`.trim();
  const fullAddress = [student.address, student.area].filter(Boolean).join(', ');
  const collectorName = receipt.collector_name || 'Authorized Cashier';
  const safeFileName = `${receipt.receipt_no}_${studentName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://adarsh-school-erp-3x2q.vercel.app';
  const pdfLink = `${origin}/receipt/${receipt.id}?pdf=1`;

  const waText = [
    `*ADARSH AVASIYA SCHOOL*`,
    `Laukahi, Madhubani (Bihar) - 847108`,
    `*Fee Receipt*`,
    `Receipt No: *${receipt.receipt_no}* | Date: ${when}`,
    `Student: *${studentName}* | Class: *${classLine || '—'}*`,
    `Roll No: ${rollNo} | Adm No: ${admNo}`,
    `Father's Name: ${student.guardian_name || '—'} | Mobile No: ${student.phone || '—'}`,
    fullAddress ? `Address: ${fullAddress}` : '',
    ...allocs.map((a) => {
      const prefix = isFamilyReceipt && a.student_name ? `${a.student_name} - ` : '';
      return `• ${prefix}${a.fee_head_name}${
        a.period ? ` (${monthLabel(a.period)})` : ''
      }: ${inr(a.amount)}`;
    }),
    `*Total Received: ${inr(receipt.amount)}* (${String(receipt.payment_mode || '').toUpperCase()})`,
    hasRemainingDue ? `*Remaining Dues (Balance Due): ${inr(remainingDue)}*` : '',
    receipt.notes ? `Note: ${receipt.notes}` : '',
    ``,
    `Download Official PDF Receipt:`,
    pdfLink,
  ]
    .filter((line, idx, arr) => line !== '' || (arr[idx - 1] !== '' && idx < arr.length - 1))
    .join('\n');

  const waPhone = formatWhatsAppPhone(student.phone);
  const waUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waText)}`
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  // Generates a compact 1/4 A4 (A6: 105mm x 148mm) PDF receipt
  async function buildReceiptPdf(): Promise<jsPDF> {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a6' });
    const pageW = doc.internal.pageSize.getWidth(); // 105mm
    const margin = 5;
    const contentW = pageW - margin * 2; // 95mm
    let y = 5.5;

    // School Logo
    const logo = await loadImageDataUrl('/logo.png');
    if (logo) {
      const drawH = 8.5;
      const drawW = Math.min(19, drawH * (logo.width / logo.height || 1));
      doc.addImage(logo.dataUrl, 'PNG', (pageW - drawW) / 2, y, drawW, drawH);
      y += drawH + 1.8;
    }

    // School Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('ADARSH AVASIYA SCHOOL', pageW / 2, y + 2.5, { align: 'center' });
    y += 4.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text('Laukahi, Madhubani (Bihar) - 847108', pageW / 2, y + 1.5, { align: 'center' });
    y += 3.8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 58, 95);
    doc.text('Fee Receipt', pageW / 2, y + 1.5, { align: 'center' });
    y += 3.8;

    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, pageW - margin, y);
    y += 3.8;

    // Receipt No & Date
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.text('Receipt No: ', margin, y);
    doc.setFont('helvetica', 'bold');
    doc.text(String(receipt.receipt_no), margin + 15.5, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(`Date: ${when}`, pageW - margin, y, { align: 'right' });
    y += 3.5;

    // Student Info Box (4 organized rows)
    const boxLines: string[] = [
      `Student: ${studentName}   |   Class: ${classLine || '-'}`,
      `Roll No: ${student.roll_no || '-'}   |   Adm No: ${admNo}`,
      `Father's Name: ${student.guardian_name || '-'}   |   Mobile No: ${student.phone || '-'}`,
    ];
    if (fullAddress) {
      boxLines.push(`Address: ${fullAddress}`);
    }
    const boxH = boxLines.length * 3.6 + 2.8;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, contentW, boxH, 1.5, 1.5, 'F');

    let boxY = y + 3.6;
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    boxLines.forEach((line, idx) => {
      doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
      const wrapped = doc.splitTextToSize(line, contentW - 4);
      doc.text(wrapped, margin + 2, boxY);
      boxY += wrapped.length * 3.5;
    });
    y += boxH + 3.2;

    // Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, 4.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text('Fee Head', margin + 2, y + 3.4);
    doc.text('Month', margin + 54, y + 3.4);
    doc.text('Amount', pageW - margin - 2, y + 3.4, { align: 'right' });
    y += 4.8;

    // Fee Rows
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    allocs.forEach((a) => {
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y + 4.6, pageW - margin, y + 4.6);
      doc.setTextColor(30, 41, 59);
      const label =
        isFamilyReceipt && a.student_name
          ? `${a.student_name} (${a.class_name || ''}) - ${a.fee_head_name}`
          : String(a.fee_head_name || 'Fee');
      doc.text(label.slice(0, 34), margin + 2, y + 3.3);
      doc.text(a.period ? monthLabel(a.period) : '-', margin + 54, y + 3.3);
      doc.text(pdfCurrency(a.amount), pageW - margin - 2, y + 3.3, { align: 'right' });
      y += 4.8;
    });

    // Total Received Row
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, 5.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text('Total Received', margin + 2, y + 3.6);
    doc.text(pdfCurrency(receipt.amount), pageW - margin - 2, y + 3.6, { align: 'right' });
    y += 5.2;

    // Remaining Dues Row (ONLY if remainingDue > 0)
    if (hasRemainingDue) {
      doc.setFillColor(254, 242, 242);
      doc.rect(margin, y, contentW, 5.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(185, 28, 28);
      doc.text('Remaining Dues (Balance Due)', margin + 2, y + 3.6);
      doc.text(pdfCurrency(remainingDue), pageW - margin - 2, y + 3.6, { align: 'right' });
      y += 5.2;
    }

    y += 3.2;

    // Payment Mode & Notes
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Mode: ${String(receipt.payment_mode || '').toUpperCase()}${
        receipt.reference ? ` (Ref: ${receipt.reference})` : ''
      }`,
      margin,
      y
    );
    y += 3.5;

    if (receipt.notes) {
      doc.setTextColor(100, 116, 139);
      const noteLines = doc.splitTextToSize(`Note: ${receipt.notes}`, contentW);
      doc.text(noteLines, margin, y);
      y += noteLines.length * 3.4 + 1;
    }

    y += 2;

    // Two Compact Digital Signature Boxes
    const boxGap = 3;
    const sigBoxW = (contentW - boxGap) / 2;
    const sigBoxH = 17;

    // Left Box: Cashier
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(34, 197, 94);
    doc.roundedRect(margin, y, sigBoxW, sigBoxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(21, 128, 61);
    doc.text('DIGITALLY SIGNED BY CASHIER', margin + 2, y + 3.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(15, 23, 42);
    doc.text(`Collector: ${collectorName}`, margin + 2, y + 7.1);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Date: ${when}`, margin + 2, y + 10.5);
    doc.text(`Ref: ${receipt.receipt_no}`, margin + 2, y + 13.9);

    // Right Box: Principal
    const rightX = margin + sigBoxW + boxGap;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(59, 130, 246);
    doc.roundedRect(rightX, y, sigBoxW, sigBoxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(29, 78, 216);
    doc.text('PRINCIPAL / AUTHORIZED SIGN', rightX + 2, y + 3.6);

    const pSign = await loadImageDataUrl('/principal-sign.png');
    if (pSign) {
      doc.addImage(pSign.dataUrl, 'PNG', rightX + sigBoxW - 15, y + 4.6, 13, 5.5);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(15, 23, 42);
    doc.text('Adarsh Avasiya School', rightX + 2, y + 7.1);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Laukahi, Madhubani (Bihar)', rightX + 2, y + 10.5);
    doc.text(`Time: ${when}`, rightX + 2, y + 13.9);

    y += sigBoxH + 3;

    // Outer Border
    doc.setDrawColor(148, 163, 184);
    doc.rect(3.5, 3.5, pageW - 7, y - 1);

    return doc;
  }

  async function handleDownloadPdf() {
    setPdfBusy(true);
    setShareNote('');
    try {
      const doc = await buildReceiptPdf();
      doc.save(safeFileName);
    } finally {
      setPdfBusy(false);
    }
  }

  async function handleSharePdfWhatsApp() {
    setPdfBusy(true);
    setShareNote('');
    try {
      const doc = await buildReceiptPdf();
      const pdfBlob = doc.output('blob');
      const pdfFile = new File([pdfBlob], safeFileName, { type: 'application/pdf' });

      const nav = navigator as any;
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

      if (isMobile && nav.canShare && nav.canShare({ files: [pdfFile] })) {
        await nav.share({
          title: `${receipt.receipt_no} - Adarsh Avasiya School`,
          text: waText,
          files: [pdfFile],
        });
        return;
      }

      doc.save(safeFileName);
      setShareNote(
        `PDF "${safeFileName}" downloaded — attach it or send the auto-download PDF link in the WhatsApp chat that opened.`
      );
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        setErr(e?.message || 'Could not generate PDF.');
      }
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div>
      {/* Compact 1/4 A4 (100mm x ~115mm) Print Layout */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 4mm;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          nav, .nav, .noprint {
            display: none !important;
          }
          .receipt.quarter-a4 {
            width: 100mm !important;
            max-width: 100mm !important;
            margin: 0 !important;
            padding: 3mm 3.5mm !important;
            border: 1px solid #64748b !important;
            box-shadow: none !important;
            font-size: 7.5pt !important;
            line-height: 1.25 !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .receipt.quarter-a4 .rcp-logo-wrap {
            margin-bottom: 2px !important;
          }
          .receipt.quarter-a4 .rcp-logo {
            max-height: 28px !important;
          }
          .receipt.quarter-a4 .rcp-school {
            font-size: 11pt !important;
            margin-bottom: 1px !important;
          }
          .receipt.quarter-a4 .rcp-addr {
            font-size: 7pt !important;
            margin-bottom: 1px !important;
          }
          .receipt.quarter-a4 .rcp-title {
            font-size: 8pt !important;
            margin-bottom: 5px !important;
          }
          .receipt.quarter-a4 .rcp-meta {
            font-size: 7.2pt !important;
            margin-bottom: 4px !important;
          }
          .receipt.quarter-a4 .rcp-box {
            padding: 4px 6px !important;
            margin-bottom: 5px !important;
            font-size: 7.2pt !important;
            line-height: 1.32 !important;
          }
          .receipt.quarter-a4 table {
            font-size: 7.2pt !important;
            margin: 0 !important;
          }
          .receipt.quarter-a4 th,
          .receipt.quarter-a4 td {
            padding: 2.5px 4px !important;
          }
          .receipt.quarter-a4 .rcp-mode {
            margin: 4px 0 2px !important;
            font-size: 7.2pt !important;
          }
          .receipt.quarter-a4 .rcp-sigs {
            gap: 4px !important;
            margin-top: 6px !important;
          }
          .receipt.quarter-a4 .rcp-sig-box {
            padding: 4px 5px !important;
            font-size: 6pt !important;
            line-height: 1.25 !important;
            border-width: 1px !important;
          }
          .receipt.quarter-a4 .rcp-sign-img {
            max-height: 14px !important;
          }
        }
      `}</style>

      <div className="row noprint" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => window.print()}>
          Print receipt (1/4 A4)
        </button>
        <button
          className="btn secondary"
          type="button"
          disabled={pdfBusy}
          onClick={handleDownloadPdf}
        >
          {pdfBusy ? 'Generating PDF…' : 'Download PDF (1/4 A4)'}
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
          {pdfBusy ? 'Preparing PDF…' : 'Share PDF on WhatsApp'}
        </button>
      </div>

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

      <div className="receipt quarter-a4">
        {logoAvailable && (
          <div className="rcp-logo-wrap" style={{ textAlign: 'center', marginBottom: 6 }}>
            <img
              src="/logo.png"
              alt="Adarsh Avasiya School Logo"
              className="rcp-logo"
              onError={() => setLogoAvailable(false)}
              style={{ maxHeight: 64, width: 'auto', display: 'inline-block' }}
            />
          </div>
        )}
        <h2
          className="rcp-school"
          style={{
            textAlign: 'center',
            marginBottom: 2,
            fontSize: 21,
            textTransform: 'uppercase',
          }}
        >
          ADARSH AVASIYA SCHOOL
        </h2>
        <p
          className="muted rcp-addr"
          style={{ textAlign: 'center', margin: '0 0 3px', fontSize: 13 }}
        >
          Laukahi, Madhubani (Bihar) - 847108
        </p>
        <p
          className="rcp-title"
          style={{
            textAlign: 'center',
            margin: '0 0 10px',
            fontWeight: 700,
            color: '#1e3a5f',
          }}
        >
          Fee Receipt
        </p>

        <div
          className="row rcp-meta"
          style={{ justifyContent: 'space-between', marginBottom: 8, fontSize: 14 }}
        >
          <span>
            Receipt No: <strong>{receipt.receipt_no}</strong>
          </span>
          <span>Date: {when}</span>
        </div>

        {/* 4-Row Student & Guardian Details */}
        <div
          className="rcp-box"
          style={{
            padding: '8px 10px',
            borderRadius: 6,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            marginBottom: 10,
            lineHeight: 1.6,
          }}
        >
          <div>
            <strong>Student:</strong> <strong>{student.name}</strong> ·{' '}
            <strong>Class:</strong> <strong>{classLine || '—'}</strong>
          </div>
          <div>
            <strong>Roll No:</strong> {rollNo} · <strong>Adm No:</strong>{' '}
            <strong>{admNo}</strong>
          </div>
          <div>
            <strong>Father&apos;s Name:</strong> {student.guardian_name || '—'} ·{' '}
            <strong>Mobile No:</strong> {student.phone || '—'}
          </div>
          {fullAddress && (
            <div>
              <strong>Address:</strong> {fullAddress}
            </div>
          )}
        </div>

        <table>
          <thead>
            <tr>
              <th>Fee Head</th>
              <th>Month</th>
              <th className="right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {allocs.map((a, i) => (
              <tr key={i}>
                <td>
                  {isFamilyReceipt && a.student_name
                    ? `${a.student_name} (${a.class_name || ''}) — ${a.fee_head_name}`
                    : a.fee_head_name}
                </td>
                <td>{a.period ? monthLabel(a.period) : ''}</td>
                <td className="right">{inr(a.amount)}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={2}>
                <strong>Total Received</strong>
              </td>
              <td className="right">
                <strong>{inr(receipt.amount)}</strong>
              </td>
            </tr>
            {hasRemainingDue && (
              <tr style={{ background: '#fef2f2' }}>
                <td colSpan={2}>
                  <strong style={{ color: '#b91c1c' }}>
                    Remaining Dues (Balance Due)
                  </strong>
                </td>
                <td className="right">
                  <strong style={{ color: '#b91c1c' }}>{inr(remainingDue)}</strong>
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <p className="rcp-mode" style={{ marginTop: 8 }}>
          Mode: <strong>{String(receipt.payment_mode || '').toUpperCase()}</strong>
          {receipt.reference ? ` (${receipt.reference})` : ''}
        </p>
        {receipt.notes && <p className="muted" style={{ margin: '2px 0' }}>Note: {receipt.notes}</p>}

        {/* Two Digital Signature Stamps */}
        <div
          className="rcp-sigs"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            marginTop: 12,
          }}
        >
          <div
            className="rcp-sig-box"
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              border: '1.5px solid #22c55e',
              background: '#f0fdf4',
              fontSize: 12,
              lineHeight: 1.45,
            }}
          >
            <div style={{ fontWeight: 700, color: '#15803d', marginBottom: 1 }}>
              ✓ DIGITALLY SIGNED BY CASHIER
            </div>
            <div>
              <strong>Collector: {collectorName}</strong>
            </div>
            <div style={{ color: '#334155' }}>Date &amp; Time: {when} (IST)</div>
            <div style={{ color: '#475569' }}>Receipt Ref: {receipt.receipt_no}</div>
          </div>

          <div
            className="rcp-sig-box"
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              border: '1.5px solid #3b82f6',
              background: '#f8fafc',
              fontSize: 12,
              lineHeight: 1.45,
            }}
          >
            <div style={{ fontWeight: 700, color: '#1d4ed8', marginBottom: 1 }}>
              ✓ PRINCIPAL / AUTHORIZED SIGN
            </div>
            {principalSignAvailable && (
              <img
                src="/principal-sign.png"
                alt="Principal Sign"
                className="rcp-sign-img"
                onError={() => setPrincipalSignAvailable(false)}
                style={{
                  maxHeight: 24,
                  width: 'auto',
                  display: 'block',
                  margin: '2px 0',
                }}
              />
            )}
            <div>
              <strong>Adarsh Avasiya School</strong>
            </div>
            <div style={{ color: '#334155' }}>Laukahi, Madhubani (Bihar)</div>
            <div style={{ color: '#475569' }}>Timestamp: {when}</div>
          </div>
        </div>
      </div>
    </div>
  );
}