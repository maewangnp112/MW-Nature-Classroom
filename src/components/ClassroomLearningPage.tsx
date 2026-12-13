import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Footprints,
  GraduationCap,
  Image as ImageIcon,
  Lock,
  PlayCircle,
  Printer,
  Sparkles,
} from 'lucide-react';
import {
  CERTIFICATE_TOP_RIGHT_LOGOS,
  DEFAULT_ECO_QUIZ_QUESTIONS,
  PARK_OFFICIAL_INFO,
} from '../data/defaultParkData';
import {
  buildYouTubeEmbedUrl,
  extractYouTubeVideoId,
  formatLocalDateIso,
  type LearningModule,
  type QuizQuestion,
} from '../types/park';
import { generateCertificatePdfAndPng } from '../utils/bookingPdf';
import { SafeImage } from './SafeImage';

interface Props {
  modules: LearningModule[];
  quizQuestions?: QuizQuestion[];
  onBackHome: () => void;
  onGoToBooking: () => void;
}

function getThaiDateLong(): string {
  const months = [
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
  const d = new Date();
  return `${d.getDate()} ${months[d.getMonth()]} พ.ศ. ${d.getFullYear() + 543}`;
}

export const ClassroomLearningPage: React.FC<Props> = ({
  modules,
  quizQuestions,
  onBackHome,
  onGoToBooking,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [recipientName, setRecipientName] = useState('');
  const [exportingCert, setExportingCert] = useState(false);
  const [useNoCookiePlayer, setUseNoCookiePlayer] = useState(false);

  const activeQuizQuestions =
    quizQuestions && quizQuestions.length > 0
      ? quizQuestions
      : DEFAULT_ECO_QUIZ_QUESTIONS;

  const certificateId = useMemo(
    () =>
      `MW-CERT-${formatLocalDateIso().replace(/-/g, '')}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`,
    []
  );
  const issuedDateThai = useMemo(() => getThaiDateLong(), []);

  const safeSelectedIdx =
    modules.length > 0 ? Math.min(selectedIdx, modules.length - 1) : 0;
  const activeModule = modules[safeSelectedIdx];
  const activeYoutubeId = activeModule?.youtubeUrl
    ? extractYouTubeVideoId(activeModule.youtubeUrl)
    : null;
  const activeYoutubeEmbedUrl = activeModule?.youtubeUrl
    ? buildYouTubeEmbedUrl(activeModule.youtubeUrl, useNoCookiePlayer)
    : null;
  const completedCount = modules.filter((m) => completedIds.includes(m.id)).length;
  const allModulesDone = modules.length > 0 && completedCount === modules.length;

  const correctQuizCount = activeQuizQuestions.filter(
    (q) => quizAnswers[q.id] === q.correctIndex
  ).length;
  const quizPassed =
    activeQuizQuestions.length > 0 &&
    correctQuizCount === activeQuizQuestions.length;
  const isCertificateUnlocked = allModulesDone && quizPassed;

  const progressPct =
    modules.length > 0
      ? Math.round(
          ((completedCount + (quizPassed ? 1 : 0)) / (modules.length + 1)) * 100
        )
      : 0;

  const handleCompleteCurrentAndNext = () => {
    if (!activeModule) return;
    setCompletedIds((prev) =>
      prev.includes(activeModule.id) ? prev : [...prev, activeModule.id]
    );
    if (safeSelectedIdx < modules.length - 1) {
      setSelectedIdx(safeSelectedIdx + 1);
      window.scrollTo({ top: 140, behavior: 'smooth' });
    } else {
      document
        .getElementById('classroom-quiz-certificate')
        ?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleDownloadCertificate = async (format: 'pdf' | 'png') => {
    const cleanName = recipientName.trim();
    if (cleanName.length < 2) return;
    setExportingCert(true);
    try {
      const { pdfBlob, pngDataUrl, baseName } = await generateCertificatePdfAndPng({
        recipientName: cleanName,
        certificateId,
        issuedDateThai,
        modulesCount: modules.length,
      });
      const a = document.createElement('a');
      if (format === 'pdf') {
        const url = URL.createObjectURL(pdfBlob);
        a.href = url;
        a.download = `${baseName}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        a.href = pngDataUrl;
        a.download = `${baseName}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } finally {
      setExportingCert(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 space-y-8">
      <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/35 p-6 sm:p-8 lg:p-10 space-y-8 shadow-xl">
        {/* Top Bar & Progress */}
        <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-b border-[#518E45]/25 pb-6">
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
              <img
                src="/assets/maewang-school-logo-cutout.png"
                alt="ตราสัญลักษณ์โรงเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
                className="h-14 w-auto object-contain shrink-0"
              />
              <div>
                <p className="text-xs font-semibold text-[#518E45]">
                  หลักสูตรออนไลน์สำหรับนักท่องเที่ยว · {PARK_OFFICIAL_INFO.parkNameTh}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#20372F]">
                  ฐานความรู้ “ฅนเดินป่า” &amp; รับเกียรติบัตร (Certificate)
                </h1>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#518E45]/35 rounded-xl p-4 min-w-[260px] space-y-2 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-[#20372F]">
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-[#518E45]" />
                <span>ความคืบหน้าการเรียนรู้</span>
              </span>
              <span className="font-mono text-[#518E45] tabular-nums">
                {progressPct}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#F9F6EB] border border-[#518E45]/25 overflow-hidden">
              <div
                className="h-full bg-[#518E45] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-[11px] text-[#20372F]/75">
              เรียนจบแล้ว {completedCount}/{modules.length} บท · แบบทดสอบ {correctQuizCount}/{activeQuizQuestions.length} ข้อ
            </p>
          </div>
        </div>

        {/* Interactive Lesson Grid */}
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Syllabus Left Sidebar */}
          <aside className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display font-bold text-base text-[#20372F]">
                สารบัญบทเรียน ({modules.length} บท)
              </h2>
              <span className="text-[11px] text-[#518E45] font-medium">
                คลิกเพื่อเลือกเรียน
              </span>
            </div>

            <div className="space-y-2.5">
              {modules.length === 0 && (
                <div className="p-4 rounded-xl bg-white border border-dashed border-[#518E45]/35 text-xs text-[#20372F]/75 leading-relaxed">
                  ยังไม่มีบทเรียนในสารบัญขณะนี้ เจ้าหน้าที่กำลังจัดเตรียมและปรับปรุงเนื้อหาบทเรียน
                </div>
              )}
              {modules.map((mod, idx) => {
                const isActive = idx === safeSelectedIdx;
                const isDone = completedIds.includes(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className={`w-full text-left p-4 rounded-xl border-2 transition-all flex items-start gap-3 ${
                      isActive
                        ? 'bg-[#20372F] border-[#20372F] text-white shadow-md'
                        : isDone
                        ? 'bg-white border-[#518E45]/45 text-[#20372F] hover:border-[#518E45]'
                        : 'bg-white border-[#518E45]/20 text-[#20372F] hover:border-[#518E45]/60'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                        isDone
                          ? 'bg-[#518E45] text-white'
                          : isActive
                          ? 'bg-[#F1CA30] text-[#20372F]'
                          : 'bg-[#F9F6EB] text-[#518E45] border border-[#518E45]/30'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p
                        className={`text-[11px] font-semibold flex items-center gap-1.5 ${
                          isActive ? 'text-[#F1CA30]' : 'text-[#518E45]'
                        }`}
                      >
                        <span>{mod.category}</span>
                        {mod.youtubeUrl && extractYouTubeVideoId(mod.youtubeUrl) && (
                          <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                      </p>
                      <p className="font-display font-semibold text-sm leading-snug">
                        {mod.title}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Jump to Certificate Status Card */}
            <a
              href="#classroom-quiz-certificate"
              className={`block p-4 rounded-xl border transition-colors space-y-1.5 ${
                isCertificateUnlocked
                  ? 'bg-[#F1CA30]/25 border-[#F1CA30] text-[#20372F]'
                  : 'bg-[#20372F]/90 border-[#518E45]/40 text-[#F9F6EB]'
              }`}
            >
              <div className="flex items-center gap-2 font-display font-bold text-sm">
                <Award
                  className={`w-4 h-4 ${
                    isCertificateUnlocked ? 'text-[#20372F]' : 'text-[#F1CA30]'
                  }`}
                />
                <span>
                  {isCertificateUnlocked
                    ? 'ปลดล็อกใบ Certificate แล้ว!'
                    : 'เกียรติบัตร ฅนเดินป่า (Certificate)'}
                </span>
              </div>
              <p className="text-xs opacity-85 leading-relaxed">
                {isCertificateUnlocked
                  ? 'กรอกชื่อและดาวน์โหลดเกียรติบัตรของคุณได้ด้านล่าง'
                  : `ศึกษาให้ครบทุกบทเรียนและทำแบบทดสอบด้านล่างให้ถูกต้องครบ ${activeQuizQuestions.length} ข้อเพื่อรับเกียรติบัตร`}
              </p>
            </a>
          </aside>

          {/* Main Active Lesson Stage */}
          <div className="lg:col-span-8">
            {!activeModule ? (
              <div className="bg-white border border-dashed border-[#518E45]/40 rounded-2xl p-8 sm:p-12 text-center space-y-3 shadow-xs">
                <BookOpen className="w-10 h-10 text-[#518E45]/70 mx-auto" />
                <h2 className="font-display text-xl font-bold text-[#20372F]">
                  ยังไม่มีบทเรียนในขณะนี้
                </h2>
                <p className="text-sm text-[#20372F]/75 max-w-md mx-auto leading-relaxed">
                  เจ้าหน้าที่ห้องเรียนรู้กำลังจัดรูปแบบและปรับปรุงเนื้อหาบทเรียนการท่องเที่ยวเชิงนิเวศน์
                  กรุณากลับมาตรวจสอบอีกครั้งหรือสอบถามเจ้าหน้าที่อุทยานแห่งชาติแม่วาง
                </p>
              </div>
            ) : (
              <article className="bg-white border border-[#518E45]/35 rounded-2xl overflow-hidden shadow-md">
                <div className="relative h-56 sm:h-72 bg-[#20372F] overflow-hidden">
                  <SafeImage
                    src={activeModule.imageUrl || PARK_OFFICIAL_INFO.classroomImage}
                    alt={activeModule.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#20372F]/90 via-[#20372F]/30 to-transparent" />
                  <div className="absolute bottom-4 left-6 right-6 flex flex-wrap items-end justify-between gap-3">
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F1CA30] text-[#20372F] text-xs font-bold">
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>
                          บทที่ {String(safeSelectedIdx + 1).padStart(2, '0')} ·{' '}
                          {activeModule.category}
                        </span>
                      </span>
                      <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">
                        {activeModule.title}
                      </h2>
                    </div>
                  </div>
                </div>

                <div className="p-6 sm:p-8 space-y-6">
                  {activeModule.subtitle && (
                    <p className="text-base font-semibold text-[#518E45] border-l-4 border-[#F1CA30] pl-4">
                      {activeModule.subtitle}
                    </p>
                  )}

                  {activeYoutubeId && activeYoutubeEmbedUrl && (
                    <div className="rounded-xl overflow-hidden border border-[#518E45]/35 bg-[#162721] shadow-sm">
                      <div className="px-4 py-2.5 bg-[#20372F] text-[#F9F6EB] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#F1CA30]">
                          <PlayCircle className="w-4 h-4" />
                          <span>วิดีโออบรมเบื้องต้นประกอบบทเรียน</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setUseNoCookiePlayer((prev) => !prev)}
                            className="text-[11px] text-[#F9F6EB]/85 hover:text-[#F1CA30] underline"
                          >
                            {useNoCookiePlayer
                              ? 'สลับเป็นตัวเล่นมาตรฐาน (YouTube)'
                              : 'สลับเป็นโหมดไร้คุกกี้ (No-Cookie)'}
                          </button>
                          <a
                            href={`https://www.youtube.com/watch?v=${activeYoutubeId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[#F1CA30] hover:underline font-medium"
                          >
                            <span>เปิดดูบน YouTube</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                      <div className="aspect-video w-full bg-black">
                        <iframe
                          key={`${activeYoutubeId}-${useNoCookiePlayer ? 'nc' : 'std'}`}
                          src={activeYoutubeEmbedUrl}
                          title={`วิดีโออบรม: ${activeModule.title}`}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          referrerPolicy="strict-origin-when-cross-origin"
                          allowFullScreen
                          className="w-full h-full border-0"
                        />
                      </div>
                      <div className="px-4 py-2 bg-[#162721] text-[11px] text-[#F9F6EB]/80 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          สามารถกดเล่นวิดีโอในบทเรียนได้ทันทีโดยไม่ต้องลงชื่อเข้าใช้ YouTube
                        </span>
                        <a
                          href={`https://www.youtube.com/watch?v=${activeYoutubeId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#F1CA30] hover:underline"
                        >
                          หากเบราว์เซอร์บล็อกวิดีโอ คลิกเปิดดูโดยตรง →
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="text-sm sm:text-base text-[#20372F]/90 leading-relaxed whitespace-pre-line">
                    {activeModule.content}
                  </div>

                  {activeModule.keyTakeaways &&
                    activeModule.keyTakeaways.length > 0 && (
                      <div className="rounded-xl bg-[#F9F6EB] border border-[#518E45]/35 p-5 space-y-3">
                        <h3 className="font-display font-bold text-sm text-[#20372F] flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-[#518E45]" />
                          <span>ข้อปฏิบัติสำคัญประจำบทเรียนนี้</span>
                        </h3>
                        <ul className="space-y-2.5">
                          {activeModule.keyTakeaways.map((point, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2.5 text-sm text-[#20372F]"
                            >
                              <CheckCircle2 className="w-4 h-4 text-[#518E45] shrink-0 mt-0.5" />
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                  {/* Navigation & Complete Button */}
                  <div className="pt-4 border-t border-[#518E45]/25 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={safeSelectedIdx === 0}
                      onClick={() =>
                        setSelectedIdx(Math.max(0, safeSelectedIdx - 1))
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#F9F6EB] border border-[#518E45]/35 text-[#20372F] text-xs font-semibold hover:border-[#20372F] disabled:opacity-40"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>บทก่อนหน้า</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCompleteCurrentAndNext}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#20372F] text-[#F1CA30] text-sm font-bold hover:bg-[#518E45] hover:text-white transition-colors shadow-xs"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {safeSelectedIdx < modules.length - 1
                          ? 'เรียนจบบทนี้ & ไปบทถัดไป'
                          : 'เรียนจบบทสุดท้าย & ไปรับใบ Certificate'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            )}
          </div>
        </div>

        {/* Quiz + Certificate Generator Section */}
        <div
          id="classroom-quiz-certificate"
          className="pt-6 border-t border-[#518E45]/30 space-y-8"
        >
          {/* Step 2: Final Eco-Readiness Quiz */}
          <div className="no-print space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#518E45]">
                  ขั้นตอนสุดท้ายก่อนรับเกียรติบัตร
                </p>
                <h2 className="font-display text-2xl font-bold text-[#20372F]">
                  แบบทดสอบความพร้อม “ฅนเดินป่า” (ตอบให้ถูกครบทั้ง {activeQuizQuestions.length} ข้อ)
                </h2>
              </div>
              <span className="font-mono text-xs font-bold px-3 py-1.5 rounded-lg bg-white border border-[#518E45]/35 text-[#518E45] tabular-nums">
                ถูกต้อง {correctQuizCount} / {activeQuizQuestions.length} ข้อ
              </span>
            </div>

            <div
              className={`grid grid-cols-1 md:grid-cols-2 ${
                activeQuizQuestions.length >= 3 ? 'lg:grid-cols-3' : ''
              } gap-5`}
            >
              {activeQuizQuestions.map((q, qIdx) => {
                const picked = quizAnswers[q.id];
                return (
                  <div
                    key={q.id}
                    className="bg-white border border-[#518E45]/30 rounded-xl p-5 space-y-3"
                  >
                    <p className="text-xs font-mono text-[#518E45] font-semibold">
                      คำถามที่ {String(qIdx + 1).padStart(2, '0')}
                    </p>
                    <p className="text-sm font-semibold text-[#20372F] leading-relaxed">
                      {q.question}
                    </p>
                    <div className="space-y-2 pt-1">
                      {q.options.map((opt, optIdx) => {
                        const isPicked = picked === optIdx;
                        const isCorrect = optIdx === q.correctIndex;
                        let style =
                          'bg-[#F9F6EB] border-[#518E45]/35 text-[#20372F] hover:border-[#20372F]';
                        if (picked !== undefined) {
                          if (isPicked && isCorrect) {
                            style =
                              'bg-[#518E45]/15 border-[#518E45] text-[#20372F] font-semibold';
                          } else if (isPicked && !isCorrect) {
                            style = 'bg-red-100 border-red-400 text-red-900';
                          } else if (isCorrect) {
                            style =
                              'bg-[#F1CA30]/25 border-[#518E45]/60 text-[#20372F]';
                          }
                        }
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() =>
                              setQuizAnswers((prev) => ({
                                ...prev,
                                [q.id]: optIdx,
                              }))
                            }
                            className={`w-full text-left px-3 py-2.5 text-xs rounded-lg border transition-colors ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 3: E-Certificate Studio */}
          <div className="space-y-6">
            {!isCertificateUnlocked ? (
              <div className="no-print rounded-2xl bg-[#20372F] text-[#F9F6EB] p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6 border border-[#518E45]/50">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-[#F1CA30]/20 border border-[#F1CA30]/50 flex items-center justify-center shrink-0">
                    <Lock className="w-6 h-6 text-[#F1CA30]" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display font-bold text-lg text-[#F1CA30]">
                      รับเกียรติบัตร “ฅนเดินป่า อุทยานแห่งชาติแม่วาง”
                    </h3>
                    <p className="text-sm text-[#F9F6EB]/90 leading-relaxed">
                      {modules.length === 0
                        ? 'ขณะนี้ยังไม่มีบทเรียนเปิดให้ศึกษา กรุณารอเจ้าหน้าที่เพิ่มบทเรียนใหม่เพื่อปลดล็อกใบ Certificate'
                        : !allModulesDone
                        ? `กรุณากดบันทึกเรียนจบบทเรียนให้ครบทั้ง ${modules.length} บท (เหลืออีก ${
                            modules.length - completedCount
                          } บท)`
                        : `เรียนจบครบทุกบทแล้ว! กรุณาตอบแบบทดสอบด้านบนให้ถูกต้องครบ ${activeQuizQuestions.length} ข้อเพื่อปลดล็อกใบ Certificate`}
                    </p>
                  </div>
                </div>
                {modules.length > 0 && !allModulesDone && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextIncompleteIdx = modules.findIndex(
                        (m) => !completedIds.includes(m.id)
                      );
                      if (nextIncompleteIdx !== -1) {
                        setSelectedIdx(nextIncompleteIdx);
                        window.scrollTo({ top: 140, behavior: 'smooth' });
                      }
                    }}
                    className="px-5 py-2.5 rounded-full bg-[#F1CA30] text-[#20372F] text-xs font-bold hover:bg-white transition-colors whitespace-nowrap shrink-0"
                  >
                    ไปยังบทเรียนที่ยังไม่จบ
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {/* Name input & Download actions */}
                <div className="no-print bg-white border border-[#518E45]/40 rounded-2xl p-6 space-y-4 shadow-sm">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className="flex-1 space-y-1.5">
                      <label className="block text-xs font-bold text-[#20372F]">
                        ระบุชื่อ-นามสกุล ที่ต้องการแสดงบนใบเกียรติบัตร (Certificate)
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        placeholder="กรอกชื่อ-นามสกุลของคุณ เช่น นางสาวแพรวา พนาไพร"
                        className="w-full px-4 py-2.5 bg-[#F9F6EB] border border-[#518E45]/45 rounded-xl text-sm font-semibold text-[#20372F] focus:outline-none focus:border-[#20372F]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={recipientName.trim().length < 2 || exportingCert}
                        onClick={() => void handleDownloadCertificate('pdf')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#20372F] text-[#F1CA30] text-xs font-bold hover:bg-[#518E45] hover:text-white transition-colors disabled:opacity-45 whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {exportingCert ? 'กำลังสร้าง...' : 'ดาวน์โหลด Certificate (PDF)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={recipientName.trim().length < 2 || exportingCert}
                        onClick={() => void handleDownloadCertificate('png')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#518E45] text-white text-xs font-semibold hover:bg-[#20372F] transition-colors disabled:opacity-45 whitespace-nowrap"
                      >
                        <ImageIcon className="w-4 h-4" />
                        <span>บันทึกรูปภาพ (.PNG)</span>
                      </button>

                      <button
                        type="button"
                        disabled={recipientName.trim().length < 2}
                        onClick={() => {
                          const styleEl = document.createElement('style');
                          styleEl.textContent =
                            '@media print { @page { size: A4 landscape; margin: 8mm; } }';
                          document.head.appendChild(styleEl);
                          const cleanup = () => {
                            styleEl.remove();
                            window.removeEventListener('afterprint', cleanup);
                          };
                          window.addEventListener('afterprint', cleanup);
                          window.print();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#F9F6EB] border border-[#518E45]/45 text-[#20372F] text-xs font-semibold hover:bg-[#F1CA30]/30 transition-colors disabled:opacity-45 whitespace-nowrap"
                      >
                        <Printer className="w-4 h-4" />
                        <span>พิมพ์</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Official Certificate Preview */}
                <div className="print-landscape-sheet print-container bg-[#F9F6EB] border-8 border-[#20372F] rounded-xl p-3 sm:p-4 shadow-xl">
                  <div className="relative border-2 border-[#F1CA30] rounded-lg p-6 sm:p-10 text-center space-y-5 bg-[#F9F6EB]">
                    {/* Top-Right Official Logos Strip (DNP -> Brown Shield -> Mae Wang NP Logo) */}
                    <div className="flex items-center justify-center sm:justify-end sm:absolute sm:top-4 sm:right-5 gap-2.5 pb-1 sm:pb-0">
                      {CERTIFICATE_TOP_RIGHT_LOGOS.map((logo) => (
                        <img
                          key={logo.src}
                          src={logo.src}
                          alt={logo.alt}
                          referrerPolicy="no-referrer"
                          className="h-9 sm:h-11 w-auto object-contain shrink-0"
                        />
                      ))}
                    </div>

                    <img
                      src="/assets/maewang-school-logo-cutout.png"
                      alt="ตราสัญลักษณ์โรงเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
                      className="h-20 sm:h-24 w-auto object-contain mx-auto"
                    />

                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#518E45]">
                        {PARK_OFFICIAL_INFO.parkNameTh} · {PARK_OFFICIAL_INFO.departmentTh}
                      </p>
                      <h3 className="font-display text-2xl sm:text-4xl font-bold text-[#20372F]">
                        เกียรติบัตร “ฅนเดินป่า”
                      </h3>
                      <p className="font-mono text-[11px] tracking-wider text-[#518E45] font-semibold">
                        MAE WANG NATIONAL PARK NATURE SCHOOL CERTIFICATE
                      </p>
                    </div>

                    <p className="text-sm text-[#20372F]/85">
                      ขอมอบเกียรติบัตรฉบับนี้ให้ไว้เพื่อแสดงว่า
                    </p>

                    <div className="max-w-lg mx-auto border-b-2 border-[#F1CA30] pb-2">
                      <p className="font-display text-2xl sm:text-3xl font-bold text-[#20372F] min-h-[2.25rem]">
                        {recipientName.trim() || '(กรุณาระบุชื่อ-นามสกุลด้านบน)'}
                      </p>
                    </div>

                    <p className="text-sm text-[#20372F]/90 max-w-2xl mx-auto leading-relaxed">
                      ได้ผ่านการเรียนรู้หลักสูตร <strong>“ฐานความรู้ ฅนเดินป่า”</strong>{' '}
                      ครบทั้ง {modules.length} บทเรียน ได้แก่ การเตรียมตัวเดินป่า การปฐมพยาบาลเบื้องต้น
                      การดำรงชีพในป่า และหลักการอนุรักษ์ระบบนิเวศ Leave No Trace
                    </p>

                    <p className="text-sm font-semibold text-[#518E45]">
                      ให้ไว้ ณ วันที่ {issuedDateThai}
                    </p>

                    <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#20372F]/80 border-t border-[#518E45]/25">
                      <div className="text-center sm:text-left font-mono">
                        รหัสเกียรติบัตร: {certificateId}
                      </div>
                      <div className="text-center sm:text-right">
                        <p className="font-semibold text-[#20372F]">
                          {PARK_OFFICIAL_INFO.nameTh}
                        </p>
                        <p className="text-[11px] text-[#518E45]">
                          {PARK_OFFICIAL_INFO.parkNameTh} จังหวัดเชียงใหม่
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="no-print flex justify-center">
                  <button
                    type="button"
                    onClick={onGoToBooking}
                    className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#F1CA30] text-[#20372F] text-sm font-bold hover:bg-[#518E45] hover:text-white transition-colors shadow-md"
                  >
                    <Footprints className="w-4 h-4" />
                    <span>พร้อมเข้าป่าแล้ว · ไปหน้าจองเส้นทางเดินป่าเลย</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
