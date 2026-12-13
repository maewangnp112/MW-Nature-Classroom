import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import { TIME_SLOTS, VEHICLE_TYPE_OPTIONS } from '../data/defaultParkData';
import { updateTrekBookingDetails } from '../services/parkFirestore';
import { getTimeSlotCapacity, type Booking, type BookingSchedule, type Participant, type Trail } from '../types/park';

interface Props {
  booking: Booking | null;
  trails: Trail[];
  timeSlots?: string[];
  timeSlotQuotas?: Record<string, number>;
  isOfficer?: boolean;
  onClose: () => void;
  onSaved: (updated: Booking) => Promise<void> | void;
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

function validateParticipant(p: Participant, idx: number): string | null {
  if ((p.fullName || '').trim().length < 2) {
    return `กรุณากรอกชื่อ-นามสกุลของคนที่ ${idx + 1}`;
  }
  const age = Number(p.age);
  if (!Number.isFinite(age) || age < 1 || age > 120) {
    return `กรุณาระบุอายุของคนที่ ${idx + 1} (1–120 ปี)`;
  }
  if ((p.phone || '').trim().length < 8) {
    return `กรุณากรอกเบอร์โทรศัพท์ของคนที่ ${idx + 1}`;
  }
  const emailVal = (p.email || '').trim();
  if (emailVal.length < 5 || !emailVal.includes('@')) {
    return `กรุณากรอกอีเมลของคนที่ ${idx + 1} ให้ถูกต้อง`;
  }
  if ((p.address || '').trim().length < 3) {
    return `กรุณากรอกที่อยู่ของคนที่ ${idx + 1}`;
  }
  if ((p.vehicleType || '').trim().length < 2) {
    return `กรุณาเลือกประเภทของรถของคนที่ ${idx + 1}`;
  }
  if ((p.licensePlate || '').trim().length < 1) {
    return `กรุณากรอกหมายเลขทะเบียนรถของคนที่ ${idx + 1} (ไม่มีระบุ -)`;
  }
  if ((p.emergencyContact || '').trim().length < 5) {
    return `กรุณากรอกผู้ติดต่อฉุกเฉินของคนที่ ${idx + 1}`;
  }
  return null;
}

export const EditBookingModal: React.FC<Props> = ({
  booking,
  trails,
  timeSlots,
  timeSlotQuotas,
  isOfficer = false,
  onClose,
  onSaved,
}) => {
  const baseSlots =
    timeSlots && timeSlots.length > 0 ? timeSlots : TIME_SLOTS;
  const [trailId, setTrailId] = useState('');
  const [date, setDate] = useState('');
  const [timeSlot, setTimeSlot] = useState(baseSlots[0]);
  const [notes, setNotes] = useState('');
  const [officerNote, setOfficerNote] = useState('');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!booking) return;
    setTrailId(booking.trailId);
    setDate(booking.date);
    setTimeSlot(booking.timeSlot || TIME_SLOTS[0]);
    setNotes(booking.notes || '');
    setOfficerNote(booking.officerNote || '');
    setParticipants(
      booking.participants.map((p, idx) => ({
        fullName: p.fullName,
        age: p.age,
        phone: p.phone || (idx === 0 ? booking.phone : ''),
        email: p.email || (idx === 0 ? booking.email : ''),
        address: p.address || '',
        vehicleType: p.vehicleType || '',
        licensePlate: p.licensePlate || '',
        emergencyContact:
          p.emergencyContact || (idx === 0 ? booking.emergencyContact : ''),
        note: p.note || '',
      }))
    );
    setErrorMsg(null);
  }, [booking]);

  if (!booking) return null;

  const selectedTrail =
    trails.find((t) => t.id === trailId) ||
    trails.find((t) => t.id === booking.trailId) || {
      id: booking.trailId,
      name: booking.trailName,
      description: '',
      distanceKm: 0,
      durationText: '',
      difficulty: 'ปานกลาง' as const,
      maxDailyQuota: 30,
      isActive: true,
    };

  const handleParticipantChange = (
    idx: number,
    field: keyof Participant,
    value: string | number
  ) => {
    setErrorMsg(null);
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

  const handleAddParticipant = () => {
    for (let i = 0; i < participants.length; i += 1) {
      const err = validateParticipant(participants[i], i);
      if (err) {
        setErrorMsg(`${err} ก่อนเพิ่มรายชื่อถัดไป`);
        return;
      }
    }
    if (participants.length >= 15) {
      setErrorMsg('สามารถระบุรายชื่อได้สูงสุด 15 ท่านต่อ 1 รายการ');
      return;
    }
    setErrorMsg(null);
    setParticipants((prev) => [...prev, createEmptyParticipant()]);
  };

  const handleRemoveParticipant = (idx: number) => {
    if (participants.length <= 1) return;
    setErrorMsg(null);
    setParticipants((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    for (let i = 0; i < participants.length; i += 1) {
      const err = validateParticipant(participants[i], i);
      if (err) {
        setErrorMsg(err);
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await updateTrekBookingDetails({
        booking,
        trail: selectedTrail,
        date,
        timeSlot,
        participants,
        notes,
        officerNote: isOfficer ? officerNote : undefined,
        isOfficer,
      });
      await onSaved(updated);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกการแก้ไขได้'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-[#20372F]/80 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-booking-title"
    >
      <div className="bg-[#F9F6EB] border border-[#518E45]/40 rounded-2xl max-w-4xl w-full my-6 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-[#20372F] text-[#F9F6EB] px-6 py-4 flex items-center justify-between gap-4 border-b border-[#518E45]/40">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#F1CA30] text-[#20372F] flex items-center justify-center shrink-0">
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <p className="font-mono text-xs text-[#F1CA30] tabular-nums">
                รหัสอ้างอิง: {booking.bookingCode}
              </p>
              <h3
                id="edit-booking-title"
                className="font-display font-bold text-base sm:text-lg text-white"
              >
                แก้ไขข้อมูลนักท่องเที่ยวและการจอง
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#F9F6EB]/80 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {/* Trail / Date / TimeSlot */}
          <div className="bg-white border border-[#518E45]/30 rounded-xl p-4 space-y-4">
            <p className="text-xs font-bold text-[#518E45] uppercase tracking-wide">
              ข้อมูลเส้นทางและรอบเวลา
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-3 lg:col-span-1">
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  เส้นทางศึกษาธรรมชาติ
                </label>
                {isOfficer ? (
                  <select
                    value={trailId}
                    onChange={(e) => setTrailId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs text-[#20372F]"
                  >
                    {trails.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/25 rounded-lg text-xs font-semibold text-[#20372F]">
                    {booking.trailName}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  วันที่เดินป่า
                </label>
                {isOfficer ? (
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs font-mono tabular-nums text-[#20372F]"
                  />
                ) : (
                  <div className="px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/25 rounded-lg text-xs font-mono tabular-nums font-semibold text-[#20372F]">
                    {booking.date}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  รอบเวลาเข้าพื้นที่
                </label>
                <select
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs text-[#20372F]"
                >
                  {(booking.timeSlot && !baseSlots.includes(booking.timeSlot)
                    ? [booking.timeSlot, ...baseSlots]
                    : baseSlots
                  ).map((slot) => {
                    const cap = getTimeSlotCapacity(
                      {
                        id: 'global',
                        mode: 'open_except_closed',
                        openDates: [],
                        closedDates: [],
                        timeSlots: baseSlots,
                        timeSlotQuotas,
                      } as BookingSchedule,
                      slot,
                      selectedTrail
                    );
                    return (
                      <option key={slot} value={slot}>
                        {slot} (รับได้ {cap} คน)
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
          </div>

          {/* Uniform Hiker Cards */}
          <div className="bg-white border border-[#518E45]/30 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#518E45]" />
                <span className="text-xs font-bold text-[#20372F]">
                  ข้อมูลนักท่องเที่ยว ({participants.length} ท่าน · ทุกคนกรอกเหมือนกัน)
                </span>
              </div>
              <button
                type="button"
                onClick={handleAddParticipant}
                disabled={participants.length >= 15}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#518E45] text-white text-[11px] font-semibold hover:bg-[#20372F] transition-colors disabled:opacity-45"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มนักท่องเที่ยว (+1 คน)</span>
              </button>
            </div>

            <div className="space-y-3 max-h-[26rem] overflow-y-auto pr-1">
              {participants.map((p, idx) => (
                <div
                  key={idx}
                  className="bg-[#F9F6EB] p-3.5 rounded-xl border border-[#518E45]/30 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#20372F]">
                      นักท่องเที่ยวคนที่ #{idx + 1}
                    </span>
                    {participants.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveParticipant(idx)}
                        className="inline-flex items-center gap-1 text-[11px] text-red-700 hover:bg-red-50 px-2 py-1 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>ลบ</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-8">
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
                        ชื่อ-นามสกุล *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={p.fullName}
                        onChange={(e) =>
                          handleParticipantChange(idx, 'fullName', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs text-[#20372F]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
                        อายุ (ปี) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        required
                        value={p.age || ''}
                        onChange={(e) =>
                          handleParticipantChange(
                            idx,
                            'age',
                            Number(e.target.value)
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs font-mono tabular-nums text-[#20372F]"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
                        เบอร์โทรศัพท์ *
                      </label>
                      <input
                        type="tel"
                        required
                        minLength={8}
                        maxLength={25}
                        value={p.phone || ''}
                        onChange={(e) =>
                          handleParticipantChange(idx, 'phone', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs font-mono text-[#20372F]"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
                        อีเมล *
                      </label>
                      <input
                        type="email"
                        required
                        minLength={5}
                        maxLength={160}
                        value={p.email || ''}
                        onChange={(e) =>
                          handleParticipantChange(idx, 'email', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs text-[#20372F]"
                      />
                    </div>
                    <div className="sm:col-span-12">
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
                        ที่อยู่ *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={300}
                        value={p.address || ''}
                        onChange={(e) =>
                          handleParticipantChange(idx, 'address', e.target.value)
                        }
                        placeholder="บ้านเลขที่ / ตำบล / อำเภอ / จังหวัด"
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs text-[#20372F]"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
                        ประเภทของรถ *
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
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs text-[#20372F]"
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
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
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
                        placeholder="เช่น กข 1234 เชียงใหม่ หรือ -"
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs text-[#20372F]"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
                        ผู้ติดต่อฉุกเฉิน *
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
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs text-[#20372F]"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-medium text-[#20372F] mb-0.5">
                        โรคประจำตัว/แพ้อาหาร
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={p.note || ''}
                        onChange={(e) =>
                          handleParticipantChange(idx, 'note', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/35 rounded-md text-xs text-[#20372F]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className={isOfficer ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-medium text-[#20372F] mb-1">
                หมายเหตุเพิ่มเติม
              </label>
              <textarea
                rows={2}
                maxLength={600}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#518E45]/35 rounded-lg text-xs text-[#20372F]"
              />
            </div>

            {isOfficer && (
              <div>
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  บันทึกเพิ่มเติมของเจ้าหน้าที่ (Officer Note)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={officerNote}
                  onChange={(e) => setOfficerNote(e.target.value)}
                  placeholder="ระบุชื่อเจ้าหน้าที่นำทาง / หมายเหตุหน้างาน"
                  className="w-full px-3 py-2 bg-white border border-[#518E45]/35 rounded-lg text-xs text-[#20372F]"
                />
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#518E45]/25">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 bg-white border border-[#518E45]/40 text-[#20372F] text-xs font-semibold rounded-lg hover:bg-stone-100 disabled:opacity-40"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'กำลังบันทึก...' : 'บันทึกการแก้ไขข้อมูล'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
