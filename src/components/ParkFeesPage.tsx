import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Baby,
  Banknote,
  BedDouble,
  Bike,
  BookOpen,
  Calculator,
  Car,
  CheckCircle2,
  Footprints,
  Globe,
  Info,
  Layers,
  Moon,
  Receipt,
  Tent,
  Ticket,
  User,
  UserCheck,
  UserRound,
  Users,
} from 'lucide-react';
import { PARK_FEE_RATES, PARK_OFFICIAL_INFO } from '../data/defaultParkData';

interface Props {
  onBackHome: () => void;
  onGoToBooking: () => void;
}

function renderPersonIcon(index: number) {
  const iconClass = 'w-4 h-4 text-[#518E45] shrink-0';
  switch (index) {
    case 0:
      return <User className={iconClass} />;
    case 1:
      return <Baby className={iconClass} />;
    case 2:
      return <Globe className={iconClass} />;
    default:
      return <UserRound className={iconClass} />;
  }
}

function renderVehicleIcon(index: number) {
  const iconClass = 'w-4 h-4 text-[#518E45] shrink-0';
  switch (index) {
    case 0:
    case 1:
      return <Bike className={iconClass} />;
    default:
      return <Car className={iconClass} />;
  }
}

function renderOtherServiceIcon(id: string) {
  const iconClass = 'w-4 h-4 text-[#518E45] shrink-0';
  switch (id) {
    case 'classroom-booking':
      return <BookOpen className={iconClass} />;
    case 'campsite-pitch':
      return <Tent className={iconClass} />;
    default:
      return <UserCheck className={iconClass} />;
  }
}

function renderCampingRentalIcon(id: string) {
  const iconClass = 'w-4 h-4 text-[#518E45] shrink-0';
  switch (id) {
    case 'dome-tent-3':
      return <Tent className={iconClass} />;
    case 'sleeping-bag':
      return <Moon className={iconClass} />;
    case 'sleeping-pad':
      return <Layers className={iconClass} />;
    default:
      return <BedDouble className={iconClass} />;
  }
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
  }, [
    thaiAdults,
    thaiChildren,
    foreignAdults,
    foreignChildren,
    vehicleFee,
    vehicleCount,
  ]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10 space-y-8">
      <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 lg:p-10 space-y-8 shadow-xl">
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

        {/* Highlight Banner + Cash-Only Blinking Alert */}
        <div className="space-y-4">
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

          {/* Blinking Cash-Only Warning Notice */}
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-300 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-100 border border-red-200 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5 text-red-700" />
              </div>
              <div className="space-y-1">
                <p className="font-display font-bold text-sm sm:text-base text-red-900">
                  แจ้งเตือนสำคัญ: อุทยานแห่งชาติแม่วางรับชำระค่าบริการเป็น “เงินสด” เท่านั้น
                </p>
                <p className="text-xs sm:text-sm text-red-900/90 leading-relaxed">
                  ด่านเก็บค่าบริการและจุดให้บริการนักท่องเที่ยวรับชำระค่าธรรมเนียมเข้าอุทยานฯ
                  ค่าพื้นที่กางเต็นท์ และค่าเช่าอุปกรณ์กางเต็นท์เป็นเงินสดเท่านั้น
                  (ไม่รองรับการโอนเงิน สแกน QR Code หรือบัตรเครดิต/เดบิต) กรุณาเตรียมเงินสดให้พร้อมก่อนเข้าพื้นที่
                </p>
              </div>
            </div>

            <div className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-700 text-white text-sm sm:text-base font-bold whitespace-nowrap shrink-0 shadow-sm animate-[pulse_1s_ease-in-out_infinite] motion-reduce:animate-none">
              <Banknote className="w-5 h-5 shrink-0" />
              <span>ชำระด้วยเงินสดเท่านั้น</span>
            </div>
          </div>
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
                {PARK_FEE_RATES.personFees.map((item, idx) => (
                  <div
                    key={item.category}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <span className="inline-flex items-center gap-2.5 text-[#20372F] font-medium">
                      <span className="w-7 h-7 rounded-md bg-[#F9F6EB] border border-[#518E45]/25 flex items-center justify-center shrink-0">
                        {renderPersonIcon(idx)}
                      </span>
                      <span>{item.category}</span>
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
                {PARK_FEE_RATES.vehicleFees.map((item, idx) => (
                  <div
                    key={item.category}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <span className="inline-flex items-center gap-2.5 text-[#20372F] font-medium">
                      <span className="w-7 h-7 rounded-md bg-[#F9F6EB] border border-[#518E45]/25 flex items-center justify-center shrink-0">
                        {renderVehicleIcon(idx)}
                      </span>
                      <span>{item.category}</span>
                    </span>
                    <span className="font-mono font-bold text-[#518E45] tabular-nums whitespace-nowrap">
                      {item.rateText}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Other Services & Camping Area */}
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
                    <div className="flex items-start gap-2.5">
                      <span className="w-7 h-7 rounded-md bg-[#F9F6EB] border border-[#518E45]/25 flex items-center justify-center shrink-0 mt-0.5">
                        {renderOtherServiceIcon(item.id)}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-[#20372F]">
                          {item.category}
                        </p>
                        <p className="text-xs text-[#20372F]/75 mt-0.5">
                          {item.note}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#518E45] tabular-nums whitespace-nowrap pl-9 sm:pl-0">
                      {item.rateText}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 4. Camping Equipment Rental Fees */}
            <div className="bg-white border border-[#518E45]/30 rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 bg-[#20372F] text-[#F9F6EB] flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <Tent className="w-5 h-5 text-[#F1CA30]" />
                  <h2 className="font-display font-semibold text-base text-white">
                    4. ค่าบริการเช่าอุปกรณ์กางเต็นท์
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-[#F1CA30] whitespace-nowrap">
                  ติดต่อหน้างานวันเข้าพัก
                </span>
              </div>
              <div className="divide-y divide-[#518E45]/20">
                {PARK_FEE_RATES.campingRentalFees.map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <span className="inline-flex items-center gap-2.5 text-[#20372F] font-medium">
                      <span className="w-7 h-7 rounded-md bg-[#F9F6EB] border border-[#518E45]/25 flex items-center justify-center shrink-0">
                        {renderCampingRentalIcon(item.id)}
                      </span>
                      <span>{item.category}</span>
                    </span>
                    <span className="font-mono font-bold text-[#518E45] tabular-nums whitespace-nowrap">
                      {item.rateText}
                    </span>
                  </div>
                ))}
              </div>
              <div className="px-5 py-4 bg-amber-50 border-t border-amber-200 flex items-start gap-2.5 text-xs text-amber-950 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p>
                  <strong>หมายเหตุ (อุปกรณ์กางเต็นท์):</strong>{' '}
                  {PARK_FEE_RATES.campingRentalNote}
                </p>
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
                <div className="pt-2 flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                  <Banknote className="w-3.5 h-3.5 shrink-0" />
                  <span>กรุณาเตรียมเงินสดสำหรับชำระ ณ ด่านเก็บค่าบริการ (รับเงินสดเท่านั้น)</span>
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
              <div className="space-y-1.5 leading-relaxed">
                <p className="font-semibold">หมายเหตุการชำระค่าบริการ</p>
                <p>
                  อุทยานแห่งชาติแม่วางรับชำระค่าบริการทุกประเภทด้วย<strong>เงินสดเท่านั้น</strong>{' '}
                  อ้างอิงอัตราตามประกาศกรมอุทยานแห่งชาติ สัตว์ป่า และพันธุ์พืช ({PARK_OFFICIAL_INFO.locationTh})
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
