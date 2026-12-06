'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { jsPDF } from 'jspdf';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel } from '@/lib/format';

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
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length >= 10) return `91${digits.slice(-10)}`;
  return '';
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
  const autoDownloadedRef = useRef(false);
  const [receipt, setReceipt] = useState<any>(null);
  const [logoAvailable, setLogoAvailable] = useState(true);
  const [signImgAvailable, setSignImgAvailable] = useState(true);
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

  // Auto-download PDF when parent opens WhatsApp link (?pdf=1)
  useEffect(() => {
    if (!receipt || autoDownloadedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('pdf') === '1') {
      autoDownloadedRef.current = true;
      handleDownloadPdf();
    }
  }, [receipt]);

  if (err) return <p className="err">{err}</p>;
  if (!receipt) return <p>Loading…</p>;

  const when = new Date(receipt.paid_at).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
  });
  const allocs: any[] = receipt.allocations || [];
  const collectorName = receipt.collector_name || 'Cashier';

  // Collect distinct students on this receipt (supports single student & combined siblings)
  const studentMap = new Map<
    string,
    { name: string; classLine: string; admissionNo: string }
  >();
  if (receipt.student?.id) {
    studentMap.set(receipt.student.id, {
      name: receipt.student.name,
      classLine: `${receipt.student.class_name || ''} ${receipt.student.section || ''}`.trim(),
      admissionNo: receipt.student.admission_no || '',
    });
  }
  for (const a of allocs) {
    if (a.student_id && !studentMap.has(a.student_id)) {
      studentMap.set(a.student_id, {
        name: a.student_name,
        classLine: `${a.class_name || ''} ${a.section || ''}`.trim(),
        admissionNo: a.admission_no || '',
      });
    }
  }
  const studentList = Array.from(studentMap.values());
  const isMultiStudent = studentList.length > 1;
  const primaryStudent = studentList[0] || {
    name: 'Student',
    classLine: '',
    admissionNo: '',
  };

  const fullAddress = [receipt.student?.address, receipt.student?.area]
    .filter(Boolean)
    .join(', ');
  const safeFileName = `${receipt.receipt_no}_${primaryStudent.name.replace(
    /[^a-zA-Z0-9_-]+/g,
    '_'
  )}.pdf`;

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://adarsh-school-erp-3x2q.vercel.app';
  const publicPdfLink = `${origin}/receipt/${receipt.id}?pdf=1`;

  const waText = [
    `*ADARSH AVASIYA SCHOOL*`,
    `Laukahi, Madhubani (Bihar) - 847108`,
    ``,
    `फीस रसीद / *Official Fee Receipt*`,
    `Receipt No: *${receipt.receipt_no}*`,
    `Date & Time: ${when}`,
    ...studentList.map((st, idx) =>
      isMultiStudent
        ? `Student ${idx + 1}: *${st.name}* (Class: ${st.classLine} · Adm #${st.admissionNo})`
        : `Student: *${st.name}* (Class: ${st.classLine} · Adm #${st.admissionNo})`
    ),
    ...allocs.map(
      (a) =>
        `• ${isMultiStudent ? `${a.student_name} · ` : ''}${a.fee_head_name}${
          a.period ? ` (${monthLabel(a.period)})` : ''
        }: ${inr(a.amount)}`
    ),
    `*Total Received: ${inr(receipt.amount)}* (${String(receipt.payment_mode).toUpperCase()})`,
    `Digitally Signed by: ${collectorName} (${when})`,
    receipt.notes ? `Note: ${receipt.notes}` : '',
    ``,
    `Download PDF Receipt: ${publicPdfLink}`,
  ]
    .filter(Boolean)
    .join('\n');

  const waPhone = formatWhatsAppPhone(receipt.student?.phone);
  const waUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waText)}`
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  async function buildReceiptPdf(): Promise<jsPDF> {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 16;
    const contentW = pageW - margin * 2;
    let y = 16;

    // Centered Logo
    const logo = await loadImageDataUrl('/logo.png');
    if (logo) {
      const maxH = 18;
      const ratio = logo.width / logo.height || 1;
      const drawH = maxH;
      const drawW = Math.min(40, drawH * ratio);
      doc.addImage(logo.dataUrl, 'PNG', (pageW - drawW) / 2, y, drawW, drawH);
      y += drawH + 4;
    }

    // Centered School Header & Address
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(15, 23, 42);
    doc.text('ADARSH AVASIYA SCHOOL', pageW / 2, y + 4, { align: 'center' });
    y += 9;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text('Laukahi, Madhubani (Bihar) - 847108', pageW / 2, y + 2, { align: 'center' });
    y += 6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 58, 95);
    doc.text('Fee Receipt', pageW / 2, y + 2, { align: 'center' });
    y += 6;

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageW - margin, y);
    y += 7;

    // Receipt No & Date/Time
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'normal');
    doc.text('Receipt No: ', margin, y);
    doc.setFont('helvetica', 'bold');
    doc.text(String(receipt.receipt_no), margin + 21, y);

    doc.setFont('helvetica', 'normal');
    doc.text(`Date: ${when}`, pageW - margin, y, { align: 'right' });
    y += 7;

    // Student(s) & Parent Info Box
    const boxLines: string[] = studentList.map((st, idx) =>
      isMultiStudent
        ? `Student ${idx + 1}: ${st.name}   |   Class: ${st.classLine || '-'}   |   Adm No: ${st.admissionNo}`
        : `Student: ${st.name}   |   Class: ${st.classLine || '-'}   |   Adm No: ${st.admissionNo}`
    );
    if (receipt.student?.guardian_name) {
      boxLines.push(`Parent / Guardian: ${receipt.student.guardian_name}`);
    }
    if (receipt.student?.phone) {
      boxLines.push(`Mobile: ${receipt.student.phone}`);
    }
    if (fullAddress) {
      boxLines.push(`Address: ${fullAddress}`);
    }

    const boxH = boxLines.length * 6 + 6;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'F');

    let boxY = y + 6;
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    boxLines.forEach((line, idx) => {
      doc.setFont('helvetica', idx < studentList.length ? 'bold' : 'normal');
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
    doc.text('Month', margin + 96, y + 5.5);
    doc.text('Amount', pageW - margin - 3, y + 5.5, { align: 'right' });
    y += 8;

    // Table Rows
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
      const label = isMultiStudent
        ? `${a.student_name} - ${a.fee_head_name}`
        : String(a.fee_head_name || 'Fee');
      doc.text(label, margin + 3, y + 5.2);
      doc.text(a.period ? monthLabel(a.period) : '-', margin + 96, y + 5.2);
      doc.text(pdfCurrency(a.amount), pageW - margin - 3, y + 5.2, { align: 'right' });
      y += 8;
    });

    // Total Row
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Total Received', margin + 3, y + 6);
    doc.text(pdfCurrency(receipt.amount), pageW - margin - 3, y + 6, { align: 'right' });
    y += 14;

    // Payment Mode & Notes
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Payment Mode: ${String(receipt.payment_mode).toUpperCase()}${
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

    y += 4;

    // Digital Signature Stamps (Cashier / Collector + Principal)
    const stampW = (contentW - 8) / 2;
    const stampH = 26;
    const leftX = margin;
    const rightX = margin + stampW + 8;

    // Left Stamp: Cashier / Collector Digital Sign
    doc.setDrawColor(22, 163, 74);
    doc.setFillColor(240, 253, 244);
    doc.roundedRect(leftX, y, stampW, stampH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(21, 128, 61);
    doc.text('DIGITALLY SIGNED BY CASHIER', leftX + 4, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Collector: ${collectorName}`, leftX + 4, y + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(`Date & Time: ${when} (IST)`, leftX + 4, y + 17);
    doc.text(`Verified Receipt: ${receipt.receipt_no}`, leftX + 4, y + 22);

    // Right Stamp: Principal / Authorized Signatory
    doc.setDrawColor(30, 58, 95);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(rightX, y, stampW, stampH, 2, 2, 'FD');

    const signImg = await loadImageDataUrl('/principal-sign.png');
    if (signImg) {
      const sH = 9;
      const sRatio = signImg.width / signImg.height || 2.5;
      const sW = Math.min(28, sH * sRatio);
      doc.addImage(signImg.dataUrl, 'PNG', rightX + stampW - sW - 4, y + 3, sW, sH);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 58, 138);
    doc.text('PRINCIPAL / AUTHORIZED SIGN', rightX + 4, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Adarsh Avasiya School', rightX + 4, y + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Laukahi, Madhubani (Bihar)', rightX + 4, y + 17);
    doc.text(`Timestamp: ${when}`, rightX + 4, y + 22);

    y += stampH + 6;

    // Outer Receipt Border
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.4);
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
        `PDF "${safeFileName}" downloaded — attach it or send the direct PDF link in the WhatsApp chat that just opened.`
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
            letterSpacing: 0.5,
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

        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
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
          {studentList.map((st, idx) => (
            <div key={idx}>
              <strong>{isMultiStudent ? `Student ${idx + 1}:` : 'Student:'}</strong>{' '}
              <strong>{st.name}</strong> · Class: <strong>{st.classLine || '—'}</strong> · Adm No:{' '}
              <strong>{st.admissionNo}</strong>
            </div>
          ))}
          {receipt.student?.guardian_name && (
            <div>
              <strong>Parent / Guardian:</strong> {receipt.student.guardian_name}
            </div>
          )}
          {receipt.student?.phone && (
            <div>
              <strong>Mobile:</strong> {receipt.student.phone}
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
                  {isMultiStudent ? `${a.student_name} — ` : ''}
                  {a.fee_head_name}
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
          </tbody>
        </table>

        <p style={{ marginTop: 10 }}>
          Mode: <strong>{String(receipt.payment_mode).toUpperCase()}</strong>
          {receipt.reference ? ` (${receipt.reference})` : ''}
        </p>
        {receipt.notes && <p className="muted">Note: {receipt.notes}</p>}

        {/* Digital Signature Stamps (Cashier + Principal with Timestamp) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 12,
            marginTop: 18,
          }}
        >
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              border: '1.5px solid #16a34a',
              background: '#f0fdf4',
              fontSize: 12,
              lineHeight: 1.5,
            }}
          >
            <div style={{ fontWeight: 700, color: '#15803d', letterSpacing: 0.3 }}>
              ✓ DIGITALLY SIGNED BY CASHIER
            </div>
            <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 13 }}>
              Collector: {collectorName}
            </div>
            <div style={{ color: '#334155' }}>Date &amp; Time: {when} (IST)</div>
            <div style={{ color: '#475569' }}>Receipt Ref: {receipt.receipt_no}</div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              border: '1.5px solid #1e3a8a',
              background: '#f8fafc',
              fontSize: 12,
              lineHeight: 1.5,
              position: 'relative',
            }}
          >
            {signImgAvailable && (
              <img
                src="/principal-sign.png"
                alt="Principal Signature"
                onError={() => setSignImgAvailable(false)}
                style={{
                  maxHeight: 32,
                  width: 'auto',
                  float: 'right',
                  marginLeft: 6,
                }}
              />
            )}
            <div style={{ fontWeight: 700, color: '#1e3a8a', letterSpacing: 0.3 }}>
              ✓ PRINCIPAL / AUTHORIZED SIGN
            </div>
            <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 13 }}>
              Adarsh Avasiya School
            </div>
            <div style={{ color: '#334155' }}>Laukahi, Madhubani (Bihar)</div>
            <div style={{ color: '#475569' }}>Timestamp: {when}</div>
          </div>
        </div>
      </div>
    </div>
  );
}