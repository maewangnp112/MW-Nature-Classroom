import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Car,
  CheckCircle2,
  Footprints,
  Info,
  Receipt,
  Ticket,
  Users,
} from 'lucide-react';
import { PARK_FEE_RATES, PARK_OFFICIAL_INFO } from '../data/defaultParkData';

interface Props {
  onBackHome: () => void;
  onGoToBooking: () => void;
}

export const ParkFeesPage: React.FC<Props> = ({
  onBackHome,
  onGoToBooking,
}) => {
  const [thaiAdults, setThaiAdults] = useState(2);
  const [thaiChildren, setThaiChildren] = useState(0);
  const [foreignAdults, setForeignAdults] = useState(0);
  const [foreignChildren, setForeignChildren] = useState(0);
  const [vehicleFee, setVehicleFee] = useState(30);
  const [vehicleCount, setVehicleCount] = useState(1);

  const estimatedTotal = useMemo(() => {
    const personCost =
      thaiAdults * 20 +
      thaiChildren * 10 +
      foreignAdults * 100 +
      foreignChildren * 50;
    const vehCost = vehicleFee * vehicleCount;
    return {
      personCost,
      vehCost,
      total: personCost + vehCost,
    };
  }, [thaiAdults, thaiChildren, foreignAdults, foreignChildren, vehicleFee, vehicleCount]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10 space-y-8">
      <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 lg:p-10 space-y-10 shadow-xl">
        {/* Top Navigation & Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#518E45]/25 pb-6">
          <div className="space-y-2">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#518E45] hover:text-[#20372F] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>กลับหน้าหลักห้องเรียนรู้</span>
            </button>

            <div className="flex items-center gap-3 pt-1">
              <img
                src={PARK_OFFICIAL_INFO.logoImage}
                alt="ตราสัญลักษณ์ห้องเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
                className="h-12 sm:h-14 w-auto rounded-lg object-contain bg-white p-0.5 border border-[#518E45]/40 shrink-0"
              />
              <div>
                <p className="text-xs font-semibold text-[#518E45]">
                  {PARK_FEE_RATES.parkGroupLabel}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#20372F]">
                  อัตราค่าบริการเข้าอุทยานแห่งชาติแม่วาง
                </h1>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoToBooking}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#F1CA30] text-[#20372F] text-sm font-semibold hover:bg-[#518E45] hover:text-white transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <Footprints className="w-4 h-4" />
            <span>ไปหน้าจองเส้นทางเดินป่า</span>
          </button>
        </div>

        {/* Highlight Banner */}
        <div className="rounded-xl bg-[#20372F] text-[#F9F6EB] p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-[#518E45]/50">
          <div className="flex items-start gap-3">
            <Ticket className="w-6 h-6 text-[#F1CA30] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display font-semibold text-base sm:text-lg text-white">
                จองคิวห้องเรียนรู้ “ฅนเดินป่า” ออนไลน์ฟรี ไม่มีค่าธรรมเนียมจองเพิ่ม
              </h2>
              <p className="text-xs sm:text-sm text-[#F9F6EB]/85 leading-relaxed">
                นักท่องเที่ยวชำระเฉพาะค่าบริการเข้าอุทยานแห่งชาติ ณ ด่านเก็บค่าบริการในวันเดินทาง
                และโปรดเก็บบัตรค่าบริการไว้แสดงต่อเจ้าหน้าที่ตลอดเวลาที่อยู่ในเขตอุทยานฯ
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#518E45] text-white whitespace-nowrap shrink-0">
            ชำระ ณ ด่านเก็บค่าบริการ
          </span>
        </div>

        {/* Fee Tables Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-6">
            {/* 1. Person Entrance Fees */}
            <div className="bg-white border border-[#518E45]/30 rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 bg-[#20372F] text-[#F9F6EB] flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#F1CA30]" />
                <h2 className="font-display font-semibold text-base text-white">
                  1. อัตราค่าบริการสำหรับบุคคล (ค่าเข้าอุทยานฯ)
                </h2>
              </div>
              <div className="divide-y divide-[#518E45]/20">
                {PARK_FEE_RATES.personFees.map((item) => (
                  <div
                    key={item.category}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <span className="text-[#20372F] font-medium">
                      {item.category}
                    </span>
                    <span className="font-mono font-bold text-[#518E45] tabular-nums whitespace-nowrap">
                      {item.rateText}
                    </span>
                  </div>
                ))}
              </div>
              <div className="px-5 py-4 bg-[#F9F6EB] border-t border-[#518E45]/25 space-y-2">
                <p className="text-xs font-semibold text-[#20372F]">
                  บุคคลที่ได้รับการยกเว้นค่าบริการ (เข้าอุทยานฯ ฟรี เมื่อแสดงหลักฐาน):
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#20372F]/90">
                  {PARK_FEE_RATES.exemptions.map((ex) => (
                    <li key={ex} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#518E45] shrink-0 mt-0.5" />
                      <span>{ex}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* 2. Vehicle Fees */}
            <div className="bg-white border border-[#518E45]/30 rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 bg-[#20372F] text-[#F9F6EB] flex items-center gap-2.5">
                <Car className="w-5 h-5 text-[#F1CA30]" />
                <h2 className="font-display font-semibold text-base text-white">
                  2. อัตราค่าบริการสำหรับยานพาหนะ
                </h2>
              </div>
              <div className="divide-y divide-[#518E45]/20">
                {PARK_FEE_RATES.vehicleFees.map((item) => (
                  <div
                    key={item.category}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <span className="text-[#20372F] font-medium">
                      {item.category}
                    </span>
                    <span className="font-mono font-bold text-[#518E45] tabular-nums whitespace-nowrap">
                      {item.rateText}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Other Services & Camping */}
            <div className="bg-white border border-[#518E45]/30 rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 bg-[#20372F] text-[#F9F6EB] flex items-center gap-2.5">
                <Receipt className="w-5 h-5 text-[#F1CA30]" />
                <h2 className="font-display font-semibold text-base text-white">
                  3. ค่าบริการพื้นที่กางเต็นท์และกิจกรรมห้องเรียนรู้
                </h2>
              </div>
              <div className="divide-y divide-[#518E45]/20">
                {PARK_FEE_RATES.otherFees.map((item) => (
                  <div
                    key={item.category}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#20372F]">
                        {item.category}
                      </p>
                      <p className="text-xs text-[#20372F]/75 mt-0.5">
                        {item.note}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#518E45] tabular-nums whitespace-nowrap">
                      {item.rateText}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Park Fee Estimator */}
          <aside className="lg:col-span-5 space-y-5">
            <div className="rounded-2xl bg-[#20372F] text-[#F9F6EB] p-6 sm:p-7 space-y-5 shadow-md border border-[#518E45]/45">
              <div className="flex items-center gap-2.5 border-b border-[#518E45]/40 pb-4">
                <Calculator className="w-5 h-5 text-[#F1CA30]" />
                <div>
                  <p className="text-[11px] text-[#F1CA30] font-semibold">
                    เครื่องคำนวณค่าบริการเบื้องต้น
                  </p>
                  <h3 className="font-display font-bold text-lg text-white">
                    ประเมินค่าเข้าอุทยานฯ สำหรับคณะของคุณ
                  </h3>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs text-[#F9F6EB]/90 mb-1">
                    ผู้ใหญ่ (ไทย) 20 บ.
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={thaiAdults}
                    onChange={(e) =>
                      setThaiAdults(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F9F6EB] text-[#20372F] text-sm font-mono font-semibold tabular-nums focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#F9F6EB]/90 mb-1">
                    เด็ก (ไทย) 10 บ.
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={thaiChildren}
                    onChange={(e) =>
                      setThaiChildren(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F9F6EB] text-[#20372F] text-sm font-mono font-semibold tabular-nums focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#F9F6EB]/90 mb-1">
                    ผู้ใหญ่ (ต่างชาติ) 100 บ.
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={foreignAdults}
                    onChange={(e) =>
                      setForeignAdults(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F9F6EB] text-[#20372F] text-sm font-mono font-semibold tabular-nums focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#F9F6EB]/90 mb-1">
                    เด็ก (ต่างชาติ) 50 บ.
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={foreignChildren}
                    onChange={(e) =>
                      setForeignChildren(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F9F6EB] text-[#20372F] text-sm font-mono font-semibold tabular-nums focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs text-[#F9F6EB]/90 mb-1">
                    ประเภทยานพาหนะ
                  </label>
                  <select
                    value={vehicleFee}
                    onChange={(e) => setVehicleFee(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-[#F9F6EB] text-[#20372F] text-xs font-medium focus:outline-none"
                  >
                    {PARK_FEE_RATES.vehicleFees.map((v) => (
                      <option key={v.category} value={v.numericBath}>
                        {v.category} ({v.numericBath} บ.)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#F9F6EB]/90 mb-1">
                    จำนวนคัน
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={vehicleCount}
                    onChange={(e) =>
                      setVehicleCount(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F9F6EB] text-[#20372F] text-sm font-mono font-semibold tabular-nums focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#162721] border border-[#518E45]/40 p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between text-xs text-[#F9F6EB]/80">
                  <span>รวมค่าบริการบุคคล</span>
                  <span className="font-mono tabular-nums text-white">
                    {estimatedTotal.personCost.toLocaleString()} บาท
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#F9F6EB]/80">
                  <span>รวมค่าบริการยานพาหนะ</span>
                  <span className="font-mono tabular-nums text-white">
                    {estimatedTotal.vehCost.toLocaleString()} บาท
                  </span>
                </div>
                <div className="pt-2 border-t border-[#518E45]/40 flex items-center justify-between">
                  <span className="font-semibold text-[#F1CA30]">
                    ยอดรวมโดยประมาณ
                  </span>
                  <span className="font-mono text-2xl font-bold text-[#F1CA30] tabular-nums">
                    {estimatedTotal.total.toLocaleString()} บาท
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onGoToBooking}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#F1CA30] text-[#20372F] text-sm font-semibold hover:bg-[#F9F6EB] transition-colors"
              >
                <Footprints className="w-4 h-4" />
                <span>จองเส้นทางเดินป่าเลย</span>
              </button>
            </div>

            <div className="rounded-xl bg-white border border-[#518E45]/30 p-5 flex items-start gap-3 text-xs text-[#20372F]">
              <Info className="w-4 h-4 text-[#518E45] shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold">หมายเหตุการชำระค่าบริการ</p>
                <p>
                  อัตราค่าบริการอ้างอิงตามประกาศกรมอุทยานแห่งชาติ สัตว์ป่า และพันธุ์พืช
                  สำหรับการท่องเที่ยวในเขตอุทยานแห่งชาติแม่วาง ({PARK_OFFICIAL_INFO.locationTh})
                  โทร. {PARK_OFFICIAL_INFO.phone}
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
};
