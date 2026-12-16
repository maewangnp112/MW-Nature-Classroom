import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Footprints,
  HeartPulse,
  Phone,
} from 'lucide-react';
import {
  DEFAULT_FIRST_AID_BAG_CONFIG,
  DEFAULT_FIRST_AID_EQUIPMENT,
  DEFAULT_FIRST_AID_TOPICS,
  PARK_OFFICIAL_INFO,
} from '../data/defaultParkData';
import type {
  FirstAidBagConfig,
  FirstAidEquipmentItem,
  FirstAidTopic,
  NatureHandbookItem,
} from '../types/park';
import { SafeImage } from './SafeImage';

interface Props {
  firstAidBag?: FirstAidBagConfig;
  firstAidEquipment?: FirstAidEquipmentItem[];
  firstAidTopics?: FirstAidTopic[];
  handbookFirstAidItems?: NatureHandbookItem[];
  onBackHome: () => void;
  onOpenClassroomPage: () => void;
  onGoToBooking: () => void;
}

interface DiagramConnectorLine {
  id: string;
  path: string;
  ax: number;
  ay: number;
  sx: number;
  sy: number;
}

export const FirstAidPage: React.FC<Props> = ({
  firstAidBag,
  firstAidEquipment,
  firstAidTopics,
  handbookFirstAidItems = [],
  onBackHome,
  onOpenClassroomPage,
  onGoToBooking,
}) => {
  const activeBagConfig = firstAidBag || DEFAULT_FIRST_AID_BAG_CONFIG;

  const activeEquipmentList = useMemo(() => {
    const list =
      firstAidEquipment !== undefined
        ? firstAidEquipment
        : DEFAULT_FIRST_AID_EQUIPMENT;
    return [...list].sort((a, b) => a.order - b.order);
  }, [firstAidEquipment]);

  const leftEquipment = useMemo(
    () => activeEquipmentList.filter((eq) => eq.placement === 'left'),
    [activeEquipmentList]
  );
  const rightEquipment = useMemo(
    () => activeEquipmentList.filter((eq) => eq.placement === 'right'),
    [activeEquipmentList]
  );
  const bottomEquipment = useMemo(
    () => activeEquipmentList.filter((eq) => eq.placement === 'bottom'),
    [activeEquipmentList]
  );

  const activeTopicsList = useMemo(() => {
    const list =
      firstAidTopics !== undefined ? firstAidTopics : DEFAULT_FIRST_AID_TOPICS;
    return [...list].sort((a, b) => a.order - b.order);
  }, [firstAidTopics]);

  const legacyFirstAidNotes = useMemo(
    () =>
      [...handbookFirstAidItems]
        .filter((item) => item.category === 'firstaid')
        .sort((a, b) => a.order - b.order),
    [handbookFirstAidItems]
  );

  const [activeEquipId, setActiveEquipId] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string>(
    activeTopicsList[0]?.id || ''
  );

  useEffect(() => {
    if (
      activeTopicsList.length > 0 &&
      !activeTopicsList.some((t) => t.id === selectedTopicId)
    ) {
      setSelectedTopicId(activeTopicsList[0].id);
    }
  }, [activeTopicsList, selectedTopicId]);

  const activeTopic =
    activeTopicsList.find((t) => t.id === selectedTopicId) ||
    activeTopicsList[0] ||
    null;

  const diagramContainerRef = useRef<HTMLDivElement | null>(null);
  const bagBoxRef = useRef<HTMLDivElement | null>(null);
  const equipCardRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [connectorLines, setConnectorLines] = useState<DiagramConnectorLine[]>([]);

  const recomputeConnectors = useCallback(() => {
    const container = diagramContainerRef.current;
    const bagBox = bagBoxRef.current;
    if (!container || !bagBox) {
      setConnectorLines([]);
      return;
    }
    const cRect = container.getBoundingClientRect();
    const bRect = bagBox.getBoundingClientRect();
    if (cRect.width === 0 || bRect.width === 0 || bRect.height === 0) {
      setConnectorLines([]);
      return;
    }

    const bagLeft = bRect.left - cRect.left;
    const bagRight = bRect.right - cRect.left;
    const bagTop = bRect.top - cRect.top;
    const bagBottom = bRect.bottom - cRect.top;

    const lines: DiagramConnectorLine[] = [];

    const pushGroup = (
      items: FirstAidEquipmentItem[],
      placement: 'left' | 'right' | 'bottom'
    ) => {
      items.forEach((item, idx) => {
        const card = equipCardRefs.current[item.id];
        if (!card) return;
        const cardRect = card.getBoundingClientRect();
        if (cardRect.width === 0 || cardRect.height === 0) return;

        const ax =
          bagLeft +
          (bRect.width * Math.min(100, Math.max(0, item.anchorX))) / 100;
        const ay =
          bagTop +
          (bRect.height * Math.min(100, Math.max(0, item.anchorY))) / 100;

        if (placement === 'left') {
          const sx = cardRect.right - cRect.left + 4;
          const sy = cardRect.top - cRect.top + cardRect.height / 2;
          const maxLane = Math.max(sx + 10, bagLeft - 8);
          const minLane = sx + 8;
          const rawLane = bagLeft - 14 - idx * 8;
          const laneX = Math.max(minLane, Math.min(maxLane, rawLane));
          const path = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${laneX.toFixed(
            1
          )} ${sy.toFixed(1)} L ${laneX.toFixed(1)} ${ay.toFixed(1)} L ${ax.toFixed(
            1
          )} ${ay.toFixed(1)}`;
          lines.push({ id: item.id, path, ax, ay, sx, sy });
        } else if (placement === 'right') {
          const sx = cardRect.left - cRect.left - 4;
          const sy = cardRect.top - cRect.top + cardRect.height / 2;
          const minLane = Math.min(sx - 10, bagRight + 8);
          const maxLane = Math.max(minLane, sx - 8);
          const rawLane = bagRight + 14 + idx * 8;
          const laneX = Math.min(maxLane, Math.max(minLane, rawLane));
          const path = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${laneX.toFixed(
            1
          )} ${sy.toFixed(1)} L ${laneX.toFixed(1)} ${ay.toFixed(1)} L ${ax.toFixed(
            1
          )} ${ay.toFixed(1)}`;
          lines.push({ id: item.id, path, ax, ay, sx, sy });
        } else {
          const sx = cardRect.left - cRect.left + cardRect.width / 2;
          const sy = cardRect.top - cRect.top - 4;
          const minLane = bagBottom + 8;
          const maxLane = Math.max(minLane, sy - 8);
          const rawLane = bagBottom + 16 + idx * 9;
          const laneY = Math.min(maxLane, Math.max(minLane, rawLane));
          const path = `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${sx.toFixed(
            1
          )} ${laneY.toFixed(1)} L ${ax.toFixed(1)} ${laneY.toFixed(
            1
          )} L ${ax.toFixed(1)} ${ay.toFixed(1)}`;
          lines.push({ id: item.id, path, ax, ay, sx, sy });
        }
      });
    };

    pushGroup(leftEquipment, 'left');
    pushGroup(rightEquipment, 'right');
    pushGroup(bottomEquipment, 'bottom');

    setConnectorLines(lines);
  }, [leftEquipment, rightEquipment, bottomEquipment]);

  useLayoutEffect(() => {
    recomputeConnectors();
    const container = diagramContainerRef.current;
    if (!container) return;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => recomputeConnectors());
      observer.observe(container);
      if (bagBoxRef.current) observer.observe(bagBoxRef.current);
    }
    window.addEventListener('resize', recomputeConnectors);
    const timer = window.setTimeout(recomputeConnectors, 120);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', recomputeConnectors);
      window.clearTimeout(timer);
    };
  }, [recomputeConnectors, activeBagConfig.bagImageUrl]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 space-y-8">
      <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 lg:p-10 space-y-8 shadow-xl">
        {/* Page Header & Quick Anchors */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-[#518E45]/25 pb-6">
          <div className="space-y-2">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#518E45] hover:text-[#20372F] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>กลับหน้าหลักห้องเรียนรู้</span>
            </button>

            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-[#20372F] text-[#F1CA30] flex items-center justify-center shrink-0 shadow-xs">
                <HeartPulse className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#518E45]">
                  คู่มือความปลอดภัยสำหรับนักเดินป่า · {PARK_OFFICIAL_INFO.parkNameTh}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#20372F]">
                  การปฐมพยาบาลเบื้องต้นสำหรับการเดินป่า
                </h1>
              </div>
            </div>
            <p className="text-sm text-[#20372F]/85 max-w-2xl leading-relaxed">
              รวบรวมความรู้เรื่องการปฐมพยาบาลทั้งหมดไว้ในหน้าเดียว แบ่งเป็น{' '}
              <strong>ส่วนที่ 1 แผนภาพอุปกรณ์จากกระเป๋ายา</strong> และ{' '}
              <strong>ส่วนที่ 2 หัวข้อและขั้นตอนการปฐมพยาบาล</strong> พร้อมหมายเลขติดต่อฉุกเฉินของอุทยานฯ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('firstaid-part-equipment')
                  ?.scrollIntoView({ behavior: 'smooth' })
              }
              className="px-4 py-2 rounded-full bg-white border border-[#518E45]/40 text-xs font-semibold text-[#20372F] hover:border-[#20372F] transition-colors whitespace-nowrap shrink-0"
            >
              ส่วนที่ 1 · อุปกรณ์กระเป๋ายา
            </button>
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('firstaid-part-steps')
                  ?.scrollIntoView({ behavior: 'smooth' })
              }
              className="px-4 py-2 rounded-full bg-white border border-[#518E45]/40 text-xs font-semibold text-[#20372F] hover:border-[#20372F] transition-colors whitespace-nowrap shrink-0"
            >
              ส่วนที่ 2 · หัวข้อและขั้นตอน
            </button>
          </div>
        </div>

        {/* PART 1: Equipment Diagram Linked from First-Aid Bag */}
        <div
          id="firstaid-part-equipment"
          className="rounded-2xl bg-white border border-[#518E45]/35 p-5 sm:p-7 lg:p-8 space-y-6 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#518E45]/20 pb-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#518E45]">
                ส่วนที่ 1 · แนะนำอุปกรณ์ปฐมพยาบาล
              </p>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#20372F]">
                {activeBagConfig.title}
              </h2>
            </div>
            {activeBagConfig.subtitle && (
              <p className="text-xs text-[#20372F]/80 max-w-md">
                {activeBagConfig.subtitle}
              </p>
            )}
          </div>

          {activeEquipmentList.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-6">
              <div className="w-full max-w-md rounded-xl overflow-hidden border-2 border-[#20372F]/80 bg-[#162721]">
                <SafeImage
                  src={activeBagConfig.bagImageUrl}
                  alt={activeBagConfig.title}
                  className="w-full h-auto object-cover"
                />
              </div>
              <p className="text-xs text-[#20372F]/70">
                ยังไม่มีรายการอุปกรณ์ปฐมพยาบาลที่แสดงในแผนภาพ
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Connected Infographic Diagram */}
              <div
                ref={diagramContainerRef}
                className="hidden lg:grid lg:grid-cols-12 gap-x-10 gap-y-8 items-center relative py-2"
              >
                {/* SVG Dotted Elbow Connectors */}
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible"
                >
                  {connectorLines.map((line) => {
                    const isHighlighted = activeEquipId === line.id;
                    return (
                      <g key={line.id}>
                        <path
                          d={line.path}
                          fill="none"
                          stroke={isHighlighted ? '#20372F' : '#858B58'}
                          strokeWidth={isHighlighted ? 2.6 : 1.75}
                          strokeDasharray="4 4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={activeEquipId && !isHighlighted ? 0.35 : 0.9}
                        />
                        <circle
                          cx={line.sx}
                          cy={line.sy}
                          r={isHighlighted ? 4 : 3}
                          fill={isHighlighted ? '#F1CA30' : '#858B58'}
                          stroke={isHighlighted ? '#20372F' : 'none'}
                          strokeWidth={1.5}
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Left Equipment Stack */}
                <div className="lg:col-span-4 space-y-3.5 relative z-20">
                  {leftEquipment.map((eq) => {
                    const isHighlighted = activeEquipId === eq.id;
                    const globalIndex =
                      activeEquipmentList.findIndex((x) => x.id === eq.id) + 1;
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        ref={(el) => {
                          equipCardRefs.current[eq.id] = el;
                        }}
                        onMouseEnter={() => setActiveEquipId(eq.id)}
                        onMouseLeave={() => setActiveEquipId(null)}
                        onFocus={() => setActiveEquipId(eq.id)}
                        onBlur={() => setActiveEquipId(null)}
                        onClick={() =>
                          setActiveEquipId((prev) =>
                            prev === eq.id ? null : eq.id
                          )
                        }
                        className={`w-full text-left rounded-xl p-3 border flex items-center gap-3 transition-all ${
                          isHighlighted
                            ? 'bg-[#F9F6EB] border-[#20372F] shadow-md'
                            : 'bg-[#F9F6EB]/55 border-[#518E45]/25 hover:border-[#518E45]'
                        }`}
                      >
                        <div className="w-14 h-14 rounded-lg bg-white border border-[#518E45]/25 p-1 shrink-0 overflow-hidden flex items-center justify-center">
                          {eq.imageUrl ? (
                            <SafeImage
                              src={eq.imageUrl}
                              alt={eq.name}
                              onLoad={() => recomputeConnectors()}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <HeartPulse className="w-6 h-6 text-[#518E45]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-mono font-semibold text-[#518E45] tabular-nums">
                            จุดที่ {String(globalIndex).padStart(2, '0')}
                          </p>
                          <h3 className="font-display font-bold text-sm text-[#20372F] leading-snug">
                            {eq.name}
                          </h3>
                          {eq.detail && (
                            <p className="text-xs text-[#20372F]/80 leading-snug">
                              {eq.detail}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Center Bag Photo with Interactive Pins */}
                <div className="lg:col-span-4 flex flex-col items-center justify-center relative z-20">
                  <div
                    ref={bagBoxRef}
                    className="relative w-full rounded-xl overflow-hidden border-[3px] border-[#20372F] bg-[#162721] shadow-lg"
                  >
                    <img
                      src={activeBagConfig.bagImageUrl}
                      alt={activeBagConfig.title}
                      onLoad={() => recomputeConnectors()}
                      className="w-full h-auto block select-none"
                    />
                    {activeEquipmentList.map((eq, idx) => {
                      const isHighlighted = activeEquipId === eq.id;
                      return (
                        <button
                          key={`pin-${eq.id}`}
                          type="button"
                          title={eq.name}
                          aria-label={`${idx + 1}. ${eq.name}`}
                          style={{
                            left: `${eq.anchorX}%`,
                            top: `${eq.anchorY}%`,
                          }}
                          onMouseEnter={() => setActiveEquipId(eq.id)}
                          onMouseLeave={() => setActiveEquipId(null)}
                          onClick={() =>
                            setActiveEquipId((prev) =>
                              prev === eq.id ? null : eq.id
                            )
                          }
                          className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-[11px] font-mono font-bold tabular-nums flex items-center justify-center transition-transform shadow-md ${
                            isHighlighted
                              ? 'bg-[#F1CA30] text-[#20372F] scale-125 ring-4 ring-[#F1CA30]/50 z-30'
                              : 'bg-white/95 text-[#20372F] border border-[#20372F] hover:bg-[#F1CA30] z-20'
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#20372F]/70 mt-2.5 text-center">
                    ชี้หรือคลิกหมายเลขบนกระเป๋ายาเพื่อเน้นดูอุปกรณ์
                  </p>
                </div>

                {/* Right Equipment Stack */}
                <div className="lg:col-span-4 space-y-3.5 relative z-20">
                  {rightEquipment.map((eq) => {
                    const isHighlighted = activeEquipId === eq.id;
                    const globalIndex =
                      activeEquipmentList.findIndex((x) => x.id === eq.id) + 1;
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        ref={(el) => {
                          equipCardRefs.current[eq.id] = el;
                        }}
                        onMouseEnter={() => setActiveEquipId(eq.id)}
                        onMouseLeave={() => setActiveEquipId(null)}
                        onFocus={() => setActiveEquipId(eq.id)}
                        onBlur={() => setActiveEquipId(null)}
                        onClick={() =>
                          setActiveEquipId((prev) =>
                            prev === eq.id ? null : eq.id
                          )
                        }
                        className={`w-full text-left rounded-xl p-3 border flex items-center gap-3 transition-all ${
                          isHighlighted
                            ? 'bg-[#F9F6EB] border-[#20372F] shadow-md'
                            : 'bg-[#F9F6EB]/55 border-[#518E45]/25 hover:border-[#518E45]'
                        }`}
                      >
                        <div className="w-14 h-14 rounded-lg bg-white border border-[#518E45]/25 p-1 shrink-0 overflow-hidden flex items-center justify-center">
                          {eq.imageUrl ? (
                            <SafeImage
                              src={eq.imageUrl}
                              alt={eq.name}
                              onLoad={() => recomputeConnectors()}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <HeartPulse className="w-6 h-6 text-[#518E45]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-mono font-semibold text-[#518E45] tabular-nums">
                            จุดที่ {String(globalIndex).padStart(2, '0')}
                          </p>
                          <h3 className="font-display font-bold text-sm text-[#20372F] leading-snug">
                            {eq.name}
                          </h3>
                          {eq.detail && (
                            <p className="text-xs text-[#20372F]/80 leading-snug">
                              {eq.detail}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Bottom Equipment Row */}
                {bottomEquipment.length > 0 && (
                  <div className="lg:col-span-12 pt-5 flex flex-wrap justify-center gap-4 relative z-20">
                    {bottomEquipment.map((eq) => {
                      const isHighlighted = activeEquipId === eq.id;
                      const globalIndex =
                        activeEquipmentList.findIndex((x) => x.id === eq.id) +
                        1;
                      return (
                        <button
                          key={eq.id}
                          type="button"
                          ref={(el) => {
                            equipCardRefs.current[eq.id] = el;
                          }}
                          onMouseEnter={() => setActiveEquipId(eq.id)}
                          onMouseLeave={() => setActiveEquipId(null)}
                          onFocus={() => setActiveEquipId(eq.id)}
                          onBlur={() => setActiveEquipId(null)}
                          onClick={() =>
                            setActiveEquipId((prev) =>
                              prev === eq.id ? null : eq.id
                            )
                          }
                          className={`w-[270px] text-left rounded-xl p-3 border flex items-center gap-3 transition-all ${
                            isHighlighted
                              ? 'bg-[#F9F6EB] border-[#20372F] shadow-md'
                              : 'bg-[#F9F6EB]/55 border-[#518E45]/25 hover:border-[#518E45]'
                          }`}
                        >
                          <div className="w-14 h-14 rounded-lg bg-white border border-[#518E45]/25 p-1 shrink-0 overflow-hidden flex items-center justify-center">
                            {eq.imageUrl ? (
                              <SafeImage
                                src={eq.imageUrl}
                                alt={eq.name}
                                onLoad={() => recomputeConnectors()}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <HeartPulse className="w-6 h-6 text-[#518E45]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="text-xs font-mono font-semibold text-[#518E45] tabular-nums">
                              จุดที่ {String(globalIndex).padStart(2, '0')}
                            </p>
                            <h3 className="font-display font-bold text-sm text-[#20372F] leading-snug">
                              {eq.name}
                            </h3>
                            {eq.detail && (
                              <p className="text-xs text-[#20372F]/80 leading-snug">
                                {eq.detail}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Mobile & Tablet Responsive Diagram View */}
              <div className="lg:hidden space-y-5">
                <div className="relative max-w-md mx-auto rounded-xl overflow-hidden border-[3px] border-[#20372F] bg-[#162721] shadow-md">
                  <img
                    src={activeBagConfig.bagImageUrl}
                    alt={activeBagConfig.title}
                    className="w-full h-auto block select-none"
                  />
                  {activeEquipmentList.map((eq, idx) => {
                    const isHighlighted = activeEquipId === eq.id;
                    return (
                      <button
                        key={`mob-pin-${eq.id}`}
                        type="button"
                        aria-label={`${idx + 1}. ${eq.name}`}
                        style={{
                          left: `${eq.anchorX}%`,
                          top: `${eq.anchorY}%`,
                        }}
                        onClick={() =>
                          setActiveEquipId((prev) =>
                            prev === eq.id ? null : eq.id
                          )
                        }
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-[11px] font-mono font-bold tabular-nums flex items-center justify-center shadow-md ${
                          isHighlighted
                            ? 'bg-[#F1CA30] text-[#20372F] scale-125 ring-4 ring-[#F1CA30]/50 z-30'
                            : 'bg-white/95 text-[#20372F] border border-[#20372F] z-20'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeEquipmentList.map((eq, idx) => {
                    const isHighlighted = activeEquipId === eq.id;
                    return (
                      <button
                        key={`mob-card-${eq.id}`}
                        type="button"
                        onClick={() =>
                          setActiveEquipId((prev) =>
                            prev === eq.id ? null : eq.id
                          )
                        }
                        className={`w-full text-left rounded-xl p-3 border flex items-center gap-3 transition-all ${
                          isHighlighted
                            ? 'bg-[#F9F6EB] border-[#20372F] shadow-md'
                            : 'bg-[#F9F6EB]/55 border-[#518E45]/25'
                        }`}
                      >
                        <div className="w-12 h-12 rounded-lg bg-white border border-[#518E45]/25 p-1 shrink-0 overflow-hidden flex items-center justify-center">
                          {eq.imageUrl ? (
                            <SafeImage
                              src={eq.imageUrl}
                              alt={eq.name}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <HeartPulse className="w-5 h-5 text-[#518E45]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-mono font-semibold text-[#518E45] tabular-nums">
                            จุดที่ {String(idx + 1).padStart(2, '0')}
                          </p>
                          <h3 className="font-display font-bold text-sm text-[#20372F] leading-snug">
                            {eq.name}
                          </h3>
                          {eq.detail && (
                            <p className="text-xs text-[#20372F]/80 leading-snug">
                              {eq.detail}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* PART 2: First-Aid Topics & Illustrated Steps */}
        <div
          id="firstaid-part-steps"
          className="rounded-2xl bg-white border border-[#518E45]/35 p-5 sm:p-7 lg:p-8 space-y-6 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#518E45]/20 pb-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#518E45]">
                ส่วนที่ 2 · หัวข้อและขั้นตอนการปฐมพยาบาล
              </p>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#20372F]">
                วิธีรับมือและขั้นตอนปฏิบัติเมื่อเกิดเหตุระหว่างเดินป่า
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold text-[#518E45] tabular-nums">
              {activeTopicsList.length} หัวข้อ
            </span>
          </div>

          {activeTopicsList.length === 0 ? (
            <div className="rounded-xl bg-[#F9F6EB]/70 p-6 border border-[#518E45]/25 text-center text-sm text-[#20372F]/70">
              ยังไม่มีหัวข้อการปฐมพยาบาลในขณะนี้
            </div>
          ) : (
            <div className="space-y-6">
              {/* Topic Selector Tabs */}
              <div
                role="tablist"
                aria-label="เลือกหัวข้อการปฐมพยาบาล"
                className="flex flex-wrap gap-2"
              >
                {activeTopicsList.map((topic, idx) => {
                  const isPicked = activeTopic?.id === topic.id;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      role="tab"
                      aria-selected={isPicked}
                      onClick={() => setSelectedTopicId(topic.id)}
                      className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                        isPicked
                          ? 'bg-[#20372F] border-[#20372F] text-[#F1CA30] shadow-xs'
                          : 'bg-[#F9F6EB] border-[#518E45]/30 text-[#20372F] hover:border-[#20372F]'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}. {topic.title}
                    </button>
                  );
                })}
              </div>

              {/* Active Topic Header & Steps Grid */}
              {activeTopic && (
                <div className="space-y-5">
                  <div className="rounded-xl bg-[#F9F6EB] border border-[#518E45]/30 p-5 space-y-3">
                    <h3 className="font-display text-lg sm:text-xl font-bold text-[#20372F]">
                      {activeTopic.title}
                    </h3>
                    {activeTopic.summary && (
                      <p className="text-sm text-[#20372F]/90 leading-relaxed whitespace-pre-line">
                        {activeTopic.summary}
                      </p>
                    )}
                    {activeTopic.cautionNote && (
                      <div className="rounded-lg bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <p className="leading-relaxed">
                          <strong className="font-semibold">
                            ข้อควรระวังสำคัญ:{' '}
                          </strong>
                          {activeTopic.cautionNote}
                        </p>
                      </div>
                    )}
                  </div>

                  {activeTopic.steps.length === 0 ? (
                    <p className="text-xs text-[#20372F]/70 py-4 text-center">
                      ยังไม่มีขั้นตอนย่อยในหัวข้อนี้
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {[...activeTopic.steps]
                        .sort((a, b) => a.order - b.order)
                        .map((step, sIdx) => {
                          const isIconAsset =
                            step.imageUrl?.includes('/assets/firstaid/') ??
                            false;
                          return (
                            <article
                              key={`${activeTopic.id}-step-${sIdx}`}
                              className="rounded-xl bg-white border border-[#518E45]/30 overflow-hidden flex flex-col"
                            >
                              {step.imageUrl && (
                                <div
                                  className={`w-full aspect-[16/10] border-b border-[#518E45]/20 overflow-hidden shrink-0 ${
                                    isIconAsset
                                      ? 'bg-[#F9F6EB]/70 p-3 flex items-center justify-center'
                                      : 'bg-[#F9F6EB]'
                                  }`}
                                >
                                  <SafeImage
                                    src={step.imageUrl}
                                    alt={step.title}
                                    className={`w-full h-full ${
                                      isIconAsset
                                        ? 'object-contain'
                                        : 'object-cover'
                                    }`}
                                  />
                                </div>
                              )}
                              <div className="p-4 sm:p-5 space-y-1.5 flex-1">
                                <p className="font-mono text-xs font-semibold text-[#518E45] tabular-nums">
                                  ขั้นตอนที่{' '}
                                  {String(step.order || sIdx + 1).padStart(
                                    2,
                                    '0'
                                  )}
                                </p>
                                <h4 className="font-display font-bold text-base text-[#20372F] leading-snug">
                                  {step.title}
                                </h4>
                                {step.description && (
                                  <p className="text-xs sm:text-sm text-[#20372F]/85 leading-relaxed whitespace-pre-line">
                                    {step.description}
                                  </p>
                                )}
                              </div>
                            </article>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Consolidated First-Aid Quick Notes (migrated from Nature Classroom Handbook) */}
        {legacyFirstAidNotes.length > 0 && (
          <div className="rounded-2xl bg-white border border-[#518E45]/35 p-5 sm:p-7 space-y-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#518E45]/20 pb-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[#518E45]">
                  สรุปข้อควรรู้ปฐมพยาบาลเบื้องต้น
                </p>
                <h2 className="font-display text-lg font-bold text-[#20372F]">
                  แนวทางดูแลอาการเบื้องต้นที่พบบ่อยในเส้นทางศึกษาธรรมชาติ
                </h2>
              </div>
              <span className="font-mono text-xs font-semibold text-[#518E45] tabular-nums">
                {legacyFirstAidNotes.length} รายการ
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {legacyFirstAidNotes.map((item, idx) => (
                <article
                  key={item.id}
                  className="rounded-xl bg-[#F9F6EB]/70 border border-[#518E45]/25 p-4 flex flex-col gap-3"
                >
                  {item.imageUrl && (
                    <div className="w-full h-36 rounded-lg overflow-hidden border border-[#518E45]/25 bg-white shrink-0">
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="space-y-1 flex-1">
                    <p className="font-mono text-xs font-semibold text-[#518E45] tabular-nums">
                      คำแนะนำที่ {String(idx + 1).padStart(2, '0')}
                    </p>
                    <h3 className="font-display font-bold text-base text-[#20372F]">
                      {item.title}
                    </h3>
                    {item.detail && (
                      <p className="text-xs sm:text-sm text-[#20372F]/85 leading-relaxed whitespace-pre-line">
                        {item.detail}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Emergency Contact & Bottom Action Bar */}
        <div className="rounded-2xl bg-[#20372F] text-[#F9F6EB] p-6 sm:p-7 border border-[#518E45]/45 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#162721] border border-[#518E45]/40 flex items-center justify-center shrink-0">
              <Phone className="w-6 h-6 text-[#F1CA30]" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display font-bold text-lg text-[#F1CA30]">
                ติดต่อฉุกเฉินอุทยานแห่งชาติแม่วาง
              </h2>
              <p className="text-xs sm:text-sm text-[#F9F6EB]/90">
                ศูนย์บริการอุทยานฯ{' '}
                <span className="font-mono font-bold text-white tabular-nums">
                  {PARK_OFFICIAL_INFO.phone}
                </span>{' '}
                · สายด่วนกรมอุทยานฯ (24 ชม.){' '}
                <span className="font-mono font-bold text-[#F1CA30] tabular-nums">
                  {PARK_OFFICIAL_INFO.hotline}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenClassroomPage}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-white/10 border border-[#F1CA30]/50 text-[#F9F6EB] text-xs font-semibold hover:bg-[#F1CA30] hover:text-[#20372F] transition-colors whitespace-nowrap shrink-0"
            >
              <Award className="w-4 h-4" />
              <span>เข้าห้องเรียนรู้ &amp; Certificate</span>
            </button>
            <button
              type="button"
              onClick={onGoToBooking}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#F1CA30] text-[#20372F] text-xs font-bold hover:bg-white transition-colors whitespace-nowrap shrink-0"
            >
              <Footprints className="w-4 h-4" />
              <span>จองเส้นทางเดินป่า</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
