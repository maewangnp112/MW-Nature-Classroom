import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { PARK_BOOKING_RULES, PARK_OFFICIAL_INFO } from '../data/defaultParkData';
import type { Booking } from '../types/park';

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
  booking: Booking
): Promise<{ blob: Blob; filename: string }> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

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

  // Decide if Rules + Signature fit on Page 1 or need Page 2
  const estimatedRulesAndSignHeight = 520;
  let targetCtx = ctx1;
  if (y + estimatedRulesAndSignHeight > page1.height - 56) {
    const [page2, ctx2] = createA4Canvas();
    pages.push(page2);
    targetCtx = ctx2;
    y = 72;
  }

  // Rules Box
  targetCtx.font = '400 16px "Noto Sans Thai", sans-serif';
  const preparedRules = PARK_BOOKING_RULES.map((rule) =>
    wrapLines(targetCtx, `${rule.title}: ${rule.detail}`, contentWidth - 44)
  );
  const totalRuleLines = preparedRules.reduce((sum, arr) => sum + arr.length, 0);
  const rulesHeight = 110 + totalRuleLines * 22 + preparedRules.length * 6;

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
  targetCtx.fillText(
    'กฎระเบียบและข้อปฏิบัติการเข้าศึกษาธรรมชาติ อุทยานแห่งชาติแม่วาง',
    margin + 22,
    y + 34
  );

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

  targetCtx.fillStyle = '#518E45';
  targetCtx.font = '600 16px "Noto Sans Thai", sans-serif';
  targetCtx.fillText(
    'อัตราค่าบริการเข้าอุทยานฯ (ชำระ ณ ด่านเก็บค่าบริการ): ชาวไทย ผู้ใหญ่ 20 บ. / เด็ก 10 บ. · ต่างชาติ ผู้ใหญ่ 100 บ. / เด็ก 50 บ. · รถยนต์ 4 ล้อ 30 บ.',
    margin + 22,
    ry + 8
  );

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

export async function downloadBookingPassPdf(booking: Booking): Promise<string> {
  const { blob, filename } = await generateBookingPassPdf(booking);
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

export interface AutoEmailResult {
  ok: boolean;
  configured: boolean;
  sentTo: string[];
  message: string;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('ไม่สามารถแปลงไฟล์ PDF สำหรับส่งอีเมลได้'));
    reader.readAsDataURL(blob);
  });
}

export async function sendBookingPassEmailAuto(
  booking: Booking
): Promise<AutoEmailResult> {
  const recipients = Array.from(
    new Set(
      [
        ...booking.participants.map((p) => (p.email || '').trim()),
        (booking.email || '').trim(),
      ].filter((e) => e.length >= 5 && e.includes('@'))
    )
  ).slice(0, 15);

  if (recipients.length === 0) {
    return {
      ok: false,
      configured: true,
      sentTo: [],
      message: 'ไม่พบอีเมลผู้รับสำหรับการส่งใบจองอัตโนมัติ',
    };
  }

  try {
    const { blob, filename } = await generateBookingPassPdf(booking);
    const pdfBase64 = await blobToBase64(blob);
    const response = await fetch('/api/send-booking-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipients,
        bookingCode: booking.bookingCode,
        trailName: booking.trailName,
        date: booking.date,
        timeSlot: booking.timeSlot,
        participantCount: booking.participantCount,
        contactName: booking.leaderName,
        pdfBase64,
        filename,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as Partial<AutoEmailResult>;
    return {
      ok: Boolean(response.ok && data.ok),
      configured: data.configured !== false,
      sentTo: Array.isArray(data.sentTo) ? data.sentTo : [],
      message:
        data.message ||
        (response.ok
          ? `ส่งอีเมลใบจอง PDF ไปยัง ${recipients.join(', ')} เรียบร้อยแล้ว`
          : 'ไม่สามารถส่งอีเมลอัตโนมัติได้ในขณะนี้'),
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      sentTo: [],
      message:
        err instanceof Error
          ? `ส่งอีเมลอัตโนมัติไม่สำเร็จ: ${err.message}`
          : 'เกิดข้อผิดพลาดในการเชื่อมต่อระบบส่งอีเมล',
    };
  }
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

  const logoImg = await loadImage('/assets/maewang-school-logo-cutout.png');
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
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Logo centered at top
  if (logoImg) {
    const lh = 165;
    const lw = Math.round((logoImg.width / logoImg.height) * lh);
    ctx.drawImage(logoImg, (canvas.width - lw) / 2, 112, lw, lh);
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
