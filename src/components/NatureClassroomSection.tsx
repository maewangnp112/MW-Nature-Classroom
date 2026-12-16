import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Backpack,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  HeartPulse,
  Mountain,
  Pause,
  Phone,
  Play,
  Receipt,
} from 'lucide-react';
import {
  DEFAULT_ECOLOGY_ENTRIES,
  DEFAULT_HANDBOOK_ITEMS,
  PARK_OFFICIAL_INFO,
} from '../data/defaultParkData';
import {
  formatAnnualClosureSummary,
  isDateInAnnualClosure,
  isTrailWalkInNoBooking,
  type BookingSchedule,
  type EcologyEntry,
  type GalleryPhoto,
  type LearningModule,
  type NatureHandbookItem,
  type Trail,
} from '../types/park';
import { SafeImage } from './SafeImage';

interface Props {
  modules: LearningModule[];
  handbookItems?: NatureHandbookItem[];
  ecologyEntries: EcologyEntry[];
  gallery: GalleryPhoto[];
  trails?: Trail[];
  bookingSchedule?: BookingSchedule;
  onStartBooking: () => void;
  onExploreClassroom: () => void;
  onOpenClassroomPage: () => void;
  onOpenFeesPage: () => void;
}

type GuideTab = 'prep' | 'firstaid' | 'survival';

export const NatureClassroomSection: React.FC<Props> = ({
  modules,
  handbookItems,
  ecologyEntries,
  gallery,
  trails = [],
  bookingSchedule,
  onStartBooking,
  onExploreClassroom,
  onOpenClassroomPage,
  onOpenFeesPage,
}) => {
  const [guideTab, setGuideTab] = useState<GuideTab>('prep');
  const openHoursText =
    bookingSchedule?.parkOpenHoursText || PARK_OFFICIAL_INFO.hoursTh;
  const closureSummary = formatAnnualClosureSummary(bookingSchedule);
  const now = new Date();
  const todayLocalIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;
  const isAnnualClosureToday = isDateInAnnualClosure(
    todayLocalIso,
    bookingSchedule
  );
  const activeTrailsList = trails.filter((t) => t.isActive);
  const bookableTrailsList = activeTrailsList.filter(
    (t) => !isTrailWalkInNoBooking(t)
  );
  const walkInTrailsList = activeTrailsList.filter((t) =>
    isTrailWalkInNoBooking(t)
  );
  const entries =
    ecologyEntries.length > 0 ? ecologyEntries : DEFAULT_ECOLOGY_ENTRIES;
  const activeHandbook =
    handbookItems && handbookItems.length > 0
      ? handbookItems
      : DEFAULT_HANDBOOK_ITEMS;
  const prepItems = useMemo(
    () =>
      activeHandbook
        .filter((item) => item.category === 'prep')
        .sort((a, b) => a.order - b.order),
    [activeHandbook]
  );
  const firstAidItems = useMemo(
    () =>
      activeHandbook
        .filter((item) => item.category === 'firstaid')
        .sort((a, b) => a.order - b.order),
    [activeHandbook]
  );
  const survivalItems = useMemo(
    () =>
      activeHandbook
        .filter((item) => item.category === 'survival')
        .sort((a, b) => a.order - b.order),
    [activeHandbook]
  );
  const checklistItems = useMemo(
    () =>
      activeHandbook
        .filter((item) => item.category === 'checklist')
        .sort((a, b) => a.order - b.order),
    [activeHandbook]
  );

  const carouselItems = useMemo(
    () => [
      ...prepItems.map((item) => ({
        ...item,
        cat: 'prep' as GuideTab,
        catLabel: 'การเตรียมตัวและอุปกรณ์',
      })),
      ...firstAidItems.map((item) => ({
        ...item,
        cat: 'firstaid' as GuideTab,
        catLabel: 'การปฐมพยาบาลเบื้องต้น',
      })),
      ...survivalItems.map((item) => ({
        ...item,
        cat: 'survival' as GuideTab,
        catLabel: 'การดำรงชีพในป่า',
      })),
    ],
    [prepItems, firstAidItems, survivalItems]
  );

  const categoryStartIndex: Record<GuideTab, number> = useMemo(
    () => ({
      prep: prepItems.length > 0 ? 0 : -1,
      firstaid: firstAidItems.length > 0 ? prepItems.length : -1,
      survival:
        survivalItems.length > 0
          ? prepItems.length + firstAidItems.length
          : -1,
    }),
    [prepItems.length, firstAidItems.length, survivalItems.length]
  );

  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [isAutoPlayPaused, setIsAutoPlayPaused] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });
  const [isUserInteracting, setIsUserInteracting] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const programmaticScrollUntilRef = useRef(0);

  const scrollToSlide = (targetIdx: number) => {
    const total = carouselItems.length;
    if (total === 0) return;
    const normalizedIdx = ((targetIdx % total) + total) % total;
    setActiveSlideIdx(normalizedIdx);
    const targetItem = carouselItems[normalizedIdx];
    if (targetItem) {
      setGuideTab(targetItem.cat);
    }

    const track = trackRef.current;
    const card = cardRefs.current[normalizedIdx];
    if (track && card) {
      const maxScrollLeft = Math.max(0, track.scrollWidth - track.clientWidth);
      const nextLeft = Math.min(Math.max(0, card.offsetLeft), maxScrollLeft);
      programmaticScrollUntilRef.current = Date.now() + 650;
      track.scrollTo({ left: nextLeft, behavior: 'smooth' });
    }
  };

  const handleSelectCategoryTab = (tab: GuideTab) => {
    setGuideTab(tab);
    const startIdx = categoryStartIndex[tab];
    if (startIdx >= 0) {
      scrollToSlide(startIdx);
    }
  };

  const handleTrackScroll = () => {
    if (Date.now() < programmaticScrollUntilRef.current) return;
    const track = trackRef.current;
    if (!track || carouselItems.length === 0) return;

    const currentLeft = track.scrollLeft;
    let bestIdx = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < carouselItems.length; i++) {
      const card = cardRefs.current[i];
      if (!card) continue;
      const dist = Math.abs(card.offsetLeft - currentLeft);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestIdx = i;
      }
    }

    if (bestIdx !== activeSlideIdx) {
      setActiveSlideIdx(bestIdx);
      const matched = carouselItems[bestIdx];
      if (matched) {
        setGuideTab(matched.cat);
      }
    }
  };

  useEffect(() => {
    if (carouselItems.length === 0) {
      setActiveSlideIdx(0);
      return;
    }
    if (activeSlideIdx >= carouselItems.length) {
      setActiveSlideIdx(0);
    }
  }, [carouselItems.length, activeSlideIdx]);

  useEffect(() => {
    if (isAutoPlayPaused || isUserInteracting || carouselItems.length <= 1) {
      return;
    }
    const timerId = window.setInterval(() => {
      const nextIdx = (activeSlideIdx + 1) % carouselItems.length;
      scrollToSlide(nextIdx);
    }, 4500);
    return () => window.clearInterval(timerId);
  }, [isAutoPlayPaused, isUserInteracting, activeSlideIdx, carouselItems.length]);

  const [selectedEcologyId, setSelectedEcologyId] = useState<string>(
    entries[0]?.id || ''
  );
  const [galleryCategory, setGalleryCategory] = useState<string>('ทั้งหมด');

  const activeEcology =
    entries.find((e) => e.id === selectedEcologyId) || entries[0];

  const categories = [
    'ทั้งหมด',
    ...Array.from(new Set(gallery.map((g) => g.category))),
  ];
  const filteredGallery =
    galleryCategory === 'ทั้งหมด'
      ? gallery
      : gallery.filter((g) => g.category === galleryCategory);

  return (
    <div className="space-y-14">
      {/* Deep Pine Hero Section over lush botanical backdrop */}
      <section className="relative overflow-hidden bg-[#20372F]/85 backdrop-blur-xs border-b border-[#518E45]/40">
        <SafeImage
          src={PARK_OFFICIAL_INFO.heroImage}
          alt="บรรยากาศผืนป่าและแสงแดดยามเช้าในอุทยานแห่งชาติแม่วาง"
          className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-luminosity"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#20372F]/95 via-[#20372F]/80 to-[#518E45]/35" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <img
                src={PARK_OFFICIAL_INFO.logoImage}
                alt="ตราสัญลักษณ์ห้องเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
                className="h-12 sm:h-14 w-auto rounded-md object-contain p-0 border border-[#F1CA30]/70 shrink-0"
              />
              <span className="text-xs sm:text-sm font-medium text-[#F9F6EB]">
                {isAnnualClosureToday && closureSummary
                  ? `ช่วงปิดฟื้นฟูทรัพยากรธรรมชาติประจำปี (เดือน${closureSummary}) · ${PARK_OFFICIAL_INFO.parkNameTh}`
                  : `เปิดบริการตามปกติ · ${PARK_OFFICIAL_INFO.parkNameTh}`}
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-[1.2]">
              {PARK_OFFICIAL_INFO.nameTh}
            </h1>

            <p className="text-base sm:text-lg text-[#F9F6EB]/90 leading-relaxed max-w-2xl">
              {PARK_OFFICIAL_INFO.subtitleTh}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onStartBooking}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#F1CA30] text-[#20372F] text-sm font-semibold hover:bg-[#F9F6EB] transition-colors whitespace-nowrap"
              >
                <Calendar className="w-4 h-4" />
                <span>จองเส้นทางเดินป่า</span>
              </button>

              <button
                type="button"
                onClick={onExploreClassroom}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#518E45] text-white text-sm font-semibold hover:bg-[#518E45]/85 transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-4 h-4" />
                <span>เปิดคู่มือเตรียมตัว</span>
              </button>

              <button
                type="button"
                onClick={onOpenFeesPage}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#20372F]/90 text-[#F9F6EB] border border-[#F1CA30]/55 text-sm font-semibold hover:bg-[#F1CA30] hover:text-[#20372F] transition-colors whitespace-nowrap"
              >
                <Receipt className="w-4 h-4" />
                <span>อัตราค่าบริการเข้าอุทยานฯ</span>
              </button>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#F9F6EB]/85">
              <span>{openHoursText}</span>
              {closureSummary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F1CA30]">
                    ปิดฟื้นฟูประจำปี: เดือน{closureSummary}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{PARK_OFFICIAL_INFO.locationTh}</span>
              <span aria-hidden="true">·</span>
              <a
                href={PARK_OFFICIAL_INFO.referenceSiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#F1CA30] hover:underline"
              >
                <span>เว็บไซต์อ้างอิงเดิม</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Right: Park Metrics Glass Panels */}
          <div className="lg:col-span-5 grid grid-cols-1 gap-4">
            <div className="rounded-xl bg-[#20372F]/90 border border-[#518E45]/50 p-6 flex items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[#F9F6EB]/85">
                  พื้นที่รับผิดชอบทั้งหมด
                </span>
                <span className="font-display text-3xl sm:text-4xl font-bold text-[#F1CA30] tabular-nums">
                  {PARK_OFFICIAL_INFO.areaSqKm}
                </span>
              </div>
              <Mountain className="w-10 h-10 text-[#F9F6EB]/85 shrink-0" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-xl bg-[#20372F]/90 border border-[#518E45]/50 p-5 flex flex-col gap-1">
                <span className="text-xs text-[#F9F6EB]/85">
                  เส้นทางเดินป่า (จองคิว)
                </span>
                <span className="font-display text-2xl font-bold text-white tabular-nums">
                  {bookableTrailsList.length > 0
                    ? `${bookableTrailsList.length} เส้นทาง`
                    : '2 เส้นทาง'}
                </span>
                <span className="text-xs text-[#F1CA30] truncate">
                  {bookableTrailsList.length > 0
                    ? bookableTrailsList
                        .map((t) =>
                          t.name
                            .replace('เส้นทางเดินป่า', '')
                            .replace('เส้นทางศึกษาธรรมชาติ', '')
                            .trim()
                        )
                        .slice(0, 2)
                        .join(' · ')
                    : 'น้ำตกม่านฟ้า · ดอยต๊อด'}
                </span>
              </div>

              <div className="rounded-xl bg-[#20372F]/90 border border-[#518E45]/50 p-5 flex flex-col gap-1">
                <span className="text-xs text-[#F9F6EB]/85">
                  เส้นทางธรณีฯ (ไม่ต้องจอง)
                </span>
                <span className="font-display text-2xl font-bold text-white tabular-nums">
                  {walkInTrailsList.length > 0
                    ? `${walkInTrailsList.length} เส้นทาง`
                    : '2 เส้นทาง'}
                </span>
                <span className="text-xs text-[#F1CA30] truncate">
                  {walkInTrailsList.length > 0
                    ? walkInTrailsList
                        .map((t) =>
                          t.name
                            .replace('เส้นทางศึกษาธรรมชาติ', '')
                            .replace('เส้นทางเดินป่า', '')
                            .trim()
                        )
                        .slice(0, 2)
                        .join(' · ')
                    : 'ผาช่อ · กิ่วเสือเต้น'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 3-Tab Classroom Guide (Preparation / First Aid / Survival) */}
      <section
        id="classroom"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
      >
        <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 lg:p-10 space-y-8 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#518E45]/25 pb-5">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#518E45]">
                คู่มือห้องเรียนธรรมชาติ
              </p>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#20372F]">
                การเตรียมตัว ปฐมพยาบาล และดำรงชีพในป่า
              </h2>
            </div>
            <p className="text-sm text-[#20372F]/85 max-w-lg">
              ความรู้พื้นฐานสำหรับนักเดินป่าทุกคนก่อนเข้าสู่เส้นทางน้ำตกม่านฟ้าและดอยต๊อด
              เพื่อให้การเดินทางปลอดภัยและไม่ทิ้งร่องรอยไว้ในผืนป่า
            </p>
          </div>

          {/* Category Tabs & Carousel Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="หมวดคู่มือห้องเรียน"
              className="inline-flex flex-wrap gap-1 p-1.5 rounded-full bg-white border border-[#518E45]/30 self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={guideTab === 'prep'}
                onClick={() => handleSelectCategoryTab('prep')}
                className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-full text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  guideTab === 'prep'
                    ? 'bg-[#20372F] text-[#F1CA30]'
                    : 'text-[#20372F] hover:text-[#518E45]'
                }`}
              >
                <Backpack className="w-4 h-4 shrink-0" />
                <span>การเตรียมตัวและอุปกรณ์</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={guideTab === 'firstaid'}
                onClick={() => handleSelectCategoryTab('firstaid')}
                className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-full text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  guideTab === 'firstaid'
                    ? 'bg-[#20372F] text-[#F1CA30]'
                    : 'text-[#20372F] hover:text-[#518E45]'
                }`}
              >
                <HeartPulse className="w-4 h-4 shrink-0" />
                <span>การปฐมพยาบาลเบื้องต้น</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={guideTab === 'survival'}
                onClick={() => handleSelectCategoryTab('survival')}
                className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-full text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  guideTab === 'survival'
                    ? 'bg-[#20372F] text-[#F1CA30]'
                    : 'text-[#20372F] hover:text-[#518E45]'
                }`}
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span>การดำรงชีพในป่า</span>
              </button>
            </div>

            {carouselItems.length > 0 && (
              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <span className="font-mono text-xs font-semibold text-[#20372F]/80 tabular-nums px-2">
                  {String(activeSlideIdx + 1).padStart(2, '0')} /{' '}
                  {String(carouselItems.length).padStart(2, '0')}
                </span>

                <button
                  type="button"
                  onClick={() => setIsAutoPlayPaused((prev) => !prev)}
                  aria-label={
                    isAutoPlayPaused
                      ? 'เล่นสไลด์อัตโนมัติ'
                      : 'หยุดเลื่อนสไลด์ชั่วคราว'
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white border border-[#518E45]/35 text-xs font-semibold text-[#20372F] hover:border-[#20372F] transition-colors whitespace-nowrap shrink-0"
                >
                  {isAutoPlayPaused ? (
                    <>
                      <Play className="w-3.5 h-3.5 text-[#518E45]" />
                      <span>เล่นต่อ</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5 text-[#518E45]" />
                      <span>พักสไลด์</span>
                    </>
                  )}
                </button>

                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollToSlide(activeSlideIdx - 1)}
                    aria-label="เลื่อนดูหัวข้อก่อนหน้า"
                    className="w-9 h-9 rounded-full bg-white border border-[#518E45]/35 text-[#20372F] hover:bg-[#20372F] hover:text-[#F1CA30] hover:border-[#20372F] transition-colors inline-flex items-center justify-center shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSlide(activeSlideIdx + 1)}
                    aria-label="เลื่อนดูหัวข้อถัดไป"
                    className="w-9 h-9 rounded-full bg-white border border-[#518E45]/35 text-[#20372F] hover:bg-[#20372F] hover:text-[#F1CA30] hover:border-[#20372F] transition-colors inline-flex items-center justify-center shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Interactive 3-Category Carousel */}
          <div
            role="region"
            aria-roledescription="carousel"
            aria-label="สไลด์หัวข้อคู่มือห้องเรียนธรรมชาติ"
            onMouseEnter={() => setIsUserInteracting(true)}
            onMouseLeave={() => setIsUserInteracting(false)}
            onFocus={() => setIsUserInteracting(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsUserInteracting(false);
              }
            }}
            className="space-y-4"
          >
            {carouselItems.length === 0 ? (
              <div className="rounded-xl bg-white p-8 border border-[#518E45]/30 text-center text-sm text-[#20372F]/70">
                ยังไม่มีหัวข้อคู่มือห้องเรียนธรรมชาติในขณะนี้
              </div>
            ) : (
              <>
                <div
                  ref={trackRef}
                  onScroll={handleTrackScroll}
                  className="relative flex gap-5 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  {carouselItems.map((item, idx) => {
                    const isActive = idx === activeSlideIdx;
                    return (
                      <article
                        key={item.id}
                        ref={(el) => {
                          cardRefs.current[idx] = el;
                        }}
                        onClick={() => scrollToSlide(idx)}
                        className={`shrink-0 snap-start w-[86%] sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.834rem)] rounded-xl bg-white p-5 sm:p-6 border flex flex-col gap-3.5 cursor-pointer transition-all ${
                          isActive
                            ? 'border-[#20372F] shadow-md ring-1 ring-[#20372F]/15'
                            : 'border-[#518E45]/30 hover:border-[#518E45]'
                        }`}
                      >
                        {item.imageUrl && (
                          <div className="w-full h-36 sm:h-40 rounded-lg overflow-hidden border border-[#518E45]/25 bg-[#F9F6EB] shrink-0">
                            <SafeImage
                              src={item.imageUrl}
                              alt={item.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}

                        <div className="space-y-1.5 flex-1">
                          <p className="text-xs font-semibold text-[#518E45] flex items-center gap-1.5">
                            <span>{item.catLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {String(idx + 1).padStart(2, '0')}/
                              {String(carouselItems.length).padStart(2, '0')}
                            </span>
                          </p>
                          <h3 className="font-display font-semibold text-lg text-[#20372F]">
                            {item.title}
                          </h3>
                          <p className="text-sm text-[#20372F]/85 leading-relaxed whitespace-pre-line">
                            {item.detail}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div
                  className="flex flex-wrap items-center justify-center gap-1.5 pt-1"
                  aria-label="ตัวบ่งชี้ตำแหน่งสไลด์"
                >
                  {carouselItems.map((item, idx) => {
                    const isActive = idx === activeSlideIdx;
                    return (
                      <button
                        key={`dot-${item.id}`}
                        type="button"
                        onClick={() => scrollToSlide(idx)}
                        aria-label={`ไปยังหัวข้อที่ ${idx + 1}: ${item.title}`}
                        aria-current={isActive ? 'true' : undefined}
                        className={`h-2 rounded-full transition-all ${
                          isActive
                            ? 'w-7 bg-[#20372F]'
                            : 'w-2 bg-[#518E45]/35 hover:bg-[#518E45]/70'
                        }`}
                      />
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Companion Strip: Pre-hike Checklist + Emergency Contact */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch pt-2">
            <aside className="lg:col-span-7 rounded-xl bg-[#20372F] text-[#F9F6EB] p-6 sm:p-7 flex flex-col justify-between gap-5 shadow-md border border-[#518E45]/45">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display font-bold text-xl text-[#F1CA30]">
                    เช็กลิสต์ก่อนออกเดิน
                  </h3>
                  <CheckCircle2 className="w-6 h-6 text-[#F1CA30] shrink-0" />
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 text-sm text-[#F9F6EB]">
                  {checklistItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2 flex-1 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-[#F1CA30] shrink-0 mt-0.5" />
                        <span>
                          {item.title}
                          {item.detail ? ` — ${item.detail}` : ''}
                        </span>
                      </div>
                      {item.imageUrl && (
                        <div className="w-10 h-10 rounded-md overflow-hidden border border-[#F1CA30]/50 bg-[#162721] shrink-0">
                          <SafeImage
                            src={item.imageUrl}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={onStartBooking}
                className="w-full sm:w-auto sm:self-start inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#F1CA30] text-[#20372F] text-sm font-semibold hover:bg-[#F9F6EB] transition-colors whitespace-nowrap"
              >
                <span>พร้อมแล้ว จองเส้นทางเลย</span>
              </button>
            </aside>

            <aside className="lg:col-span-5 rounded-xl bg-[#20372F] text-[#F9F6EB] p-6 sm:p-7 space-y-4 shadow-md border border-[#518E45]/45 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display font-bold text-xl text-[#F1CA30]">
                    ติดต่อฉุกเฉินอุทยานฯ
                  </h3>
                  <Phone className="w-5 h-5 text-[#F1CA30] shrink-0" />
                </div>
                <p className="text-sm text-[#F9F6EB]/90">
                  หากเกิดอุบัติเหตุหรือพบสัตว์ป่าในระยะใกล้ โปรดติดต่อเจ้าหน้าที่ทันที
                </p>
              </div>
              <div className="space-y-3">
                <div className="rounded-lg bg-[#162721] border border-[#518E45]/40 p-4 space-y-1">
                  <span className="text-xs text-[#F1CA30]">
                    ศูนย์บริการอุทยานแห่งชาติแม่วาง
                  </span>
                  <p className="font-mono text-2xl font-bold text-white tabular-nums">
                    {PARK_OFFICIAL_INFO.phone}
                  </p>
                </div>
                <div className="rounded-lg bg-[#162721] border border-[#518E45]/40 p-4 space-y-1">
                  <span className="text-xs text-[#F1CA30]">
                    สายด่วนกรมอุทยานฯ (24 ชม.)
                  </span>
                  <p className="font-mono text-2xl font-bold text-[#F9F6EB] tabular-nums">
                    {PARK_OFFICIAL_INFO.hotline}
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* Ecology Encyclopedia + Dedicated Classroom Callout */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 lg:p-10 space-y-6 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#518E45]/25 pb-4">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-[#518E45]">
                สารานุกรมสิ่งมีชีวิตประจำถิ่นป่าแม่วาง
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#20372F]">
                จุดเรียนรู้เด่นในห้องเรียนป่า
              </h2>
            </div>
            <span className="text-xs font-mono text-[#518E45] font-semibold tabular-nums">
              {entries.length} รายการ
            </span>
          </div>

          {activeEcology && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 rounded-xl bg-[#20372F] text-[#F9F6EB] overflow-hidden shadow-md border border-[#518E45]/45 flex flex-col">
                <div className="h-60 sm:h-64 overflow-hidden bg-[#162721]">
                  <SafeImage
                    src={activeEcology.imageUrl || PARK_OFFICIAL_INFO.craftImage}
                    alt={activeEcology.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 space-y-3 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display font-semibold text-xl text-[#F1CA30]">
                      {activeEcology.name}
                    </h3>
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#518E45] text-white shrink-0">
                      {activeEcology.role}
                    </span>
                  </div>
                  <p className="text-sm text-[#F9F6EB]/90 leading-relaxed">
                    {activeEcology.description}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-6 flex flex-col justify-between gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {entries.map((eco) => {
                    const isPicked = eco.id === activeEcology.id;
                    return (
                      <button
                        key={eco.id}
                        type="button"
                        onClick={() => setSelectedEcologyId(eco.id)}
                        className={`text-left p-3 rounded-xl border transition-colors flex items-center gap-3 ${
                          isPicked
                            ? 'bg-[#20372F] border-[#20372F] text-white shadow-sm'
                            : 'bg-white border-[#518E45]/30 text-[#20372F] hover:border-[#518E45]'
                        }`}
                      >
                        <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-[#162721] border border-[#518E45]/40">
                          <SafeImage
                            src={eco.imageUrl || PARK_OFFICIAL_INFO.craftImage}
                            alt={eco.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <p
                            className={`text-sm font-semibold truncate ${
                              isPicked ? 'text-[#F1CA30]' : 'text-[#20372F]'
                            }`}
                          >
                            {eco.name}
                          </p>
                          <p
                            className={`text-xs truncate ${
                              isPicked ? 'text-[#F9F6EB]/80' : 'text-[#518E45]'
                            }`}
                          >
                            {eco.role}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Dedicated Full-Page Learning & Certificate Callout */}
                <div className="rounded-xl bg-[#20372F] text-[#F9F6EB] p-5 sm:p-6 border border-[#518E45]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-[#F1CA30]">
                      บทเรียนจากเจ้าหน้าที่ห้องเรียนรู้ ({modules.length} บทเรียน)
                    </span>
                    <h3 className="font-display text-lg font-bold text-white">
                      ฐานความรู้ “ฅนเดินป่า” &amp; รับเกียรติบัตร
                    </h3>
                    <p className="text-xs text-[#F9F6EB]/85 leading-relaxed">
                      เข้าศึกษาบทเรียนแบบเต็มหน้าทีละบท พร้อมแบบทดสอบและดาวน์โหลดใบ Certificate ประจำตัวนักเดินป่า
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenClassroomPage}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#F1CA30] text-[#20372F] text-xs font-bold hover:bg-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Award className="w-4 h-4" />
                    <span>เข้าหน้าบทเรียน &amp; รับ Certificate</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Gallery Archive */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 space-y-6 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#518E45]/25 pb-4">
            <div>
              <p className="text-xs font-semibold text-[#518E45]">
                คลังภาพธรรมชาติและกิจกรรมห้องเรียนรู้
              </p>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#20372F] mt-1">
                บันทึกภาพจากผืนป่าแม่วาง
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-white rounded-lg border border-[#518E45]/30">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGalleryCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    galleryCategory === cat
                      ? 'bg-[#20372F] text-[#F1CA30]'
                      : 'text-[#20372F] hover:text-[#518E45]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredGallery.map((item, idx) => (
              <figure
                key={item.id}
                className="bg-white border border-[#518E45]/30 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[#F9F6EB] overflow-hidden">
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="p-5 space-y-1.5 flex-1">
                  <div className="flex items-center gap-2 text-xs text-[#518E45] font-medium">
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      ภาพที่ {String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <h3 className="font-display font-semibold text-base text-[#20372F]">
                    {item.title}
                  </h3>
                  {item.caption && (
                    <p className="text-xs text-[#20372F]/80 leading-relaxed">
                      {item.caption}
                    </p>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
