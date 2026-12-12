import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarClock,
  Car,
  CheckCircle2,
  Clock,
  Download,
  Info,
  Leaf,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import {
  PARK_OFFICIAL_INFO,
  TIME_SLOTS,
  VEHICLE_TYPE_OPTIONS,
} from '../data/defaultParkData';
import {
  createTrekBooking,
  fetchDailyQuota,
  fetchMonthlyQuotas,
  loadGuestBookings,
  updateBookingStatus,
} from '../services/parkFirestore';
import {
  formatAnnualClosureSummary,
  getDateAvailabilityStatus,
  isTrailWalkInNoBooking,
  type Booking,
  type BookingRulesConfig,
  type BookingSchedule,
  type Participant,
  type Trail,
} from '../types/park';
import { downloadBookingPassPdf } from '../utils/bookingPdf';
import { BookingCalendar } from './BookingCalendar';
import { ConfirmDialog } from './ConfirmDialog';
import { EditBookingModal } from './EditBookingModal';
import { SafeImage } from './SafeImage';

interface Props {
  user: User | null;
  trails: Trail[];
  selectedTrailId: string;
  onChangeTrailId: (id: string) => void;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  bookingSchedule: BookingSchedule;
  bookingRulesConfig?: BookingRulesConfig;
  myBookings: Booking[];
  onRefreshBookings: () => Promise<void>;
  onRefreshQuota: (trailId: string, date: string) => Promise<void>;
  onPrintPass: (booking: Booking, justBooked?: boolean) => void;
  onOpenFeesPage: () => void;
  onBackHome?: () => void;
}

function createEmptyParticipant(): Participant {
  return {
    fullName: '',
    age: 0,
    phone: '',
    email: '',
    address: '',
    vehicleType: '',
    licensePlate: '',
    emergencyContact: '',
    note: '',
  };
}

function validateParticipantComplete(p: Participant, idx: number): string | null {
  if ((p.fullName || '').trim().length < 2) {
    return `กรุณากรอกชื่อ-นามสกุลของนักท่องเที่ยวคนที่ ${idx + 1} ให้ครบถ้วน`;
  }
  const age = Number(p.age);
  if (!Number.isFinite(age) || age < 1 || age > 120) {
    return `กรุณาระบุอายุของนักท่องเที่ยวคนที่ ${idx + 1} (1–120 ปี)`;
  }
  if ((p.phone || '').trim().length < 8) {
    return `กรุณากรอกเบอร์โทรศัพท์ของนักท่องเที่ยวคนที่ ${idx + 1} ให้ครบถ้วน`;
  }
  const emailVal = (p.email || '').trim();
  if (emailVal.length < 5 || !emailVal.includes('@')) {
    return `กรุณากรอกอีเมลของนักท่องเที่ยวคนที่ ${idx + 1} ให้ถูกต้อง`;
  }
  if ((p.address || '').trim().length < 3) {
    return `กรุณากรอกที่อยู่ของนักท่องเที่ยวคนที่ ${idx + 1} ให้ครบถ้วน`;
  }
  if ((p.vehicleType || '').trim().length < 2) {
    return `กรุณาเลือกประเภทของรถของนักท่องเที่ยวคนที่ ${idx + 1}`;
  }
  if ((p.licensePlate || '').trim().length < 1) {
    return `กรุณากรอกหมายเลขทะเบียนรถของนักท่องเที่ยวคนที่ ${idx + 1} (หากไม่ได้นำรถมาให้ระบุ -)`;
  }
  if ((p.emergencyContact || '').trim().length < 5) {
    return `กรุณากรอกชื่อและเบอร์ผู้ติดต่อกรณีฉุกเฉินของนักท่องเที่ยวคนที่ ${idx + 1} ให้ครบถ้วน`;
  }
  return null;
}

export const BookingSection: React.FC<Props> = ({
  user,
  trails,
  selectedTrailId,
  onChangeTrailId,
  selectedDate,
  onChangeDate,
  bookingSchedule,
  bookingRulesConfig,
  myBookings,
  onRefreshBookings,
  onRefreshQuota,
  onPrintPass,
  onOpenFeesPage,
  onBackHome,
}) => {
  const activeTrails = trails.filter((t) => t.isActive);
  const bookableTrails = activeTrails.filter(
    (t) => !isTrailWalkInNoBooking(t)
  );
  const walkInTrails = activeTrails.filter((t) => isTrailWalkInNoBooking(t));
  const selectedTrail =
    bookableTrails.find((t) => t.id === selectedTrailId) ||
    bookableTrails[0] ||
    activeTrails[0];

  const openHoursText =
    bookingSchedule.parkOpenHoursText || PARK_OFFICIAL_INFO.hoursTh;
  const closureSummary = formatAnnualClosureSummary(bookingSchedule);

  useEffect(() => {
    if (
      bookableTrails.length > 0 &&
      !bookableTrails.some((t) => t.id === selectedTrailId)
    ) {
      onChangeTrailId(bookableTrails[0].id);
    }
  }, [bookableTrails, selectedTrailId, onChangeTrailId]);

  const [calendarMonth, setCalendarMonth] = useState<string>(() =>
    (selectedDate || new Date().toISOString().slice(0, 10)).slice(0, 7)
  );
  const [monthlyQuotas, setMonthlyQuotas] = useState<Record<string, number>>(
    {}
  );
  const [loadingCalendar, setLoadingCalendar] = useState(false);

  const availableTimeSlots =
    bookingSchedule.timeSlots && bookingSchedule.timeSlots.length > 0
      ? bookingSchedule.timeSlots
      : TIME_SLOTS;

  const [timeSlot, setTimeSlot] = useState(availableTimeSlots[0]);
  const [notes, setNotes] = useState('');
  const [ecoPledge, setEcoPledge] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([
    createEmptyParticipant(),
  ]);

  const [bookedCount, setBookedCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [lastCreatedBooking, setLastCreatedBooking] = useState<Booking | null>(
    null
  );
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [guestBookings, setGuestBookings] = useState<Booking[]>(() =>
    loadGuestBookings()
  );
  const [participantWarning, setParticipantWarning] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (!availableTimeSlots.includes(timeSlot)) {
      setTimeSlot(availableTimeSlots[0]);
    }
  }, [availableTimeSlots, timeSlot]);

  useEffect(() => {
    if (!selectedTrail || !selectedDate) return;
    let active = true;
    fetchDailyQuota(selectedTrail.id, selectedDate)
      .then((count) => {
        if (active) setBookedCount(count);
      })
      .catch(() => {
        if (active) setBookedCount(0);
      });
    return () => {
      active = false;
    };
  }, [selectedTrail?.id, selectedDate]);

  useEffect(() => {
    if (!selectedTrail || !calendarMonth) return;
    let active = true;
    setLoadingCalendar(true);
    fetchMonthlyQuotas(selectedTrail.id, calendarMonth)
      .then((map) => {
        if (active) setMonthlyQuotas(map);
      })
      .catch(() => {
        if (active) setMonthlyQuotas({});
      })
      .finally(() => {
        if (active) setLoadingCalendar(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTrail?.id, calendarMonth]);

  const todayIso = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  })();

  const selectedDateStatus = getDateAvailabilityStatus(
    selectedDate,
    bookingSchedule,
    todayIso
  );
  const isSelectedDateOpen = selectedDateStatus === 'open';

  const remainingSlots = selectedTrail
    ? Math.max(0, selectedTrail.maxDailyQuota - bookedCount)
    : 0;

  const maxAllowedParticipants = Math.min(15, Math.max(1, remainingSlots));

  const handleParticipantChange = (
    idx: number,
    field: keyof Participant,
    value: string | number
  ) => {
    setParticipantWarning(null);
    setParticipants((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        if (field === 'vehicleType' && typeof value === 'string') {
          const isNoVehicle = value.startsWith('ไม่ได้นำรถมา');
          return {
            ...item,
            vehicleType: value,
            licensePlate: isNoVehicle && !item.licensePlate ? '-' : item.licensePlate,
          };
        }
        return { ...item, [field]: value };
      })
    );
  };

  const handleAddOneParticipant = () => {
    for (let i = 0; i < participants.length; i += 1) {
      const err = validateParticipantComplete(participants[i], i);
      if (err) {
        setParticipantWarning(`${err} ก่อนกดปุ่มเพิ่มนักท่องเที่ยวคนถัดไป`);
        return;
      }
    }
    if (participants.length >= maxAllowedParticipants) {
      setParticipantWarning(
        remainingSlots < 15
          ? `ไม่สามารถเพิ่มได้อีก เนื่องจากโควตาคงเหลือวันที่ ${selectedDate} รับได้สูงสุด ${remainingSlots} ท่าน`
          : 'สามารถเพิ่มรายชื่อได้สูงสุด 15 ท่านต่อ 1 รายการจอง'
      );
      return;
    }
    setParticipantWarning(null);
    setParticipants((prev) => [...prev, createEmptyParticipant()]);
  };

  const handleRemoveParticipant = (idx: number) => {
    if (participants.length <= 1) return;
    setParticipantWarning(null);
    setParticipants((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSelectCalendarDate = (isoDate: string) => {
    onChangeDate(isoDate);
    const monthPart = isoDate.slice(0, 7);
    if (monthPart !== calendarMonth) setCalendarMonth(monthPart);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setParticipantWarning(null);

    if (!selectedTrail || isTrailWalkInNoBooking(selectedTrail)) {
      setErrorMsg(
        'กรุณาเลือกเส้นทางเดินป่าที่เปิดรับจองคิวล่วงหน้า (เส้นทางศึกษาธรณีวิทยาสามารถเข้าชมได้โดยไม่ต้องจอง)'
      );
      return;
    }
    if (!isSelectedDateOpen) {
      setErrorMsg(
        selectedDateStatus === 'annual_closure' && closureSummary
          ? `วันที่ ${selectedDate} อยู่ในช่วงปิดเพื่อฟื้นฟูทรัพยากรธรรมชาติประจำปี (${closureSummary}) กรุณาเลือกเดือนอื่นที่เปิดให้บริการบนปฏิทิน`
          : `วันที่ ${selectedDate} ยังไม่ได้เปิดให้จองตามกำหนดการของอุทยานฯ กรุณาเลือกวันเปิดจองบนปฏิทิน`
      );
      return;
    }
    if (!ecoPledge) {
      setErrorMsg(
        'กรุณายืนยันคำรับรองหลัก Leave No Trace และกฎระเบียบอุทยานฯ ก่อนเข้าป่า'
      );
      return;
    }

    for (let i = 0; i < participants.length; i += 1) {
      const err = validateParticipantComplete(participants[i], i);
      if (err) {
        setParticipantWarning(err);
        setErrorMsg(err);
        return;
      }
    }

    if (participants.length > remainingSlots) {
      setErrorMsg(
        `โควตาวันที่ ${selectedDate} เหลือไม่เพียงพอ (เหลือ ${remainingSlots} ที่นั่ง) กรุณาลดจำนวนผู้ร่วมเดินทางหรือเลือกวันอื่น`
      );
      return;
    }

    const fullNotes = notes.trim();

    setSubmitting(true);
    try {
      const created = await createTrekBooking({
        ownerUid: user?.uid,
        trail: selectedTrail,
        date: selectedDate,
        timeSlot,
        participants,
        notes: fullNotes,
      });

      setBookedCount((prev) => prev + created.participantCount);
      setMonthlyQuotas((prev) => ({
        ...prev,
        [selectedDate]: (prev[selectedDate] || 0) + created.participantCount,
      }));
      setGuestBookings(loadGuestBookings());
      setLastCreatedBooking(created);
      await Promise.all([
        onRefreshBookings(),
        onRefreshQuota(selectedTrail.id, selectedDate),
      ]);
      setSuccessMsg(
        `บันทึกคำขอจองเส้นทางเรียบร้อยแล้ว! รหัสอ้างอิง ${created.bookingCode}`
      );
      setNotes('');
      setEcoPledge(false);
      setParticipants([createEmptyParticipant()]);
      onPrintPass(created, true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกการจองได้'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await updateBookingStatus(cancelTarget, 'cancelled');
      await onRefreshBookings();
      if (selectedTrail) {
        const nextMap = await fetchMonthlyQuotas(selectedTrail.id, calendarMonth);
        setMonthlyQuotas(nextMap);
      }
      setCancelTarget(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'ไม่สามารถยกเลิกการจองได้'
      );
    } finally {
      setCancelling(false);
    }
  };

  return (
    <section
      id="booking"
      className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 ${
        onBackHome ? 'pt-8 pb-12' : ''
      }`}
    >
      <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 lg:p-10 space-y-10 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#518E45]/25 pb-5">
          <div className="space-y-2">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#518E45] hover:text-[#20372F] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>กลับหน้าหลักห้องเรียนรู้</span>
              </button>
            )}
            <div className="flex items-center gap-3">
              <img
                src="/assets/maewang-school-logo-cutout.png"
                alt="ตราสัญลักษณ์โรงเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
                className="h-12 w-auto object-contain shrink-0"
              />
              <div>
                <span className="text-xs font-semibold text-[#518E45]">
                  ลงทะเบียนเข้าศึกษาธรรมชาติ &amp; ปฏิทินจองคิว · {PARK_OFFICIAL_INFO.parkNameTh}
                </span>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#20372F]">
                  ระบบจองเส้นทางเดินป่า อุทยานแห่งชาติแม่วาง
                </h1>
              </div>
            </div>
          </div>
          <p className="text-sm text-[#20372F]/85 max-w-md">
            เลือกเส้นทาง วันเดินทาง และกรอกข้อมูลนักท่องเที่ยวให้ครบเหมือนกันทุกคน
            เมื่อจองเสร็จระบบจะออกใบจองพร้อมไฟล์ PDF และ QR Code ให้ทันที
          </p>
        </div>

        {/* Main 12-Col Grid: Left Calendar + Form, Right Forest Summary & My Passes */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-6">
            {/* Step 1: Visual Trail Selector */}
            <div className="rounded-xl bg-white border border-[#518E45]/35 p-6 space-y-4 shadow-xs">
              <h3 className="font-display font-semibold text-lg text-[#20372F]">
                1. เลือกเส้นทางเดินป่า (เฉพาะเส้นทางที่ต้องจองคิวล่วงหน้า)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {bookableTrails.map((t) => {
                  const active = selectedTrail?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onChangeTrailId(t.id)}
                      className={`text-left rounded-xl p-4 border-2 transition-colors flex flex-col gap-1 ${
                        active
                          ? 'border-[#20372F] bg-[#F1CA30]/20'
                          : 'border-[#518E45]/25 bg-[#F9F6EB] hover:border-[#518E45]'
                      }`}
                    >
                      <span className="font-display font-semibold text-sm text-[#20372F]">
                        {t.name}
                      </span>
                      <span className="font-mono text-xs text-[#518E45] font-semibold tabular-nums">
                        {t.distanceKm} กม. · {t.durationText}
                      </span>
                      <span className="text-[11px] text-[#20372F]/75">
                        {t.startPointLabel
                          ? `เริ่ม ${t.startPointLabel} · `
                          : ''}
                        รับ {t.maxDailyQuota} คน/รอบ
                      </span>
                    </button>
                  );
                })}
              </div>

              {walkInTrails.length > 0 && (
                <div className="rounded-xl bg-[#F9F6EB] border border-[#518E45]/30 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#20372F]">
                    <CalendarClock className="w-4 h-4 text-[#518E45] shrink-0" />
                    <span>
                      เส้นทางศึกษาธรณีวิทยา &amp; เส้นทางเข้าชมได้โดยไม่ต้องจองล่วงหน้า
                    </span>
                  </div>
                  <div className="space-y-2">
                    {walkInTrails.map((wt) => (
                      <div
                        key={wt.id}
                        className="text-xs bg-white rounded-lg border border-[#518E45]/25 px-3 py-2 flex flex-col gap-0.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#20372F]">
                            {wt.name}
                          </span>
                          <span className="text-[11px] font-medium text-[#518E45]">
                            {wt.trailCategory || 'เส้นทางศึกษาธรณีวิทยา'} · {wt.distanceKm} กม.
                          </span>
                        </div>
                        <span className="text-[11px] text-[#20372F]/80">
                          ห้วงเวลาเปิดให้บริการ:{' '}
                          {wt.openPeriodText?.trim() ||
                            (closureSummary
                              ? `${openHoursText} (ไม่ต้องจองล่วงหน้า) · ปิดฟื้นฟูประจำปี เดือน${closureSummary}`
                              : `${openHoursText} (ไม่ต้องจองล่วงหน้า)`)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Interactive Tourist Availability Calendar */}
            <div className="space-y-2">
              <div className="p-3.5 rounded-xl bg-white border border-[#518E45]/30 text-xs text-[#20372F] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Clock className="w-4 h-4 text-[#518E45] shrink-0" />
                  <span>{openHoursText}</span>
                </span>
                {closureSummary && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-amber-900">
                    <Leaf className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {bookingSchedule.annualClosureNote ||
                        `ปิดฟื้นฟูทรัพยากรธรรมชาติประจำปี: เดือน${closureSummary}`}
                    </span>
                  </span>
                )}
              </div>
              {bookingSchedule.note && (
                <div className="p-3 rounded-xl bg-[#F1CA30]/20 border border-[#F1CA30] text-xs text-[#20372F] font-medium flex items-center gap-2">
                  <Info className="w-4 h-4 text-[#20372F] shrink-0" />
                  <span>กำหนดการเปิดจอง: {bookingSchedule.note}</span>
                </div>
              )}
              <BookingCalendar
                mode="tourist"
                selectedDate={selectedDate}
                onSelectDate={handleSelectCalendarDate}
                activeMonth={calendarMonth}
                onChangeMonth={setCalendarMonth}
                maxDailyQuota={selectedTrail?.maxDailyQuota || 30}
                monthlyQuotas={monthlyQuotas}
                trailName={selectedTrail?.name}
                schedule={bookingSchedule}
                loading={loadingCalendar}
              />
            </div>

            {/* Step 3: Unified Booking Form (No Login Required, Uniform Fields for Every Tourist) */}
            <div className="rounded-xl bg-white border border-[#518E45]/35 p-6 sm:p-8 space-y-6 shadow-xs">
              <form onSubmit={handleSubmit} className="space-y-6">
                  {errorMsg && (
                    <div className="p-4 bg-red-50 border border-red-300 rounded-lg text-xs text-red-900">
                      {errorMsg}
                    </div>
                  )}
                  {successMsg && (
                    <div className="p-4 bg-[#F9F6EB] border border-[#518E45] rounded-xl text-xs text-[#20372F] flex flex-wrap items-center justify-between gap-3 font-medium">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#518E45] shrink-0" />
                        <span>{successMsg}</span>
                      </div>
                      {lastCreatedBooking && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={downloadingPdf}
                            onClick={async () => {
                              setDownloadingPdf(true);
                              try {
                                await downloadBookingPassPdf(
                                  lastCreatedBooking,
                                  bookingRulesConfig
                                );
                              } finally {
                                setDownloadingPdf(false);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#518E45] text-white text-xs font-semibold rounded-full hover:bg-[#20372F] transition-colors disabled:opacity-50 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {downloadingPdf
                                ? 'กำลังสร้าง PDF...'
                                : 'ดาวน์โหลดไฟล์ PDF'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrintPass(lastCreatedBooking, true)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-full hover:bg-[#518E45] hover:text-white transition-colors whitespace-nowrap"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>เปิดหน้าต่างพิมพ์ใบจอง</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Date & Time Slot */}
                  <div className="space-y-4">
                    <h3 className="font-display font-semibold text-lg text-[#20372F]">
                      2. กำหนดวันเดินทางและรอบเวลา
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#20372F] mb-1.5">
                          วันที่เดินป่า (เลือกจากปฏิทินด้านบนได้)
                        </label>
                        <input
                          type="date"
                          required
                          min={new Date().toISOString().slice(0, 10)}
                          value={selectedDate}
                          onChange={(e) =>
                            handleSelectCalendarDate(e.target.value)
                          }
                          className="w-full px-3.5 py-2.5 bg-[#F9F6EB] border border-[#518E45]/45 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-[#20372F]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#20372F] mb-1.5">
                          รอบเวลาออกเดิน
                        </label>
                        <select
                          value={timeSlot}
                          onChange={(e) => setTimeSlot(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-[#F9F6EB] border border-[#518E45]/45 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                        >
                          {availableTimeSlots.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Uniform Tourist Roster Cards (No Group Leader Role) */}
                  <div className="pt-4 border-t border-[#518E45]/25 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display font-semibold text-lg text-[#20372F]">
                          3. ข้อมูลนักท่องเที่ยวผู้ร่วมเดินป่า ({participants.length} ท่าน)
                        </h3>
                        <p className="text-xs text-[#20372F]/80">
                          ไม่ต้องระบุหัวหน้าคณะ นักท่องเที่ยวทุกคนกรอกข้อมูลส่วนตัว ที่อยู่ และข้อมูลยานพาหนะเหมือนกันทีละ 1 ท่าน
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddOneParticipant}
                        disabled={participants.length >= maxAllowedParticipants}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#518E45] text-white text-xs font-semibold hover:bg-[#20372F] transition-colors disabled:opacity-45 whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        <span>เพิ่มนักท่องเที่ยว (+1 คน)</span>
                      </button>
                    </div>

                    {participantWarning && (
                      <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 flex items-center gap-2 font-medium">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>{participantWarning}</span>
                      </div>
                    )}

                    <div className="space-y-4">
                      {participants.map((p, idx) => (
                        <div
                          key={idx}
                          className="bg-[#F9F6EB] p-4 sm:p-5 border border-[#518E45]/35 rounded-xl space-y-4"
                        >
                          <div className="flex items-center justify-between border-b border-[#518E45]/20 pb-2.5">
                            <span className="font-display font-bold text-sm text-[#20372F]">
                              ข้อมูลนักท่องเที่ยวคนที่ #{idx + 1}
                            </span>
                            {participants.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveParticipant(idx)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors"
                                aria-label={`ลบนักท่องเที่ยวคนที่ ${idx + 1}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>ลบรายชื่อนี้</span>
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                            <div className="sm:col-span-8">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                ชื่อ - นามสกุล *
                              </label>
                              <input
                                type="text"
                                required
                                minLength={2}
                                maxLength={120}
                                value={p.fullName}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'fullName',
                                    e.target.value
                                  )
                                }
                                placeholder="เช่น นางสาวแพรวา พนาไพร"
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                อายุ (ปี) *
                              </label>
                              <input
                                type="number"
                                required
                                min={1}
                                max={120}
                                value={p.age || ''}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'age',
                                    Number(e.target.value)
                                  )
                                }
                                placeholder="อายุ"
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-[#20372F]"
                              />
                            </div>

                            <div className="sm:col-span-6">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                เบอร์โทรศัพท์ติดต่อ *
                              </label>
                              <input
                                type="tel"
                                required
                                minLength={8}
                                maxLength={25}
                                value={p.phone || ''}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'phone',
                                    e.target.value
                                  )
                                }
                                placeholder="081-234-5678"
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-[#20372F]"
                              />
                            </div>

                            <div className="sm:col-span-6">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                อีเมลสำหรับรับใบจอง PDF *
                              </label>
                              <input
                                type="email"
                                required
                                minLength={5}
                                maxLength={160}
                                value={p.email || ''}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'email',
                                    e.target.value
                                  )
                                }
                                placeholder="example@email.com"
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                              />
                            </div>

                            <div className="sm:col-span-12">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                ที่อยู่ปัจจุบัน *
                              </label>
                              <input
                                type="text"
                                required
                                minLength={3}
                                maxLength={300}
                                value={p.address || ''}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'address',
                                    e.target.value
                                  )
                                }
                                placeholder="บ้านเลขที่ / ตำบล / อำเภอ / จังหวัด / รหัสไปรษณีย์"
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                              />
                            </div>

                            <div className="sm:col-span-6">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                <span className="inline-flex items-center gap-1">
                                  <Car className="w-3.5 h-3.5 text-[#518E45]" />
                                  <span>ประเภทของรถ *</span>
                                </span>
                              </label>
                              <select
                                required
                                value={p.vehicleType || ''}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'vehicleType',
                                    e.target.value
                                  )
                                }
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                              >
                                <option value="">-- เลือกประเภทของรถ --</option>
                                {VEHICLE_TYPE_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-6">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                หมายเลขทะเบียนรถ *
                              </label>
                              <input
                                type="text"
                                required
                                minLength={1}
                                maxLength={40}
                                value={p.licensePlate || ''}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'licensePlate',
                                    e.target.value
                                  )
                                }
                                placeholder="เช่น กข 1234 เชียงใหม่ (ไม่มีระบุ -)"
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                              />
                            </div>

                            <div className="sm:col-span-6">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                ผู้ติดต่อกรณีฉุกเฉิน (ชื่อและเบอร์โทร) *
                              </label>
                              <input
                                type="text"
                                required
                                minLength={5}
                                maxLength={160}
                                value={p.emergencyContact || ''}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'emergencyContact',
                                    e.target.value
                                  )
                                }
                                placeholder="เช่น นางสมหญิง (มารดา) 081-XXX-XXXX"
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                              />
                            </div>

                            <div className="sm:col-span-6">
                              <label className="block text-xs font-semibold text-[#20372F] mb-1">
                                โรคประจำตัว / แพ้อาหาร (ถ้ามี)
                              </label>
                              <input
                                type="text"
                                maxLength={200}
                                value={p.note || ''}
                                onChange={(e) =>
                                  handleParticipantChange(
                                    idx,
                                    'note',
                                    e.target.value
                                  )
                                }
                                placeholder="เช่น แพ้อาหารทะเล / ไม่มี"
                                className="w-full px-3.5 py-2.5 bg-white border border-[#518E45]/40 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleAddOneParticipant}
                        disabled={participants.length >= maxAllowedParticipants}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-dashed border-[#518E45] bg-[#F9F6EB] text-[#20372F] text-xs font-semibold hover:bg-[#518E45] hover:text-white transition-colors disabled:opacity-45"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          เพิ่มนักท่องเที่ยวอีก 1 คน (คนที่{' '}
                          {participants.length + 1})
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#20372F] mb-1.5">
                        หมายเหตุเพิ่มเติม (ถ้ามี)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#F9F6EB] border border-[#518E45]/45 rounded-lg text-sm focus:outline-none focus:border-[#20372F]"
                      />
                    </div>

                    <label className="flex items-start gap-3 p-4 bg-[#F9F6EB] border border-[#518E45]/35 rounded-lg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ecoPledge}
                        onChange={(e) => setEcoPledge(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[#518E45]"
                      />
                      <span className="text-xs text-[#20372F] leading-relaxed">
                        ข้าพเจ้าได้ศึกษาคู่มือห้องเรียนรู้ ฅนเดินป่า
                        และขอให้คำรับรองว่าจะปฏิบัติตามหลัก{' '}
                        <strong>
                          Leave No Trace (นำขึ้นเท่าไร นำลงเท่านั้น)
                        </strong>{' '}
                        รวมถึงกฎระเบียบของอุทยานแห่งชาติแม่วางอย่างเคร่งครัด
                      </span>
                    </label>
                  </div>

                  {!isSelectedDateOpen && (
                    <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 font-medium">
                      {selectedDateStatus === 'annual_closure' && closureSummary
                        ? `วันที่ ${selectedDate} อยู่ในช่วงปิดเพื่อฟื้นฟูทรัพยากรธรรมชาติประจำปี (${closureSummary}) กรุณาเลือกเดือนอื่นที่เปิดให้บริการบนปฏิทินด้านบน`
                        : `วันที่ ${selectedDate} ยังไม่ได้เปิดให้จองตามตารางของอุทยานฯ กรุณาเลือกวันเปิดจองบนปฏิทินด้านบน`}
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#518E45]/25">
                    <span className="text-xs text-[#20372F]/80">
                      กรุณามาถึงจุดลงทะเบียนก่อนเวลาออกเดิน 20 นาที
                    </span>
                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        remainingSlots <= 0 ||
                        !isSelectedDateOpen
                      }
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#20372F] text-[#F1CA30] text-sm font-semibold hover:bg-[#518E45] hover:text-white transition-colors disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {submitting
                          ? 'กำลังบันทึกและออกใบจอง...'
                          : 'ยืนยันการจอง & พิมพ์ใบจอง'}
                      </span>
                    </button>
                  </div>
                </form>
            </div>
          </div>

          {/* Right: Deep Pine Live Summary Panel + My Passes */}
          <div className="lg:col-span-5 space-y-6">
            {selectedTrail && (
              <aside className="rounded-2xl bg-[#20372F] text-[#F9F6EB] overflow-hidden shadow-md border border-[#518E45]/45">
                <div className="h-48 overflow-hidden">
                  <SafeImage
                    src={selectedTrail.imageUrl}
                    alt={selectedTrail.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F1CA30]">
                      สรุปรายละเอียดการจอง
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        remainingSlots > 0
                          ? 'bg-[#518E45] text-white'
                          : 'bg-red-900 text-red-100'
                      }`}
                    >
                      {remainingSlots > 0 ? 'ว่างเปิดจอง' : 'เต็มแล้ว'}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-xl font-bold text-white">
                      {selectedTrail.name}
                    </h3>
                    <p className="font-mono text-xs text-[#F1CA30] tabular-nums mt-1">
                      {selectedTrail.distanceKm} กม. ·{' '}
                      {selectedTrail.durationText}
                      {selectedTrail.startPointLabel
                        ? ` · เริ่ม ${selectedTrail.startPointLabel}`
                        : ''}
                    </p>
                  </div>

                  <div className="border-t border-[#518E45]/40 pt-4 space-y-2.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-[#F9F6EB]/85">วันที่เดินทาง</span>
                      <span className="font-mono text-white tabular-nums">
                        {selectedDate}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#F9F6EB]/85">รอบเวลาออกเดิน</span>
                      <span className="font-mono text-white tabular-nums">
                        {timeSlot}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#F9F6EB]/85">
                        จำนวนผู้ร่วมเดินทาง
                      </span>
                      <span className="font-mono text-white tabular-nums">
                        {participants.length} คน
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#F9F6EB]/85">
                        ที่นั่งว่างคงเหลือ
                      </span>
                      <span className="font-mono text-[#F1CA30] font-semibold tabular-nums">
                        {remainingSlots} / {selectedTrail.maxDailyQuota} คน
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#162721] border border-[#518E45]/35 p-4 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <Info className="w-4 h-4 text-[#F1CA30] shrink-0 mt-0.5" />
                      <p className="text-xs text-[#F9F6EB]/90 leading-relaxed">
                        ค่าธรรมเนียมเข้าอุทยานฯ ชำระ ณ
                        ด่านเก็บค่าบริการในวันเดินทาง
                        โปรดเตรียมบัตรประชาชนตัวจริงของผู้ร่วมเดินทางทุกคน
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenFeesPage}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F1CA30] hover:underline pl-6"
                    >
                      <span>ดูตารางอัตราค่าบริการเข้าอุทยานแห่งชาติ</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </aside>
            )}

            {/* My Passes Panel */}
            <div
              id="my-passes"
              className="bg-white border border-[#518E45]/35 rounded-2xl p-6 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-[#518E45]/25 pb-3">
                <div>
                  <p className="text-xs text-[#518E45] font-medium">
                    ประวัติและเอกสารการจอง
                  </p>
                  <h3 className="font-display font-bold text-lg text-[#20372F]">
                    ใบจองเดินป่าของฉัน
                  </h3>
                </div>
                <Calendar className="w-5 h-5 text-[#518E45]" />
              </div>

              {(() => {
                const mergedMap = new Map<string, Booking>();
                for (const b of myBookings) mergedMap.set(b.id, b);
                for (const b of guestBookings) {
                  if (!mergedMap.has(b.id)) mergedMap.set(b.id, b);
                }
                const displayedBookings = Array.from(mergedMap.values()).sort(
                  (a, b) => (b.date > a.date ? 1 : -1)
                );

                if (displayedBookings.length === 0) {
                  return (
                    <p className="text-xs text-[#20372F]/75 py-6 text-center leading-relaxed">
                      ยังไม่มีรายการจองบนอุปกรณ์นี้
                      เลือกเส้นทางและวันเดินทางจากด้านซ้ายเพื่อกรอกข้อมูลและรับใบจองเดินป่าพร้อมไฟล์
                      PDF ได้ทันทีโดยไม่ต้องลงชื่อเข้าใช้
                    </p>
                  );
                }

                return (
                  <div className="space-y-3">
                    {displayedBookings.map((bk) => {
                      const statusLabel =
                        bk.status === 'approved'
                          ? 'อนุมัติแล้ว'
                          : bk.status === 'checked_in'
                          ? 'เช็คอินแล้ว'
                          : bk.status === 'cancelled'
                          ? 'ยกเลิกแล้ว'
                          : 'ยืนยันการจอง';
                      const canMutateSignedIn = Boolean(
                        user && bk.ownerUid === user.uid
                      );

                      return (
                        <div
                          key={bk.id}
                          className="p-4 bg-[#F9F6EB] border border-[#518E45]/30 rounded-xl space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono text-xs font-semibold text-[#518E45] tabular-nums">
                                {bk.bookingCode}
                              </p>
                              <p className="font-display font-semibold text-sm text-[#20372F] mt-0.5">
                                {bk.trailName}
                              </p>
                            </div>
                            <span className="text-xs font-semibold text-[#20372F] whitespace-nowrap">
                              {statusLabel}
                            </span>
                          </div>

                          <div className="text-xs text-[#20372F]/85 flex flex-wrap gap-x-3 gap-y-1">
                            <span className="font-mono tabular-nums">
                              {bk.date}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{bk.timeSlot}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {bk.participantCount} ท่าน
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => onPrintPass(bk, false)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-full hover:bg-[#518E45] hover:text-white transition-colors whitespace-nowrap"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>พิมพ์ใบจอง / PDF</span>
                            </button>
                            {canMutateSignedIn &&
                              (bk.status === 'confirmed' ||
                                bk.status === 'approved') && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setEditingBooking(bk)}
                                    className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-[#518E45]/40 text-[#20372F] text-xs font-semibold rounded-full hover:bg-[#F1CA30]/30 transition-colors whitespace-nowrap"
                                  >
                                    <Pencil className="w-3.5 h-3.5 text-[#518E45]" />
                                    <span>แก้ไขรายชื่อ</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCancelTarget(bk)}
                                    className="px-3.5 py-2 bg-white border border-[#518E45]/40 text-[#20372F] text-xs font-medium rounded-full hover:bg-red-50 hover:text-red-800 hover:border-red-300 whitespace-nowrap"
                                  >
                                    ยกเลิก
                                  </button>
                                </>
                              )}
                          </div>

                          {!canMutateSignedIn && (
                            <p className="text-[11px] text-[#20372F]/70">
                              หากต้องการเปลี่ยนแปลงหรือยกเลิกข้อมูล กรุณาแจ้งเจ้าหน้าที่ โทร.{' '}
                              {PARK_OFFICIAL_INFO.phone}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="ยืนยันการยกเลิกใบจองเดินป่า"
        description={
          cancelTarget
            ? `คุณต้องการยกเลิกรายการจอง ${cancelTarget.bookingCode} (${cancelTarget.trailName}) วันที่ ${cancelTarget.date} ใช่หรือไม่?`
            : ''
        }
        confirmLabel="ยืนยันยกเลิกการจอง"
        isDanger
        isBusy={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />

      <EditBookingModal
        booking={editingBooking}
        trails={trails}
        timeSlots={availableTimeSlots}
        isOfficer={false}
        onClose={() => setEditingBooking(null)}
        onSaved={async (updated) => {
          setSuccessMsg(
            `แก้ไขข้อมูลและรายชื่อผู้ร่วมเดินทางสำหรับรหัส ${updated.bookingCode} เรียบร้อยแล้ว`
          );
          if (lastCreatedBooking?.id === updated.id) {
            setLastCreatedBooking(updated);
          }
          await Promise.all([
            onRefreshBookings(),
            onRefreshQuota(updated.trailId, updated.date),
          ]);
          if (selectedTrail) {
            const nextMap = await fetchMonthlyQuotas(
              selectedTrail.id,
              calendarMonth
            );
            setMonthlyQuotas(nextMap);
          }
        }}
      />
    </section>
  );
};
