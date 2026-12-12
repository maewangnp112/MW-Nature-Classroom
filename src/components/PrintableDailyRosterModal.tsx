import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Download, Printer, Users, X } from 'lucide-react';
import { PARK_OFFICIAL_INFO } from '../data/defaultParkData';
import type { Booking } from '../types/park';
import { downloadDailyRosterPdf } from '../utils/bookingPdf';

interface Props {
  open: boolean;
  dateLabel: string;
  trailFilterLabel: string;
  bookings: Booking[];
  onClose: () => void;
}

function formatThaiDate(dateStr: string): string {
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

function formatThaiShortDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const months = [
    'ม.ค.',
    'ก.พ.',
    'มี.ค.',
    'เม.ย.',
    'พ.ค.',
    'มิ.ย.',
    'ก.ค.',
    'ส.ค.',
    'ก.ย.',
    'ต.ค.',
    'พ.ย.',
    'ธ.ค.',
  ];
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d} ${months[(m || 1) - 1] || ''} ${String((y || 2026) + 543).slice(-2)}`;
}

export const PrintableDailyRosterModal: React.FC<Props> = ({
  open,
  dateLabel,
  trailFilterLabel,
  bookings,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'hikers' | 'groups'>('hikers');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    if (!open) return;
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-print-orientation', 'landscape');
    styleEl.textContent = `
      @media print {
        @page {
          size: A4 landscape !important;
          size: 297mm 210mm;
          margin: 8mm 10mm;
        }
      }
    `;
    document.head.appendChild(styleEl);
    return () => {
      styleEl.remove();
    };
  }, [open]);

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'cancelled'),
    [bookings]
  );

  const flatHikers = useMemo(() => {
    const rows: {
      seq: number;
      bookingCode: string;
      trailName: string;
      timeSlot: string;
      date: string;
      fullName: string;
      age: number;
      phone: string;
      address: string;
      vehicleInfo: string;
      note: string;
      emergencyContact: string;
      status: Booking['status'];
    }[] = [];
    let seq = 0;
    for (const b of activeBookings) {
      for (const p of b.participants) {
        seq += 1;
        rows.push({
          seq,
          bookingCode: b.bookingCode,
          trailName: b.trailName,
          timeSlot: b.timeSlot,
          date: b.date,
          fullName: p.fullName,
          age: p.age,
          phone: p.phone || b.phone,
          address: p.address || '—',
          vehicleInfo: p.vehicleType
            ? `${p.vehicleType} (${p.licensePlate || '-'})`
            : '—',
          note: p.note || '',
          emergencyContact: p.emergencyContact || b.emergencyContact,
          status: b.status,
        });
      }
    }
    return rows;
  }, [activeBookings]);

  if (!open) return null;

  const totalHikers = flatHikers.length;
  const formattedDateHeading = formatThaiDate(dateLabel);

  const handleDownloadPdf = async () => {
    if (activeBookings.length === 0) return;
    setDownloadingPdf(true);
    try {
      await downloadDailyRosterPdf({
        dateLabel,
        trailFilterLabel,
        bookings: activeBookings,
        viewMode,
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#20372F]/80 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center print:static print:inset-auto print:block print:overflow-visible print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
    >
      <div className="print-landscape-sheet bg-white border border-[#518E45]/50 rounded-xl max-w-7xl w-full shadow-2xl overflow-hidden print-container print:overflow-visible print:rounded-none print:max-w-none print:border-0">
        {/* Non-Print Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-4 px-6 py-4 bg-[#20372F] text-[#F9F6EB]">
          <div className="flex items-center gap-3">
            <img
              src={PARK_OFFICIAL_INFO.logoImage}
              alt="โลโก้ห้องเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
              className="h-9 w-auto rounded-md object-contain bg-white p-0.5 shrink-0"
            />
            <div>
              <p className="text-[11px] text-[#F1CA30] font-medium">
                ระบบพิมพ์รายชื่อนักท่องเที่ยวแบบรายวัน (ตั้งค่าหน้ากระดาษ A4 แนวนอน)
              </p>
              <h3 className="font-display font-semibold text-base text-white">
                บัญชีรายชื่อประจำวัน · วันที่เดินป่า: {formattedDateHeading}
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg bg-[#162721] p-0.5 border border-[#518E45]/50">
              <button
                type="button"
                onClick={() => setViewMode('hikers')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'hikers'
                    ? 'bg-[#518E45] text-white'
                    : 'text-[#F9F6EB]/80 hover:text-white'
                }`}
              >
                รายชื่อรายบุคคล ({totalHikers})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('groups')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'groups'
                    ? 'bg-[#518E45] text-white'
                    : 'text-[#F9F6EB]/80 hover:text-white'
                }`}
              >
                สรุปรายคณะ ({activeBookings.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={activeBookings.length === 0 || downloadingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#518E45] text-white text-xs font-semibold rounded-full hover:bg-[#F9F6EB] hover:text-[#20372F] transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF (A4 แนวนอน)'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={activeBookings.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F1CA30] text-[#20372F] text-xs font-semibold rounded-full hover:bg-[#F9F6EB] transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ (A4 แนวนอน)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="p-2 text-[#F9F6EB] hover:text-[#F1CA30] rounded-lg hover:bg-[#518E45]/30 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable A4 Landscape Sheet Content */}
        <div className="p-5 sm:p-7 print:p-2 space-y-4 print:space-y-3 text-[#20372F]">
          {/* Official Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3.5 print:pb-2 border-b-2 border-[#20372F]/25">
            <div className="flex items-center gap-4">
              <img
                src={PARK_OFFICIAL_INFO.logoImage}
                alt="ตราสัญลักษณ์ห้องเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
                className="h-12 w-auto rounded-lg object-contain border border-[#518E45]/50 bg-white p-0.5 shrink-0"
              />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[#518E45]">
                  {PARK_OFFICIAL_INFO.parkNameTh} · {PARK_OFFICIAL_INFO.departmentTh}
                </p>
                <h2 className="font-display text-xl print:text-lg font-bold text-[#20372F]">
                  บัญชีรายชื่อนักท่องเที่ยวเดินป่ารายวัน ({PARK_OFFICIAL_INFO.shortNameTh})
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#20372F]/90 pt-0.5">
                  <span className="inline-flex items-center gap-1.5 bg-[#F1CA30]/35 border border-[#20372F]/30 px-2.5 py-0.5 rounded font-semibold text-[#20372F]">
                    <Calendar className="w-3.5 h-3.5 text-[#20372F]" />
                    <span>วันที่เดินป่า: {formattedDateHeading}</span>
                  </span>
                  <span>
                    เส้นทาง: <strong>{trailFilterLabel}</strong>
                  </span>
                  <span>โทร. {PARK_OFFICIAL_INFO.phone}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4 bg-[#F9F6EB] border border-[#518E45]/35 rounded-lg px-4 py-2 shrink-0">
              <div className="text-center">
                <p className="text-[11px] text-[#518E45] font-medium">จำนวนคณะ</p>
                <p className="font-mono text-lg font-bold tabular-nums text-[#20372F]">
                  {activeBookings.length}
                </p>
              </div>
              <div className="h-8 w-px bg-[#518E45]/30" />
              <div className="text-center">
                <p className="text-[11px] text-[#518E45] font-medium">นักท่องเที่ยวรวม</p>
                <p className="font-mono text-lg font-bold tabular-nums text-[#20372F]">
                  {totalHikers} ท่าน
                </p>
              </div>
            </div>
          </div>

          {activeBookings.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed border-[#518E45]/40 rounded-xl bg-[#F9F6EB]/50">
              <Users className="w-8 h-8 text-[#518E45] mx-auto" />
              <p className="text-sm font-medium text-[#20372F]">
                ไม่มีรายการนักท่องเที่ยวที่ยืนยันในวันที่เลือก
              </p>
            </div>
          ) : viewMode === 'hikers' ? (
            <div className="border border-[#20372F]/30 rounded-lg overflow-x-auto print:overflow-visible print:rounded-none">
              <table className="w-full text-left text-[11px] print:text-[10px] border-collapse">
                <thead className="bg-[#F9F6EB] text-[#20372F] border-b border-[#20372F]/30">
                  <tr>
                    <th className="py-2 px-1.5 font-semibold w-8 text-center border-r border-[#20372F]/15">
                      ที่
                    </th>
                    <th className="py-2 px-2 font-semibold w-24 border-r border-[#20372F]/15">
                      วันที่เดินป่า / รอบ
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      ชื่อ-นามสกุล นักท่องเที่ยว
                    </th>
                    <th className="py-2 px-1.5 font-semibold w-11 text-center border-r border-[#20372F]/15">
                      อายุ
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      รหัสจอง &amp; เส้นทาง
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      ที่อยู่ &amp; รถ / ทะเบียน
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      ติดต่อ &amp; ฉุกเฉิน
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      สุขภาพ/หมายเหตุ
                    </th>
                    <th className="py-2 px-2 font-semibold w-16 text-center">
                      เช็คอิน
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#20372F]/20">
                  {flatHikers.map((row) => (
                    <tr key={`${row.bookingCode}-${row.seq}`} className="align-top">
                      <td className="py-2 px-2 text-center font-mono tabular-nums border-r border-[#20372F]/15">
                        {String(row.seq).padStart(2, '0')}
                      </td>
                      <td className="py-2 px-2.5 border-r border-[#20372F]/15 whitespace-nowrap">
                        <p className="font-mono font-bold text-[#20372F]">
                          {formatThaiShortDate(row.date)}
                        </p>
                        <p className="text-[10px] text-[#518E45] font-medium">
                          {row.timeSlot}
                        </p>
                      </td>
                      <td className="py-2 px-2.5 font-semibold text-[#20372F] border-r border-[#20372F]/15">
                        {row.fullName}
                      </td>
                      <td className="py-2 px-1.5 text-center font-mono tabular-nums border-r border-[#20372F]/15">
                        {row.age}
                      </td>
                      <td className="py-2 px-2.5 border-r border-[#20372F]/15">
                        <span className="font-mono font-semibold text-[#518E45]">
                          {row.bookingCode}
                        </span>
                        <br />
                        <span>{row.trailName}</span>
                      </td>
                      <td className="py-2 px-2.5 text-[#20372F]/85 border-r border-[#20372F]/15">
                        <p>{row.address}</p>
                        <p className="text-[10px] text-[#518E45] font-medium">
                          {row.vehicleInfo}
                        </p>
                      </td>
                      <td className="py-2 px-2.5 border-r border-[#20372F]/15">
                        <span className="font-mono">{row.phone}</span>
                        <br />
                        <span className="text-[#20372F]/75">
                          ฉุกเฉิน: {row.emergencyContact}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-[#20372F]/80 border-r border-[#20372F]/15">
                        {row.note || '—'}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <span className="inline-block w-4 h-4 border border-[#20372F]/50 rounded-xs align-middle" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="border border-[#20372F]/30 rounded-lg overflow-x-auto print:overflow-visible print:rounded-none">
              <table className="w-full text-left text-[11px] print:text-[10px] border-collapse">
                <thead className="bg-[#F9F6EB] text-[#20372F] border-b border-[#20372F]/30">
                  <tr>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      รหัสจอง &amp; วันที่เดินป่า
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      เส้นทาง &amp; รอบเวลา
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      ผู้ติดต่อหลัก / โทร / ฉุกเฉิน
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-[#20372F]/15">
                      รายชื่อผู้ร่วมเดินป่า
                    </th>
                    <th className="py-2 px-2.5 font-semibold w-28">สถานะ &amp; อีเมล</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#20372F]/20">
                  {activeBookings.map((b) => (
                    <tr key={b.id} className="align-top">
                      <td className="py-2 px-2.5 font-mono font-semibold text-[#518E45] border-r border-[#20372F]/15 whitespace-nowrap">
                        {b.bookingCode}
                        <br />
                        <span className="text-[#20372F] font-bold">
                          {formatThaiShortDate(b.date)}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 border-r border-[#20372F]/15">
                        <p className="font-semibold">{b.trailName}</p>
                        <p className="text-[#20372F]/75">{b.timeSlot}</p>
                      </td>
                      <td className="py-2 px-2.5 border-r border-[#20372F]/15">
                        <p className="font-semibold">{b.leaderName}</p>
                        <p className="font-mono">{b.phone}</p>
                        <p className="text-[#20372F]/75">
                          ฉุกเฉิน: {b.emergencyContact}
                        </p>
                      </td>
                      <td className="py-2 px-2.5 border-r border-[#20372F]/15">
                        {b.participants
                          .map(
                            (p, idx) =>
                              `${idx + 1}. ${p.fullName} (${p.age} ปี${
                                p.vehicleType
                                  ? ` · ${p.vehicleType} ${p.licensePlate || '-'}`
                                  : ''
                              }${p.note ? ` - ${p.note}` : ''})`
                          )
                          .join(', ')}
                      </td>
                      <td className="py-2 px-2.5 font-medium space-y-1">
                        <p>
                          {b.status === 'approved'
                            ? 'อนุมัติแล้ว'
                            : b.status === 'checked_in'
                            ? 'เช็คอินแล้ว'
                            : 'รอยืนยัน'}
                        </p>
                        {b.emailSentAt && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#518E45]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>ส่งอีเมลแล้ว</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Officer Signature Block */}
          <div className="pt-3 border-t border-[#518E45]/35 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-xs text-[#20372F]/80">
            <p>
              เอกสารสำหรับเจ้าหน้าที่ประจำจุดตรวจห้องเรียนรู้ “ฅนเดินป่า” อุทยานแห่งชาติแม่วาง (วันที่เดินป่า: {formattedDateHeading})
            </p>
            <div className="text-left sm:text-right space-y-1">
              <p>ลงชื่อเจ้าหน้าที่ประจำวัน / ผู้ตรวจปล่อยคณะ</p>
              <div className="w-56 border-b border-[#20372F]/60 pt-5 sm:ml-auto" />
              <p className="text-[11px]">
                (วันที่พิมพ์: {new Date().toLocaleDateString('th-TH')})
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
