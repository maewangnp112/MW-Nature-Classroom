import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  CERTIFICATE_TOP_RIGHT_LOGOS,
  DEFAULT_BOOKING_RULES_CONFIG,
  PARK_OFFICIAL_INFO,
} from '../data/defaultParkData';
import type { Booking, BookingRulesConfig } from '../types/park';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const ch of Array.from(para)) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = ch;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function statusLabelTh(status: Booking['status']): string {
  switch (status) {
    case 'approved':
      return 'อนุมัติแล้ว (พร้อมเข้าพื้นที่)';
    case 'checked_in':
      return 'เช็คอินเข้าป่าแล้ว';
    case 'cancelled':
      return 'ยกเลิกการจอง';
    default:
      return 'ยืนยันการจองแล้ว (รอเจ้าหน้าที่ตรวจสอบ)';
  }
}

function createA4Canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถสร้าง Canvas สำหรับไฟล์ PDF ได้');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return [canvas, ctx];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth = 2
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export async function generateBookingPassPdf(
  booking: Booking,
  bookingRulesConfig?: BookingRulesConfig
): Promise<{ blob: Blob; filename: string }> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const activeRules = bookingRulesConfig || DEFAULT_BOOKING_RULES_CONFIG;

  const [logoImg, qrCanvas] = await Promise.all([
    loadImage('/assets/maewang-school-logo-cutout.png'),
    (async () => {
      const c = document.createElement('canvas');
      const qrPayload = JSON.stringify({
        code: booking.bookingCode,
        trail: booking.trailId,
        date: booking.date,
        count: booking.participantCount,
        leader: booking.leaderName,
      });
      await QRCode.toCanvas(c, qrPayload, {
        width: 190,
        margin: 1,
        color: { dark: '#20372F', light: '#FFFFFF' },
      });
      return c;
    })(),
  ]);

  const pages: HTMLCanvasElement[] = [];
  const [page1, ctx1] = createA4Canvas();
  pages.push(page1);

  const margin = 72;
  const contentWidth = page1.width - margin * 2;
  let y = 64;

  // Top Header Banner Accent
  drawRoundedRect(ctx1, margin, y, contentWidth, 12, 6, '#20372F');
  y += 30;

  // Header: Logo + Official Title + QR Code
  if (logoImg) {
    const logoH = 128;
    const logoW = Math.round((logoImg.width / logoImg.height) * logoH);
    ctx1.drawImage(logoImg, margin, y, logoW, logoH);
  }

  const titleX = logoImg ? margin + 158 : margin;
  const titleMaxW = contentWidth - (logoImg ? 158 : 0) - 220;

  ctx1.fillStyle = '#518E45';
  ctx1.font = '600 20px "Noto Sans Thai", sans-serif';
  ctx1.fillText(
    `${PARK_OFFICIAL_INFO.parkNameTh} · ${PARK_OFFICIAL_INFO.departmentTh}`,
    titleX,
    y + 24
  );

  ctx1.fillStyle = '#20372F';
  ctx1.font = '700 32px "Anuphan", "Noto Sans Thai", sans-serif';
  const mainTitleLines = wrapLines(
    ctx1,
    'ใบยืนยันการจองห้องเรียนรู้และเส้นทางเดินป่า',
    titleMaxW
  );
  mainTitleLines.forEach((line, idx) => {
    ctx1.fillText(line, titleX, y + 64 + idx * 38);
  });

  const afterTitleY = y + 64 + mainTitleLines.length * 38;
  ctx1.fillStyle = '#475569';
  ctx1.font = '400 18px "Noto Sans Thai", sans-serif';
  ctx1.fillText(
    `${PARK_OFFICIAL_INFO.nameTh} · โทร. ${PARK_OFFICIAL_INFO.phone} (สายด่วน ${PARK_OFFICIAL_INFO.hotline})`,
    titleX,
    afterTitleY
  );

  // Status Pill
  drawRoundedRect(
    ctx1,
    titleX,
    afterTitleY + 14,
    430,
    38,
    8,
    '#F9F6EB',
    '#518E45',
    1.5
  );
  ctx1.fillStyle = '#20372F';
  ctx1.font = '600 18px "Noto Sans Thai", sans-serif';
  ctx1.fillText(`สถานะ: ${statusLabelTh(booking.status)}`, titleX + 14, afterTitleY + 39);

  // Right QR & Booking Code
  const qrBoxX = page1.width - margin - 205;
  drawRoundedRect(ctx1, qrBoxX, y, 205, 205, 12, '#FFFFFF', '#518E45', 1.5);
  ctx1.drawImage(qrCanvas, qrBoxX + 8, y + 8, 189, 189);
  ctx1.fillStyle = '#518E45';
  ctx1.font = '600 16px "Noto Sans Thai", sans-serif';
  ctx1.textAlign = 'center';
  ctx1.fillText('รหัสอ้างอิง', qrBoxX + 102, y + 228);
  ctx1.fillStyle = '#20372F';
  ctx1.font = '700 22px "IBM Plex Mono", monospace';
  ctx1.fillText(booking.bookingCode, qrBoxX + 102, y + 256);
  ctx1.textAlign = 'left';

  y = Math.max(afterTitleY + 70, y + 276);

  // Divider
  ctx1.strokeStyle = '#CBD5E1';
  ctx1.lineWidth = 2;
  ctx1.beginPath();
  ctx1.moveTo(margin, y);
  ctx1.lineTo(page1.width - margin, y);
  ctx1.stroke();
  y += 24;

  // Trek Summary Box
  drawRoundedRect(ctx1, margin, y, contentWidth, 186, 14, '#F9F6EB', '#518E45', 1.5);
  const col1X = margin + 24;
  const col2X = margin + contentWidth / 2 + 12;

  ctx1.fillStyle = '#518E45';
  ctx1.font = '600 17px "Noto Sans Thai", sans-serif';
  ctx1.fillText('เส้นทาง / ฐานการเรียนรู้', col1X, y + 32);
  ctx1.fillText('วันที่และรอบเวลา', col2X, y + 32);

  ctx1.fillStyle = '#20372F';
  ctx1.font = '700 22px "Anuphan", "Noto Sans Thai", sans-serif';
  ctx1.fillText(booking.trailName.slice(0, 42), col1X, y + 62);
  ctx1.fillText(`${booking.date} · ${booking.timeSlot}`, col2X, y + 62);

  ctx1.fillStyle = '#518E45';
  ctx1.font = '600 17px "Noto Sans Thai", sans-serif';
  ctx1.fillText('ผู้ติดต่อหลัก (ลำดับที่ 1)', col1X, y + 108);
  ctx1.fillText('ผู้ติดต่อฉุกเฉิน & จำนวนผู้เดินทาง', col2X, y + 108);

  ctx1.fillStyle = '#20372F';
  ctx1.font = '600 20px "Noto Sans Thai", sans-serif';
  ctx1.fillText(booking.leaderName, col1X, y + 136);
  ctx1.fillText(`ทั้งหมด ${booking.participantCount} ท่าน`, col2X, y + 136);

  ctx1.fillStyle = '#334155';
  ctx1.font = '400 17px "Noto Sans Thai", sans-serif';
  ctx1.fillText(`โทร ${booking.phone} · ${booking.email}`, col1X, y + 164);
  ctx1.fillText(`ฉุกเฉิน: ${booking.emergencyContact}`, col2X, y + 164);

  y += 212;

  // Participants Table (Uniform Tourist Details with Address + Vehicle)
  ctx1.fillStyle = '#20372F';
  ctx1.font = '700 22px "Anuphan", "Noto Sans Thai", sans-serif';
  ctx1.fillText(`ข้อมูลนักท่องเที่ยวผู้ร่วมเดินป่า (${booking.participantCount} ท่าน)`, margin, y);
  y += 16;

  const rowH = 62;
  const tableH = 42 + booking.participants.length * rowH;
  drawRoundedRect(ctx1, margin, y, contentWidth, tableH, 10, '#FFFFFF', '#518E45', 1.5);
  drawRoundedRect(ctx1, margin, y, contentWidth, 42, 10, '#F9F6EB');

  ctx1.fillStyle = '#20372F';
  ctx1.font = '700 16px "Noto Sans Thai", sans-serif';
  ctx1.fillText('ลำดับ', margin + 16, y + 27);
  ctx1.fillText('ชื่อ - นามสกุล / ติดต่อ', margin + 88, y + 27);
  ctx1.fillText('ที่อยู่ & ฉุกเฉิน', margin + 455, y + 27);
  ctx1.fillText('รถ & ทะเบียน / หมายเหตุ', margin + 810, y + 27);

  let rowY = y + 42;
  booking.participants.forEach((p, idx) => {
    ctx1.strokeStyle = '#E2E8F0';
    ctx1.lineWidth = 1;
    ctx1.beginPath();
    ctx1.moveTo(margin, rowY);
    ctx1.lineTo(page1.width - margin, rowY);
    ctx1.stroke();

    ctx1.fillStyle = '#518E45';
    ctx1.font = '600 16px "IBM Plex Mono", monospace';
    ctx1.fillText(String(idx + 1).padStart(2, '0'), margin + 20, rowY + 26);

    ctx1.fillStyle = '#20372F';
    ctx1.font = '600 17px "Noto Sans Thai", sans-serif';
    ctx1.fillText(`${p.fullName} (${p.age} ปี)`.slice(0, 32), margin + 88, rowY + 25);
    ctx1.fillStyle = '#475569';
    ctx1.font = '400 14px "Noto Sans Thai", sans-serif';
    ctx1.fillText(
      [p.phone, p.email].filter(Boolean).join(' · ').slice(0, 38) || '—',
      margin + 88,
      rowY + 48
    );

    ctx1.fillStyle = '#20372F';
    ctx1.font = '400 15px "Noto Sans Thai", sans-serif';
    ctx1.fillText((p.address || '—').slice(0, 32), margin + 455, rowY + 25);
    ctx1.fillStyle = '#475569';
    ctx1.font = '400 14px "Noto Sans Thai", sans-serif';
    ctx1.fillText(
      (p.emergencyContact ? `ฉุกเฉิน: ${p.emergencyContact}` : '—').slice(0, 32),
      margin + 455,
      rowY + 48
    );

    ctx1.fillStyle = '#20372F';
    ctx1.font = '500 15px "Noto Sans Thai", sans-serif';
    const vehText = [p.vehicleType, p.licensePlate ? `(${p.licensePlate})` : '']
      .filter(Boolean)
      .join(' ');
    ctx1.fillText((vehText || '—').slice(0, 28), margin + 810, rowY + 25);
    ctx1.fillStyle = '#518E45';
    ctx1.font = '400 14px "Noto Sans Thai", sans-serif';
    ctx1.fillText((p.note || '—').slice(0, 28), margin + 810, rowY + 48);

    rowY += rowH;
  });

  y += tableH + 22;

  if (booking.notes || booking.officerNote) {
    const noteText = [
      booking.notes ? `หมายเหตุผู้จอง: ${booking.notes}` : '',
      booking.officerNote ? `บันทึกเจ้าหน้าที่: ${booking.officerNote}` : '',
    ]
      .filter(Boolean)
      .join('   |   ');
    const nLines = wrapLines(ctx1, noteText, contentWidth - 40);
    const nHeight = Math.max(54, 24 + nLines.length * 24);
    drawRoundedRect(ctx1, margin, y, contentWidth, nHeight, 10, '#F9F6EB', '#518E45', 1);
    ctx1.fillStyle = '#20372F';
    ctx1.font = '400 17px "Noto Sans Thai", sans-serif';
    nLines.forEach((line, idx) => {
      ctx1.fillText(line, margin + 20, y + 30 + idx * 24);
    });
    y += nHeight + 20;
  }

  // Rules Box (dynamic from Firestore/Officer Settings)
  const measureCanvas = page1.getContext('2d')!;
  measureCanvas.font = '400 16px "Noto Sans Thai", sans-serif';
  const preparedRules = activeRules.rules.map((rule) =>
    wrapLines(
      measureCanvas,
      rule.detail ? `${rule.title}: ${rule.detail}` : rule.title,
      contentWidth - 44
    )
  );
  const feeFooterLines = activeRules.feeFooterNote
    ? wrapLines(measureCanvas, activeRules.feeFooterNote, contentWidth - 44)
    : [];
  const totalRuleLines = preparedRules.reduce((sum, arr) => sum + arr.length, 0);
  const rulesHeight =
    84 +
    totalRuleLines * 22 +
    preparedRules.length * 6 +
    (feeFooterLines.length > 0 ? 16 + feeFooterLines.length * 22 : 0);

  let targetCtx = ctx1;
  if (y + rulesHeight + 130 > page1.height - 56) {
    const [page2, ctx2] = createA4Canvas();
    pages.push(page2);
    targetCtx = ctx2;
    y = 72;
  }

  drawRoundedRect(
    targetCtx,
    margin,
    y,
    contentWidth,
    rulesHeight,
    12,
    '#F9F6EB',
    '#20372F',
    1.5
  );
  targetCtx.fillStyle = '#20372F';
  targetCtx.font = '700 20px "Anuphan", "Noto Sans Thai", sans-serif';
  targetCtx.fillText(activeRules.headerTitle, margin + 22, y + 34);

  let ry = y + 62;
  targetCtx.font = '400 16px "Noto Sans Thai", sans-serif';
  for (const lines of preparedRules) {
    for (const line of lines) {
      targetCtx.fillStyle = '#20372F';
      targetCtx.fillText(line, margin + 22, ry);
      ry += 22;
    }
    ry += 6;
  }

  if (feeFooterLines.length > 0) {
    targetCtx.fillStyle = '#518E45';
    targetCtx.font = '600 16px "Noto Sans Thai", sans-serif';
    for (const fline of feeFooterLines) {
      targetCtx.fillText(fline, margin + 22, ry + 8);
      ry += 22;
    }
  }

  y += rulesHeight + 36;

  // Signature Footer
  targetCtx.fillStyle = '#20372F';
  targetCtx.font = '600 18px "Noto Sans Thai", sans-serif';
  targetCtx.fillText('การรับทราบกฎระเบียบของผู้จอง', margin, y);
  targetCtx.fillText('ลงชื่อเจ้าหน้าที่ผู้ตรวจรับ / เช็คอิน', page1.width - margin - 340, y);

  targetCtx.strokeStyle = '#64748B';
  targetCtx.lineWidth = 1.5;
  targetCtx.beginPath();
  targetCtx.moveTo(margin, y + 66);
  targetCtx.lineTo(margin + 320, y + 66);
  targetCtx.moveTo(page1.width - margin - 340, y + 66);
  targetCtx.lineTo(page1.width - margin, y + 66);
  targetCtx.stroke();

  targetCtx.fillStyle = '#475569';
  targetCtx.font = '400 16px "Noto Sans Thai", sans-serif';
  targetCtx.fillText(`ลงชื่อผู้ลงทะเบียน (${booking.leaderName})`, margin, y + 92);
  targetCtx.fillText(
    '(อุทยานแห่งชาติแม่วาง · วันที่ ........../........../..........)',
    page1.width - margin - 340,
    y + 92
  );

  // Assemble PDF
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((canvasPage, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvasPage.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
  });

  const filename = `ใบจองเดินป่า_${booking.bookingCode}.pdf`;
  const blob = pdf.output('blob');
  return { blob, filename };
}

export async function downloadBookingPassPdf(
  booking: Booking,
  bookingRulesConfig?: BookingRulesConfig
): Promise<string> {
  const { blob, filename } = await generateBookingPassPdf(booking, bookingRulesConfig);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export function getBookingEmailRecipients(booking: Booking): string[] {
  return Array.from(
    new Set(
      [
        ...booking.participants.map((p) => (p.email || '').trim()),
        (booking.email || '').trim(),
      ].filter((e) => e.length >= 5 && e.includes('@'))
    )
  ).slice(0, 15);
}

export function buildDefaultBookingEmailDraft(booking: Booking): {
  subject: string;
  body: string;
} {
  const statusText =
    booking.status === 'approved'
      ? 'ได้รับการอนุมัติเรียบร้อยแล้ว'
      : booking.status === 'checked_in'
      ? 'เช็คอินเข้าพื้นที่แล้ว'
      : 'ได้รับการยืนยันการลงทะเบียนแล้ว';

  const subject = `[ใบยืนยันการจองเดินป่า ${booking.bookingCode}] ${booking.trailName} วันที่ ${booking.date}`;
  const body = [
    `เรียน คุณ${booking.leaderName} และคณะนักท่องเที่ยว`,
    '',
    `อุทยานแห่งชาติแม่วาง ขอแจ้งผลการลงทะเบียนเข้าศึกษาธรรมชาติ ห้องเรียนรู้ “ฅนเดินป่า” ว่าการจองของท่าน${statusText}`,
    '',
    `• รหัสอ้างอิง (Booking Code): ${booking.bookingCode}`,
    `• เส้นทาง: ${booking.trailName}`,
    `• วันที่เดินป่า: ${booking.date}`,
    `• รอบเวลาออกเดิน: ${booking.timeSlot}`,
    `• จำนวนนักท่องเที่ยว: ${booking.participantCount} ท่าน`,
    booking.officerNote ? `• หมายเหตุจากเจ้าหน้าที่: ${booking.officerNote}` : '',
    '',
    'กรุณานำไฟล์ใบจอง PDF (แนบมาพร้อมอีเมลฉบับนี้) พร้อมบัตรประชาชนตัวจริงของนักท่องเที่ยวทุกคน มาแสดงต่อเจ้าหน้าที่ ณ จุดลงทะเบียนก่อนเวลาออกเดินอย่างน้อย 20 นาที',
    '',
    'ขอแสดงความนับถือ',
    'เจ้าหน้าที่ห้องเรียนรู้การท่องเที่ยวเชิงนิเวศน์ “ฅนเดินป่า”',
    `อุทยานแห่งชาติแม่วาง จังหวัดเชียงใหม่ · โทร. ${PARK_OFFICIAL_INFO.phone} · สายด่วน ${PARK_OFFICIAL_INFO.hotline}`,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  return { subject, body };
}

export function buildGmailComposeUrl(params: {
  to: string[];
  subject: string;
  body: string;
}): string {
  const query = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: params.to.join(','),
    su: params.subject,
    body: params.body,
  });
  return `https://mail.google.com/mail/?${query.toString()}`;
}

export async function generateCertificatePdfAndPng(params: {
  recipientName: string;
  certificateId: string;
  issuedDateThai: string;
  modulesCount: number;
}): Promise<{ pdfBlob: Blob; pngDataUrl: string; baseName: string }> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const [schoolLogoImg, ...topRightLogoImgs] = await Promise.all([
    loadImage('/assets/maewang-school-logo-cutout.png'),
    ...CERTIFICATE_TOP_RIGHT_LOGOS.map((item) => loadImage(item.src)),
  ]);

  const canvas = document.createElement('canvas');
  // A4 Landscape 1754 x 1240
  canvas.width = 1754;
  canvas.height = 1240;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถสร้าง Canvas สำหรับเกียรติบัตรได้');

  // Background Ivory Parchment
  ctx.fillStyle = '#F9F6EB';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer & Inner Ornamental Frames
  ctx.strokeStyle = '#20372F';
  ctx.lineWidth = 18;
  ctx.strokeRect(38, 38, canvas.width - 76, canvas.height - 76);

  ctx.strokeStyle = '#F1CA30';
  ctx.lineWidth = 5;
  ctx.strokeRect(62, 62, canvas.width - 124, canvas.height - 124);

  ctx.strokeStyle = '#518E45';
  ctx.lineWidth = 2;
  ctx.strokeRect(76, 76, canvas.width - 152, canvas.height - 152);

  // Corner accents
  const corners = [
    [62, 62],
    [canvas.width - 62, 62],
    [62, canvas.height - 62],
    [canvas.width - 62, canvas.height - 62],
  ];
  ctx.fillStyle = '#F1CA30';
  for (const [cxCorner, cyCorner] of corners) {
    ctx.beginPath();
    ctx.arc(cxCorner, cyCorner, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top-right 3 Official Logos in exact order:
  // 1) DNP Emblem, 2) Brown National Park Shield, 3) Mae Wang National Park Logo
  const loadedRightLogos = topRightLogoImgs.filter(
    (img): img is HTMLImageElement => Boolean(img && img.height > 0)
  );
  if (loadedRightLogos.length > 0) {
    const logoH = 84;
    const gap = 18;
    const widths = loadedRightLogos.map((img) =>
      Math.round((img.width / img.height) * logoH)
    );
    const totalW =
      widths.reduce((sum, w) => sum + w, 0) +
      gap * Math.max(0, widths.length - 1);
    let drawX = canvas.width - 104 - totalW;
    const drawY = 100;
    loadedRightLogos.forEach((img, idx) => {
      ctx.drawImage(img, drawX, drawY, widths[idx], logoH);
      drawX += widths[idx] + gap;
    });
  }

  // Center School Logo
  if (schoolLogoImg) {
    const lh = 155;
    const lw = Math.round((schoolLogoImg.width / schoolLogoImg.height) * lh);
    ctx.drawImage(schoolLogoImg, (canvas.width - lw) / 2, 112, lw, lh);
  }

  ctx.textAlign = 'center';
  const cx = canvas.width / 2;

  ctx.fillStyle = '#518E45';
  ctx.font = '700 24px "Anuphan", "Noto Sans Thai", sans-serif';
  ctx.fillText(
    'อุทยานแห่งชาติแม่วาง · กรมอุทยานแห่งชาติ สัตว์ป่า และพันธุ์พืช',
    cx,
    315
  );

  ctx.fillStyle = '#20372F';
  ctx.font = '700 54px "Anuphan", "Noto Sans Thai", sans-serif';
  ctx.fillText('เกียรติบัตร “ฅนเดินป่า”', cx, 388);

  ctx.fillStyle = '#518E45';
  ctx.font = '600 22px "IBM Plex Mono", sans-serif';
  ctx.fillText('MAE WANG NATIONAL PARK NATURE SCHOOL CERTIFICATE', cx, 428);

  ctx.fillStyle = '#20372F';
  ctx.font = '400 26px "Noto Sans Thai", sans-serif';
  ctx.fillText('ขอมอบเกียรติบัตรฉบับนี้ให้ไว้เพื่อแสดงว่า', cx, 496);

  // Recipient Name
  ctx.fillStyle = '#20372F';
  ctx.font = '700 52px "Anuphan", "Noto Sans Thai", sans-serif';
  ctx.fillText(params.recipientName, cx, 578);

  // Gold underline beneath recipient name
  ctx.strokeStyle = '#F1CA30';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 340, 602);
  ctx.lineTo(cx + 340, 602);
  ctx.stroke();

  // Completion Statement
  ctx.fillStyle = '#20372F';
  ctx.font = '400 26px "Noto Sans Thai", sans-serif';
  ctx.fillText(
    `ได้ผ่านการอบรมและประเมินความเข้าใจหลักสูตร “ฐานความรู้ ฅนเดินป่า” ครบทั้ง ${params.modulesCount} บทเรียน`,
    cx,
    668
  );
  ctx.fillText(
    'การเตรียมตัวเดินป่า การปฐมพยาบาลเบื้องต้น การดำรงชีพในป่า และหลักการอนุรักษ์ Leave No Trace',
    cx,
    714
  );

  ctx.fillStyle = '#518E45';
  ctx.font = '600 24px "Noto Sans Thai", sans-serif';
  ctx.fillText(`ให้ไว้ ณ วันที่ ${params.issuedDateThai}`, cx, 790);

  // Signature & Certificate Serial
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '500 18px "IBM Plex Mono", monospace';
  ctx.fillText(`รหัสอ้างอิงเกียรติบัตร: ${params.certificateId}`, 140, 1020);
  ctx.fillStyle = '#20372F';
  ctx.font = '400 18px "Noto Sans Thai", sans-serif';
  ctx.fillText(PARK_OFFICIAL_INFO.nameTh, 140, 1054);
  ctx.fillText(PARK_OFFICIAL_INFO.locationTh, 140, 1084);

  // Right Official Seal / Sign-off
  ctx.textAlign = 'center';
  const signX = canvas.width - 340;
  ctx.strokeStyle = '#20372F';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(signX - 180, 1005);
  ctx.lineTo(signX + 180, 1005);
  ctx.stroke();

  ctx.fillStyle = '#20372F';
  ctx.font = '600 22px "Noto Sans Thai", sans-serif';
  ctx.fillText('ห้องเรียนรู้การท่องเที่ยวเชิงนิเวศน์ “ฅนเดินป่า”', signX, 1044);
  ctx.fillStyle = '#518E45';
  ctx.font = '600 19px "Noto Sans Thai", sans-serif';
  ctx.fillText('อุทยานแห่งชาติแม่วาง จังหวัดเชียงใหม่', signX, 1076);

  const pngDataUrl = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  const jpgData = canvas.toDataURL('image/jpeg', 0.94);
  pdf.addImage(jpgData, 'JPEG', 0, 0, 297, 210);
  const pdfBlob = pdf.output('blob');

  const safeName = params.certificateId.replace(/[^A-Z0-9-]/gi, '');
  return {
    pdfBlob,
    pngDataUrl,
    baseName: `เกียรติบัตร_ฅนเดินป่า_${safeName}`,
  };
}

function formatThaiDateLong(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const months = [
    'มกราคม',
    'กุมภาพันธ์',
    'มีนาคม',
    'เมษายน',
    'พฤษภาคม',
    'มิถุนายน',
    'กรกฎาคม',
    'สิงหาคม',
    'กันยายน',
    'ตุลาคม',
    'พฤศจิกายน',
    'ธันวาคม',
  ];
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d} ${months[(m || 1) - 1] || ''} พ.ศ. ${(y || 2026) + 543}`;
}

function createA4LandscapeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = 1754;
  canvas.height = 1240;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถสร้าง Canvas สำหรับไฟล์ PDF แนวนอนได้');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return [canvas, ctx];
}

export async function downloadDailyRosterPdf(params: {
  dateLabel: string;
  trailFilterLabel: string;
  bookings: Booking[];
  viewMode: 'hikers' | 'groups';
}): Promise<string> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const activeBookings = params.bookings.filter((b) => b.status !== 'cancelled');
  const totalHikers = activeBookings.reduce(
    (sum, b) => sum + (b.participants?.length || 0),
    0
  );
  const logoImg = await loadImage(PARK_OFFICIAL_INFO.logoImage);
  const formattedDateHeading = formatThaiDateLong(params.dateLabel);

  const marginX = 56;
  const pageW = 1754;
  const pageH = 1240;
  const tableW = pageW - marginX * 2;
  const pages: HTMLCanvasElement[] = [];

  const drawHeader = (ctx: CanvasRenderingContext2D, pageNum: number): number => {
    if (logoImg && logoImg.height > 0) {
      const lh = 76;
      const lw = Math.round((logoImg.width / logoImg.height) * lh);
      ctx.drawImage(logoImg, marginX, 46, lw, lh);
    }

    const titleX = logoImg ? marginX + 94 : marginX;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#518E45';
    ctx.font = '600 18px "Noto Sans Thai", sans-serif';
    ctx.fillText(
      `${PARK_OFFICIAL_INFO.parkNameTh} · ${PARK_OFFICIAL_INFO.departmentTh}`,
      titleX,
      68
    );

    ctx.fillStyle = '#20372F';
    ctx.font = '700 28px "Anuphan", "Noto Sans Thai", sans-serif';
    ctx.fillText(
      `บัญชีรายชื่อนักท่องเที่ยวเดินป่ารายวัน (${PARK_OFFICIAL_INFO.shortNameTh})`,
      titleX,
      104
    );

    // Date Pill & Filter Subtitle
    drawRoundedRect(ctx, titleX, 114, 420, 32, 6, '#FEF3C7', '#20372F', 1.5);
    ctx.fillStyle = '#20372F';
    ctx.font = '700 17px "Noto Sans Thai", sans-serif';
    ctx.fillText(`วันที่เดินป่า: ${formattedDateHeading}`, titleX + 12, 136);

    ctx.fillStyle = '#334155';
    ctx.font = '500 17px "Noto Sans Thai", sans-serif';
    ctx.fillText(
      `เส้นทาง: ${params.trailFilterLabel} · โทร. ${PARK_OFFICIAL_INFO.phone}`,
      titleX + 436,
      136
    );

    // Summary Box Top Right
    drawRoundedRect(ctx, pageW - marginX - 310, 48, 310, 90, 10, '#F9F6EB', '#518E45', 1.5);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#518E45';
    ctx.font = '600 15px "Noto Sans Thai", sans-serif';
    ctx.fillText('จำนวนคณะ', pageW - marginX - 232, 74);
    ctx.fillText('นักท่องเที่ยวรวม', pageW - marginX - 86, 74);

    ctx.fillStyle = '#20372F';
    ctx.font = '700 26px "IBM Plex Mono", sans-serif';
    ctx.fillText(String(activeBookings.length), pageW - marginX - 232, 112);
    ctx.fillText(`${totalHikers} ท่าน`, pageW - marginX - 86, 112);

    ctx.strokeStyle = '#518E45';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pageW - marginX - 158, 60);
    ctx.lineTo(pageW - marginX - 158, 126);
    ctx.stroke();

    // Header divider
    ctx.strokeStyle = '#20372F';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(marginX, 158);
    ctx.lineTo(pageW - marginX, 158);
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    ctx.font = '500 14px "Noto Sans Thai", sans-serif';
    ctx.fillText(`หน้า ${pageNum}`, pageW - marginX, pageH - 28);
    ctx.textAlign = 'left';

    return 176;
  };

  type ColDef = { label: string; width: number; align?: 'left' | 'center' };
  const cols: ColDef[] =
    params.viewMode === 'hikers'
      ? [
          { label: 'ที่', width: 52, align: 'center' },
          { label: 'วันที่ / รอบ', width: 150 },
          { label: 'ชื่อ-นามสกุล นักท่องเที่ยว', width: 230 },
          { label: 'อายุ', width: 56, align: 'center' },
          { label: 'รหัสจอง & เส้นทาง', width: 245 },
          { label: 'ที่อยู่ & รถ / ทะเบียน', width: 325 },
          { label: 'ติดต่อ & ฉุกเฉิน', width: 245 },
          { label: 'สุขภาพ / หมายเหตุ', width: 249 },
          { label: 'เช็คอิน', width: 90, align: 'center' },
        ]
      : [
          { label: 'รหัสจอง & วันที่', width: 185 },
          { label: 'เส้นทาง & รอบเวลา', width: 250 },
          { label: 'ผู้ติดต่อหลัก / โทร / ฉุกเฉิน', width: 280 },
          { label: 'รายชื่อผู้ร่วมเดินป่า', width: 737 },
          { label: 'สถานะ & อีเมล', width: 190 },
        ];

  const drawTableHeader = (ctx: CanvasRenderingContext2D, y: number): number => {
    const headerH = 42;
    ctx.fillStyle = '#F9F6EB';
    ctx.fillRect(marginX, y, tableW, headerH);
    ctx.strokeStyle = '#20372F';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(marginX, y, tableW, headerH);

    let cx = marginX;
    ctx.fillStyle = '#20372F';
    ctx.font = '700 16px "Noto Sans Thai", sans-serif';
    cols.forEach((col, i) => {
      if (i > 0) {
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + headerH);
        ctx.strokeStyle = 'rgba(32,55,47,0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (col.align === 'center') {
        ctx.textAlign = 'center';
        ctx.fillText(col.label, cx + col.width / 2, y + 27);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(col.label, cx + 10, y + 27);
      }
      cx += col.width;
    });
    ctx.textAlign = 'left';
    return y + headerH;
  };

  interface RowData {
    cells: string[][];
    hasCheckbox?: boolean;
  }

  const rowItems: RowData[] = [];
  if (params.viewMode === 'hikers') {
    let seq = 0;
    for (const b of activeBookings) {
      for (const p of b.participants) {
        seq += 1;
        rowItems.push({
          hasCheckbox: true,
          cells: [
            [String(seq).padStart(2, '0')],
            [b.date, b.timeSlot],
            [p.fullName],
            [String(p.age)],
            [b.bookingCode, b.trailName],
            [
              p.address || '—',
              p.vehicleType ? `${p.vehicleType} (${p.licensePlate || '-'})` : '—',
            ],
            [p.phone || b.phone, `ฉุกเฉิน: ${p.emergencyContact || b.emergencyContact}`],
            [p.note || '—'],
            [''],
          ],
        });
      }
    }
  } else {
    for (const b of activeBookings) {
      const statusText =
        b.status === 'approved'
          ? 'อนุมัติแล้ว'
          : b.status === 'checked_in'
          ? 'เช็คอินแล้ว'
          : 'รอยืนยัน';
      rowItems.push({
        cells: [
          [b.bookingCode, b.date],
          [b.trailName, b.timeSlot],
          [b.leaderName, b.phone, `ฉุกเฉิน: ${b.emergencyContact}`],
          [
            b.participants
              .map(
                (p, idx) =>
                  `${idx + 1}. ${p.fullName} (${p.age} ปี${
                    p.vehicleType ? ` · ${p.vehicleType} ${p.licensePlate || '-'}` : ''
                  }${p.note ? ` - ${p.note}` : ''})`
              )
              .join(', '),
          ],
          [statusText, b.emailSentAt ? 'ส่งอีเมลแล้ว' : 'ยังไม่ส่งอีเมล'],
        ],
      });
    }
  }

  let [canvas, ctx] = createA4LandscapeCanvas();
  pages.push(canvas);
  let y = drawHeader(ctx, pages.length);
  y = drawTableHeader(ctx, y);

  ctx.font = '400 15px "Noto Sans Thai", sans-serif';

  for (const row of rowItems) {
    const wrappedPerCol: string[][] = row.cells.map((lines, idx) => {
      const maxW = Math.max(24, cols[idx].width - 18);
      const out: string[] = [];
      for (const rawLine of lines) {
        out.push(...wrapLines(ctx, rawLine, maxW));
      }
      return out.length > 0 ? out : [''];
    });
    const maxLines = Math.max(1, ...wrappedPerCol.map((l) => l.length));
    const rowH = Math.max(40, maxLines * 21 + 16);

    if (y + rowH > pageH - 135) {
      [canvas, ctx] = createA4LandscapeCanvas();
      pages.push(canvas);
      y = drawHeader(ctx, pages.length);
      y = drawTableHeader(ctx, y);
      ctx.font = '400 15px "Noto Sans Thai", sans-serif';
    }

    ctx.strokeStyle = 'rgba(32,55,47,0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(marginX, y, tableW, rowH);

    let cx = marginX;
    wrappedPerCol.forEach((lines, colIdx) => {
      const col = cols[colIdx];
      if (colIdx > 0) {
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + rowH);
        ctx.strokeStyle = 'rgba(32,55,47,0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (row.hasCheckbox && colIdx === cols.length - 1) {
        ctx.strokeStyle = '#20372F';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx + col.width / 2 - 9, y + 12, 18, 18);
      } else {
        ctx.fillStyle = '#20372F';
        ctx.font =
          colIdx === 2 && params.viewMode === 'hikers'
            ? '600 15px "Noto Sans Thai", sans-serif'
            : '400 15px "Noto Sans Thai", sans-serif';
        lines.forEach((line, lineIdx) => {
          const ly = y + 24 + lineIdx * 21;
          if (col.align === 'center') {
            ctx.textAlign = 'center';
            ctx.fillText(line, cx + col.width / 2, ly);
          } else {
            ctx.textAlign = 'left';
            ctx.fillText(line, cx + 9, ly);
          }
        });
      }
      cx += col.width;
    });

    y += rowH;
  }

  // Officer Sign-off Footer on Last Page
  if (y + 96 > pageH - 40) {
    [canvas, ctx] = createA4LandscapeCanvas();
    pages.push(canvas);
    y = drawHeader(ctx, pages.length);
  }
  const signY = Math.max(y + 26, pageH - 120);
  ctx.strokeStyle = 'rgba(81,142,69,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(marginX, signY);
  ctx.lineTo(pageW - marginX, signY);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#20372F';
  ctx.font = '400 16px "Noto Sans Thai", sans-serif';
  ctx.fillText(
    `เอกสารสำหรับเจ้าหน้าที่ประจำจุดตรวจห้องเรียนรู้ “ฅนเดินป่า” อุทยานแห่งชาติแม่วาง (วันที่เดินป่า: ${formattedDateHeading})`,
    marginX,
    signY + 34
  );

  ctx.textAlign = 'right';
  ctx.fillText('ลงชื่อเจ้าหน้าที่ประจำวัน / ผู้ตรวจปล่อยคณะ ......................................................', pageW - marginX, signY + 34);
  ctx.fillStyle = '#64748B';
  ctx.font = '400 14px "Noto Sans Thai", sans-serif';
  ctx.fillText(
    `(วันที่พิมพ์: ${new Date().toLocaleDateString('th-TH')})`,
    pageW - marginX,
    signY + 60
  );

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((canvasPage, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvasPage.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', 0, 0, 297, 210);
  });

  const safeDate = params.dateLabel.replace(/[^0-9-]/g, '') || 'daily';
  const filename = `บัญชีรายชื่อเดินป่า_${safeDate}.pdf`;
  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}
