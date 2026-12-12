import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Mail,
  RotateCcw,
  X,
} from 'lucide-react';
import type { Booking, BookingRulesConfig } from '../types/park';
import {
  buildDefaultBookingEmailDraft,
  buildGmailComposeUrl,
  downloadBookingPassPdf,
  getBookingEmailRecipients,
} from '../utils/bookingPdf';

interface Props {
  booking: Booking | null;
  bookingRulesConfig?: BookingRulesConfig;
  officerEmail: string;
  onClose: () => void;
  onMarkEmailSent: (booking: Booking, sentTo: string, clear?: boolean) => Promise<void>;
}

export const OfficerGmailComposeModal: React.FC<Props> = ({
  booking,
  bookingRulesConfig,
  officerEmail,
  onClose,
  onMarkEmailSent,
}) => {
  const [recipientsInput, setRecipientsInput] = useState('');
  const [subjectInput, setSubjectInput] = useState('');
  const [bodyInput, setBodyInput] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadedFilename, setDownloadedFilename] = useState<string | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!booking) return;
    const recipients = getBookingEmailRecipients(booking);
    const draft = buildDefaultBookingEmailDraft(booking);
    setRecipientsInput(recipients.join(', '));
    setSubjectInput(draft.subject);
    setBodyInput(draft.body);
    setDownloadedFilename(null);
    setErrorMsg(null);
  }, [booking]);

  const parsedRecipients = useMemo(
    () =>
      recipientsInput
        .split(/[,;\n]+/)
        .map((e) => e.trim())
        .filter((e) => e.length >= 5 && e.includes('@')),
    [recipientsInput]
  );

  const gmailUrl = useMemo(
    () =>
      buildGmailComposeUrl({
        to: parsedRecipients,
        subject: subjectInput,
        body: bodyInput,
      }),
    [parsedRecipients, subjectInput, bodyInput]
  );

  if (!booking) return null;

  const handleDownloadPdf = async () => {
    setErrorMsg(null);
    setDownloadingPdf(true);
    try {
      const name = await downloadBookingPassPdf(booking, bookingRulesConfig);
      setDownloadedFilename(name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์ PDF ได้');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleConfirmSent = async (clear = false) => {
    setErrorMsg(null);
    setSavingStatus(true);
    try {
      const toSummary = parsedRecipients.join(', ') || booking.email;
      await onMarkEmailSent(booking, toSummary, clear);
      if (!clear) {
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกสถานะส่งอีเมลไม่สำเร็จ');
    } finally {
      setSavingStatus(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-[#20372F]/80 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gmail-compose-modal-title"
    >
      <div className="bg-white border border-[#518E45]/50 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-6">
        <div className="flex items-center justify-between gap-3 px-6 py-4 bg-[#20372F] text-[#F9F6EB]">
          <div className="flex items-center gap-2.5">
            <Mail className="w-5 h-5 text-[#F1CA30] shrink-0" />
            <div>
              <p className="text-[11px] text-[#F1CA30]">
                ตรวจสอบข้อความและส่งผ่านหน้าจอ Gmail ของเจ้าหน้าที่ ({officerEmail})
              </p>
              <h3
                id="gmail-compose-modal-title"
                className="font-display font-bold text-base text-white"
              >
                ส่งอีเมลยืนยันใบจอง · {booking.bookingCode}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 text-[#F9F6EB] hover:text-[#F1CA30] rounded-lg hover:bg-[#518E45]/30 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {booking.emailSentAt && (
            <div className="p-3.5 rounded-xl bg-[#518E45]/12 border border-[#518E45] flex flex-wrap items-center justify-between gap-2 text-xs text-[#20372F]">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-[#518E45] shrink-0" />
                <span>
                  ส่งอีเมลแล้วเมื่อ {new Date(booking.emailSentAt).toLocaleString('th-TH')}
                  {booking.emailSentTo ? ` · ไปยัง ${booking.emailSentTo}` : ''}
                </span>
              </div>
              <button
                type="button"
                disabled={savingStatus}
                onClick={() => void handleConfirmSent(true)}
                className="inline-flex items-center gap-1 text-[11px] text-stone-600 hover:text-red-700 underline"
              >
                <RotateCcw className="w-3 h-3" />
                <span>ยกเลิกเครื่องหมายส่งแล้ว</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs text-red-900">
              {errorMsg}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                อีเมลนักท่องเที่ยวผู้รับ (คั่นด้วยเครื่องหมายจุลภาค ,)
              </label>
              <input
                type="text"
                value={recipientsInput}
                onChange={(e) => setRecipientsInput(e.target.value)}
                placeholder="tourist@email.com, friend@email.com"
                className="w-full px-3.5 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs font-mono text-[#20372F]"
              />
              <p className="text-[11px] text-[#518E45] mt-1">
                พบอีเมลที่ถูกต้อง {parsedRecipients.length} รายชื่อ
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                หัวข้ออีเมล (Subject)
              </label>
              <input
                type="text"
                value={subjectInput}
                onChange={(e) => setSubjectInput(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm text-[#20372F]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                เนื้อหาอีเมล (เจ้าหน้าที่สามารถแก้ไขเพิ่มเติมก่อนเปิด Gmail ได้)
              </label>
              <textarea
                rows={7}
                value={bodyInput}
                onChange={(e) => setBodyInput(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs text-[#20372F] leading-relaxed"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#F9F6EB] border border-[#518E45]/35 p-4 space-y-3">
            <p className="text-xs font-bold text-[#20372F]">
              ขั้นตอนส่งอีเมลผ่านหน้าจอ Gmail:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#518E45]/50 text-[#20372F] text-xs font-semibold hover:bg-[#518E45] hover:text-white transition-colors disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>
                  {downloadingPdf
                    ? 'กำลังสร้างไฟล์ PDF...'
                    : '1. ดาวน์โหลดใบจอง PDF สำหรับแนบ'}
                </span>
              </button>

              <a
                href={gmailUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (!downloadedFilename) {
                    void handleDownloadPdf();
                  }
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#20372F] text-[#F1CA30] text-xs font-bold hover:bg-[#518E45] hover:text-white transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>2. เปิดหน้าจอ Gmail เพื่อตรวจสอบและส่ง</span>
              </a>
            </div>
            {downloadedFilename && (
              <p className="text-[11px] text-[#518E45] font-medium">
                ดาวน์โหลดไฟล์ "{downloadedFilename}" ไว้ในเครื่องแล้ว สามารถลากไฟล์นี้แนบในหน้าต่าง Gmail ได้เลย
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-stone-100 text-[#20372F] text-xs font-medium hover:bg-stone-200"
            >
              ปิดหน้าต่าง
            </button>
            <button
              type="button"
              disabled={savingStatus || parsedRecipients.length === 0}
              onClick={() => void handleConfirmSent(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#518E45] text-white text-xs font-bold hover:bg-[#20372F] transition-colors disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {savingStatus ? 'กำลังบันทึกสถานะ...' : '3. ยืนยันว่าส่งอีเมลเรียบร้อยแล้ว ✓'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
