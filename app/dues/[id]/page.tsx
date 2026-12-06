'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { jsPDF } from 'jspdf';
import { supabase } from '@/lib/supabase';
import { inr, monthLabel } from '@/lib/format';
import { SCHOOL_UPI_ID } from '@/lib/whatsapp';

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

export default function PublicDuesSlipPage() {
  const { id } = useParams<{ id: string }>();
  const [dues, setDues] = useState<any>(null);
  const [logoAvailable, setLogoAvailable] = useState(true);
  const [qrAvailable, setQrAvailable] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('get_student_dues_by_id', {
        p_student_id: id,
      });
      if (error) {
        setErr(error.message);
        return;
      }
      if (!data) {
        setErr('Student dues record not found.');
        return;
      }
      setDues(data);
    })();
  }, [id]);

  if (err) return <p className="err">{err}</p>;
  if (!dues) return <p>Loading dues statement…</p>;

  const items: any[] = dues.items || [];
  const totalDue = Number(dues.total_due || 0);
  const asOfMonthText = dues.as_of_month ? monthLabel(dues.as_of_month) : '';
  const classLine = `${dues.class_name || ''} ${dues.section || ''}`.trim();
  const fullAddress = [dues.address, dues.area].filter(Boolean).join(', ');
  const generatedAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const upiDeepLink =
    SCHOOL_UPI_ID && totalDue > 0
      ? `upi://pay?pa=${encodeURIComponent(SCHOOL_UPI_ID)}&pn=${encodeURIComponent(
          'Adarsh Avasiya School'
        )}&am=${totalDue.toFixed(2)}&cu=INR&tn=${encodeURIComponent(
          `Fee ${dues.admission_no} ${dues.name}`
        )}`
      : '';

  async function handleDownloadDuesPdf() {
    setPdfBusy(true);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const margin = 16;
      const contentW = pageW - margin * 2;
      let y = 16;

      const logo = await loadImageDataUrl('/logo.png');
      if (logo) {
        const drawH = 16;
        const drawW = Math.min(36, drawH * (logo.width / logo.height || 1));
        doc.addImage(logo.dataUrl, 'PNG', (pageW - drawW) / 2, y, drawW, drawH);
        y += drawH + 4;
      }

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
      doc.setTextColor(185, 28, 28);
      doc.text(`Fee Dues Reminder (Till ${asOfMonthText})`, pageW / 2, y + 2, { align: 'center' });
      y += 7;

      // Student Info Box
      const lines = [
        `Student: ${dues.name}   |   Class: ${classLine || '-'}   |   Adm No: ${dues.admission_no}`,
        `Parent / Guardian: ${dues.guardian_name || '-'}   |   Mobile: ${dues.phone || '-'}`,
        fullAddress ? `Address: ${fullAddress}` : '',
      ].filter(Boolean);

      const boxH = lines.length * 6 + 6;
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'F');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      lines.forEach((line, i) => {
        doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
        doc.text(line, margin + 4, y + 6 + i * 5.8);
      });
      y += boxH + 7;

      // Dues Table
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentW, 8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.text('Month', margin + 3, y + 5.5);
      doc.text('Fee Head', margin + 42, y + 5.5);
      doc.text('Due Amount', pageW - margin - 3, y + 5.5, { align: 'right' });
      y += 8;

      doc.setFont('helvetica', 'normal');
      items.forEach((item) => {
        doc.setDrawColor(241, 245, 249);
        doc.line(margin, y + 7.5, pageW - margin, y + 7.5);
        doc.text(monthLabel(item.period), margin + 3, y + 5.2);
        doc.text(String(item.fee_head_name), margin + 42, y + 5.2);
        doc.text(pdfCurrency(item.balance), pageW - margin - 3, y + 5.2, { align: 'right' });
        y += 8;
      });

      doc.setFillColor(254, 242, 242);
      doc.rect(margin, y, contentW, 9, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(185, 28, 28);
      doc.text(`Total Payable Till ${asOfMonthText}`, margin + 3, y + 6);
      doc.text(pdfCurrency(totalDue), pageW - margin - 3, y + 6, { align: 'right' });
      y += 14;

      // Embed School UPI QR Code if public/qr.png exists
      const qrImg = await loadImageDataUrl('/qr.png');
      if (qrImg) {
        const qrSize = 44;
        doc.addImage(qrImg.dataUrl, 'PNG', (pageW - qrSize) / 2, y, qrSize, qrSize);
        y += qrSize + 5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text('Scan QR Code with PhonePe / GPay / Paytm to Pay School Fees', pageW / 2, y, {
          align: 'center',
        });
        y += 5;
      }

      if (SCHOOL_UPI_ID) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(30, 58, 138);
        doc.text(`School UPI ID: ${SCHOOL_UPI_ID}`, pageW / 2, y, { align: 'center' });
        y += 5;
      }

      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Generated on: ${generatedAt} (IST)`, pageW / 2, y + 2, { align: 'center' });
      y += 8;

      doc.setDrawColor(203, 213, 225);
      doc.rect(margin - 4, 12, contentW + 8, y - 10);

      doc.save(`Dues_${dues.admission_no}_${dues.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`);
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div>
      <div className="row noprint" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => window.print()}>
          Print Dues Slip
        </button>
        <button
          className="btn secondary"
          type="button"
          disabled={pdfBusy}
          onClick={handleDownloadDuesPdf}
        >
          {pdfBusy ? 'Generating PDF…' : 'Download Dues PDF (with QR)'}
        </button>
      </div>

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
            color: '#b91c1c',
          }}
        >
          Fee Dues Reminder (Till {asOfMonthText})
        </p>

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
            <strong>Student:</strong> <strong>{dues.name}</strong> · Class:{' '}
            <strong>{classLine || '—'}</strong> · Adm No: <strong>{dues.admission_no}</strong>
          </div>
          {dues.guardian_name && (
            <div>
              <strong>Parent / Guardian:</strong> {dues.guardian_name}
            </div>
          )}
          {dues.phone && (
            <div>
              <strong>Mobile:</strong> {dues.phone}
            </div>
          )}
          {fullAddress && (
            <div>
              <strong>Address:</strong> {fullAddress}
            </div>
          )}
        </div>

        {totalDue <= 0 ? (
          <p
            style={{
              padding: 12,
              borderRadius: 6,
              background: '#dcfce7',
              color: '#15803d',
              fontWeight: 700,
              textAlign: 'center',
            }}
          >
            All school fees up to {asOfMonthText} are paid (₹0.00 due). Thank you!
          </p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Fee Head</th>
                  <th className="right">Due Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr key={idx}>
                    <td>{monthLabel(item.period)}</td>
                    <td>{item.fee_head_name}</td>
                    <td className="right">{inr(item.balance)}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={2}>
                    <strong style={{ color: '#b91c1c' }}>
                      Total Payable Till {asOfMonthText}
                    </strong>
                  </td>
                  <td className="right">
                    <strong style={{ color: '#b91c1c' }}>{inr(totalDue)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* School UPI QR Code Payment Box */}
            <div
              style={{
                marginTop: 16,
                padding: 14,
                borderRadius: 8,
                border: '1.5px solid #cbd5e1',
                background: '#f8fafc',
                textAlign: 'center',
              }}
            >
              <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
                QR कोड स्कैन कर ऑनलाइन फीस जमा करें / Scan &amp; Pay via UPI
              </div>

              {qrAvailable && (
                <img
                  src="/qr.png"
                  alt="School UPI QR Code"
                  onError={() => setQrAvailable(false)}
                  style={{
                    maxWidth: 190,
                    width: '100%',
                    height: 'auto',
                    display: 'inline-block',
                    margin: '6px auto',
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    padding: 6,
                  }}
                />
              )}

              {SCHOOL_UPI_ID && (
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1e3a8a', marginTop: 4 }}>
                  UPI ID: {SCHOOL_UPI_ID}
                </div>
              )}

              {upiDeepLink && (
                <div className="noprint" style={{ marginTop: 10 }}>
                  <a
                    href={upiDeepLink}
                    style={{
                      display: 'inline-block',
                      padding: '8px 16px',
                      borderRadius: 6,
                      background: '#16a34a',
                      color: '#ffffff',
                      fontWeight: 600,
                      fontSize: 13,
                      textDecoration: 'none',
                    }}
                  >
                    Pay {inr(totalDue)} via UPI App
                  </a>
                </div>
              )}

              <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                भुगतान के बाद रसीद के लिए स्क्रीनशॉट स्कूल व्हाट्सएप नंबर पर भेजें।
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}