import { inr, monthLabel } from '@/lib/format';

export type WhatsAppLang = 'bilingual' | 'hindi' | 'english';

// Enter your school UPI ID here (e.g. '8292493246@ybl') to enable direct 1-tap UPI app payment
export const SCHOOL_UPI_ID = '8797147501@ybl';

export function formatWhatsAppPhone(rawPhone?: string | null): string {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length >= 10) return `91${digits.slice(-10)}`;
  return '';
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const waPhone = formatWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return waPhone
    ? `https://wa.me/${waPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

function getDuesSlipUrl(studentId?: string): string {
  if (!studentId) return '';
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://adarsh-school-erp-3x2q.vercel.app';
  return `${origin}/dues/${studentId}`;
}

type SingleDuesParams = {
  studentId?: string;
  studentName: string;
  admissionNo: string;
  classLine?: string;
  guardianName?: string | null;
  phone?: string | null;
  currentMonthText: string;
  totalDue: number;
  backDues?: number;
  currentMonthDue?: number;
  items?: Array<{ period: string; headName: string; balance: number }>;
  lang?: WhatsAppLang;
};

export function buildSingleDuesWhatsAppUrl(params: SingleDuesParams): string {
  const {
    studentId,
    studentName,
    admissionNo,
    classLine = '',
    guardianName,
    phone,
    currentMonthText,
    totalDue,
    backDues = 0,
    currentMonthDue = 0,
    items = [],
    lang = 'bilingual',
  } = params;

  const parent = guardianName?.trim() || (lang === 'english' ? 'Parent' : 'अभिभावक');
  const classTag = classLine ? ` · Class: ${classLine}` : '';
  const duesLink = getDuesSlipUrl(studentId);

  const detailLines: string[] = [];
  if (items.length > 0) {
    items.slice(0, 10).forEach((item) => {
      detailLines.push(
        `• ${monthLabel(item.period)} (${item.headName}): ${inr(item.balance)}`
      );
    });
    if (items.length > 10) {
      detailLines.push(
        lang === 'english'
          ? `• ...and ${items.length - 10} more item(s)`
          : `• ...और ${items.length - 10} अन्य मद`
      );
    }
  } else {
    if (backDues > 0) {
      detailLines.push(
        lang === 'hindi'
          ? `• पिछला बकाया (${currentMonthText} से पहले): ${inr(backDues)}`
          : lang === 'english'
          ? `• Back Dues (before ${currentMonthText}): ${inr(backDues)}`
          : `• पिछला बकाया / Back Dues: ${inr(backDues)}`
      );
    }
    if (currentMonthDue > 0) {
      detailLines.push(
        lang === 'hindi'
          ? `• वर्तमान माह (${currentMonthText}): ${inr(currentMonthDue)}`
          : lang === 'english'
          ? `• Current Month (${currentMonthText}): ${inr(currentMonthDue)}`
          : `• वर्तमान माह / Current (${currentMonthText}): ${inr(currentMonthDue)}`
      );
    }
  }

  const payLinkLines: string[] = [];
  if (SCHOOL_UPI_ID) {
    payLinkLines.push(`School UPI ID: *${SCHOOL_UPI_ID}*`);
  }
  if (duesLink) {
    payLinkLines.push(
      lang === 'hindi'
        ? `सीधे ऑनलाइन भुगतान करें / QR देखें:`
        : lang === 'english'
        ? `Pay Directly Online / Scan School QR:`
        : `ऑनलाइन भुगतान लिंक / Direct Pay Link:`
    );
    payLinkLines.push(duesLink);
  }

  let bodyLines: string[] = [];

  if (lang === 'hindi') {
    bodyLines = [
      `प्रिय ${parent},`,
      `आपके बच्चे *${studentName}* (Adm #${admissionNo}${classTag}) की *${currentMonthText}* तक की स्कूल फीस बकाया है:`,
      ...detailLines,
      `*कुल बकाया राशि: ${inr(totalDue)}*`,
      ``,
      ...payLinkLines,
      ``,
      `कृपया शीघ्र स्कूल काउंटर पर या ऊपर दिए लिंक से बकाया फीस जमा करें।`,
      `धन्यवाद।`,
    ];
  } else if (lang === 'english') {
    bodyLines = [
      `Dear ${parent},`,
      `Fee dues reminder for *${studentName}* (Adm #${admissionNo}${classTag}):`,
      ...detailLines,
      `*Total Payable Till ${currentMonthText}: ${inr(totalDue)}*`,
      ``,
      ...payLinkLines,
      ``,
      `Kindly pay the pending school fees at the counter or via the direct payment link above.`,
      `Thank you.`,
    ];
  } else {
    bodyLines = [
      `प्रिय अभिभावक / Dear ${parent},`,
      `आपके बच्चे *${studentName}* (Adm #${admissionNo}${classTag}) की स्कूल फीस बकाया है:`,
      ...detailLines,
      `*कुल देय राशि / Total Due Till ${currentMonthText}: ${inr(totalDue)}*`,
      ``,
      ...payLinkLines,
      ``,
      `कृपया शीघ्र स्कूल काउंटर पर या ऊपर दिए लिंक से बकाया फीस जमा करें।`,
      `धन्यवाद / Thank you.`,
    ];
  }

  const fullMessage = [
    `*ADARSH AVASIYA SCHOOL*`,
    `Laukahi, Madhubani (Bihar) - 847108`,
    ``,
    ...bodyLines,
  ].join('\n');

  return buildWhatsAppUrl(phone, fullMessage);
}

type FamilyDuesParams = {
  primaryStudentId?: string;
  guardianName?: string | null;
  phone?: string | null;
  currentMonthText: string;
  totalFamilyDue: number;
  children: Array<{ name: string; classLine: string; due: number }>;
  lang?: WhatsAppLang;
};

export function buildFamilyDuesWhatsAppUrl(params: FamilyDuesParams): string {
  const {
    primaryStudentId,
    guardianName,
    phone,
    currentMonthText,
    totalFamilyDue,
    children,
    lang = 'bilingual',
  } = params;

  const parent = guardianName?.trim() || (lang === 'english' ? 'Parent' : 'अभिभावक');
  const duesLink = getDuesSlipUrl(primaryStudentId);
  const childLines = children
    .filter((c) => c.due > 0)
    .map((c) =>
      lang === 'hindi'
        ? `• *${c.name}* (${c.classLine}) — बकाया: *${inr(c.due)}*`
        : lang === 'english'
        ? `• *${c.name}* (${c.classLine}) — Due: *${inr(c.due)}*`
        : `• *${c.name}* (${c.classLine}) — बकाया / Due: *${inr(c.due)}*`
    );

  const payLinkLines: string[] = [];
  if (SCHOOL_UPI_ID) {
    payLinkLines.push(`School UPI ID: *${SCHOOL_UPI_ID}*`);
  }
  if (duesLink) {
    payLinkLines.push(
      lang === 'hindi'
        ? `सीधे ऑनलाइन भुगतान करें / QR देखें:`
        : lang === 'english'
        ? `Pay Directly Online / Scan School QR:`
        : `ऑनलाइन भुगतान लिंक / Direct Pay Link:`
    );
    payLinkLines.push(duesLink);
  }

  let bodyLines: string[] = [];

  if (lang === 'hindi') {
    bodyLines = [
      `प्रिय ${parent},`,
      `आपके बच्चों की *${currentMonthText}* तक की कुल बकाया स्कूल फीस का विवरण:`,
      ...childLines,
      `*कुल परिवार बकाया राशि: ${inr(totalFamilyDue)}*`,
      ``,
      ...payLinkLines,
      ``,
      `कृपया शीघ्र बकाया फीस जमा करें।`,
      `धन्यवाद।`,
    ];
  } else if (lang === 'english') {
    bodyLines = [
      `Dear ${parent},`,
      `Combined family fee dues reminder up to *${currentMonthText}*:`,
      ...childLines,
      `*Total Family Payable: ${inr(totalFamilyDue)}*`,
      ``,
      ...payLinkLines,
      ``,
      `Kindly clear the pending dues via the link above or at the school counter.`,
      `Thank you.`,
    ];
  } else {
    bodyLines = [
      `प्रिय अभिभावक / Dear ${parent},`,
      `आपके बच्चों की *${currentMonthText}* तक की कुल बकाया फीस विवरण:`,
      ...childLines,
      `*कुल परिवार बकाया / Total Family Due: ${inr(totalFamilyDue)}*`,
      ``,
      ...payLinkLines,
      ``,
      `कृपया शीघ्र बकाया फीस जमा करें।`,
      `धन्यवाद / Thank you.`,
    ];
  }

  const fullMessage = [
    `*ADARSH AVASIYA SCHOOL*`,
    `Laukahi, Madhubani (Bihar) - 847108`,
    ``,
    ...bodyLines,
  ].join('\n');

  return buildWhatsAppUrl(phone, fullMessage);
}