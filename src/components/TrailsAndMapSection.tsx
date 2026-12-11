import React from 'react';
import { ArrowRight, Clock, Compass, MapPin, Mountain, Route, TreePine } from 'lucide-react';
import { PARK_OFFICIAL_INFO } from '../data/defaultParkData';
import type { Trail } from '../types/park';
import { SafeImage } from './SafeImage';

interface Props {
  trails: Trail[];
  selectedTrailId: string;
  onSelectTrailForBooking: (trailId: string) => void;
  quotaMap: Record<string, number>;
  selectedDate: string;
}

export const TrailsAndMapSection: React.FC<Props> = ({
  trails,
  selectedTrailId,
  onSelectTrailForBooking,
  quotaMap,
  selectedDate,
}) => {
  const activeTrails = trails.filter((t) => t.isActive);
  const mainTrails = activeTrails.filter((t) =>
    t.trailCategory
      ? t.trailCategory !== 'ศึกษาธรรมชาติระยะสั้น'
      : t.distanceKm >= 5 ||
        t.id === 'marn-fah-waterfall' ||
        t.id === 'doi-tod-trail'
  );
  const shortTrails = activeTrails.filter(
    (t) => !mainTrails.some((m) => m.id === t.id)
  );

  return (
    <section
      id="trails"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
    >
      <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 lg:p-10 space-y-10 shadow-xl">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#518E45]/25 pb-5">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#518E45]">
              เส้นทางเดินป่าแนะนำ
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#20372F]">
              สำรวจเส้นทางเดินป่าหลักแห่งแม่วาง
            </h2>
          </div>

          <a
            href="#booking"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#518E45] hover:text-[#20372F] hover:underline whitespace-nowrap"
          >
            <span>จองรอบเดินป่าออนไลน์</span>
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>

        {/* Main Long Trails in Deep Pine Cards */}
        {mainTrails.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {mainTrails.map((trail, idx) => {
              const booked = quotaMap[trail.id] || 0;
              const remaining = Math.max(0, trail.maxDailyQuota - booked);

              return (
                <article
                  key={trail.id}
                  className="rounded-2xl bg-[#20372F] text-[#F9F6EB] overflow-hidden flex flex-col justify-between shadow-md border border-[#518E45]/45"
                >
                  <div>
                    <div className="relative h-64 overflow-hidden">
                      <SafeImage
                        src={trail.imageUrl}
                        alt={trail.name}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#20372F] via-[#20372F]/25 to-transparent" />
                      <span className="absolute top-4 left-4 text-xs font-semibold px-3 py-1 rounded-full bg-[#F1CA30] text-[#20372F]">
                        เส้นทางที่ {idx + 1} · {trail.trailCategory || 'เดินป่าหลัก'}
                      </span>
                    </div>

                    <div className="p-6 space-y-4">
                      <header className="space-y-1.5">
                        <h3 className="font-display text-xl font-bold text-white">
                          {trail.name}
                          {trail.englishName ? ` (${trail.englishName})` : ''}
                        </h3>
                        <p className="font-display text-xs sm:text-[13px] font-medium tracking-wide text-[#F1CA30] flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums pt-0.5">
                          <span className="inline-flex items-center gap-1.5">
                            <Route className="w-3.5 h-3.5 text-[#F1CA30] shrink-0" />
                            <span>{trail.distanceKm} กม.</span>
                          </span>
                          <span className="text-[#F1CA30]/45" aria-hidden="true">•</span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-[#F1CA30] shrink-0" />
                            <span>{trail.durationText}</span>
                          </span>
                          <span className="text-[#F1CA30]/45" aria-hidden="true">•</span>
                          <span className="inline-flex items-center gap-1.5">
                            <Compass className="w-3.5 h-3.5 text-[#F1CA30] shrink-0" />
                            <span>ระดับ{trail.difficulty}</span>
                          </span>
                        </p>
                      </header>

                      <p className="text-sm text-[#F9F6EB]/90 leading-relaxed">
                        {trail.description}
                      </p>

                      {(trail.startUtm || trail.endUtm) && (
                        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#518E45]/40">
                          <div>
                            <span className="block text-[11px] text-[#F1CA30]">
                              จุดเริ่มต้น ({trail.startPointLabel || 'Trailhead'})
                            </span>
                            <span className="font-mono text-xs text-white tabular-nums">
                              {trail.startUtm || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[11px] text-[#F1CA30]">
                              จุดหมาย ({trail.endPointLabel || 'Destination'})
                            </span>
                            <span className="font-mono text-xs text-white tabular-nums">
                              {trail.endUtm || '—'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <footer className="px-6 pb-6 pt-2 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-[#F9F6EB] font-mono tabular-nums">
                      <span>วันที่ {selectedDate} · </span>
                      <span
                        className={
                          remaining > 0
                            ? 'text-[#F1CA30] font-semibold'
                            : 'text-red-300 font-semibold'
                        }
                      >
                        ว่าง {remaining}/{trail.maxDailyQuota} ท่าน
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectTrailForBooking(trail.id)}
                        className="px-4 py-2 rounded-full bg-[#F1CA30] text-[#20372F] text-xs font-semibold hover:bg-[#F9F6EB] transition-colors whitespace-nowrap"
                      >
                        จองเส้นทางนี้
                      </button>
                    </div>
                  </footer>
                </article>
              );
            })}
          </div>
        )}

        {/* Short Nature Study Trails Strip (Pha Chor & Kio Suea Ten) */}
        {shortTrails.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {shortTrails.map((trail, idx) => {
              const booked = quotaMap[trail.id] || 0;
              const remaining = Math.max(0, trail.maxDailyQuota - booked);
              return (
                <div
                  key={trail.id}
                  className="rounded-xl bg-white border border-[#518E45]/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#F9F6EB] border border-[#518E45]/25 text-[#518E45] shrink-0">
                      {idx % 2 === 0 ? (
                        <Mountain className="w-6 h-6" />
                      ) : (
                        <TreePine className="w-6 h-6" />
                      )}
                    </span>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#518E45] font-medium">
                        <span>{trail.trailCategory || 'ศึกษาธรรมชาติระยะสั้น'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {trail.distanceKm} กม. · ว่าง {remaining}/
                          {trail.maxDailyQuota} ท่าน
                        </span>
                      </div>
                      <h3 className="font-display font-semibold text-base text-[#20372F]">
                        {trail.name}
                      </h3>
                      <p className="text-xs text-[#20372F]/80 leading-relaxed">
                        {trail.description}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectTrailForBooking(trail.id)}
                    className="px-4 py-2 rounded-full bg-[#518E45] text-white text-xs font-semibold hover:bg-[#20372F] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    จองเส้นทาง
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Illustrated Park Map (Background-Free PNG) */}
        <div id="park-map" className="space-y-6 pt-2">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[#518E45]">
                แผนที่พิกัดเส้นทางเดินป่า
              </span>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-[#20372F]">
                แผนที่เส้นทางเดินป่าและจุดเรียนรู้ธรรมชาติ
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#20372F]">
              <MapPin className="w-4 h-4 text-[#518E45] shrink-0" />
              <span>
                {PARK_OFFICIAL_INFO.parkNameTh} · {PARK_OFFICIAL_INFO.locationTh}
              </span>
            </div>
          </div>

          {/* Transparent Illustrated Mae Wang Map */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center py-2">
            <div className="lg:col-span-8 flex items-center justify-center">
              <img
                src="/assets/maewang-map-2026-transparent.png"
                alt="แผนที่เส้นทางศึกษาธรรมชาติและเดินป่า อุทยานแห่งชาติแม่วาง (แบบไร้พื้นหลัง)"
                className="w-full max-w-2xl h-auto object-contain drop-shadow-md select-none"
              />
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-xl bg-[#20372F] text-[#F9F6EB] p-5 space-y-3 border border-[#518E45]/45 shadow-md">
                <span className="text-xs font-semibold text-[#F1CA30]">
                  สัญลักษณ์และเส้นทางในแผนที่แม่วาง
                </span>
                <h4 className="font-display font-bold text-lg text-white">
                  ครอบคลุม {activeTrails.length} เส้นทางหลัก
                </h4>
                <p className="text-xs text-[#F9F6EB]/85 leading-relaxed">
                  แสดงแนวเขตอุทยานแห่งชาติแม่วาง จุดเริ่มต้นเส้นทาง หน่วยพิทักษ์ ที่จอดรถ และจุดชมวิวสำคัญ
                </p>
                <div className="space-y-2 pt-2 border-t border-[#518E45]/40">
                  {activeTrails.map((t) => {
                    const isSelected = t.id === selectedTrailId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectTrailForBooking(t.id)}
                        className={`w-full text-left px-3 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 text-xs ${
                          isSelected
                            ? 'bg-[#518E45] border-[#F1CA30] text-white'
                            : 'bg-[#162721] hover:bg-[#518E45]/45 border-[#518E45]/35 text-white'
                        }`}
                      >
                        <span className="font-medium truncate">
                          {t.name}
                        </span>
                        <span className="font-mono text-[#F1CA30] shrink-0 tabular-nums">
                          {t.distanceKm} กม.
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
