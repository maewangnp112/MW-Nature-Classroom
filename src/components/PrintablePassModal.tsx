import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Download, Mail, Printer, ShieldAlert, X } from 'lucide-react';
import { PARK_BOOKING_RULES, PARK_OFFICIAL_INFO } from '../data/defaultParkData';
import type { Booking } from '../types/park';
import {
  downloadBookingPassPdf,
  sendBookingPassEmailAuto,
  type AutoEmailResult,
} from '../utils/bookingPdf';

interface Props {
  booking: Booking | null;
  isJustBooked?: boolean;
  canSendEmail?: boolean;
  initialEmailStatus?: AutoEmailResult | null;
  onClose: () => void;
}

function getStatusText(status: Booking['status']): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'approved':
      return {
        label: 'อนุมัติแล้ว (พร้อมเข้าพื้นที่)',
        classes: 'text-[#20372F] bg-[#F1CA30]/35 border-[#518E45]',
      };
    case 'checked_in':
      return {
        label: 'เช็คอินเข้าป่าแล้ว',
        classes: 'text-sky-900 bg-sky-50 border-sky-400',
      };
    case 'cancelled':
      return {
        label: 'ยกเลิกการจอง',
        classes: 'text-red-900 bg-red-100 border-red-400',
      };
    default:
      return {
        label: 'ยืนยันการจองแล้ว (รอเจ้าหน้าที่ตรวจสอบ)',
        classes: 'text-[#20372F] bg-[#F9F6EB] border-[#518E45]',
      };
  }
}

export const PrintablePassModal: React.FC<Props> = ({
  booking,
  isJustBooked = false,
  canSendEmail = false,
  initialEmailStatus = null,
  onClose,
}) => {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<AutoEmailResult | null>(
    initialEmailStatus
  );

  React.useEffect(() => {
    setEmailStatus(initialEmailStatus);
  }, [initialEmailStatus, booking?.id]);

  if (!booking) return null;

  const statusInfo = getStatusText(booking.status);
  const qrPayload = JSON.stringify({
    code: booking.bookingCode,
    trail: booking.trailId,
    date: booking.date,
    count: booking.participantCount,
    leader: booking.leaderName,
  });

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    setPdfNotice(null);
    try {
      const filename = await downloadBookingPassPdf(booking);
      setPdfNotice(`ดาวน์โหลดไฟล์ "${filename}" เรียบร้อยแล้ว`);
    } catch (err) {
      setPdfNotice(
        err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ PDF ได้'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSendEmailAuto = async () => {
    setSendingEmail(true);
    setPdfNotice(null);
    try {
      const res = await sendBookingPassEmailAuto(booking);
      setEmailStatus(res);
      if (!res.ok) {
        const filename = await downloadBookingPassPdf(booking);
        setPdfNotice(`บันทึกไฟล์ "${filename}" ลงเครื่องไว้ให้แล้ว`);
      }
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#20372F]/80 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex items-start justify-center print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-[#518E45]/50 rounded-xl max-w-3xl w-full shadow-2xl overflow-hidden print-container">
        {/* Non-Print Toolbar */}
        <div className="no-print flex items-center justify-between gap-4 px-6 py-4 bg-[#20372F] text-[#F9F6EB]">
          <div className="flex items-center gap-3">
            <img
              src={PARK_OFFICIAL_INFO.logoImage}
              alt="โลโก้ห้องเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
              className="h-9 w-auto rounded-md object-contain bg-white p-0.5 shrink-0"
            />
            <div>
              <p className="text-[11px] text-[#F1CA30]">
                เอกสารยืนยันการลงทะเบียนเดินป่า
              </p>
              <h3 className="font-display font-semibold text-base text-white">
                ใบจองเดินป่า · {booking.bookingCode}
              </h3>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#518E45] text-white text-xs font-semibold rounded-full hover:bg-[#518E45]/90 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF'}</span>
            </button>
            {canSendEmail && (
              <button
                type="button"
                disabled={sendingEmail}
                onClick={() => void handleSendEmailAuto()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F9F6EB] text-[#20372F] text-xs font-semibold rounded-full hover:bg-white transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Mail className="w-4 h-4 text-[#518E45]" />
                <span>
                  {sendingEmail ? 'กำลังส่งอีเมล...' : 'ส่งอีเมลให้นักท่องเที่ยว'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F1CA30] text-[#20372F] text-xs font-semibold rounded-full hover:bg-[#F9F6EB] transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ใบจอง</span>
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

        {(emailStatus || pdfNotice) && (
          <div
            className={`no-print px-6 py-2.5 border-b text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
              emailStatus && !emailStatus.ok
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-[#518E45]/15 border-[#518E45]/35 text-[#20372F]'
            }`}
          >
            <div className="space-y-0.5">
              {emailStatus && <p>{emailStatus.message}</p>}
              {pdfNotice && <p>{pdfNotice}</p>}
            </div>
          </div>
        )}

        {/* Immediate Post-Booking Prompt Strip */}
        {isJustBooked && (
          <div className="no-print px-6 py-3 bg-[#F9F6EB] border-b border-[#518E45]/35 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#20372F]">
              <CheckCircle2 className="w-4 h-4 text-[#518E45] shrink-0" />
              <span>
                จองเส้นทางสำเร็จ! กรุณาดาวน์โหลดไฟล์ PDF หรือสั่งพิมพ์ใบจองเพื่อแสดงต่อเจ้าหน้าที่ในวันเดินทาง (รอเจ้าหน้าที่ตรวจสอบและอนุมัติ)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#518E45] text-white text-xs font-semibold rounded-full hover:bg-[#20372F] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>บันทึกไฟล์ PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-full hover:bg-[#518E45] hover:text-white transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>สั่งพิมพ์ทันที</span>
              </button>
            </div>
          </div>
        )}

        {/* Official Printable Pass Content */}
        <div className="p-6 sm:p-8 space-y-5 text-[#20372F]">
          {/* Official Header with Mae Wang Logo */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-5 border-b-2 border-[#20372F]/25">
            <div className="flex items-start gap-4">
              <img
                src={PARK_OFFICIAL_INFO.logoImage}
                alt="ตราสัญลักษณ์ห้องเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
                className="h-14 sm:h-16 w-auto rounded-lg object-contain border border-[#518E45]/50 bg-white p-0.5 shrink-0"
              />
              <div className="space-y-1">
                <p className="text-xs tracking-wide text-[#518E45] font-semibold">
                  {PARK_OFFICIAL_INFO.parkNameTh} · {PARK_OFFICIAL_INFO.departmentTh}
                </p>
                <h2 className="text-xl sm:text-2xl font-display font-bold text-[#20372F]">
                  ใบยืนยันการจองห้องเรียนรู้และเส้นทางเดินป่า
                </h2>
                <p className="text-xs text-[#20372F]/85">
                  {PARK_OFFICIAL_INFO.nameTh} · {PARK_OFFICIAL_INFO.locationTh}
                </p>
                <p className="text-xs font-mono text-[#20372F] tabular-nums">
                  โทร. {PARK_OFFICIAL_INFO.phone} · สายด่วน {PARK_OFFICIAL_INFO.hotline}
                </p>
                <div className="pt-1.5">
                  <span
                    className={`inline-block px-3 py-1 text-xs font-semibold border rounded-md ${statusInfo.classes}`}
                  >
                    สถานะ: {statusInfo.label}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex sm:flex-col items-center sm:items-end gap-3 shrink-0">
              <div className="p-2 bg-white border border-[#518E45]/45 rounded-lg">
                <QRCodeSVG value={qrPayload} size={92} level="M" />
              </div>
              <div className="text-left sm:text-right">
                <p className="text-[11px] text-[#518E45] font-medium">
                  รหัสอ้างอิง (Booking Code)
                </p>
                <p className="font-mono font-bold text-base tracking-wider tabular-nums text-[#20372F]">
                  {booking.bookingCode}
                </p>
              </div>
            </div>
          </div>

          {/* Trek Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#F9F6EB] border border-[#518E45]/35 rounded-xl p-4 sm:p-5 text-sm">
            <div>
              <p className="text-xs text-[#518E45] font-semibold">
                เส้นทาง / ฐานการเรียนรู้
              </p>
              <p className="font-display font-semibold text-base text-[#20372F] mt-0.5">
                {booking.trailName}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#518E45] font-semibold">วันที่และรอบเวลา</p>
              <p className="font-mono font-semibold mt-0.5 tabular-nums text-[#20372F]">
                {booking.date} · {booking.timeSlot}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#518E45] font-semibold">
                ผู้ติดต่อลำดับที่ 1
              </p>
              <p className="font-semibold mt-0.5">{booking.leaderName}</p>
              <p className="text-xs text-[#20372F]/85 font-mono tabular-nums">
                โทร {booking.phone} · {booking.email}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#518E45] font-semibold">
                ผู้ติดต่อฉุกเฉิน &amp; จำนวนผู้เดินป่า
              </p>
              <p className="font-semibold mt-0.5 tabular-nums">
                จำนวนผู้ร่วมเดินทาง {booking.participantCount} ท่าน
              </p>
              <p className="text-xs text-[#20372F]/85">
                ฉุกเฉิน: {booking.emergencyContact}
              </p>
            </div>
          </div>

          {/* Participants Roster (Uniform Hiker Cards / Table) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-display font-semibold text-base text-[#20372F]">
                ข้อมูลนักท่องเที่ยวผู้ร่วมเดินป่า (Hiker Roster)
              </h4>
              <span className="text-xs text-[#20372F]/80 font-mono tabular-nums">
                รวม {booking.participantCount} ท่าน
              </span>
            </div>
            <div className="border border-[#518E45]/40 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F9F6EB] text-[#20372F] border-b border-[#518E45]/40">
                  <tr>
                    <th className="py-2 px-3 font-semibold w-12">ที่</th>
                    <th className="py-2 px-3 font-semibold">ชื่อ - นามสกุล / อายุ / ติดต่อ</th>
                    <th className="py-2 px-3 font-semibold">ที่อยู่ &amp; ฉุกเฉิน</th>
                    <th className="py-2 px-3 font-semibold">ยานพาหนะ &amp; ทะเบียน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#518E45]/20">
                  {booking.participants.map((p, idx) => (
                    <tr key={idx} className="align-top">
                      <td className="py-2 px-3 font-mono tabular-nums text-[#518E45] font-semibold">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2 px-3 space-y-0.5">
                        <p className="font-semibold text-[#20372F]">
                          {p.fullName} ({p.age} ปี)
                        </p>
                        {(p.phone || p.email) && (
                          <p className="text-[11px] text-[#20372F]/80 font-mono">
                            {[p.phone, p.email].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {p.note && (
                          <p className="text-[11px] text-[#518E45]">
                            สุขภาพ/หมายเหตุ: {p.note}
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-3 space-y-0.5 text-[11px] text-[#20372F]/85">
                        <p>{p.address || '—'}</p>
                        {p.emergencyContact && (
                          <p className="text-[#20372F]/70">
                            ฉุกเฉิน: {p.emergencyContact}
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-3 space-y-0.5 text-[11px] text-[#20372F]">
                        <p className="font-medium">{p.vehicleType || '—'}</p>
                        <p className="font-mono text-[#518E45]">
                          {p.licensePlate ? `ทะเบียน: ${p.licensePlate}` : '—'}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Notes & Officer Note */}
          {(booking.notes || booking.officerNote) && (
            <div className="border border-[#518E45]/35 rounded-lg p-3.5 text-xs space-y-1 bg-[#F9F6EB]">
              {booking.notes && (
                <p>
                  <span className="font-semibold">หมายเหตุจากผู้จอง:</span>{' '}
                  {booking.notes}
                </p>
              )}
              {booking.officerNote && (
                <p className="text-[#518E45] font-medium">
                  <span className="font-semibold">บันทึกจากเจ้าหน้าที่อุทยานฯ:</span>{' '}
                  {booking.officerNote}
                </p>
              )}
            </div>
          )}

          {/* Official Park Rules & Regulations Section */}
          <div className="rounded-xl border border-[#20372F]/25 bg-[#F9F6EB]/75 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 border-b border-[#518E45]/25 pb-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#518E45] shrink-0" />
                <h4 className="font-display font-bold text-sm text-[#20372F]">
                  กฎระเบียบและข้อปฏิบัติการเข้าศึกษาธรรมชาติ อุทยานแห่งชาติแม่วาง
                </h4>
              </div>
              <span className="text-[11px] font-mono text-[#518E45] font-semibold">
                พ.ร.บ. อุทยานแห่งชาติ &amp; Leave No Trace
              </span>
            </div>

            <div className="space-y-1.5 text-[11px] text-[#20372F] leading-relaxed">
              {PARK_BOOKING_RULES.map((rule) => (
                <p key={rule.title}>
                  <strong className="text-[#20372F]">{rule.title}:</strong>{' '}
                  <span className="text-[#20372F]/90">{rule.detail}</span>
                </p>
              ))}
            </div>

            <div className="pt-2 border-t border-[#518E45]/20 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#20372F]">
              <span>
                <strong>อัตราค่าบริการเข้าอุทยานฯ (ชำระ ณ ด่านตรวจ):</strong>{' '}
                ชาวไทย ผู้ใหญ่ 20 บ. / เด็ก 10 บ. · ต่างชาติ ผู้ใหญ่ 100 บ. / เด็ก 50 บ. · รถยนต์ 4 ล้อ 30 บ.
              </span>
            </div>
          </div>

          {/* Signature Footer */}
          <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-[#20372F]/85">
            <div className="space-y-1">
              <p className="font-semibold text-[#20372F]">
                การรับทราบกฎระเบียบของผู้จอง
              </p>
              <p className="text-[11px]">
                ผู้ประสานงานและคณะได้รับทราบกฎระเบียบของอุทยานแห่งชาติแม่วางและยินยอมปฏิบัติตามอย่างเคร่งครัด
              </p>
              <div className="pt-4">
                <div className="w-56 border-b border-[#20372F]/50 pt-4" />
                <p className="text-[11px] text-[#20372F]/70 mt-1">
                  ลงชื่อผู้ลงทะเบียน ({booking.leaderName})
                </p>
              </div>
            </div>
            <div className="flex flex-col justify-end sm:items-end space-y-1 pt-2 sm:pt-0">
              <div className="text-left sm:text-right space-y-1">
                <p className="font-semibold text-[#20372F]">
                  ลงชื่อเจ้าหน้าที่ผู้ตรวจรับ / เช็คอิน
                </p>
                <div className="w-56 border-b border-[#20372F]/50 pt-7 sm:ml-auto" />
                <p className="text-[11px] text-[#20372F]/70">
                  (อุทยานแห่งชาติแม่วาง · วันที่ ........../........../..........)
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
