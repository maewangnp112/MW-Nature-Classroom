import React, { useMemo } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  getDateAvailabilityStatus,
  type Booking,
  type BookingSchedule,
} from '../types/park';

const THAI_MONTHS = [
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

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftYearMonth(yearMonth: string, delta: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

interface BookingCalendarProps {
  mode: 'tourist' | 'officer';
  selectedDate: string;
  onSelectDate: (date: string) => void;
  activeMonth: string; // YYYY-MM
  onChangeMonth: (yearMonth: string) => void;
  maxDailyQuota?: number;
  monthlyQuotas?: Record<string, number>;
  trailName?: string;
  monthlyBookings?: Booking[];
  schedule?: BookingSchedule | null;
  loading?: boolean;
}

export const BookingCalendar: React.FC<BookingCalendarProps> = ({
  mode,
  selectedDate,
  onSelectDate,
  activeMonth,
  onChangeMonth,
  maxDailyQuota = 30,
  monthlyQuotas = {},
  trailName,
  monthlyBookings = [],
  schedule,
  loading = false,
}) => {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const currentMonthIso = todayIso.slice(0, 7);

  const [year, monthIndex] = useMemo(() => {
    const [yStr, mStr] = activeMonth.split('-');
    const y = Number(yStr) || new Date().getFullYear();
    const m = (Number(mStr) || new Date().getMonth() + 1) - 1;
    return [y, m];
  }, [activeMonth]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, monthIndex, 1);
    const startWeekday = firstDay.getDay(); // 0 = Sun
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    const cells: ({ day: number; iso: string } | null)[] = [];
    for (let i = 0; i < startWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [year, monthIndex]);

  const officerStatsByDate = useMemo(() => {
    const map: Record<
      string,
      { groups: number; hikers: number; pendingCount: number }
    > = {};
    for (const b of monthlyBookings) {
      if (b.status === 'cancelled') continue;
      if (!map[b.date]) {
        map[b.date] = { groups: 0, hikers: 0, pendingCount: 0 };
      }
      map[b.date].groups += 1;
      map[b.date].hikers += b.participantCount;
      if (b.status === 'confirmed') {
        map[b.date].pendingCount += 1;
      }
    }
    return map;
  }, [monthlyBookings]);

  const officerMonthlyTotals = useMemo(() => {
    let groups = 0;
    let hikers = 0;
    for (const b of monthlyBookings) {
      if (b.status === 'cancelled') continue;
      groups += 1;
      hikers += b.participantCount;
    }
    return { groups, hikers };
  }, [monthlyBookings]);

  const thaiYear = year + 543;
  const thaiMonthName = THAI_MONTHS[monthIndex] || '';

  return (
    <div className="rounded-xl bg-white border border-[#518E45]/35 overflow-hidden shadow-xs">
      {/* Calendar Header */}
      <div className="bg-[#20372F] text-[#F9F6EB] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#518E45] text-[#F1CA30]">
            <CalendarIcon className="w-4 h-4" />
          </span>
          <div>
            <p className="text-[11px] text-[#F1CA30]">
              {mode === 'tourist'
                ? trailName
                  ? `ปฏิทินเช็กโควตาว่าง · ${trailName}`
                  : 'เลือกวันเดินป่าจากปฏิทิน'
                : 'ปฏิทินจัดการคิวเดินป่าประจำเดือน'}
            </p>
            <h3 className="font-display font-semibold text-base sm:text-lg text-white">
              {thaiMonthName} พ.ศ. {thaiYear}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'officer' && (
            <span className="hidden sm:inline-block text-xs font-mono tabular-nums text-[#F1CA30] mr-2">
              เดือนนี้ {officerMonthlyTotals.groups} คณะ · {officerMonthlyTotals.hikers} คน
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              onChangeMonth(currentMonthIso);
              if (mode === 'officer') {
                onSelectDate(todayIso);
              }
            }}
            className="px-2.5 py-1.5 rounded-lg bg-[#518E45] hover:bg-[#F1CA30] hover:text-[#20372F] text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            วันนี้
          </button>
          <div className="inline-flex items-center rounded-lg bg-[#162721] border border-[#518E45]/50 p-0.5">
            <button
              type="button"
              aria-label="เดือนก่อนหน้า"
              onClick={() => onChangeMonth(shiftYearMonth(activeMonth, -1))}
              className="p-1.5 text-[#F9F6EB] hover:text-[#F1CA30] rounded-md transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="เดือนถัดไป"
              onClick={() => onChangeMonth(shiftYearMonth(activeMonth, 1))}
              className="p-1.5 text-[#F9F6EB] hover:text-[#F1CA30] rounded-md transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Weekday Strip */}
      <div className="grid grid-cols-7 bg-[#F9F6EB] border-b border-[#518E45]/25">
        {WEEKDAYS.map((dayName, idx) => (
          <div
            key={dayName}
            className={`py-2 text-center text-[11px] font-semibold ${
              idx === 0 || idx === 6 ? 'text-[#518E45]' : 'text-[#20372F]'
            }`}
          >
            {dayName}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 divide-x divide-y divide-[#518E45]/20 bg-white">
        {calendarCells.map((cell, idx) => {
          if (!cell) {
            return (
              <div
                key={`empty-${idx}`}
                className="min-h-[60px] sm:min-h-[70px] bg-[#F9F6EB]/55"
              />
            );
          }

          const isToday = cell.iso === todayIso;
          const isSelected = cell.iso === selectedDate;
          const isPast = cell.iso < todayIso;

          if (mode === 'tourist') {
            const booked = monthlyQuotas[cell.iso] || 0;
            const remaining = Math.max(0, maxDailyQuota - booked);
            const isFull = remaining <= 0;
            const availStatus = getDateAvailabilityStatus(
              cell.iso,
              schedule,
              todayIso
            );
            const isAnnualClosure = availStatus === 'annual_closure';
            const isOpenBySchedule = availStatus === 'open';
            const isClosedBySchedule = !isPast && !isOpenBySchedule && !isAnnualClosure;
            const isDisabled =
              isPast || isFull || isAnnualClosure || isClosedBySchedule;
            const isLow =
              isOpenBySchedule &&
              remaining > 0 &&
              remaining <= Math.max(5, Math.floor(maxDailyQuota * 0.25));

            return (
              <button
                key={cell.iso}
                type="button"
                disabled={isDisabled}
                onClick={() => onSelectDate(cell.iso)}
                className={`min-h-[60px] sm:min-h-[70px] p-1.5 sm:p-2 flex flex-col justify-between text-left transition-colors relative ${
                  isSelected && !isDisabled
                    ? 'bg-[#20372F] text-[#F9F6EB] ring-2 ring-inset ring-[#F1CA30]'
                    : isDisabled
                    ? 'bg-[#F9F6EB]/65 text-[#20372F]/35 cursor-not-allowed'
                    : 'hover:bg-[#518E45]/10 text-[#20372F]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span
                    className={`font-mono text-xs sm:text-sm font-semibold tabular-nums ${
                      isSelected && !isDisabled
                        ? 'text-[#F1CA30]'
                        : isToday
                        ? 'text-[#518E45] underline underline-offset-2'
                        : ''
                    }`}
                  >
                    {cell.day}
                  </span>
                  {isToday && (
                    <span
                      className={`text-[9px] font-medium ${
                        isSelected && !isDisabled ? 'text-[#F1CA30]' : 'text-[#518E45]'
                      }`}
                    >
                      วันนี้
                    </span>
                  )}
                </div>

                <div className="w-full">
                  {isPast ? (
                    <span className="block text-[10px] text-[#20372F]/40">
                      —
                    </span>
                  ) : isAnnualClosure ? (
                    <span className="inline-block w-full text-center py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-900">
                      ปิดฟื้นฟู
                    </span>
                  ) : isClosedBySchedule ? (
                    <span className="inline-block w-full text-center py-0.5 rounded text-[10px] font-medium bg-stone-200 text-stone-600">
                      ปิดจอง
                    </span>
                  ) : isFull ? (
                    <span className="inline-block w-full text-center py-0.5 rounded text-[10px] font-medium bg-red-100 text-red-800">
                      เต็ม
                    </span>
                  ) : (
                    <span
                      className={`inline-block w-full text-center py-0.5 rounded font-mono tabular-nums text-[10px] font-medium ${
                        isSelected
                          ? 'bg-[#518E45] text-white'
                          : isLow
                          ? 'bg-[#F1CA30]/35 text-[#20372F]'
                          : 'bg-[#518E45]/15 text-[#20372F]'
                      }`}
                    >
                      ว่าง {remaining}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // Officer Mode
          const stats = officerStatsByDate[cell.iso];
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onSelectDate(cell.iso)}
              className={`min-h-[64px] sm:min-h-[76px] p-1.5 sm:p-2 flex flex-col justify-between text-left transition-colors ${
                isSelected
                  ? 'bg-[#20372F] text-[#F9F6EB] ring-2 ring-inset ring-[#F1CA30]'
                  : stats
                  ? 'bg-[#518E45]/10 hover:bg-[#518E45]/20 text-[#20372F]'
                  : 'hover:bg-[#F9F6EB] text-[#20372F]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 w-full">
                <span
                  className={`font-mono text-xs sm:text-sm font-semibold tabular-nums ${
                    isSelected
                      ? 'text-[#F1CA30]'
                      : isToday
                      ? 'text-[#518E45] underline underline-offset-2'
                      : ''
                  }`}
                >
                  {cell.day}
                </span>
                {stats && stats.pendingCount > 0 && (
                  <span
                    title={`รอตรวจ/อนุมัติ ${stats.pendingCount} คณะ`}
                    className="px-1 rounded text-[9px] font-mono font-semibold bg-[#F1CA30] text-[#20372F] tabular-nums"
                  >
                    +{stats.pendingCount}
                  </span>
                )}
              </div>

              <div className="w-full space-y-0.5">
                {stats ? (
                  <div
                    className={`rounded px-1 py-0.5 text-[10px] font-mono tabular-nums leading-tight ${
                      isSelected
                        ? 'bg-[#518E45] text-white'
                        : 'bg-[#20372F]/10 text-[#20372F]'
                    }`}
                  >
                    <p className="font-semibold truncate">
                      {stats.groups} คณะ
                    </p>
                    <p className="truncate">{stats.hikers} คน</p>
                  </div>
                ) : (
                  <span
                    className={`block text-[10px] ${
                      isSelected ? 'text-[#F9F6EB]/70' : 'text-[#20372F]/40'
                    }`}
                  >
                    ไม่มีคิว
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Calendar Legend Footer */}
      <div className="px-4 py-2.5 bg-[#F9F6EB] border-t border-[#518E45]/25 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#20372F]">
        {mode === 'tourist' ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#518E45]/25 border border-[#518E45]/50" />
              <span>ว่างเปิดจอง</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#F1CA30]/60 border border-[#F1CA30]" />
              <span>ใกล้เต็ม</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-100 border border-red-300" />
              <span>เต็มแล้ว</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-100 border border-amber-300" />
              <span>ปิดฟื้นฟูประจำปี</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-stone-200 border border-stone-300" />
              <span>ปิดจอง</span>
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#20372F]/20 border border-[#518E45]/50" />
              <span>วันที่มีคณะเดินป่า (คลิกเพื่อดูรายชื่อ)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1 rounded text-[9px] font-mono font-bold bg-[#F1CA30] text-[#20372F]">
                +N
              </span>
              <span>คิวรอยืนยัน/อนุมัติ</span>
            </span>
          </div>
        )}
        <span className="font-mono tabular-nums text-[#518E45] font-semibold">
          {loading ? 'กำลังอัปเดต...' : `เลือกวันที่: ${selectedDate}`}
        </span>
      </div>
    </div>
  );
};
