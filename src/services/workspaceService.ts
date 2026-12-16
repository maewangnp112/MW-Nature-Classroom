import {
  formatAnnualClosureSummary,
  getTimeSlotCapacity,
  isTrailWalkInNoBooking,
  type Booking,
  type BookingRulesConfig,
  type BookingSchedule,
  type EcologyEntry,
  type FirstAidBagConfig,
  type FirstAidEquipmentItem,
  type FirstAidTopic,
  type GalleryPhoto,
  type LearningModule,
  type NatureHandbookItem,
  type QuizQuestion,
  type Trail,
} from '../types/park';

function assertToken(token: string | null): string {
  if (!token) {
    throw new Error('กรุณาเชื่อมต่อสิทธิ์ Google Workspace ผ่านปุ่ม "เชื่อมต่อ Google Workspace" อีกครั้ง');
  }
  return token;
}

function clampSheetCell(value: unknown, maxLen = 45000): string {
  const str = String(value ?? '');
  return str.length > maxLen ? `${str.slice(0, maxLen - 30)}... [ข้อความถูกตัดทอนสำหรับ Sheet]` : str;
}

function formatImageSourceForSheet(imageUrl?: string): string {
  const trimmed = (imageUrl || '').trim();
  if (!trimmed) return '-';
  if (trimmed.startsWith('data:')) {
    return `[รูปภาพอัปโหลดในระบบ (${Math.round(trimmed.length / 1024)} KB) — เก็บต้นฉบับครบในไฟล์สำรอง .json]`;
  }
  return clampSheetCell(trimmed, 2000);
}

async function throwWorkspaceHttpError(res: Response, actionLabel: string): Promise<never> {
  if (res.status === 401) {
    throw new Error(
      `สิทธิ์เชื่อมต่อ Google Workspace หมดอายุแล้ว กรุณากดปุ่ม "เชื่อมต่อ Google Workspace" ด้านบนเพื่อยืนยันสิทธิ์ใหม่ (${actionLabel})`
    );
  }
  const errText = await res.text();
  throw new Error(`${actionLabel} (${res.status}): ${errText}`);
}

function statusLabelTh(status: Booking['status']): string {
  switch (status) {
    case 'approved':
      return 'อนุมัติแล้ว';
    case 'checked_in':
      return 'เช็คอินเข้าป่าแล้ว';
    case 'cancelled':
      return 'ยกเลิก';
    default:
      return 'ยืนยันการจอง';
  }
}

export function buildRosterRows(bookings: Booking[]): string[][] {
  const header = [
    'รหัสการจอง',
    'วันที่เดินป่า',
    'รอบเวลา',
    'เส้นทางศึกษาธรรมชาติ',
    'ผู้ติดต่อหลัก / ลำดับที่ 1',
    'เบอร์โทรติดต่อ',
    'อีเมล',
    'ผู้ติดต่อฉุกเฉิน',
    'จำนวนผู้เดินป่า',
    'รายละเอียดนักท่องเที่ยวทั้งหมด (ชื่อ / อายุ / โทร / ที่อยู่ / รถ / ทะเบียน / หมายเหตุ)',
    'รับรองหลัก Leave No Trace',
    'สถานะการจอง',
    'สถานะส่งอีเมล',
    'บันทึกเพิ่มเติม',
  ];

  const rows = bookings.map((b) => [
    b.bookingCode,
    b.date,
    b.timeSlot,
    b.trailName,
    b.leaderName,
    b.phone,
    b.email,
    b.emergencyContact,
    String(b.participantCount),
    b.participants
      .map((p, idx) => {
        const parts = [
          `${idx + 1}. ${p.fullName} (${p.age} ปี)`,
          p.phone ? `โทร ${p.phone}` : '',
          p.address ? `ที่อยู่ ${p.address}` : '',
          p.vehicleType ? `รถ: ${p.vehicleType}` : '',
          p.licensePlate ? `ทะเบียน: ${p.licensePlate}` : '',
          p.emergencyContact ? `ฉุกเฉิน: ${p.emergencyContact}` : '',
          p.note ? `หมายเหตุ: ${p.note}` : '',
        ].filter(Boolean);
        return parts.join(' · ');
      })
      .join(' | '),
    b.ecoPledgeAccepted ? 'รับทราบแล้ว' : 'ยังไม่รับทราบ',
    statusLabelTh(b.status),
    b.emailSentAt ? `ส่งแล้ว (${b.emailSentAt.slice(0, 10)})` : 'ยังไม่ส่งอีเมล',
    [b.notes, b.officerNote].filter(Boolean).join(' / '),
  ]);

  return [header, ...rows];
}

export function generateCsvContent(bookings: Booking[]): string {
  const rows = buildRosterRows(bookings);
  const escapeCsv = (cell: string) => `"${String(cell ?? '').replace(/"/g, '""')}"`;
  const csvBody = rows.map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  // UTF-8 BOM so Microsoft Excel renders Thai characters properly
  return `\uFEFF${csvBody}`;
}

export async function exportDailyRosterToSheets(
  token: string | null,
  dateLabel: string,
  bookings: Booking[]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const accessToken = assertToken(token);
  const title = `รายชื่อผู้จองเดินป่า อุทยานแห่งชาติแม่วาง (${dateLabel})`;

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: 'รายชื่อผู้จองเดินป่า' } }],
    }),
  });

  if (!createRes.ok) {
    await throwWorkspaceHttpError(createRes, 'ไม่สามารถสร้าง Google Sheet ได้');
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: { properties?: { title?: string } }[];
  };

  const sheetTitle = created.sheets?.[0]?.properties?.title || 'รายชื่อผู้จองเดินป่า';
  const values = buildRosterRows(bookings);

  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values/${encodeURIComponent(
      `${sheetTitle}!A1`
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values }),
    }
  );

  if (!updateRes.ok) {
    await throwWorkspaceHttpError(updateRes, 'สร้างชีตแล้วแต่เขียนข้อมูลไม่สำเร็จ');
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
  };
}

export async function uploadPhotoToDrive(
  token: string | null,
  file: File,
  title: string
): Promise<{ fileId: string; imageUrl: string; webViewLink: string }> {
  const accessToken = assertToken(token);

  const metadata = {
    name: `${title || file.name}`,
    mimeType: file.type || 'image/jpeg',
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', file);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,thumbnailLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (!uploadRes.ok) {
    await throwWorkspaceHttpError(uploadRes, 'อัปโหลดรูปไปยัง Google Drive ไม่สำเร็จ');
  }

  const uploaded = (await uploadRes.json()) as {
    id: string;
    webViewLink?: string;
    thumbnailLink?: string;
  };

  // Grant read access so gallery visitors can view the image cleanly
  await fetch(`https://www.googleapis.com/drive/v3/files/${uploaded.id}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  });

  return {
    fileId: uploaded.id,
    imageUrl: `https://lh3.googleusercontent.com/d/${uploaded.id}=w1200`,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
  };
}

export async function uploadRosterReportToDrive(
  token: string | null,
  dateLabel: string,
  bookings: Booking[]
): Promise<{ fileId: string; webViewLink: string }> {
  const accessToken = assertToken(token);
  const csvContent = generateCsvContent(bookings);
  const metadata = {
    name: `รายชื่อฅนเดินป่า_แม่วาง_${dateLabel}.csv`,
    mimeType: 'text/csv',
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }));

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (!res.ok) {
    await throwWorkspaceHttpError(res, 'บันทึกรายงานลง Google Drive ไม่สำเร็จ');
  }

  const data = (await res.json()) as { id: string; webViewLink?: string };
  return {
    fileId: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function syncDayScheduleToCalendar(
  token: string | null,
  dateStr: string,
  bookings: Booking[]
): Promise<{ eventId: string; htmlLink: string }> {
  const accessToken = assertToken(token);
  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const totalHikers = activeBookings.reduce((sum, b) => sum + b.participantCount, 0);

  const summaryLines = activeBookings.map(
    (b, idx) =>
      `${idx + 1}. [${b.bookingCode}] ${b.trailName} (${b.timeSlot}) — ผู้ติดต่อลำดับที่ 1: ${b.leaderName} (${b.participantCount} คน, โทร ${b.phone})`
  );

  const startIso = `${dateStr}T08:00:00+07:00`;
  const endIso = `${dateStr}T16:30:00+07:00`;

  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: `ฅนเดินป่า แม่วาง: ${activeBookings.length} คณะ (${totalHikers} คน)`,
      location: 'ห้องเรียนรู้การท่องเที่ยวเชิงนิเวศน์ ฅนเดินป่า อุทยานแห่งชาติแม่วาง จ.เชียงใหม่',
      description:
        summaryLines.length > 0
          ? `รายชื่อคณะเดินป่าประจำวันที่ ${dateStr}\n\n${summaryLines.join('\n')}`
          : `ตารางปฏิบัติงานห้องเรียนรู้ ฅนเดินป่า ประจำวันที่ ${dateStr}`,
      start: {
        dateTime: startIso,
        timeZone: 'Asia/Bangkok',
      },
      end: {
        dateTime: endIso,
        timeZone: 'Asia/Bangkok',
      },
    }),
  });

  if (!res.ok) {
    await throwWorkspaceHttpError(res, 'บันทึกตารางลง Google Calendar ไม่สำเร็จ');
  }

  const created = (await res.json()) as { id: string; htmlLink: string };
  return {
    eventId: created.id,
    htmlLink: created.htmlLink,
  };
}

export interface FullBackupPayload {
  bookings: Booking[];
  trails: Trail[];
  modules: LearningModule[];
  handbookItems: NatureHandbookItem[];
  firstAidBag?: FirstAidBagConfig;
  firstAidEquipment?: FirstAidEquipmentItem[];
  firstAidTopics?: FirstAidTopic[];
  bookingRules: BookingRulesConfig;
  quizQuestions: QuizQuestion[];
  bookingSchedule: BookingSchedule;
  ecologyEntries: EcologyEntry[];
  galleryPhotos: GalleryPhoto[];
}

export interface ParkBackupSnapshot {
  app: 'maewang-khondoenpa';
  version: number;
  exportedAt: string;
  exportedBy: string;
  data: FullBackupPayload;
}

export function createBackupJsonContent(
  payload: FullBackupPayload,
  exportedBy: string
): string {
  const snapshot: ParkBackupSnapshot = {
    app: 'maewang-khondoenpa',
    version: 1,
    exportedAt: new Date().toISOString(),
    exportedBy: exportedBy || 'officer',
    data: payload,
  };
  return JSON.stringify(snapshot, null, 2);
}

export function parseBackupSnapshotJson(rawText: string): ParkBackupSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('ไฟล์ที่เลือกไม่ใช่รูปแบบ JSON ที่ถูกต้อง กรุณาเลือกไฟล์สำรองข้อมูล .json ที่ส่งออกจากระบบ');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('โครงสร้างไฟล์สำรองข้อมูลไม่ถูกต้อง');
  }

  const obj = parsed as Record<string, unknown>;
  const dataObj =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : obj;

  const trails = Array.isArray(dataObj.trails) ? (dataObj.trails as Trail[]) : [];
  const modules = Array.isArray(dataObj.modules) ? (dataObj.modules as LearningModule[]) : [];
  const handbookItems = Array.isArray(dataObj.handbookItems)
    ? (dataObj.handbookItems as NatureHandbookItem[])
    : [];
  const quizQuestions = Array.isArray(dataObj.quizQuestions)
    ? (dataObj.quizQuestions as QuizQuestion[])
    : [];
  const ecologyEntries = Array.isArray(dataObj.ecologyEntries)
    ? (dataObj.ecologyEntries as EcologyEntry[])
    : [];
  const galleryPhotos = Array.isArray(dataObj.galleryPhotos)
    ? (dataObj.galleryPhotos as GalleryPhoto[])
    : [];
  const bookings = Array.isArray(dataObj.bookings) ? (dataObj.bookings as Booking[]) : [];

  const bookingRules =
    dataObj.bookingRules && typeof dataObj.bookingRules === 'object'
      ? (dataObj.bookingRules as BookingRulesConfig)
      : null;
  const bookingSchedule =
    dataObj.bookingSchedule && typeof dataObj.bookingSchedule === 'object'
      ? (dataObj.bookingSchedule as BookingSchedule)
      : null;
  const firstAidBag =
    dataObj.firstAidBag && typeof dataObj.firstAidBag === 'object'
      ? (dataObj.firstAidBag as FirstAidBagConfig)
      : undefined;
  const firstAidEquipment = Array.isArray(dataObj.firstAidEquipment)
    ? (dataObj.firstAidEquipment as FirstAidEquipmentItem[])
    : undefined;
  const firstAidTopics = Array.isArray(dataObj.firstAidTopics)
    ? (dataObj.firstAidTopics as FirstAidTopic[])
    : undefined;

  if (
    trails.length === 0 &&
    modules.length === 0 &&
    handbookItems.length === 0 &&
    quizQuestions.length === 0 &&
    ecologyEntries.length === 0 &&
    galleryPhotos.length === 0 &&
    !firstAidBag &&
    (!firstAidEquipment || firstAidEquipment.length === 0) &&
    (!firstAidTopics || firstAidTopics.length === 0) &&
    !bookingRules &&
    !bookingSchedule
  ) {
    throw new Error('ไม่พบข้อมูลการตั้งค่าที่กู้คืนได้ในไฟล์นี้ กรุณาตรวจสอบไฟล์สำรองอีกครั้ง');
  }

  return {
    app: 'maewang-khondoenpa',
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    exportedBy: typeof obj.exportedBy === 'string' ? obj.exportedBy : 'officer',
    data: {
      bookings,
      trails,
      modules,
      handbookItems,
      ...(firstAidBag ? { firstAidBag } : {}),
      ...(firstAidEquipment ? { firstAidEquipment } : {}),
      ...(firstAidTopics ? { firstAidTopics } : {}),
      bookingRules: bookingRules || {
        id: 'global',
        headerTitle: 'กฎระเบียบและข้อปฏิบัติการเข้าศึกษาธรรมชาติ อุทยานแห่งชาติแม่วาง',
        rules: [],
        feeFooterNote: '',
      },
      quizQuestions,
      bookingSchedule: bookingSchedule || {
        id: 'global',
        mode: 'open_except_closed',
        openDates: [],
        closedDates: [],
        timeSlots: ['08:00 น. (แนะนำ)'],
      },
      ecologyEntries,
      galleryPhotos,
    },
  };
}

export async function uploadFullBackupJsonToDrive(
  token: string | null,
  snapshotJson: string,
  fileName: string
): Promise<{ fileId: string; webViewLink: string }> {
  const accessToken = assertToken(token);
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', new Blob([snapshotJson], { type: 'application/json;charset=utf-8;' }));

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (!res.ok) {
    await throwWorkspaceHttpError(res, 'อัปโหลดไฟล์สำรองข้อมูล .json ลง Google Drive ไม่สำเร็จ');
  }

  const data = (await res.json()) as { id: string; webViewLink?: string };
  return {
    fileId: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function backupAllDataToGoogleSheet(
  token: string | null,
  existingSpreadsheetId: string | null | undefined,
  payload: FullBackupPayload
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; createdNew: boolean }> {
  const accessToken = assertToken(token);
  const nowThai = new Date().toLocaleString('th-TH');

  const sheetPayloads: { title: string; rows: string[][] }[] = [
    {
      title: 'รายชื่อผู้จองเดินป่า',
      rows: buildRosterRows(payload.bookings).map((row) =>
        row.map((cell) => clampSheetCell(cell))
      ),
    },
    {
      title: 'ตั้งค่าเส้นทางเดินป่า',
      rows: [
        [
          'รหัสเส้นทาง',
          'ชื่อเส้นทาง',
          'ชื่ออังกฤษ',
          'ประเภท',
          'การจองล่วงหน้า',
          'ห้วงเวลาเปิดให้บริการ',
          'ระยะทาง(กม.)',
          'เวลาเดิน',
          'ระดับความยาก',
          'โควตา/วัน',
          'จุดเริ่มต้น',
          'จุดหมาย',
          'สถานะเปิดจอง',
          'รูปภาพปก',
          'คำอธิบาย',
        ],
        ...payload.trails.map((t) => [
          clampSheetCell(t.id),
          clampSheetCell(t.name),
          clampSheetCell(t.englishName || ''),
          clampSheetCell(t.trailCategory || ''),
          isTrailWalkInNoBooking(t) ? 'ไม่ต้องจองล่วงหน้า (Walk-in)' : 'ต้องจองคิวล่วงหน้า',
          clampSheetCell(t.openPeriodText || ''),
          String(t.distanceKm),
          clampSheetCell(t.durationText),
          clampSheetCell(t.difficulty),
          String(t.maxDailyQuota),
          clampSheetCell(t.startPointLabel || ''),
          clampSheetCell(t.endPointLabel || ''),
          t.isActive ? 'เปิดให้บริการ' : 'ปิดชั่วคราว',
          formatImageSourceForSheet(t.imageUrl),
          clampSheetCell(t.description),
        ]),
      ],
    },
    {
      title: 'ตั้งค่าบทเรียนฅนเดินป่า',
      rows: [
        ['รหัส', 'ลำดับ', 'หมวดหมู่', 'หัวข้อบทเรียน', 'คำโปรย', 'ลิงก์ YouTube', 'รูปภาพประกอบ', 'ข้อปฏิบัติสำคัญ', 'เนื้อหา'],
        ...payload.modules.map((m) => [
          clampSheetCell(m.id),
          String(m.order),
          clampSheetCell(m.category),
          clampSheetCell(m.title),
          clampSheetCell(m.subtitle || ''),
          clampSheetCell(m.youtubeUrl || ''),
          formatImageSourceForSheet(m.imageUrl),
          clampSheetCell((m.keyTakeaways || []).join(' | ')),
          clampSheetCell(m.content),
        ]),
      ],
    },
    {
      title: 'ตั้งค่าคู่มือห้องเรียนธรรมชาติ',
      rows: [
        ['รหัส', 'หมวดหมู่', 'ลำดับ', 'หัวข้อ', 'รูปภาพประกอบ', 'รายละเอียด'],
        ...payload.handbookItems.map((h) => [
          clampSheetCell(h.id),
          clampSheetCell(h.category),
          String(h.order),
          clampSheetCell(h.title),
          formatImageSourceForSheet(h.imageUrl),
          clampSheetCell(h.detail),
        ]),
      ],
    },
    {
      title: 'ตั้งค่ากฎระเบียบใบจอง',
      rows: [
        ['หัวข้อใหญ่กฎระเบียบ', clampSheetCell(payload.bookingRules.headerTitle)],
        ['หมายเหตุค่าบริการด้านล่าง', clampSheetCell(payload.bookingRules.feeFooterNote)],
        ['ลำดับข้อ', 'หัวข้อกฎระเบียบ', 'รายละเอียดข้อบังคับ'],
        ...payload.bookingRules.rules.map((r, idx) => [
          String(idx + 1),
          clampSheetCell(r.title),
          clampSheetCell(r.detail),
        ]),
      ],
    },
    {
      title: 'ตั้งค่าแบบทดสอบ',
      rows: [
        ['รหัส', 'ลำดับ', 'คำถาม', 'ตัวเลือกทั้งหมด', 'ลำดับคำตอบที่ถูก (เริ่ม 1)'],
        ...payload.quizQuestions.map((q) => [
          clampSheetCell(q.id),
          String(q.order),
          clampSheetCell(q.question),
          clampSheetCell(q.options.join(' | ')),
          String((q.correctIndex || 0) + 1),
        ]),
      ],
    },
    {
      title: 'ตั้งค่ากำหนดวันเวลาจอง',
      rows: [
        ['เวลาเปิด-ปิดบริการของอุทยานฯ', clampSheetCell(payload.bookingSchedule.parkOpenHoursText || 'เปิดบริการทุกวัน 08:00 – 16:30 น.')],
        ['ปิดเพื่อฟื้นฟูทรัพยากรประจำปี', payload.bookingSchedule.annualClosureEnabled === false ? 'ปิดใช้งาน' : 'เปิดใช้งาน'],
        ['เดือนที่ปิดฟื้นฟูประจำปี', clampSheetCell(formatAnnualClosureSummary(payload.bookingSchedule) || 'ไม่มี')],
        ['ข้อความประกาศปิดฟื้นฟูประจำปี', clampSheetCell(payload.bookingSchedule.annualClosureNote || '')],
        ['โหมดเปิดจอง', payload.bookingSchedule.mode],
        ['วันเริ่มต้นเปิดจอง', payload.bookingSchedule.minDate || '-'],
        ['วันสิ้นสุดเปิดจอง', payload.bookingSchedule.maxDate || '-'],
        ['รอบเวลาเดินป่า (จำนวนรับต่อรอบ)', clampSheetCell((payload.bookingSchedule.timeSlots || []).map((s) => `${s} (${getTimeSlotCapacity(payload.bookingSchedule, s)} คน)`).join(' | '))],
        ['วันที่เปิดเฉพาะ', clampSheetCell(payload.bookingSchedule.openDates.join(', '))],
        ['วันที่ปิดพิเศษ', clampSheetCell(payload.bookingSchedule.closedDates.join(', '))],
        ['ประกาศเพิ่มเติม', clampSheetCell(payload.bookingSchedule.note || '')],
        ['สำรองข้อมูลล่าสุดเมื่อ', nowThai],
      ],
    },
    {
      title: 'ตั้งค่าสารานุกรมสิ่งมีชีวิต',
      rows: [
        ['รหัส', 'ลำดับ', 'ชื่อสิ่งมีชีวิต', 'บทบาท', 'รูปภาพ', 'คำอธิบาย'],
        ...payload.ecologyEntries.map((e) => [
          clampSheetCell(e.id),
          String(e.order),
          clampSheetCell(e.name),
          clampSheetCell(e.role),
          formatImageSourceForSheet(e.imageUrl),
          clampSheetCell(e.description),
        ]),
      ],
    },
    {
      title: 'ตั้งค่าคลังภาพกิจกรรม',
      rows: [
        ['รหัส', 'หมวดหมู่', 'ชื่อภาพ', 'คำบรรยาย', 'ลิงก์รูปภาพ / แหล่งที่มา', 'Google Drive File ID'],
        ...(payload.galleryPhotos || []).map((g) => [
          clampSheetCell(g.id),
          clampSheetCell(g.category),
          clampSheetCell(g.title),
          clampSheetCell(g.caption || ''),
          formatImageSourceForSheet(g.imageUrl),
          clampSheetCell(g.driveFileId || ''),
        ]),
      ],
    },
    {
      title: 'ตั้งค่ากระเป๋ายาปฐมพยาบาล',
      rows: [
        ['หัวข้อแผนภาพกระเป๋ายา', clampSheetCell(payload.firstAidBag?.title || '-')],
        ['คำอธิบายแผนภาพ', clampSheetCell(payload.firstAidBag?.subtitle || '-')],
        ['รูปภาพกระเป๋ายาหลัก', formatImageSourceForSheet(payload.firstAidBag?.bagImageUrl)],
        ['รหัส', 'ลำดับ', 'ตำแหน่ง', 'พิกัด X(%)', 'พิกัด Y(%)', 'ชื่ออุปกรณ์', 'รูปภาพอุปกรณ์', 'คำอธิบาย'],
        ...(payload.firstAidEquipment || []).map((eq) => [
          clampSheetCell(eq.id),
          String(eq.order),
          clampSheetCell(eq.placement),
          String(eq.anchorX),
          String(eq.anchorY),
          clampSheetCell(eq.name),
          formatImageSourceForSheet(eq.imageUrl),
          clampSheetCell(eq.detail),
        ]),
      ],
    },
    {
      title: 'ตั้งค่าขั้นตอนปฐมพยาบาล',
      rows: [
        ['รหัสหัวข้อ', 'ลำดับหัวข้อ', 'หัวข้อการปฐมพยาบาล', 'คำอธิบายภาพรวม', 'ข้อควรระวัง', 'ลำดับขั้นตอน', 'ชื่อขั้นตอน', 'รูปภาพขั้นตอน', 'คำอธิบายขั้นตอน'],
        ...(payload.firstAidTopics || []).flatMap((topic) =>
          topic.steps && topic.steps.length > 0
            ? topic.steps.map((step) => [
                clampSheetCell(topic.id),
                String(topic.order),
                clampSheetCell(topic.title),
                clampSheetCell(topic.summary),
                clampSheetCell(topic.cautionNote || ''),
                String(step.order),
                clampSheetCell(step.title),
                formatImageSourceForSheet(step.imageUrl),
                clampSheetCell(step.description),
              ])
            : [
                [
                  clampSheetCell(topic.id),
                  String(topic.order),
                  clampSheetCell(topic.title),
                  clampSheetCell(topic.summary),
                  clampSheetCell(topic.cautionNote || ''),
                  '-',
                  '-',
                  '-',
                  '-',
                ],
              ]
        ),
      ],
    },
  ];

  let targetSpreadsheetId = existingSpreadsheetId?.trim() || '';
  let targetSpreadsheetUrl = targetSpreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}/edit`
    : '';
  let createdNew = false;

  if (targetSpreadsheetId) {
    const checkRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        targetSpreadsheetId
      )}?fields=spreadsheetId,spreadsheetUrl,sheets.properties.title`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (checkRes.status === 401) {
      await throwWorkspaceHttpError(checkRes, 'ไม่สามารถตรวจสอบ Google Sheet สำรองข้อมูลได้');
    }
    if (checkRes.ok) {
      const existingData = (await checkRes.json()) as {
        spreadsheetId: string;
        spreadsheetUrl: string;
        sheets?: { properties?: { title?: string } }[];
      };
      targetSpreadsheetId = existingData.spreadsheetId;
      targetSpreadsheetUrl = existingData.spreadsheetUrl;
      const existingTitles = new Set(
        (existingData.sheets || [])
          .map((s) => s.properties?.title)
          .filter((t): t is string => Boolean(t))
      );
      const missingSheets = sheetPayloads
        .filter((s) => !existingTitles.has(s.title))
        .map((s) => ({ addSheet: { properties: { title: s.title } } }));
      if (missingSheets.length > 0) {
        await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            targetSpreadsheetId
          )}:batchUpdate`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ requests: missingSheets }),
          }
        );
      }
    } else {
      targetSpreadsheetId = '';
    }
  }

  if (!targetSpreadsheetId) {
    createdNew = true;
    const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: {
          title: `ฐานข้อมูลสำรอง ห้องเรียนรู้ ฅนเดินป่า อุทยานแห่งชาติแม่วาง`,
        },
        sheets: sheetPayloads.map((s) => ({
          properties: { title: s.title },
        })),
      }),
    });
    if (!createRes.ok) {
      await throwWorkspaceHttpError(createRes, 'ไม่สามารถสร้างไฟล์ Google Sheet สำรองข้อมูลได้');
    }
    const created = (await createRes.json()) as {
      spreadsheetId: string;
      spreadsheetUrl: string;
    };
    targetSpreadsheetId = created.spreadsheetId;
    targetSpreadsheetUrl = created.spreadsheetUrl;
  } else {
    // Clear existing ranges first so deleted entries don't leave stale rows
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        targetSpreadsheetId
      )}/values:batchClear`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ranges: sheetPayloads.map((s) => `'${s.title}'!A:Z`),
        }),
      }
    );
  }

  const batchWriteRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      targetSpreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: sheetPayloads.map((s) => ({
          range: `'${s.title}'!A1`,
          values: s.rows,
        })),
      }),
    }
  );

  if (!batchWriteRes.ok) {
    await throwWorkspaceHttpError(batchWriteRes, 'เขียนข้อมูลสำรองลง Google Sheet ไม่สำเร็จ');
  }

  return {
    spreadsheetId: targetSpreadsheetId,
    spreadsheetUrl: targetSpreadsheetUrl,
    createdNew,
  };
}
