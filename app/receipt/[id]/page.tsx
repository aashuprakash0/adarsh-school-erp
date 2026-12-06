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
  const admNo = student.admission_no || '';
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
    `Student: *${studentName}*${classLine ? ` | Class: ${classLine}` : ''} | Adm No: ${admNo}`,
    student.guardian_name
      ? `Parent: ${student.guardian_name}${student.phone ? ` | Mobile: ${student.phone}` : ''}`
      : '',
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

  async function buildReceiptPdf(): Promise<jsPDF> {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 16;
    const contentW = pageW - margin * 2;
    let y = 16;

    // School Logo
    const logo = await loadImageDataUrl('/logo.png');
    if (logo) {
      const drawH = 16;
      const drawW = Math.min(36, drawH * (logo.width / logo.height || 1));
      doc.addImage(logo.dataUrl, 'PNG', (pageW - drawW) / 2, y, drawW, drawH);
      y += drawH + 4;
    }

    // Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text('ADARSH AVASIYA SCHOOL', pageW / 2, y + 4, { align: 'center' });
    y += 8.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Laukahi, Madhubani (Bihar) - 847108', pageW / 2, y + 2, { align: 'center' });
    y += 6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 58, 95);
    doc.text('Fee Receipt', pageW / 2, y + 2, { align: 'center' });
    y += 7;

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
    y += 6.5;

    // Receipt No & Date
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.text('Receipt No: ', margin, y);
    doc.setFont('helvetica', 'bold');
    doc.text(String(receipt.receipt_no), margin + 21, y);

    doc.setFont('helvetica', 'normal');
    doc.text(`Date: ${when}`, pageW - margin, y, { align: 'right' });
    y += 7;

    // Student Box
    const boxLines: string[] = [
      `Student: ${studentName}   |   Class: ${classLine || '-'}   |   Adm No: ${admNo}`,
    ];
    if (student.guardian_name || student.phone) {
      boxLines.push(
        `Parent / Guardian: ${student.guardian_name || '-'}   |   Mobile: ${student.phone || '-'}`
      );
    }
    if (fullAddress) {
      boxLines.push(`Address: ${fullAddress}`);
    }
    const boxH = boxLines.length * 5.8 + 6;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'F');

    let boxY = y + 6;
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    boxLines.forEach((line, idx) => {
      doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
      const wrapped = doc.splitTextToSize(line, contentW - 8);
      doc.text(wrapped, margin + 4, boxY);
      boxY += wrapped.length * 5.5;
    });
    y += boxH + 7;

    // Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Fee Head', margin + 3, y + 5.5);
    doc.text('Month', margin + 92, y + 5.5);
    doc.text('Amount', pageW - margin - 3, y + 5.5, { align: 'right' });
    y += 8;

    // Fee Rows
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    allocs.forEach((a) => {
      if (y > 245) {
        doc.addPage();
        y = 20;
      }
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y + 7.5, pageW - margin, y + 7.5);
      doc.setTextColor(30, 41, 59);
      const label =
        isFamilyReceipt && a.student_name
          ? `${a.student_name} (${a.class_name || ''}) - ${a.fee_head_name}`
          : String(a.fee_head_name || 'Fee');
      doc.text(label, margin + 3, y + 5.2);
      doc.text(a.period ? monthLabel(a.period) : '-', margin + 92, y + 5.2);
      doc.text(pdfCurrency(a.amount), pageW - margin - 3, y + 5.2, { align: 'right' });
      y += 8;
    });

    // Total Received Row
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Total Received', margin + 3, y + 6);
    doc.text(pdfCurrency(receipt.amount), pageW - margin - 3, y + 6, { align: 'right' });
    y += 9;

    // Remaining Dues Row (Rendered ONLY if remainingDue > 0)
    if (hasRemainingDue) {
      doc.setFillColor(254, 242, 242);
      doc.rect(margin, y, contentW, 9, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(185, 28, 28);
      doc.text('Remaining Dues (Balance Due)', margin + 3, y + 6);
      doc.text(pdfCurrency(remainingDue), pageW - margin - 3, y + 6, { align: 'right' });
      y += 9;
    }

    y += 6;

    // Payment Mode & Notes
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Mode: ${String(receipt.payment_mode || '').toUpperCase()}${
        receipt.reference ? ` (Ref: ${receipt.reference})` : ''
      }`,
      margin,
      y
    );
    y += 5.5;

    if (receipt.notes) {
      doc.setTextColor(100, 116, 139);
      const noteLines = doc.splitTextToSize(`Note: ${receipt.notes}`, contentW);
      doc.text(noteLines, margin, y);
      y += noteLines.length * 5 + 3;
    }

    y += 5;

    // Two Digital Signature Boxes (Cashier + Principal)
    const boxGap = 6;
    const sigBoxW = (contentW - boxGap) / 2;
    const sigBoxH = 26;

    // Left Box: Digitally Signed by Cashier
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(34, 197, 94);
    doc.roundedRect(margin, y, sigBoxW, sigBoxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(21, 128, 61);
    doc.text('DIGITALLY SIGNED BY CASHIER', margin + 3.5, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Collector: ${collectorName}`, margin + 3.5, y + 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(`Date & Time: ${when} (IST)`, margin + 3.5, y + 15.5);
    doc.text(`Receipt Ref: ${receipt.receipt_no}`, margin + 3.5, y + 20.5);

    // Right Box: Principal / Authorized Sign
    const rightX = margin + sigBoxW + boxGap;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(59, 130, 246);
    doc.roundedRect(rightX, y, sigBoxW, sigBoxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(29, 78, 216);
    doc.text('PRINCIPAL / AUTHORIZED SIGN', rightX + 3.5, y + 5.5);

    const pSign = await loadImageDataUrl('/principal-sign.png');
    if (pSign) {
      doc.addImage(pSign.dataUrl, 'PNG', rightX + sigBoxW - 28, y + 7, 24, 10);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Adarsh Avasiya School', rightX + 3.5, y + 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Laukahi, Madhubani (Bihar)', rightX + 3.5, y + 15.5);
    doc.text(`Timestamp: ${when}`, rightX + 3.5, y + 20.5);

    y += sigBoxH + 6;

    // Outer Border
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin - 4, 12, contentW + 8, y - 10);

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

      <div className="receipt">
        {logoAvailable && (
          <div style={{ textAlign: 'center', marginBottom: 6 }}>
            <img
              src="/logo.png"
              alt="Adarsh Avasiya School Logo"
              onError={() => setLogoAvailable(false)}
              style={{ maxHeight: 68, width: 'auto', display: 'inline-block' }}
            />
          </div>
        )}
        <h2
          style={{
            textAlign: 'center',
            marginBottom: 2,
            fontSize: 22,
            textTransform: 'uppercase',
          }}
        >
          ADARSH AVASIYA SCHOOL
        </h2>
        <p style={{ textAlign: 'center', margin: '0 0 4px', fontSize: 13 }} className="muted">
          Laukahi, Madhubani (Bihar) - 847108
        </p>
        <p
          style={{
            textAlign: 'center',
            margin: '0 0 12px',
            fontWeight: 700,
            color: '#1e3a5f',
          }}
        >
          Fee Receipt
        </p>

        <div
          className="row"
          style={{ justifyContent: 'space-between', marginBottom: 10, fontSize: 14 }}
        >
          <span>
            Receipt No: <strong>{receipt.receipt_no}</strong>
          </span>
          <span>Date: {when}</span>
        </div>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 6,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            marginBottom: 12,
            lineHeight: 1.65,
          }}
        >
          <div>
            <strong>Student:</strong> <strong>{student.name}</strong> · Class:{' '}
            <strong>{classLine || '—'}</strong> · Adm No: <strong>{student.admission_no}</strong>
          </div>
          {student.guardian_name && (
            <div>
              <strong>Parent / Guardian:</strong> {student.guardian_name}
            </div>
          )}
          {student.phone && (
            <div>
              <strong>Mobile:</strong> {student.phone}
            </div>
          )}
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

        <p style={{ marginTop: 10 }}>
          Mode: <strong>{String(receipt.payment_mode || '').toUpperCase()}</strong>
          {receipt.reference ? ` (${receipt.reference})` : ''}
        </p>
        {receipt.notes && <p className="muted">Note: {receipt.notes}</p>}

        {/* Two Digital Signature Stamps */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 10,
            marginTop: 16,
          }}
        >
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1.5px solid #22c55e',
              background: '#f0fdf4',
              fontSize: 12.5,
              lineHeight: 1.5,
            }}
          >
            <div style={{ fontWeight: 700, color: '#15803d', marginBottom: 2 }}>
              ✓ DIGITALLY SIGNED BY CASHIER
            </div>
            <div>
              <strong>Collector: {collectorName}</strong>
            </div>
            <div style={{ color: '#334155' }}>Date &amp; Time: {when} (IST)</div>
            <div style={{ color: '#475569' }}>Receipt Ref: {receipt.receipt_no}</div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1.5px solid #3b82f6',
              background: '#f8fafc',
              fontSize: 12.5,
              lineHeight: 1.5,
              position: 'relative',
            }}
          >
            <div style={{ fontWeight: 700, color: '#1d4ed8', marginBottom: 2 }}>
              ✓ PRINCIPAL / AUTHORIZED SIGN
            </div>
            {principalSignAvailable && (
              <img
                src="/principal-sign.png"
                alt="Principal Sign"
                onError={() => setPrincipalSignAvailable(false)}
                style={{
                  maxHeight: 28,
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