import type { Booking } from '../types/park';

function assertToken(token: string | null): string {
  if (!token) {
    throw new Error('กรุณาเชื่อมต่อสิทธิ์ Google Workspace ผ่านปุ่ม Sign in with Google อีกครั้ง');
  }
  return token;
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
    'สถานะ',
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
    const errText = await createRes.text();
    throw new Error(`ไม่สามารถสร้าง Google Sheet ได้ (${createRes.status}): ${errText}`);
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
    const errText = await updateRes.text();
    throw new Error(`สร้างชีตแล้วแต่เขียนข้อมูลไม่สำเร็จ (${updateRes.status}): ${errText}`);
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
    const errText = await uploadRes.text();
    throw new Error(`อัปโหลดรูปไปยัง Google Drive ไม่สำเร็จ (${uploadRes.status}): ${errText}`);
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
    const errText = await res.text();
    throw new Error(`บันทึกรายงานลง Google Drive ไม่สำเร็จ (${res.status}): ${errText}`);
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
    const errText = await res.text();
    throw new Error(`บันทึกตารางลง Google Calendar ไม่สำเร็จ (${res.status}): ${errText}`);
  }

  const created = (await res.json()) as { id: string; htmlLink: string };
  return {
    eventId: created.id,
    htmlLink: created.htmlLink,
  };
}
