import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarCheck2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Leaf,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  DEFAULT_BOOKING_SCHEDULE,
  DEFAULT_TIME_SLOT_QUOTAS,
  TIME_SLOTS,
} from '../data/defaultParkData';
import { saveBookingScheduleOfficer } from '../services/parkFirestore';
import {
  DEFAULT_TIME_SLOT_CAPACITY,
  formatAnnualClosureSummary,
  getDateAvailabilityStatus,
  getTimeSlotCapacity,
  THAI_MONTH_FULL_NAMES,
  type BookingSchedule,
  type BookingScheduleMode,
} from '../types/park';

interface Props {
  officerUid: string;
  schedule: BookingSchedule;
  onSaved: (nextSchedule: BookingSchedule) => Promise<void> | void;
}

const THAI_MONTHS = [...THAI_MONTH_FULL_NAMES];
const THAI_MONTHS_SHORT = [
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

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function shiftMonth(yearMonth: string, delta: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const ScheduleManagerPanel: React.FC<Props> = ({
  officerUid,
  schedule,
  onSaved,
}) => {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [activeMonth, setActiveMonth] = useState<string>(() => todayIso.slice(0, 7));

  const [mode, setMode] = useState<BookingScheduleMode>(schedule.mode);
  const [openDates, setOpenDates] = useState<string[]>(schedule.openDates || []);
  const [closedDates, setClosedDates] = useState<string[]>(
    schedule.closedDates || []
  );
  const [minDate, setMinDate] = useState<string>(schedule.minDate || '');
  const [maxDate, setMaxDate] = useState<string>(schedule.maxDate || '');
  const [note, setNote] = useState<string>(schedule.note || '');
  const [timeSlots, setTimeSlots] = useState<string[]>(() =>
    schedule.timeSlots && schedule.timeSlots.length > 0
      ? schedule.timeSlots
      : [...TIME_SLOTS]
  );
  const [timeSlotQuotas, setTimeSlotQuotas] = useState<Record<string, number>>(
    () => {
      const slots =
        schedule.timeSlots && schedule.timeSlots.length > 0
          ? schedule.timeSlots
          : TIME_SLOTS;
      const map: Record<string, number> = {};
      for (const s of slots) {
        map[s] = getTimeSlotCapacity(schedule, s);
      }
      return map;
    }
  );
  const [parkOpenHoursText, setParkOpenHoursText] = useState<string>(
    schedule.parkOpenHoursText ||
      DEFAULT_BOOKING_SCHEDULE.parkOpenHoursText ||
      'เปิดบริการทุกวัน 08:00 – 16:30 น.'
  );
  const [annualClosureEnabled, setAnnualClosureEnabled] = useState<boolean>(
    schedule.annualClosureEnabled !== false
  );
  const [annualClosureMonths, setAnnualClosureMonths] = useState<number[]>(() =>
    Array.isArray(schedule.annualClosureMonths)
      ? schedule.annualClosureMonths
      : [3, 4]
  );
  const [annualClosureNote, setAnnualClosureNote] = useState<string>(
    schedule.annualClosureNote !== undefined
      ? schedule.annualClosureNote
      : DEFAULT_BOOKING_SCHEDULE.annualClosureNote || ''
  );
  const [newTimeSlot, setNewTimeSlot] = useState('');
  const [newTimeSlotQuota, setNewTimeSlotQuota] = useState<number>(
    DEFAULT_TIME_SLOT_CAPACITY
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setMode(schedule.mode);
    setOpenDates(schedule.openDates || []);
    setClosedDates(schedule.closedDates || []);
    setMinDate(schedule.minDate || '');
    setMaxDate(schedule.maxDate || '');
    setNote(schedule.note || '');
    const nextSlots =
      schedule.timeSlots && schedule.timeSlots.length > 0
        ? schedule.timeSlots
        : [...TIME_SLOTS];
    setTimeSlots(nextSlots);
    const nextQuotaMap: Record<string, number> = {};
    for (const s of nextSlots) {
      nextQuotaMap[s] = getTimeSlotCapacity(schedule, s);
    }
    setTimeSlotQuotas(nextQuotaMap);
    setParkOpenHoursText(
      schedule.parkOpenHoursText ||
        DEFAULT_BOOKING_SCHEDULE.parkOpenHoursText ||
        'เปิดบริการทุกวัน 08:00 – 16:30 น.'
    );
    setAnnualClosureEnabled(schedule.annualClosureEnabled !== false);
    setAnnualClosureMonths(
      Array.isArray(schedule.annualClosureMonths)
        ? schedule.annualClosureMonths
        : [3, 4]
    );
    setAnnualClosureNote(
      schedule.annualClosureNote !== undefined
        ? schedule.annualClosureNote
        : DEFAULT_BOOKING_SCHEDULE.annualClosureNote || ''
    );
  }, [schedule]);

  const draftSchedule: BookingSchedule = useMemo(
    () => ({
      id: 'global',
      mode,
      openDates,
      closedDates,
      minDate,
      maxDate,
      note,
      timeSlots,
      timeSlotQuotas,
      parkOpenHoursText,
      annualClosureEnabled,
      annualClosureMonths,
      annualClosureNote,
    }),
    [
      mode,
      openDates,
      closedDates,
      minDate,
      maxDate,
      note,
      timeSlots,
      timeSlotQuotas,
      parkOpenHoursText,
      annualClosureEnabled,
      annualClosureMonths,
      annualClosureNote,
    ]
  );

  const closureSummaryText = useMemo(
    () => formatAnnualClosureSummary(draftSchedule),
    [draftSchedule]
  );

  const [year, monthIndex] = useMemo(() => {
    const [yStr, mStr] = activeMonth.split('-');
    const y = Number(yStr) || new Date().getFullYear();
    const m = (Number(mStr) || new Date().getMonth() + 1) - 1;
    return [y, m];
  }, [activeMonth]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, monthIndex, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const cells: ({ day: number; iso: string; weekday: number } | null)[] = [];
    for (let i = 0; i < startWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      const weekday = new Date(year, monthIndex, d).getDay();
      cells.push({ day: d, iso, weekday });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [year, monthIndex]);

  const futureDatesInMonth = useMemo(
    () =>
      calendarCells
        .filter((c): c is { day: number; iso: string; weekday: number } => Boolean(c))
        .filter((c) => c.iso >= todayIso),
    [calendarCells, todayIso]
  );

  const toggleDate = (iso: string) => {
    if (iso < todayIso) return;
    if (mode === 'only_open_dates') {
      setOpenDates((prev) =>
        prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort()
      );
    } else {
      setClosedDates((prev) =>
        prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort()
      );
    }
  };

  const applyMonthPreset = (preset: 'all_open' | 'weekends_only' | 'all_closed') => {
    const allIsos = futureDatesInMonth.map((c) => c.iso);
    const weekendIsos = futureDatesInMonth
      .filter((c) => c.weekday === 0 || c.weekday === 6)
      .map((c) => c.iso);
    const weekdayIsos = futureDatesInMonth
      .filter((c) => c.weekday !== 0 && c.weekday !== 6)
      .map((c) => c.iso);

    if (mode === 'only_open_dates') {
      const withoutMonth = openDates.filter((d) => !allIsos.includes(d));
      if (preset === 'all_open') {
        setOpenDates([...withoutMonth, ...allIsos].sort());
      } else if (preset === 'weekends_only') {
        setOpenDates([...withoutMonth, ...weekendIsos].sort());
      } else {
        setOpenDates(withoutMonth);
      }
    } else {
      const withoutMonth = closedDates.filter((d) => !allIsos.includes(d));
      if (preset === 'all_open') {
        setClosedDates(withoutMonth);
      } else if (preset === 'weekends_only') {
        setClosedDates([...withoutMonth, ...weekdayIsos].sort());
      } else {
        setClosedDates([...withoutMonth, ...allIsos].sort());
      }
    }
  };

  const handleAddTimeSlot = (value?: string, presetCapacity?: number) => {
    const clean = (value ?? newTimeSlot).trim().slice(0, 60);
    if (!clean) return;
    if (timeSlots.includes(clean)) {
      setStatusMsg({
        type: 'error',
        text: `ช่วงเวลา "${clean}" มีอยู่ในรายการแล้ว`,
      });
      return;
    }
    if (timeSlots.length >= 20) {
      setStatusMsg({
        type: 'error',
        text: 'สามารถกำหนดช่วงเวลาได้สูงสุด 20 รอบต่อวัน',
      });
      return;
    }
    const rawCap = presetCapacity ?? newTimeSlotQuota;
    const clampedCap = Math.min(500, Math.max(1, Math.round(Number(rawCap) || DEFAULT_TIME_SLOT_CAPACITY)));
    setStatusMsg(null);
    setTimeSlots((prev) => [...prev, clean]);
    setTimeSlotQuotas((prev) => ({
      ...prev,
      [clean]: clampedCap,
    }));
    if (!value) {
      setNewTimeSlot('');
      setNewTimeSlotQuota(DEFAULT_TIME_SLOT_CAPACITY);
    }
  };

  const handleUpdateTimeSlot = (idx: number, val: string) => {
    const oldSlot = timeSlots[idx];
    const nextSlot = val.slice(0, 60);
    setTimeSlots((prev) =>
      prev.map((item, i) => (i === idx ? nextSlot : item))
    );
    if (oldSlot !== nextSlot) {
      setTimeSlotQuotas((prev) => {
        const cap = prev[oldSlot] ?? DEFAULT_TIME_SLOT_CAPACITY;
        const next = { ...prev };
        delete next[oldSlot];
        next[nextSlot] = cap;
        return next;
      });
    }
  };

  const handleUpdateTimeSlotQuota = (slot: string, rawVal: number) => {
    const clamped = Math.min(500, Math.max(1, Math.round(Number(rawVal) || 1)));
    setTimeSlotQuotas((prev) => ({
      ...prev,
      [slot]: clamped,
    }));
  };

  const handleMoveTimeSlot = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= timeSlots.length) return;
    setTimeSlots((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRemoveTimeSlot = (idx: number) => {
    if (timeSlots.length <= 1) {
      setStatusMsg({
        type: 'error',
        text: 'ต้องมีช่วงเวลาการเดินป่าอย่างน้อย 1 รอบเวลา',
      });
      return;
    }
    const removedSlot = timeSlots[idx];
    setStatusMsg(null);
    setTimeSlots((prev) => prev.filter((_, i) => i !== idx));
    setTimeSlotQuotas((prev) => {
      const next = { ...prev };
      delete next[removedSlot];
      return next;
    });
  };

  const handleSave = async () => {
    const validSlots = Array.from(
      new Set(timeSlots.map((s) => s.trim().slice(0, 60)).filter(Boolean))
    );
    if (validSlots.length === 0) {
      setStatusMsg({
        type: 'error',
        text: 'กรุณาระบุช่วงเวลาการเดินป่าอย่างน้อย 1 รอบเวลา',
      });
      return;
    }

    const cleanQuotas: Record<string, number> = {};
    for (const slot of validSlots) {
      const matchingKey = Object.keys(timeSlotQuotas).find(
        (k) => k.trim().slice(0, 60) === slot
      );
      const val = matchingKey
        ? timeSlotQuotas[matchingKey]
        : DEFAULT_TIME_SLOT_QUOTAS[slot] ?? DEFAULT_TIME_SLOT_CAPACITY;
      cleanQuotas[slot] = Math.min(500, Math.max(1, Math.round(Number(val) || DEFAULT_TIME_SLOT_CAPACITY)));
    }

    setSaving(true);
    setStatusMsg(null);
    try {
      const saved = await saveBookingScheduleOfficer(
        {
          mode,
          openDates,
          closedDates,
          minDate,
          maxDate,
          note,
          timeSlots: validSlots,
          timeSlotQuotas: cleanQuotas,
          parkOpenHoursText:
            parkOpenHoursText.trim() ||
            DEFAULT_BOOKING_SCHEDULE.parkOpenHoursText ||
            'เปิดบริการทุกวัน 08:00 – 16:30 น.',
          annualClosureEnabled,
          annualClosureMonths,
          annualClosureNote: annualClosureNote.trim(),
        },
        officerUid
      );
      setTimeSlots(saved.timeSlots || validSlots);
      setTimeSlotQuotas(saved.timeSlotQuotas || cleanQuotas);
      await onSaved(saved);
      setStatusMsg({
        type: 'success',
        text: 'บันทึกเวลาเปิดบริการ จำนวนคนแต่ละรอบเวลา กำหนดปิดฟื้นฟูประจำปี และปฏิทินการจองเรียบร้อยแล้ว',
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'ไม่สามารถบันทึกกำหนดวันและช่วงเวลาเปิดจองได้',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="font-display font-bold text-lg text-[#20372F]">
            กำหนดวันเปิดให้จอง &amp; ช่วงเวลาการเดินป่า
          </h3>
          <p className="text-xs text-[#20372F]/80">
            ตั้งค่าวันที่อนุญาตให้จองบนปฏิทิน และปรับแต่งรอบเวลาออกเดินป่าที่นักท่องเที่ยวเลือกได้ในหน้าจอง
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-xl hover:bg-[#518E45] hover:text-white transition-colors disabled:opacity-50 self-start md:self-auto"
        >
          <Check className="w-4 h-4" />
          <span>{saving ? 'กำลังบันทึก...' : 'บันทึกวันและช่วงเวลาเดินป่า'}</span>
        </button>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium ${
            statusMsg.type === 'success'
              ? 'bg-white border-[#518E45] text-[#20372F]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Park Operating Hours & Annual Natural Resource Restoration Closure */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-[#518E45]/35 rounded-xl p-5 space-y-4">
          <div className="flex items-start gap-2.5 border-b border-stone-200 pb-3">
            <Clock className="w-4 h-4 text-[#518E45] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-display font-bold text-sm sm:text-base text-[#20372F]">
                เวลาเปิด-ปิดบริการของอุทยานฯ
              </h4>
              <p className="text-[11px] text-[#20372F]/75">
                แสดงบนหน้าแรก หน้าจอง และใช้เป็นห้วงเวลาให้บริการของเส้นทางศึกษาธรณีวิทยา
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#20372F]">
              ข้อความเวลาเปิดบริการอุทยานแห่งชาติแม่วาง
            </label>
            <input
              type="text"
              maxLength={200}
              value={parkOpenHoursText}
              onChange={(e) => setParkOpenHoursText(e.target.value)}
              placeholder="เช่น เปิดบริการทุกวัน 08:00 – 16:30 น."
              className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs text-[#20372F] focus:outline-none focus:border-[#20372F]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[#20372F]/75">ตัวอย่างด่วน:</span>
            {[
              'เปิดบริการทุกวัน 08:00 – 16:30 น.',
              'เปิดบริการทุกวัน 08:30 – 16:30 น.',
              'เปิดบริการทุกวัน 06:00 – 17:00 น.',
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setParkOpenHoursText(preset)}
                className={`px-2 py-1 rounded border text-[11px] transition-colors ${
                  parkOpenHoursText === preset
                    ? 'bg-[#20372F] border-[#20372F] text-[#F1CA30] font-semibold'
                    : 'bg-[#F9F6EB] border-[#518E45]/30 text-[#20372F] hover:bg-[#F1CA30]/25'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#518E45]/35 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-200 pb-3">
            <div className="flex items-start gap-2.5">
              <Leaf className="w-4 h-4 text-[#518E45] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-display font-bold text-sm sm:text-base text-[#20372F]">
                  กำหนดการปิดเพื่อฟื้นฟูทรัพยากรธรรมชาติประจำปี
                </h4>
                <p className="text-[11px] text-[#20372F]/75">
                  ค่าปกติของอุทยานฯ จะปิดฟื้นฟูช่วงเดือนมีนาคมและเมษายนของทุกปี สามารถเลือกปรับเดือนและข้อความประกาศได้
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setAnnualClosureEnabled(true);
                setAnnualClosureMonths([3, 4]);
                if (!annualClosureNote.trim()) {
                  setAnnualClosureNote(
                    DEFAULT_BOOKING_SCHEDULE.annualClosureNote || ''
                  );
                }
              }}
              className="inline-flex items-center gap-1 text-[11px] text-[#518E45] hover:underline font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              <span>ตั้งค่าปกติ (มี.ค.–เม.ย.)</span>
            </button>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-semibold text-[#20372F] cursor-pointer">
            <input
              type="checkbox"
              checked={annualClosureEnabled}
              onChange={(e) => setAnnualClosureEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#518E45]"
            />
            <span>เปิดใช้การปิดฟื้นฟูทรัพยากรธรรมชาติประจำปี (ล็อกการจองบนปฏิทินในเดือนที่เลือก)</span>
          </label>

          {annualClosureEnabled && (
            <div className="space-y-3 pt-1">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-[#20372F]">
                    เลือกเดือนที่ปิดฟื้นฟูประจำปี:
                  </span>
                  <span className="text-xs font-semibold text-[#518E45]">
                    {closureSummaryText
                      ? `ปิดประจำปี: ${closureSummaryText}`
                      : 'ยังไม่ได้เลือกเดือนที่ปิด'}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                  {THAI_MONTHS_SHORT.map((shortName, idx) => {
                    const monthNum = idx + 1;
                    const picked = annualClosureMonths.includes(monthNum);
                    return (
                      <button
                        key={monthNum}
                        type="button"
                        onClick={() => {
                          setAnnualClosureMonths((prev) =>
                            prev.includes(monthNum)
                              ? prev.filter((m) => m !== monthNum)
                              : [...prev, monthNum].sort((a, b) => a - b)
                          );
                        }}
                        className={`py-1.5 px-2 rounded-lg border text-xs font-semibold transition-colors ${
                          picked
                            ? 'bg-[#20372F] border-[#20372F] text-[#F1CA30]'
                            : 'bg-[#F9F6EB] border-[#518E45]/30 text-[#20372F] hover:border-[#518E45]'
                        }`}
                      >
                        {shortName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  ข้อความประกาศปิดฟื้นฟูทรัพยากรประจำปี
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={annualClosureNote}
                  onChange={(e) => setAnnualClosureNote(e.target.value)}
                  placeholder="เช่น ปิดให้บริการประจำปีเพื่อฟื้นฟูทรัพยากรธรรมชาติและระบบนิเวศ (เดือนมีนาคม – เมษายน)"
                  className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs text-[#20372F] focus:outline-none focus:border-[#20372F]"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mode & Date Range Settings */}
      <div className="bg-white border border-[#518E45]/30 rounded-xl p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setMode('open_except_closed')}
            className={`text-left p-4 rounded-xl border-2 transition-colors space-y-1 ${
              mode === 'open_except_closed'
                ? 'border-[#20372F] bg-[#F1CA30]/20'
                : 'border-[#518E45]/25 bg-[#F9F6EB] hover:border-[#518E45]'
            }`}
          >
            <div className="flex items-center gap-2">
              <Unlock className="w-4 h-4 text-[#518E45]" />
              <span className="font-display font-bold text-sm text-[#20372F]">
                โหมด 1: เปิดจองทุกวัน (ยกเว้นวันที่ปิด)
              </span>
            </div>
            <p className="text-xs text-[#20372F]/80">
              เหมาะสำหรับช่วงฤดูท่องเที่ยวปกติ เจ้าหน้าที่คลิกปิดเฉพาะวันหยุดหรือวันปิดฟื้นฟูธรรมชาติ
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('only_open_dates')}
            className={`text-left p-4 rounded-xl border-2 transition-colors space-y-1 ${
              mode === 'only_open_dates'
                ? 'border-[#20372F] bg-[#F1CA30]/20'
                : 'border-[#518E45]/25 bg-[#F9F6EB] hover:border-[#518E45]'
            }`}
          >
            <div className="flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-[#518E45]" />
              <span className="font-display font-bold text-sm text-[#20372F]">
                โหมด 2: เปิดจองเฉพาะวันที่เจ้าหน้าที่กำหนดเท่านั้น
              </span>
            </div>
            <p className="text-xs text-[#20372F]/80">
              นักท่องเที่ยวจะจองได้เฉพาะวันที่เจ้าหน้าที่คลิกเปิดรับจองบนปฏิทินเท่านั้น วันอื่นจะถูกล็อกทั้งหมด
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-stone-200">
          <div>
            <label className="block text-xs font-medium text-[#20372F] mb-1">
              เปิดจองตั้งแต่วันที่ (ถ้ามี)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={minDate}
                onChange={(e) => setMinDate(e.target.value)}
                className="flex-1 px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs font-mono"
              />
              {minDate && (
                <button
                  type="button"
                  onClick={() => setMinDate('')}
                  className="px-2 py-2 text-[11px] text-stone-600 hover:text-[#20372F]"
                >
                  ล้าง
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#20372F] mb-1">
              เปิดจองได้ถึงวันที่ (ถ้ามี)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={maxDate}
                onChange={(e) => setMaxDate(e.target.value)}
                className="flex-1 px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs font-mono"
              />
              {maxDate && (
                <button
                  type="button"
                  onClick={() => setMaxDate('')}
                  className="px-2 py-2 text-[11px] text-stone-600 hover:text-[#20372F]"
                >
                  ล้าง
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#20372F] mb-1">
              ประกาศแจ้งนักท่องเที่ยวบนปฏิทิน (ถ้ามี)
            </label>
            <input
              type="text"
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น เปิดเดินป่าเฉพาะวันศุกร์–อาทิตย์"
              className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs"
            />
          </div>
        </div>
      </div>

      {/* Trekking Time Slots Configuration */}
      <div className="bg-white border border-[#518E45]/35 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#518E45]" />
            <div>
              <h4 className="font-display font-bold text-sm sm:text-base text-[#20372F]">
                กำหนดช่วงเวลาของการเดินป่า &amp; จำนวนคนต่อรอบ
              </h4>
              <p className="text-[11px] text-[#20372F]/75">
                เพิ่ม แก้ไข จัดลำดับรอบเวลา และกำหนดจำนวนนักท่องเที่ยวสูงสุดที่รับได้ในแต่ละรอบ (ไม่เท่ากันในแต่ละรอบได้ สูงสุด 20 รอบ)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setTimeSlots([...TIME_SLOTS]);
              setTimeSlotQuotas({ ...DEFAULT_TIME_SLOT_QUOTAS });
            }}
            className="text-[11px] text-[#518E45] hover:underline font-medium"
          >
            คืนค่าช่วงเวลาเริ่มต้น
          </button>
        </div>

        <div className="space-y-2">
          {timeSlots.map((slot, idx) => {
            const slotQuotaVal =
              timeSlotQuotas[slot] ??
              DEFAULT_TIME_SLOT_QUOTAS[slot] ??
              DEFAULT_TIME_SLOT_CAPACITY;
            return (
              <div
                key={idx}
                className="flex flex-col sm:flex-row sm:items-center gap-2 bg-[#F9F6EB] p-2.5 rounded-lg border border-[#518E45]/25"
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="font-mono text-xs font-bold text-[#518E45] w-14 shrink-0 text-center tabular-nums">
                    รอบที่ {idx + 1}
                  </span>
                  <input
                    type="text"
                    maxLength={60}
                    value={slot}
                    onChange={(e) => handleUpdateTimeSlot(idx, e.target.value)}
                    placeholder="เช่น 08:00 น. (รอบเช้า - แนะนำ)"
                    className="flex-1 min-w-0 px-3 py-1.5 bg-white border border-[#518E45]/40 rounded-md text-xs text-[#20372F] focus:outline-none focus:border-[#20372F]"
                  />
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-14 sm:pl-0">
                  <label className="inline-flex items-center gap-1.5 bg-white border border-[#518E45]/40 rounded-md px-2.5 py-1 text-xs text-[#20372F]">
                    <Users className="w-3.5 h-3.5 text-[#518E45] shrink-0" />
                    <span className="text-[11px] text-[#20372F]/80 whitespace-nowrap">
                      รับได้:
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={slotQuotaVal}
                      onChange={(e) =>
                        handleUpdateTimeSlotQuota(slot, Number(e.target.value))
                      }
                      aria-label={`จำนวนคนสูงสุดสำหรับ ${slot || `รอบที่ ${idx + 1}`}`}
                      className="w-14 px-1.5 py-0.5 bg-[#F9F6EB] border border-[#518E45]/30 rounded text-xs font-mono font-bold text-center tabular-nums text-[#20372F] focus:outline-none focus:border-[#20372F]"
                    />
                    <span className="text-[11px] text-[#20372F]/80">คน</span>
                  </label>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveTimeSlot(idx, -1)}
                      className="p-1.5 bg-white border border-[#518E45]/30 rounded-md text-[#20372F] hover:bg-[#F1CA30]/30 disabled:opacity-35"
                      aria-label="เลื่อนขึ้น"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === timeSlots.length - 1}
                      onClick={() => handleMoveTimeSlot(idx, 1)}
                      className="p-1.5 bg-white border border-[#518E45]/30 rounded-md text-[#20372F] hover:bg-[#F1CA30]/30 disabled:opacity-35"
                      aria-label="เลื่อนลง"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={timeSlots.length <= 1}
                      onClick={() => handleRemoveTimeSlot(idx)}
                      className="p-1.5 bg-white border border-[#518E45]/30 rounded-md text-red-700 hover:bg-red-50 disabled:opacity-35"
                      aria-label="ลบช่วงเวลานี้"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="text"
            maxLength={60}
            value={newTimeSlot}
            onChange={(e) => setNewTimeSlot(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddTimeSlot();
              }
            }}
            placeholder="เพิ่มช่วงเวลาใหม่ เช่น 07:30 น. (รอบเช้าตรู่) หรือ 10:00 น. – 14:00 น."
            className="flex-1 px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs focus:outline-none focus:border-[#20372F]"
          />
          <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs text-[#20372F] shrink-0">
            <Users className="w-3.5 h-3.5 text-[#518E45]" />
            <span className="whitespace-nowrap">จำนวนรับ:</span>
            <input
              type="number"
              min={1}
              max={500}
              value={newTimeSlotQuota}
              onChange={(e) =>
                setNewTimeSlotQuota(
                  Math.min(500, Math.max(1, Math.round(Number(e.target.value) || 1)))
                )
              }
              className="w-16 px-2 py-1 bg-white border border-[#518E45]/35 rounded text-xs font-mono font-bold text-center tabular-nums"
            />
            <span>คน</span>
          </label>
          <button
            type="button"
            onClick={() => handleAddTimeSlot()}
            disabled={!newTimeSlot.trim() || timeSlots.length >= 20}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#518E45] text-white text-xs font-semibold rounded-lg hover:bg-[#20372F] transition-colors disabled:opacity-45 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>เพิ่มช่วงเวลาเดินป่า</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#20372F]/75">
          <div className="flex flex-wrap items-center gap-1.5">
            <span>เพิ่มด่วน:</span>
            {[
              { label: '07:30 น. (รอบเช้าตรู่)', quota: 15 },
              { label: '10:00 น.', quota: 12 },
              { label: '13:30 น. (รอบบ่าย)', quota: 10 },
              { label: '14:30 น. (เส้นทางสั้น)', quota: 10 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={timeSlots.includes(preset.label)}
                onClick={() => handleAddTimeSlot(preset.label, preset.quota)}
                className="px-2.5 py-1 rounded-md bg-[#F9F6EB] border border-[#518E45]/30 text-[#20372F] hover:bg-[#F1CA30]/30 disabled:opacity-40"
              >
                + {preset.label} ({preset.quota} คน)
              </button>
            ))}
          </div>
          <span className="font-mono tabular-nums text-[#20372F]/80">
            รวมรับได้ทุกช่วงเวลา:{' '}
            <strong>
              {timeSlots
                .reduce(
                  (sum, s) =>
                    sum +
                    (timeSlotQuotas[s] ??
                      DEFAULT_TIME_SLOT_QUOTAS[s] ??
                      DEFAULT_TIME_SLOT_CAPACITY),
                  0
                )
                .toLocaleString()}{' '}
              คน/วัน
            </strong>
          </span>
        </div>
      </div>

      {/* Interactive Schedule Calendar */}
      <div className="rounded-xl bg-white border border-[#518E45]/35 overflow-hidden shadow-xs">
        <div className="bg-[#20372F] text-[#F9F6EB] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-[#F1CA30]">
              คลิกวันที่ต้องการ เพื่อสลับ เปิดให้จอง / ปิดรับจอง
            </p>
            <h4 className="font-display font-bold text-base sm:text-lg text-white">
              {THAI_MONTHS[monthIndex]} พ.ศ. {year + 543}
            </h4>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => applyMonthPreset('all_open')}
              className="px-2.5 py-1.5 rounded-lg bg-[#518E45] text-white text-[11px] font-medium hover:bg-[#518E45]/90"
            >
              เปิดทั้งเดือนนี้
            </button>
            <button
              type="button"
              onClick={() => applyMonthPreset('weekends_only')}
              className="px-2.5 py-1.5 rounded-lg bg-[#F1CA30] text-[#20372F] text-[11px] font-bold hover:bg-[#F1CA30]/90"
            >
              เปิดเฉพาะเสาร์–อาทิตย์
            </button>
            <button
              type="button"
              onClick={() => applyMonthPreset('all_closed')}
              className="px-2.5 py-1.5 rounded-lg bg-[#162721] border border-[#518E45]/50 text-[#F9F6EB] text-[11px] font-medium hover:bg-red-900/70"
            >
              ปิดทั้งเดือนนี้
            </button>
            <div className="inline-flex items-center rounded-lg bg-[#162721] border border-[#518E45]/50 p-0.5 ml-1">
              <button
                type="button"
                aria-label="เดือนก่อนหน้า"
                onClick={() => setActiveMonth(shiftMonth(activeMonth, -1))}
                className="p-1.5 text-[#F9F6EB] hover:text-[#F1CA30]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="เดือนถัดไป"
                onClick={() => setActiveMonth(shiftMonth(activeMonth, 1))}
                className="p-1.5 text-[#F9F6EB] hover:text-[#F1CA30]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-7 bg-[#F9F6EB] border-b border-[#518E45]/25">
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              className="py-2 text-center text-[11px] font-semibold text-[#20372F]"
            >
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-[#518E45]/20">
          {calendarCells.map((cell, idx) => {
            if (!cell) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="min-h-[64px] bg-[#F9F6EB]/55"
                />
              );
            }
            const status = getDateAvailabilityStatus(
              cell.iso,
              draftSchedule,
              todayIso
            );
            const isPast = status === 'past';
            const outOfRange = status === 'out_of_range';
            const isAnnualClosure = status === 'annual_closure';
            const bookable = status === 'open';
            const isLocked = isPast || outOfRange || isAnnualClosure;

            return (
              <button
                key={cell.iso}
                type="button"
                disabled={isLocked}
                title={
                  isAnnualClosure
                    ? `ปิดฟื้นฟูทรัพยากรประจำปี (${closureSummaryText})`
                    : undefined
                }
                onClick={() => toggleDate(cell.iso)}
                className={`min-h-[64px] p-2 flex flex-col justify-between text-left transition-colors ${
                  isPast || outOfRange
                    ? 'bg-stone-100 text-stone-400 cursor-not-allowed'
                    : isAnnualClosure
                    ? 'bg-amber-50/80 text-amber-900 cursor-not-allowed'
                    : bookable
                    ? 'bg-[#518E45]/15 hover:bg-[#518E45]/25 text-[#20372F]'
                    : 'bg-red-50/70 hover:bg-red-100/70 text-[#20372F]'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-mono text-xs sm:text-sm font-bold tabular-nums">
                    {cell.day}
                  </span>
                  {isAnnualClosure ? (
                    <Leaf className="w-3.5 h-3.5 text-amber-700" />
                  ) : !isPast && !outOfRange ? (
                    bookable ? (
                      <Unlock className="w-3.5 h-3.5 text-[#518E45]" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-red-700" />
                    )
                  ) : null}
                </div>
                <span
                  className={`inline-block w-full text-center py-0.5 rounded text-[10px] font-semibold ${
                    isPast
                      ? 'text-stone-400'
                      : outOfRange
                      ? 'bg-stone-200 text-stone-600'
                      : isAnnualClosure
                      ? 'bg-amber-200/80 text-amber-950'
                      : bookable
                      ? 'bg-[#518E45] text-white'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {isPast
                    ? 'ผ่านแล้ว'
                    : outOfRange
                    ? 'นอกช่วงวัน'
                    : isAnnualClosure
                    ? 'ปิดฟื้นฟู'
                    : bookable
                    ? 'เปิดจอง'
                    : 'ปิดจอง'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
