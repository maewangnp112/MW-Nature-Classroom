import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderUp,
  ImagePlus,
  Leaf,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { PARK_OFFICIAL_INFO } from '../data/defaultParkData';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import {
  addGalleryPhotoOfficer,
  deleteEcologyEntryOfficer,
  deleteGalleryPhotoOfficer,
  deleteLearningModuleOfficer,
  deleteQuizQuestionOfficer,
  deleteTrailOfficer,
  fetchAllBookingsForOfficer,
  fetchMonthlyBookingsForOfficer,
  saveEcologyEntryOfficer,
  saveLearningModuleOfficer,
  saveQuizQuestionOfficer,
  saveTrailOfficer,
  seedDefaultParkDataOfficer,
  updateBookingStatus,
} from '../services/parkFirestore';
import {
  exportDailyRosterToSheets,
  generateCsvContent,
  syncDayScheduleToCalendar,
  uploadPhotoToDrive,
  uploadRosterReportToDrive,
} from '../services/workspaceService';
import {
  isSafeHttpUrl,
  sanitizeId,
  type Booking,
  type BookingSchedule,
  type BookingStatus,
  type EcologyEntry,
  type GalleryPhoto,
  type LearningModule,
  type QuizQuestion,
  type Trail,
  type TrailDifficulty,
} from '../types/park';
import { compressImageFileToDataUrl } from '../utils/imageUpload';
import { sendBookingPassEmailAuto } from '../utils/bookingPdf';
import { BookingCalendar } from './BookingCalendar';
import { ConfirmDialog } from './ConfirmDialog';
import { EditBookingModal } from './EditBookingModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { SafeImage } from './SafeImage';
import { ScheduleManagerPanel } from './ScheduleManagerPanel';

interface Props {
  user: User | null;
  isAdmin: boolean;
  workspaceToken: string | null;
  signingIn?: boolean;
  authError?: string | null;
  onClearAuthError?: () => void;
  trails: Trail[];
  modules: LearningModule[];
  ecologyEntries: EcologyEntry[];
  quizQuestions: QuizQuestion[];
  gallery: GalleryPhoto[];
  bookingSchedule: BookingSchedule;
  onScheduleUpdated: (nextSchedule: BookingSchedule) => void;
  onRefreshAll: () => Promise<void>;
  onSignIn: (requestConsent?: boolean) => Promise<void>;
  onSignOut?: () => Promise<void>;
  onPrintPass: (booking: Booking) => void;
  onPrintDailyRoster: (payload: {
    dateLabel: string;
    trailFilterLabel: string;
    bookings: Booking[];
  }) => void;
}

type StaffTab =
  | 'roster'
  | 'schedule'
  | 'trails'
  | 'modules'
  | 'ecology'
  | 'quiz'
  | 'gallery';

interface PendingConfirm {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  isDanger?: boolean;
  action: () => Promise<void>;
}

export const StaffPortalSection: React.FC<Props> = ({
  user,
  isAdmin,
  workspaceToken,
  signingIn = false,
  authError = null,
  onClearAuthError,
  trails,
  modules,
  ecologyEntries,
  quizQuestions,
  gallery,
  bookingSchedule,
  onScheduleUpdated,
  onRefreshAll,
  onSignIn,
  onSignOut,
  onPrintPass,
  onPrintDailyRoster,
}) => {
  const placesLib = useMapsLibrary('places');

  const [activeTab, setActiveTab] = useState<StaffTab>('roster');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  const [dateFilter, setDateFilter] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [officerMonth, setOfficerMonth] = useState<string>(
    new Date().toISOString().slice(0, 7)
  );
  const [monthlyBookings, setMonthlyBookings] = useState<Booking[]>([]);
  const [loadingMonthBookings, setLoadingMonthBookings] = useState(false);
  const [showAllDates, setShowAllDates] = useState(false);
  const [trailFilter, setTrailFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    linkUrl?: string;
    linkLabel?: string;
  } | null>(null);

  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);

  // Trail Editor State
  const [editingTrail, setEditingTrail] = useState<Trail | null>(null);
  const [trailHighlightsText, setTrailHighlightsText] = useState('');
  const [uploadingTrailCover, setUploadingTrailCover] = useState(false);
  const [trailCoverError, setTrailCoverError] = useState<string | null>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const {
    suggestions: placeSuggestions,
    resetSession: resetPlaceSession,
  } = useAutocompleteSuggestions(placeQuery);

  // Module Editor State
  const [editingModule, setEditingModule] = useState<LearningModule | null>(
    null
  );
  const [moduleTakeawaysText, setModuleTakeawaysText] = useState('');

  // Ecology Encyclopedia Editor State
  const [editingEcology, setEditingEcology] = useState<EcologyEntry | null>(
    null
  );
  const [uploadingEcologyImage, setUploadingEcologyImage] = useState(false);
  const [ecologyImageError, setEcologyImageError] = useState<string | null>(
    null
  );

  // Quiz Editor State
  const [editingQuiz, setEditingQuiz] = useState<QuizQuestion | null>(null);
  const [savingQuiz, setSavingQuiz] = useState(false);

  // Gallery Upload State
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoCategory, setPhotoCategory] = useState('เส้นทางเดินป่า');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const loadBookings = async () => {
    if (!user || !isAdmin) return;
    setLoadingBookings(true);
    try {
      const list = await fetchAllBookingsForOfficer(
        showAllDates ? undefined : dateFilter
      );
      setBookings(list);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'โหลดข้อมูลการจองไม่สำเร็จ',
      });
    } finally {
      setLoadingBookings(false);
    }
  };

  const loadMonthlyBookings = async () => {
    if (!user || !isAdmin) return;
    setLoadingMonthBookings(true);
    try {
      const list = await fetchMonthlyBookingsForOfficer(officerMonth);
      setMonthlyBookings(list);
    } catch {
      setMonthlyBookings([]);
    } finally {
      setLoadingMonthBookings(false);
    }
  };

  useEffect(() => {
    if (user && isAdmin) {
      void loadBookings();
    }
  }, [user, isAdmin, dateFilter, showAllDates]);

  useEffect(() => {
    if (user && isAdmin) {
      void loadMonthlyBookings();
    }
  }, [user, isAdmin, officerMonth]);

  const runConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ',
      });
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const filteredBookings = bookings.filter((b) => {
    if (trailFilter !== 'all' && b.trailId !== trailFilter) return false;
    if (statusFilter !== 'all' && b.status !== statusFilter) return false;
    return true;
  });

  const activeFiltered = filteredBookings.filter(
    (b) => b.status !== 'cancelled'
  );
  const totalHikersFiltered = activeFiltered.reduce(
    (sum, b) => sum + b.participantCount,
    0
  );

  // ─── Roster Actions ─────────────────────────────────────────────────────────
  const handleStatusChange = async (
    booking: Booking,
    nextStatus: BookingStatus
  ) => {
    try {
      await updateBookingStatus(booking, nextStatus);
      await Promise.all([loadBookings(), loadMonthlyBookings()]);
      setFeedback({
        type: 'success',
        text:
          nextStatus === 'approved'
            ? `อนุมัติใบจอง ${booking.bookingCode} เรียบร้อยแล้ว สามารถกดปุ่ม "ส่งอีเมล" เพื่อส่งใบจอง PDF ให้นักท่องเที่ยวได้เลย`
            : `อัปเดตสถานะใบจอง ${booking.bookingCode} เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ',
      });
    }
  };

  const handleSendOfficerEmail = async (booking: Booking) => {
    setSendingEmailId(booking.id);
    try {
      const res = await sendBookingPassEmailAuto(booking);
      setFeedback({
        type: res.ok ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setSendingEmailId(null);
    }
  };

  const handleDownloadCsv = () => {
    const csv = generateCsvContent(filteredBookings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `รายชื่อฅนเดินป่า_แม่วาง_${
      showAllDates ? 'ทั้งหมด' : dateFilter
    }.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintDailyRoster = () => {
    const trailName =
      trailFilter === 'all'
        ? 'ทุกเส้นทาง'
        : trails.find((t) => t.id === trailFilter)?.name || trailFilter;
    onPrintDailyRoster({
      dateLabel: showAllDates ? 'ทุกรายการวันที่' : dateFilter,
      trailFilterLabel: trailName,
      bookings: filteredBookings,
    });
  };

  const handleExportSheets = () => {
    const label = showAllDates ? 'ทั้งหมด' : dateFilter;
    setConfirmState({
      title: 'ส่งออกรายชื่อผู้จองไปยัง Google Sheets',
      description: `ระบบจะสร้างไฟล์สเปรดชีตใหม่ใน Google Drive ของเจ้าหน้าที่ (${user?.email}) พร้อมรายชื่อผู้เดินป่าและรายละเอียดทั้งหมด`,
      details: [
        `ช่วงข้อมูล: ${label}`,
        `จำนวนรายการจอง: ${filteredBookings.length} คณะ`,
        `จำนวนผู้เดินป่ารวม: ${totalHikersFiltered} ท่าน`,
      ],
      confirmLabel: 'สร้าง Google Sheet',
      action: async () => {
        const res = await exportDailyRosterToSheets(
          workspaceToken,
          label,
          filteredBookings
        );
        setFeedback({
          type: 'success',
          text: 'ส่งออกรายชื่อไปยัง Google Sheets สำเร็จแล้ว',
          linkUrl: res.spreadsheetUrl,
          linkLabel: 'เปิดไฟล์ Google Sheets',
        });
      },
    });
  };

  const handleSaveRosterDrive = () => {
    const label = showAllDates ? 'ทั้งหมด' : dateFilter;
    setConfirmState({
      title: 'บันทึกรายงานรายชื่อลง Google Drive',
      description: `ระบบจะอัปโหลดไฟล์ CSV รายชื่อผู้จองเดินป่าประจำวันที่ ${label} ลงใน Google Drive ของคุณ`,
      details: [
        `ชื่อไฟล์: รายชื่อฅนเดินป่า_แม่วาง_${label}.csv`,
        `จำนวนรายการ: ${filteredBookings.length} คณะ`,
      ],
      confirmLabel: 'อัปโหลดเข้า Drive',
      action: async () => {
        const res = await uploadRosterReportToDrive(
          workspaceToken,
          label,
          filteredBookings
        );
        setFeedback({
          type: 'success',
          text: 'บันทึกรายงานลง Google Drive สำเร็จแล้ว',
          linkUrl: res.webViewLink,
          linkLabel: 'เปิดไฟล์ใน Google Drive',
        });
      },
    });
  };

  const handleSyncCalendar = () => {
    const targetDate = showAllDates
      ? new Date().toISOString().slice(0, 10)
      : dateFilter;
    setConfirmState({
      title: 'บันทึกตารางเดินป่าลง Google Calendar',
      description: `ระบบจะสร้างนัดหมายบนปฏิทินหลักของเจ้าหน้าที่ (${user?.email}) สำหรับวันที่ ${targetDate}`,
      details: [
        `หัวข้อ: ฅนเดินป่า แม่วาง: ${activeFiltered.length} คณะ (${totalHikersFiltered} คน)`,
        `เวลา: 08:00 – 16:30 น. (Asia/Bangkok)`,
      ],
      confirmLabel: 'เพิ่มลง Google Calendar',
      action: async () => {
        const res = await syncDayScheduleToCalendar(
          workspaceToken,
          targetDate,
          filteredBookings
        );
        setFeedback({
          type: 'success',
          text: 'บันทึกตารางเข้า Google Calendar สำเร็จแล้ว',
          linkUrl: res.htmlLink,
          linkLabel: 'ดูกิจกรรมใน Google Calendar',
        });
      },
    });
  };

  // ─── Trail Editor Handlers ──────────────────────────────────────────────────
  const openNewTrail = () => {
    setEditingTrail({
      id: `trail-${Date.now()}`,
      name: '',
      englishName: '',
      description: '',
      distanceKm: 2.5,
      durationText: '2 – 3 ชั่วโมง',
      difficulty: 'ปานกลาง',
      trailCategory: 'เดินป่าระยะไกล',
      maxDailyQuota: 25,
      elevationM: 700,
      highlights: [],
      imageUrl: '/src/assets/images/trail_maewang_waterfall_1796963021157.jpg',
      isActive: true,
    });
    setTrailHighlightsText('');
    setPlaceQuery('');
  };

  const openEditTrail = (t: Trail) => {
    setEditingTrail({ ...t });
    setTrailHighlightsText((t.highlights || []).join('\n'));
    setPlaceQuery('');
  };

  const handlePickPlaceSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!placesLib || !suggestion.placePrediction || !editingTrail) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
      });
      if (place.location) {
        setEditingTrail({
          ...editingTrail,
          lat: place.location.lat(),
          lng: place.location.lng(),
          placeId: place.id || '',
          placeAddress: place.formattedAddress || place.displayName || '',
        });
      }
      setPlaceQuery('');
      resetPlaceSession();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: 'ไม่สามารถดึงพิกัดจาก Google Places ได้',
      });
    }
  };

  const handleSaveTrail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrail || !user) return;
    try {
      const highlights = trailHighlightsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
      await saveTrailOfficer(
        {
          ...editingTrail,
          id: sanitizeId(editingTrail.id || editingTrail.name),
          highlights,
        },
        user.uid
      );
      setEditingTrail(null);
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: 'บันทึกข้อมูลเส้นทางศึกษาธรรมชาติเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'บันทึกเส้นทางไม่สำเร็จ',
      });
    }
  };

  // ─── Module Editor Handlers ─────────────────────────────────────────────────
  const openNewModule = () => {
    setEditingModule({
      id: `mod-${Date.now()}`,
      order: modules.length + 1,
      category: 'หลักสูตรฅนเดินป่า',
      title: '',
      subtitle: '',
      content: '',
      keyTakeaways: [],
      imageUrl: '/src/assets/images/classroom_learning_hall_1796963022469.jpg',
    });
    setModuleTakeawaysText('');
  };

  const openEditModule = (m: LearningModule) => {
    setEditingModule({ ...m });
    setModuleTakeawaysText((m.keyTakeaways || []).join('\n'));
  };

  const handleSaveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingModule || !user) return;
    try {
      const takeaways = moduleTakeawaysText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
      await saveLearningModuleOfficer(
        {
          ...editingModule,
          id: sanitizeId(editingModule.id || editingModule.title),
          keyTakeaways: takeaways,
        },
        user.uid
      );
      setEditingModule(null);
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: 'บันทึกเนื้อหาห้องเรียนรู้เรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'บันทึกบทเรียนไม่สำเร็จ',
      });
    }
  };

  // ─── Ecology Encyclopedia Editor Handlers ───────────────────────────────────
  const openNewEcology = () => {
    setEditingEcology({
      id: `eco-${Date.now()}`,
      order: ecologyEntries.length + 1,
      name: '',
      role: 'สิ่งมีชีวิตประจำถิ่นป่าแม่วาง',
      description: '',
      imageUrl: PARK_OFFICIAL_INFO.craftImage,
    });
    setEcologyImageError(null);
  };

  const openEditEcology = (entry: EcologyEntry) => {
    setEditingEcology({ ...entry });
    setEcologyImageError(null);
  };

  const handleSaveEcology = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEcology || !user) return;
    try {
      await saveEcologyEntryOfficer(
        {
          ...editingEcology,
          id: sanitizeId(editingEcology.id || editingEcology.name),
        },
        user.uid
      );
      setEditingEcology(null);
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: 'บันทึกข้อมูลสารานุกรมสิ่งมีชีวิตเรียบร้อยแล้ว ข้อมูลหน้าเว็บไซต์อัปเดตทันที',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'บันทึกข้อมูลสารานุกรมสิ่งมีชีวิตไม่สำเร็จ',
      });
    }
  };

  // ─── Quiz Editor Handlers ───────────────────────────────────────────────────
  const openNewQuizQuestion = () => {
    setEditingQuiz({
      id: `q-${Date.now()}`,
      order: quizQuestions.length + 1,
      question: '',
      options: ['', '', ''],
      correctIndex: 0,
    });
  };

  const openEditQuizQuestion = (qItem: QuizQuestion) => {
    const paddedOptions =
      qItem.options && qItem.options.length >= 2
        ? [...qItem.options]
        : ['', ''];
    setEditingQuiz({
      ...qItem,
      options: paddedOptions,
      correctIndex: Math.min(
        paddedOptions.length - 1,
        Math.max(0, qItem.correctIndex || 0)
      ),
    });
  };

  const handleSaveQuizQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuiz || !user) return;
    const rawOptions = editingQuiz.options.map((o) => o.trim());
    const nonEmptyEntries = rawOptions
      .map((text, idx) => ({ text, wasCorrect: idx === editingQuiz.correctIndex }))
      .filter((item) => item.text.length > 0);
    if (nonEmptyEntries.length < 2) {
      setFeedback({
        type: 'error',
        text: 'กรุณากรอกตัวเลือกคำตอบอย่างน้อย 2 ข้อ',
      });
      return;
    }
    const nextCorrectIndex = Math.max(
      0,
      nonEmptyEntries.findIndex((item) => item.wasCorrect)
    );
    setSavingQuiz(true);
    try {
      await saveQuizQuestionOfficer(
        {
          ...editingQuiz,
          id: sanitizeId(editingQuiz.id || `q-${Date.now()}`),
          options: nonEmptyEntries.map((item) => item.text),
          correctIndex: nextCorrectIndex,
        },
        user.uid
      );
      setEditingQuiz(null);
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: 'บันทึกข้อสอบแบบทดสอบความพร้อม “ฅนเดินป่า” เรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'บันทึกข้อสอบแบบทดสอบไม่สำเร็จ',
      });
    } finally {
      setSavingQuiz(false);
    }
  };

  // ─── Gallery Upload Handlers ────────────────────────────────────────────────
  const handleAddGalleryPhoto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!photoTitle.trim()) {
      setFeedback({ type: 'error', text: 'กรุณาระบุชื่อภาพ' });
      return;
    }

    if (selectedFile) {
      setConfirmState({
        title: 'อัปโหลดรูปภาพไปยัง Google Drive และคลังภาพอุทยานฯ',
        description: `ระบบจะอัปโหลดไฟล์ "${selectedFile.name}" ไปยัง Google Drive ของเจ้าหน้าที่ แล้วเผยแพร่ในคลังภาพหน้าเว็บไซต์`,
        details: [
          `ชื่อภาพ: ${photoTitle}`,
          `หมวดหมู่: ${photoCategory}`,
          `ขนาดไฟล์: ${(selectedFile.size / 1024).toFixed(1)} KB`,
        ],
        confirmLabel: 'อัปโหลดและบันทึกภาพ',
        action: async () => {
          const uploaded = await uploadPhotoToDrive(
            workspaceToken,
            selectedFile,
            photoTitle
          );
          await addGalleryPhotoOfficer(
            {
              title: photoTitle,
              category: photoCategory,
              caption: photoCaption,
              imageUrl: uploaded.imageUrl,
              driveFileId: uploaded.fileId,
            },
            user.uid
          );
          setPhotoTitle('');
          setPhotoCaption('');
          setSelectedFile(null);
          await onRefreshAll();
          setFeedback({
            type: 'success',
            text: 'อัปโหลดรูปภาพไปยัง Google Drive และเพิ่มลงคลังภาพแล้ว',
            linkUrl: uploaded.webViewLink,
            linkLabel: 'ดูไฟล์ใน Google Drive',
          });
        },
      });
      return;
    }

    if (!isSafeHttpUrl(photoUrlInput)) {
      setFeedback({
        type: 'error',
        text: 'กรุณาเลือกไฟล์รูปภาพเพื่ออัปโหลด หรือระบุ URL รูปภาพที่ขึ้นต้นด้วย https://',
      });
      return;
    }

    void (async () => {
      try {
        await addGalleryPhotoOfficer(
          {
            title: photoTitle,
            category: photoCategory,
            caption: photoCaption,
            imageUrl: photoUrlInput,
          },
          user.uid
        );
        setPhotoTitle('');
        setPhotoCaption('');
        setPhotoUrlInput('');
        await onRefreshAll();
        setFeedback({
          type: 'success',
          text: 'เพิ่มรูปภาพเข้าสู่คลังภาพเรียบร้อยแล้ว',
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'เพิ่มรูปภาพไม่สำเร็จ',
        });
      }
    })();
  };

  const handleSeedInitialData = async () => {
    if (!user) return;
    try {
      await seedDefaultParkDataOfficer(user.uid);
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: 'บันทึกข้อมูลเริ่มต้น (เส้นทาง บทเรียน และคลังภาพ) ลงฐานข้อมูล Firestore เรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ซิงค์ข้อมูลไม่สำเร็จ',
      });
    }
  };

  // ─── Unauthorized Gate ──────────────────────────────────────────────────────
  if (!user || !isAdmin) {
    return (
      <section
        id="staff-portal"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
      >
        <div className="bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/40 rounded-2xl p-8 sm:p-12 text-center space-y-4 shadow-xl">
          <ShieldCheck className="w-10 h-10 text-[#518E45] mx-auto" />
          <p className="text-xs tracking-wide text-[#518E45] font-semibold">
            ระบบหลังบ้านสำหรับเจ้าหน้าที่อุทยานแห่งชาติแม่วาง
          </p>
          <h2 className="text-2xl font-display font-bold text-[#20372F]">
            เข้าสู่ระบบเจ้าหน้าที่ (Staff Back-Office)
          </h2>
          <p className="text-sm text-[#20372F]/80 max-w-lg mx-auto leading-relaxed">
            สำหรับเจ้าหน้าที่ที่ได้รับสิทธิ์ (เช่น{' '}
            <span className="font-mono">Maewang.np112@gmail.com</span>)
            เพื่อจัดการข้อมูลเส้นทาง บทเรียน อัปโหลดรูปภาพ
            และส่งออกหรือพิมพ์รายชื่อผู้จองเดินป่าประจำวัน
          </p>
          {user && !isAdmin && (
            <div className="max-w-lg mx-auto bg-amber-50 border border-amber-300 text-amber-950 rounded-xl px-4 py-3 text-xs space-y-2">
              <p>
                บัญชี <span className="font-mono font-semibold">{user.email}</span>{' '}
                {user.emailVerified
                  ? 'ยังไม่มีสิทธิ์เจ้าหน้าที่ในระบบ กรุณาเปลี่ยนเป็นบัญชีเจ้าหน้าที่ที่ได้รับสิทธิ์'
                  : 'ยังไม่ได้ยืนยันอีเมลสำหรับสิทธิ์เจ้าหน้าที่'}
              </p>
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-400 text-amber-900 font-semibold hover:bg-amber-100 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>ออกจากระบบเพื่อเปลี่ยนบัญชี Google</span>
                </button>
              )}
            </div>
          )}
          {authError && (
            <div
              role="alert"
              className="max-w-xl mx-auto text-left bg-red-50 border border-red-300 text-red-900 rounded-xl px-4 py-3 text-xs flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{authError}</p>
              </div>
              {onClearAuthError && (
                <button
                  type="button"
                  onClick={onClearAuthError}
                  aria-label="ปิดข้อความแจ้งเตือน"
                  className="text-red-500 hover:text-red-800 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          <div className="pt-2 flex flex-col items-center gap-2">
            <GoogleSignInButton
              onClick={() => void onSignIn(false)}
              disabled={signingIn}
              label={
                signingIn
                  ? 'กำลังเปิดหน้าต่าง Google Sign-In...'
                  : 'Sign in with Google (เจ้าหน้าที่)'
              }
            />
            <p className="text-[11px] text-[#20372F]/60">
              หากกดแล้วหน้าต่างไม่เด้งขึ้น กรุณาตรวจสอบว่าเบราว์เซอร์ไม่ได้บล็อก Pop-up
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      id="staff-portal"
      className="no-print max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8"
    >
      {/* Screen Staff Back-Office Interface */}
      <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/40 p-6 sm:p-8 lg:p-10 space-y-6 shadow-xl">
        <div className="border-b border-[#518E45]/25 pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs tracking-wide text-[#518E45] font-semibold">
              ระบบหลังบ้านเจ้าหน้าที่ · {user.email}
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#20372F]">
              ศูนย์บริหารจัดการห้องเรียนรู้และผู้จองเดินป่า
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!workspaceToken && (
              <GoogleSignInButton
                onClick={() => void onSignIn(true)}
                disabled={signingIn}
                label={
                  signingIn
                    ? 'กำลังเชื่อมต่อ Google Workspace...'
                    : 'เชื่อมต่อ Google Workspace (Drive / Sheets / Calendar)'
                }
              />
            )}
            <button
              type="button"
              onClick={handleSeedInitialData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#518E45]/40 text-xs font-medium text-[#20372F] rounded-lg hover:bg-[#F1CA30]/20 transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 text-[#518E45]" />
              <span>ซิงค์ข้อมูลเริ่มต้นลงฐานข้อมูล</span>
            </button>
          </div>
        </div>

        {authError && (
          <div
            role="alert"
            className="p-4 rounded-xl border bg-red-50 border-red-200 text-red-900 text-xs flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
            {onClearAuthError && (
              <button
                type="button"
                onClick={onClearAuthError}
                aria-label="ปิดข้อความแจ้งเตือน"
                className="text-red-500 hover:text-red-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {feedback && (
          <div
            className={`p-4 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              feedback.type === 'success'
                ? 'bg-white border-[#518E45] text-[#20372F]'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{feedback.text}</span>
            {feedback.linkUrl && (
              <a
                href={feedback.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <span>{feedback.linkLabel || 'เปิดลิงก์'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {/* Staff Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#518E45]/30 rounded-xl w-fit">
          {[
            { id: 'roster', label: 'รายชื่อผู้จอง & ส่งออก' },
            { id: 'schedule', label: 'กำหนดวัน & เวลาเดินป่า' },
            { id: 'trails', label: 'จัดการเส้นทาง & แผนที่' },
            { id: 'modules', label: 'จัดการบทเรียนห้องเรียนรู้' },
            { id: 'quiz', label: 'แบบทดสอบรับเกียรติบัตร' },
            { id: 'ecology', label: 'สารานุกรมสิ่งมีชีวิต' },
            { id: 'gallery', label: 'เพิ่มรูปภาพ & คลังภาพ' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as StaffTab)}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#20372F] text-[#F1CA30] shadow-xs'
                  : 'text-[#20372F] hover:bg-[#F9F6EB]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ─── TAB 1.5: OFFICER BOOKING SCHEDULE MANAGER ───────────────────────── */}
        {activeTab === 'schedule' && (
          <ScheduleManagerPanel
            officerUid={user.uid}
            schedule={bookingSchedule}
            onSaved={async (next) => {
              onScheduleUpdated(next);
              await onRefreshAll();
            }}
          />
        )}

        {/* ─── TAB 1: DAILY ROSTER, CALENDAR & EXPORT ────────────────────────── */}
        {activeTab === 'roster' && (
          <div className="space-y-6">
            {/* Officer Monthly Booking Management Calendar */}
            <BookingCalendar
              mode="officer"
              selectedDate={dateFilter}
              onSelectDate={(iso) => {
                setDateFilter(iso);
                setShowAllDates(false);
                const m = iso.slice(0, 7);
                if (m !== officerMonth) setOfficerMonth(m);
              }}
              activeMonth={officerMonth}
              onChangeMonth={setOfficerMonth}
              monthlyBookings={monthlyBookings}
              loading={loadingMonthBookings}
            />

            {/* Filters & Export Toolbar */}
            <div className="bg-white border border-[#518E45]/30 rounded-xl p-5 space-y-4 shadow-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-[#20372F] mb-1">
                    เลือกวันที่เดินป่า
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      disabled={showAllDates}
                      value={dateFilter}
                      onChange={(e) => {
                        setDateFilter(e.target.value);
                        const m = e.target.value.slice(0, 7);
                        if (m) setOfficerMonth(m);
                      }}
                      className="flex-1 px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs font-mono tabular-nums disabled:opacity-40 text-[#20372F]"
                    />
                    <label className="flex items-center gap-1.5 text-xs text-[#20372F]/80 whitespace-nowrap cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showAllDates}
                        onChange={(e) => setShowAllDates(e.target.checked)}
                        className="accent-[#518E45]"
                      />
                      <span>ทุกวัน</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#20372F] mb-1">
                    กรองตามเส้นทาง
                  </label>
                  <select
                    value={trailFilter}
                    onChange={(e) => setTrailFilter(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs text-[#20372F]"
                  >
                    <option value="all">ทุกเส้นทาง</option>
                    {trails.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#20372F] mb-1">
                    กรองตามสถานะ
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs text-[#20372F]"
                  >
                    <option value="all">ทุกสถานะ</option>
                    <option value="confirmed">ยืนยันการจอง</option>
                    <option value="approved">อนุมัติแล้ว</option>
                    <option value="checked_in">เช็คอินเข้าป่าแล้ว</option>
                    <option value="cancelled">ยกเลิก</option>
                  </select>
                </div>

                <div className="flex items-center justify-between bg-[#F9F6EB] px-4 py-2 rounded-lg border border-[#518E45]/30 text-xs">
                  <span className="text-[#20372F]/75">ยอดรวม</span>
                  <span className="font-mono font-semibold tabular-nums text-[#518E45]">
                    {activeFiltered.length} คณะ · {totalHikersFiltered} ท่าน
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handlePrintDailyRoster}
                  disabled={filteredBookings.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F1CA30] text-[#20372F] text-xs font-bold rounded-lg hover:bg-[#F1CA30]/90 disabled:opacity-40 whitespace-nowrap shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>พิมพ์รายชื่อนักท่องเที่ยวรายวัน</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  disabled={filteredBookings.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#20372F] text-[#F9F6EB] text-xs font-medium rounded-lg hover:bg-[#20372F]/90 disabled:opacity-40 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#F1CA30]" />
                  <span>ส่งออก CSV (Excel)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportSheets}
                  disabled={filteredBookings.length === 0 || !workspaceToken}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#518E45]/40 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F9F6EB] disabled:opacity-40 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#518E45]" />
                  <span>ส่งออก Google Sheets</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveRosterDrive}
                  disabled={filteredBookings.length === 0 || !workspaceToken}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#518E45]/40 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F9F6EB] disabled:opacity-40 whitespace-nowrap"
                >
                  <FolderUp className="w-3.5 h-3.5 text-[#518E45]" />
                  <span>บันทึกเข้า Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={handleSyncCalendar}
                  disabled={filteredBookings.length === 0 || !workspaceToken}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#518E45]/40 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F9F6EB] disabled:opacity-40 whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5 text-[#518E45]" />
                  <span>ลงตาราง Google Calendar</span>
                </button>
              </div>
            </div>

            {/* Roster Table */}
            <div className="bg-white border border-[#518E45]/30 rounded-xl overflow-hidden">
              {loadingBookings ? (
                <div className="p-10 text-center text-xs text-stone-500">
                  กำลังโหลดรายชื่อผู้จอง...
                </div>
              ) : filteredBookings.length === 0 ? (
                <div className="p-10 text-center text-xs text-stone-500">
                  ไม่พบรายการจองตามเงื่อนไขที่เลือก
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F9F6EB] text-[#20372F] border-b border-[#518E45]/25">
                      <tr>
                        <th className="py-3 px-4 font-semibold">รหัส / วันที่</th>
                        <th className="py-3 px-4 font-semibold">เส้นทาง & รอบเวลา</th>
                        <th className="py-3 px-4 font-semibold">ผู้ติดต่อหลัก (ลำดับที่ 1)</th>
                        <th className="py-3 px-4 font-semibold">ข้อมูลนักท่องเที่ยว &amp; ยานพาหนะ</th>
                        <th className="py-3 px-4 font-semibold">สถานะ</th>
                        <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {filteredBookings.map((b) => (
                        <tr key={b.id} className="align-top hover:bg-[#F9F6EB]/70">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono font-semibold text-[#518E45] tabular-nums">
                              {b.bookingCode}
                            </p>
                            <p className="font-mono text-stone-500 tabular-nums mt-0.5">
                              {b.date}
                            </p>
                          </td>
                          <td className="py-3 px-4 min-w-[180px]">
                            <p className="font-medium text-[#20372F]">
                              {b.trailName}
                            </p>
                            <p className="text-stone-500 mt-0.5">{b.timeSlot}</p>
                          </td>
                          <td className="py-3 px-4 min-w-[180px]">
                            <p className="font-medium text-[#20372F]">
                              {b.leaderName}
                            </p>
                            <p className="text-stone-600 font-mono tabular-nums">
                              {b.phone}
                            </p>
                            <p className="text-stone-500 mt-0.5">
                              ฉุกเฉิน: {b.emergencyContact}
                            </p>
                          </td>
                          <td className="py-3 px-4 min-w-[240px]">
                            <p className="font-medium text-[#20372F] mb-1 tabular-nums">
                              ทั้งหมด {b.participantCount} ท่าน
                            </p>
                            <ul className="space-y-1.5 text-stone-700">
                              {b.participants.map((p, idx) => (
                                <li key={idx} className="leading-snug">
                                  <span className="font-semibold text-[#20372F]">
                                    {idx + 1}. {p.fullName} ({p.age} ปี)
                                  </span>
                                  {p.phone ? ` · โทร ${p.phone}` : ''}
                                  {p.address ? ` · ที่อยู่ ${p.address}` : ''}
                                  {p.vehicleType
                                    ? ` · รถ: ${p.vehicleType} (${p.licensePlate || '-'})`
                                    : ''}
                                  {p.note ? ` · ${p.note}` : ''}
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap font-medium text-[#20372F]">
                            {b.status === 'approved'
                              ? 'อนุมัติแล้ว'
                              : b.status === 'checked_in'
                              ? 'เช็คอินแล้ว'
                              : b.status === 'cancelled'
                              ? 'ยกเลิก'
                              : 'รอยืนยัน/อนุมัติ'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex flex-col items-end gap-1.5">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onPrintPass(b)}
                                  className="px-2.5 py-1 bg-[#F9F6EB] border border-[#518E45]/30 hover:bg-[#F1CA30]/30 text-[#20372F] rounded text-[11px]"
                                >
                                  ดู/พิมพ์
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBooking(b)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#F1CA30] hover:bg-[#F1CA30]/85 text-[#20372F] font-semibold rounded text-[11px]"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไข</span>
                                </button>
                                {b.status === 'confirmed' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleStatusChange(b, 'approved')
                                    }
                                    className="px-2.5 py-1 bg-[#518E45] text-white rounded text-[11px]"
                                  >
                                    อนุมัติ
                                  </button>
                                )}
                                {(b.status === 'approved' ||
                                  b.status === 'checked_in') && (
                                  <button
                                    type="button"
                                    disabled={sendingEmailId === b.id}
                                    onClick={() => void handleSendOfficerEmail(b)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#518E45] hover:bg-[#518E45]/90 text-white font-semibold rounded text-[11px] disabled:opacity-50"
                                  >
                                    <Mail className="w-3 h-3" />
                                    <span>
                                      {sendingEmailId === b.id
                                        ? 'กำลังส่ง...'
                                        : 'ส่งอีเมล'}
                                    </span>
                                  </button>
                                )}
                                {(b.status === 'confirmed' ||
                                  b.status === 'approved') && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleStatusChange(b, 'checked_in')
                                    }
                                    className="px-2.5 py-1 bg-[#20372F] text-[#F1CA30] rounded text-[11px]"
                                  >
                                    เช็คอิน
                                  </button>
                                )}
                              </div>
                              {b.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleStatusChange(b, 'cancelled')
                                  }
                                  className="text-[11px] text-red-700 hover:underline"
                                >
                                  ยกเลิกรายการ
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ─── TAB 2: MANAGE TRAILS + GOOGLE PLACES ─────────────────────────── */}
        {activeTab === 'trails' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="font-serif font-semibold text-lg text-[#20372F]">
                รายการเส้นทางศึกษาธรรมชาติทั้งหมด ({trails.length})
              </h3>
              <button
                type="button"
                onClick={openNewTrail}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มเส้นทางใหม่</span>
              </button>
            </div>

            {editingTrail && (
              <form
                onSubmit={handleSaveTrail}
                className="bg-white border border-[#518E45]/40 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                  <h4 className="font-serif font-semibold text-base text-[#20372F]">
                    แก้ไข / เพิ่มข้อมูลเส้นทาง
                  </h4>
                  <button
                    type="button"
                    onClick={() => setEditingTrail(null)}
                    className="text-xs text-stone-500 hover:text-[#20372F]"
                  >
                    ปิดฟอร์ม
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ชื่อเส้นทาง (ภาษาไทย)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={180}
                      value={editingTrail.name}
                      onChange={(e) =>
                        setEditingTrail({ ...editingTrail, name: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ชื่อภาษาอังกฤษ (ถ้ามี)
                    </label>
                    <input
                      type="text"
                      maxLength={180}
                      value={editingTrail.englishName || ''}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          englishName: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ระยะทาง (กม.)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={200}
                      required
                      value={editingTrail.distanceKm}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          distanceKm: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ระยะเวลาเดินโดยประมาณ
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={editingTrail.durationText}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          durationText: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ระดับความยาก
                    </label>
                    <select
                      value={editingTrail.difficulty}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          difficulty: e.target.value as TrailDifficulty,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    >
                      <option value="ง่าย">ง่าย</option>
                      <option value="ปานกลาง">ปานกลาง</option>
                      <option value="ท้าทาย">ท้าทาย</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ประเภทเส้นทาง (พิมพ์แก้ไขเองหรือเลือกด้านล่าง)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      list="trail-category-presets"
                      value={editingTrail.trailCategory || ''}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          trailCategory: e.target.value,
                        })
                      }
                      placeholder="เช่น เดินป่าระยะไกล หรือ ศึกษาธรรมชาติระยะสั้น"
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                    <datalist id="trail-category-presets">
                      <option value="เดินป่าระยะไกล" />
                      <option value="ศึกษาธรรมชาติระยะสั้น" />
                      <option value="เส้นทางศึกษาธรณีวิทยา" />
                      <option value="เดินป่าค้างแรม" />
                    </datalist>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      {[
                        'เดินป่าระยะไกล',
                        'ศึกษาธรรมชาติระยะสั้น',
                        'เส้นทางศึกษาธรณีวิทยา',
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setEditingTrail({
                              ...editingTrail,
                              trailCategory: preset,
                            })
                          }
                          className={`px-2 py-0.5 rounded border text-[11px] transition-colors ${
                            editingTrail.trailCategory === preset
                              ? 'bg-[#20372F] border-[#20372F] text-[#F1CA30] font-semibold'
                              : 'bg-white border-[#518E45]/35 text-[#20372F] hover:bg-[#F9F6EB]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      โควตาสูงสุดต่อวัน (ท่าน)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      required
                      value={editingTrail.maxDailyQuota}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          maxDailyQuota: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      จุดเริ่มต้น (เช่น ฝายแม่ตืน)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={editingTrail.startPointLabel || ''}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          startPointLabel: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      พิกัด UTM จุดเริ่มต้น (ถ้ามี)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={editingTrail.startUtm || ''}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          startUtm: e.target.value,
                        })
                      }
                      placeholder="เช่น 47Q 467824, 2052194"
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      จุดหมาย (เช่น น้ำตกม่านฟ้า)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={editingTrail.endPointLabel || ''}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          endPointLabel: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      พิกัด UTM จุดหมาย (ถ้ามี)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={editingTrail.endUtm || ''}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          endUtm: e.target.value,
                        })
                      }
                      placeholder="เช่น 47Q 466965, 2055369"
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2 bg-[#F9F6EB] p-4 rounded-xl border border-[#518E45]/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <label className="block text-xs font-bold text-[#20372F]">
                          รูปภาพปกเส้นทาง (อัปโหลดรูปภาพจากเครื่องได้เลย)
                        </label>
                        <p className="text-[11px] text-[#20372F]/75">
                          เลือกรูปภาพจากอุปกรณ์ของคุณได้โดยตรง (ระบบจะย่อและปรับขนาดให้อัตโนมัติ ไม่ต้องแนบลิงก์)
                        </p>
                      </div>
                      {editingTrail.imageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingTrail({
                              ...editingTrail,
                              imageUrl: '',
                            })
                          }
                          className="text-[11px] text-red-700 hover:underline font-medium"
                        >
                          ลบรูปภาพปัจจุบัน
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                      <div className="w-full sm:w-44 aspect-[16/10] rounded-lg overflow-hidden border border-[#518E45]/40 bg-white shrink-0">
                        <SafeImage
                          src={editingTrail.imageUrl}
                          alt={editingTrail.name || 'ตัวอย่างรูปภาพปกเส้นทาง'}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 space-y-2 w-full">
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors cursor-pointer">
                          <ImagePlus className="w-4 h-4" />
                          <span>
                            {uploadingTrailCover
                              ? 'กำลังประมวลผลรูปภาพ...'
                              : 'อัปโหลดรูปภาพปกเส้นทาง'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingTrailCover}
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              setTrailCoverError(null);
                              setUploadingTrailCover(true);
                              try {
                                const dataUrl = await compressImageFileToDataUrl(
                                  file,
                                  1080,
                                  320000
                                );
                                setEditingTrail((prev) =>
                                  prev ? { ...prev, imageUrl: dataUrl } : prev
                                );
                              } catch (err) {
                                setTrailCoverError(
                                  err instanceof Error
                                    ? err.message
                                    : 'ไม่สามารถอัปโหลดรูปภาพได้'
                                );
                              } finally {
                                setUploadingTrailCover(false);
                              }
                            }}
                          />
                        </label>
                        <p className="text-[11px] text-[#20372F]/70">
                          รองรับไฟล์ JPG, PNG, WebP จากคอมพิวเตอร์หรือมือถือ
                        </p>
                        {trailCoverError && (
                          <p className="text-[11px] text-red-700 font-medium">
                            {trailCoverError}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Google Places Search for Trailhead Coordinates */}
                  <div className="sm:col-span-2 bg-[#F9F6EB] p-4 rounded-lg border border-[#518E45]/30 space-y-2">
                    <label className="block text-xs font-medium text-[#20372F]">
                      ค้นหาพิกัดจุดเริ่มเดิน (Trailhead) จาก Google Maps
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={placeQuery}
                        onChange={(e) => setPlaceQuery(e.target.value)}
                        placeholder="พิมพ์ชื่อสถานที่ เช่น น้ำตกแม่วาง หรือ อุทยานแห่งชาติแม่วาง..."
                        className="w-full px-3 py-2 bg-white border border-[#518E45]/40 rounded-lg text-xs"
                      />
                      {placeSuggestions.length > 0 && (
                        <ul className="mt-1 bg-white border border-[#518E45]/30 rounded-lg divide-y divide-stone-100 shadow-md max-h-48 overflow-y-auto">
                          {placeSuggestions.map((sug) => {
                            const pred = sug.placePrediction;
                            if (!pred) return null;
                            return (
                              <li key={pred.placeId || pred.text.text}>
                                <button
                                  type="button"
                                  onClick={() => void handlePickPlaceSuggestion(sug)}
                                  className="w-full text-left px-3 py-2 text-xs hover:bg-[#F9F6EB] flex items-center gap-2"
                                >
                                  <MapPin className="w-3.5 h-3.5 text-[#518E45] shrink-0" />
                                  <span>{pred.text.text}</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                    {typeof editingTrail.lat === 'number' &&
                      typeof editingTrail.lng === 'number' && (
                        <p className="text-[11px] font-mono text-[#518E45] tabular-nums">
                          พิกัดที่เลือก: {editingTrail.lat.toFixed(5)},{' '}
                          {editingTrail.lng.toFixed(5)}{' '}
                          {editingTrail.placeAddress
                            ? `(${editingTrail.placeAddress})`
                            : ''}
                        </p>
                      )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      คำอธิบายเส้นทาง
                    </label>
                    <textarea
                      rows={3}
                      required
                      maxLength={2000}
                      value={editingTrail.description}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          description: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      จุดเด่นของเส้นทาง (บรรทัดละ 1 ข้อ)
                    </label>
                    <textarea
                      rows={3}
                      value={trailHighlightsText}
                      onChange={(e) => setTrailHighlightsText(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-[#20372F] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingTrail.isActive}
                      onChange={(e) =>
                        setEditingTrail({
                          ...editingTrail,
                          isActive: e.target.checked,
                        })
                      }
                      className="accent-[#518E45]"
                    />
                    <span>เปิดให้นักท่องเที่ยวจองเส้นทางนี้</span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingTrail(null)}
                    className="px-4 py-2 bg-stone-100 text-[#20372F] text-xs font-medium rounded-lg"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg"
                  >
                    บันทึกข้อมูลเส้นทาง
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {trails.map((t) => (
                <div
                  key={t.id}
                  className="bg-white border border-[#518E45]/30 rounded-xl p-5 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-[#518E45]">
                      <span>{t.isActive ? 'เปิดให้บริการ' : 'ปิดชั่วคราว'}</span>
                      <span className="font-mono tabular-nums">
                        โควตา {t.maxDailyQuota}/วัน
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-[#518E45]">
                      ประเภท: {t.trailCategory || 'เดินป่าระยะไกล'}
                    </p>
                    <h4 className="font-serif font-semibold text-base text-[#20372F]">
                      {t.name}
                    </h4>
                    <p className="text-xs text-stone-600 line-clamp-3">
                      {t.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => openEditTrail(t)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-[#F9F6EB] border border-[#518E45]/30 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F1CA30]/25"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>แก้ไข</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'ยืนยันการลบเส้นทาง',
                          description: `ต้องการลบ "${t.name}" ออกจากระบบใช่หรือไม่?`,
                          confirmLabel: 'ลบเส้นทาง',
                          isDanger: true,
                          action: async () => {
                            await deleteTrailOfficer(t.id, user.uid);
                            await onRefreshAll();
                          },
                        })
                      }
                      className="p-1.5 text-stone-500 hover:text-red-700"
                      aria-label="ลบเส้นทาง"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ─── TAB 3: MANAGE LEARNING MODULES ───────────────────────────────── */}
        {activeTab === 'modules' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="font-serif font-semibold text-lg text-[#20372F]">
                บทเรียนห้องเรียนรู้การท่องเที่ยวเชิงนิเวศน์ ({modules.length})
              </h3>
              <button
                type="button"
                onClick={openNewModule}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มบทเรียนใหม่</span>
              </button>
            </div>

            {editingModule && (
              <form
                onSubmit={handleSaveModule}
                className="bg-white border border-[#518E45]/40 rounded-xl p-6 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ลำดับบทเรียน
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      required
                      value={editingModule.order}
                      onChange={(e) =>
                        setEditingModule({
                          ...editingModule,
                          order: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      หมวดหมู่
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={editingModule.category}
                      onChange={(e) =>
                        setEditingModule({
                          ...editingModule,
                          category: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      หัวข้อบทเรียน
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={editingModule.title}
                      onChange={(e) =>
                        setEditingModule({
                          ...editingModule,
                          title: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      คำโปรยสั้น
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={editingModule.subtitle || ''}
                      onChange={(e) =>
                        setEditingModule({
                          ...editingModule,
                          subtitle: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      เนื้อหาบทเรียน
                    </label>
                    <textarea
                      rows={4}
                      required
                      maxLength={4000}
                      value={editingModule.content}
                      onChange={(e) =>
                        setEditingModule({
                          ...editingModule,
                          content: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ข้อปฏิบัติสำคัญ (บรรทัดละ 1 ข้อ)
                    </label>
                    <textarea
                      rows={3}
                      value={moduleTakeawaysText}
                      onChange={(e) => setModuleTakeawaysText(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ลิงก์รูปภาพประกอบ
                    </label>
                    <input
                      type="text"
                      maxLength={1000}
                      value={editingModule.imageUrl || ''}
                      onChange={(e) =>
                        setEditingModule({
                          ...editingModule,
                          imageUrl: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingModule(null)}
                    className="px-4 py-2 bg-stone-100 text-[#20372F] text-xs font-medium rounded-lg"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg"
                  >
                    บันทึกบทเรียน
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {modules.map((m) => (
                <div
                  key={m.id}
                  className="bg-white border border-[#518E45]/30 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <p className="text-xs text-[#518E45]">
                      ลำดับที่ {m.order} · {m.category}
                    </p>
                    <h4 className="font-serif font-semibold text-base text-[#20372F]">
                      {m.title}
                    </h4>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModule(m)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#F9F6EB] border border-[#518E45]/30 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F1CA30]/25"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>แก้ไข</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'ยืนยันการลบบทเรียน',
                          description: `ต้องการลบบทเรียน "${m.title}" ใช่หรือไม่?`,
                          confirmLabel: 'ลบบทเรียน',
                          isDanger: true,
                          action: async () => {
                            await deleteLearningModuleOfficer(m.id);
                            await onRefreshAll();
                          },
                        })
                      }
                      className="p-1.5 text-stone-500 hover:text-red-700"
                      aria-label="ลบบทเรียน"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ─── TAB 3.5: MANAGE ECOLOGY ENCYCLOPEDIA ─────────────────────────── */}
        {activeTab === 'ecology' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif font-semibold text-lg text-[#20372F]">
                  สารานุกรมสิ่งมีชีวิตในห้องเรียนป่า ({ecologyEntries.length})
                </h3>
                <p className="text-xs text-[#20372F]/75">
                  เพิ่ม แก้ไข หรืออัปโหลดรูปภาพพืชพรรณ สัตว์ป่า และตัวชี้วัดระบบนิเวศ เพื่อแสดงในหน้าสารานุกรมสิ่งมีชีวิต
                </p>
              </div>
              <button
                type="button"
                onClick={openNewEcology}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มสิ่งมีชีวิตใหม่</span>
              </button>
            </div>

            {editingEcology && (
              <form
                onSubmit={handleSaveEcology}
                className="bg-white border border-[#518E45]/40 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                  <div className="flex items-center gap-2">
                    <Leaf className="w-4 h-4 text-[#518E45]" />
                    <h4 className="font-serif font-semibold text-base text-[#20372F]">
                      เพิ่ม / แก้ไขข้อมูลสารานุกรมสิ่งมีชีวิต
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingEcology(null)}
                    className="text-xs text-stone-500 hover:text-[#20372F]"
                  >
                    ปิดฟอร์ม
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ลำดับที่แสดง
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      required
                      value={editingEcology.order}
                      onChange={(e) =>
                        setEditingEcology({
                          ...editingEcology,
                          order: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      บทบาท / ประเภทสิ่งมีชีวิต
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={180}
                      value={editingEcology.role}
                      onChange={(e) =>
                        setEditingEcology({
                          ...editingEcology,
                          role: e.target.value,
                        })
                      }
                      placeholder="เช่น พืชเฉพาะถิ่น · ตัวชี้วัดคุณภาพน้ำ"
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ชื่อสิ่งมีชีวิต / พันธุ์ไม้ / สัตว์ป่า
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={180}
                      value={editingEcology.name}
                      onChange={(e) =>
                        setEditingEcology({
                          ...editingEcology,
                          name: e.target.value,
                        })
                      }
                      placeholder="เช่น บุกคางคก (Amorphophallus paeoniifolius)"
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      รายละเอียดและลักษณะเด่นทางระบบนิเวศ
                    </label>
                    <textarea
                      rows={3}
                      required
                      maxLength={2000}
                      value={editingEcology.description}
                      onChange={(e) =>
                        setEditingEcology({
                          ...editingEcology,
                          description: e.target.value,
                        })
                      }
                      placeholder="อธิบายจุดสังเกต ถิ่นที่อยู่อาศัย และข้อควรระวังในการอนุรักษ์..."
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>

                  {/* Direct Image Upload for Ecology Entry */}
                  <div className="sm:col-span-2 bg-[#F9F6EB] p-4 rounded-xl border border-[#518E45]/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <label className="block text-xs font-bold text-[#20372F]">
                          รูปภาพสิ่งมีชีวิต (อัปโหลดจากเครื่องได้เลย)
                        </label>
                        <p className="text-[11px] text-[#20372F]/75">
                          เลือกรูปภาพจากคอมพิวเตอร์หรือมือถือได้โดยตรง ระบบจะย่อขนาดให้อัตโนมัติ
                        </p>
                      </div>
                      {editingEcology.imageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingEcology({
                              ...editingEcology,
                              imageUrl: '',
                            })
                          }
                          className="text-[11px] text-red-700 hover:underline font-medium"
                        >
                          ลบรูปภาพปัจจุบัน
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                      <div className="w-full sm:w-44 aspect-[16/10] rounded-lg overflow-hidden border border-[#518E45]/40 bg-white shrink-0">
                        <SafeImage
                          src={editingEcology.imageUrl}
                          alt={editingEcology.name || 'ตัวอย่างรูปภาพสิ่งมีชีวิต'}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 space-y-2 w-full">
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors cursor-pointer">
                          <ImagePlus className="w-4 h-4" />
                          <span>
                            {uploadingEcologyImage
                              ? 'กำลังประมวลผลรูปภาพ...'
                              : 'อัปโหลดรูปภาพสิ่งมีชีวิต'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingEcologyImage}
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              setEcologyImageError(null);
                              setUploadingEcologyImage(true);
                              try {
                                const dataUrl = await compressImageFileToDataUrl(
                                  file,
                                  1080,
                                  320000
                                );
                                setEditingEcology((prev) =>
                                  prev ? { ...prev, imageUrl: dataUrl } : prev
                                );
                              } catch (err) {
                                setEcologyImageError(
                                  err instanceof Error
                                    ? err.message
                                    : 'ไม่สามารถอัปโหลดรูปภาพได้'
                                );
                              } finally {
                                setUploadingEcologyImage(false);
                              }
                            }}
                          />
                        </label>
                        <p className="text-[11px] text-[#20372F]/70">
                          รองรับไฟล์ JPG, PNG, WebP จากคอมพิวเตอร์หรือมือถือ
                        </p>
                        {ecologyImageError && (
                          <p className="text-[11px] text-red-700 font-medium">
                            {ecologyImageError}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingEcology(null)}
                    className="px-4 py-2 bg-stone-100 text-[#20372F] text-xs font-medium rounded-lg"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={uploadingEcologyImage}
                    className="px-5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg disabled:opacity-50"
                  >
                    บันทึกข้อมูลสารานุกรม
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {ecologyEntries.map((eco) => (
                <div
                  key={eco.id}
                  className="bg-white border border-[#518E45]/30 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[16/10] bg-[#F9F6EB] overflow-hidden border-b border-[#518E45]/20">
                      <SafeImage
                        src={eco.imageUrl || PARK_OFFICIAL_INFO.craftImage}
                        alt={eco.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 space-y-1.5">
                      <p className="text-[11px] text-[#518E45] font-medium">
                        ลำดับที่ {eco.order} · {eco.role}
                      </p>
                      <h4 className="font-serif font-semibold text-base text-[#20372F]">
                        {eco.name}
                      </h4>
                      <p className="text-xs text-stone-600 line-clamp-3 leading-relaxed">
                        {eco.description}
                      </p>
                    </div>
                  </div>
                  <div className="px-4 py-3 border-t border-stone-100 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditEcology(eco)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-[#F9F6EB] border border-[#518E45]/30 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F1CA30]/25"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>แก้ไข</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'ยืนยันการลบข้อมูลสิ่งมีชีวิต',
                          description: `ต้องการลบ "${eco.name}" ออกจากสารานุกรมสิ่งมีชีวิตใช่หรือไม่?`,
                          confirmLabel: 'ลบข้อมูล',
                          isDanger: true,
                          action: async () => {
                            await deleteEcologyEntryOfficer(eco.id, user.uid);
                            await onRefreshAll();
                          },
                        })
                      }
                      className="p-1.5 text-stone-500 hover:text-red-700"
                      aria-label="ลบข้อมูลสิ่งมีชีวิต"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ─── TAB 3.6: MANAGE CERTIFICATE READINESS QUIZ ───────────────────── */}
        {activeTab === 'quiz' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif font-semibold text-lg text-[#20372F]">
                  แบบทดสอบความพร้อม “ฅนเดินป่า” ก่อนรับเกียรติบัตร ({quizQuestions.length} ข้อ)
                </h3>
                <p className="text-xs text-[#20372F]/75">
                  เพิ่ม แก้ไข หรือลบข้อสอบในขั้นตอนสุดท้ายก่อนรับเกียรติบัตร (นักท่องเที่ยวต้องตอบถูกทุกข้อจึงจะปลดล็อกใบ Certificate)
                </p>
              </div>
              <button
                type="button"
                onClick={openNewQuizQuestion}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มข้อสอบใหม่</span>
              </button>
            </div>

            {editingQuiz && (
              <form
                onSubmit={handleSaveQuizQuestion}
                className="bg-white border border-[#518E45]/40 rounded-xl p-6 space-y-4 shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-[#518E45]" />
                    <h4 className="font-serif font-semibold text-base text-[#20372F]">
                      เพิ่ม / แก้ไขข้อสอบความพร้อม “ฅนเดินป่า”
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingQuiz(null)}
                    className="text-xs text-stone-500 hover:text-[#20372F]"
                  >
                    ปิดฟอร์ม
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ลำดับข้อที่
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      required
                      value={editingQuiz.order}
                      onChange={(e) =>
                        setEditingQuiz({
                          ...editingQuiz,
                          order: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      คำถามแบบทดสอบ *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={500}
                      value={editingQuiz.question}
                      onChange={(e) =>
                        setEditingQuiz({
                          ...editingQuiz,
                          question: e.target.value,
                        })
                      }
                      placeholder="เช่น เมื่อพบขยะหรือเปลือกผลไม้ระหว่างเดินป่า ควรปฏิบัติอย่างไร?"
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 bg-[#F9F6EB] border border-[#518E45]/30 rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-[#20372F]">
                      ตัวเลือกคำตอบ (คลิกเลือกปุ่มวงกลมหน้าข้อที่เป็นคำตอบที่ถูกต้อง)
                    </label>
                    {editingQuiz.options.length < 6 && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingQuiz({
                            ...editingQuiz,
                            options: [...editingQuiz.options, ''],
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#518E45]/40 rounded-md text-[11px] font-semibold text-[#518E45] hover:bg-[#518E45] hover:text-white transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>เพิ่มตัวเลือก (สูงสุด 6 ข้อ)</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {editingQuiz.options.map((optText, optIdx) => {
                      const isCorrect = editingQuiz.correctIndex === optIdx;
                      return (
                        <div key={optIdx} className="flex items-center gap-2.5">
                          <label
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer shrink-0 ${
                              isCorrect
                                ? 'bg-[#518E45] border-[#518E45] text-white'
                                : 'bg-white border-[#518E45]/35 text-[#20372F]'
                            }`}
                          >
                            <input
                              type="radio"
                              name="quizCorrectIndex"
                              checked={isCorrect}
                              onChange={() =>
                                setEditingQuiz({
                                  ...editingQuiz,
                                  correctIndex: optIdx,
                                })
                              }
                              className="accent-[#F1CA30]"
                            />
                            <span>{isCorrect ? 'เฉลยถูก' : `ข้อ ${optIdx + 1}`}</span>
                          </label>
                          <input
                            type="text"
                            maxLength={300}
                            value={optText}
                            onChange={(e) => {
                              const nextOptions = [...editingQuiz.options];
                              nextOptions[optIdx] = e.target.value;
                              setEditingQuiz({
                                ...editingQuiz,
                                options: nextOptions,
                              });
                            }}
                            placeholder={`ระบุข้อความตัวเลือกที่ ${optIdx + 1}`}
                            className="flex-1 px-3 py-2 bg-white border border-[#518E45]/40 rounded-lg text-sm"
                          />
                          {editingQuiz.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextOptions = editingQuiz.options.filter(
                                  (_, idx) => idx !== optIdx
                                );
                                let nextCorrect = editingQuiz.correctIndex;
                                if (optIdx === editingQuiz.correctIndex) {
                                  nextCorrect = 0;
                                } else if (optIdx < editingQuiz.correctIndex) {
                                  nextCorrect -= 1;
                                }
                                setEditingQuiz({
                                  ...editingQuiz,
                                  options: nextOptions,
                                  correctIndex: Math.min(
                                    nextOptions.length - 1,
                                    Math.max(0, nextCorrect)
                                  ),
                                });
                              }}
                              className="p-1.5 text-stone-400 hover:text-red-700"
                              aria-label="ลบตัวเลือกนี้"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingQuiz(null)}
                    className="px-4 py-2 bg-stone-100 text-[#20372F] text-xs font-medium rounded-lg"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={savingQuiz}
                    className="px-5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg disabled:opacity-50"
                  >
                    {savingQuiz ? 'กำลังบันทึก...' : 'บันทึกข้อสอบ'}
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {quizQuestions.map((qItem, idx) => (
                <div
                  key={qItem.id}
                  className="bg-white border border-[#518E45]/30 rounded-xl p-5 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-[#518E45]">
                      <span className="font-mono font-semibold">
                        คำถามที่ {String(idx + 1).padStart(2, '0')} (ลำดับ{' '}
                        {qItem.order})
                      </span>
                      <span>{qItem.options.length} ตัวเลือก</span>
                    </div>
                    <h4 className="font-semibold text-sm text-[#20372F] leading-snug">
                      {qItem.question}
                    </h4>
                    <ul className="space-y-1.5 pt-1">
                      {qItem.options.map((opt, oIdx) => {
                        const isAns = oIdx === qItem.correctIndex;
                        return (
                          <li
                            key={oIdx}
                            className={`text-xs px-2.5 py-1.5 rounded-lg border flex items-start gap-1.5 ${
                              isAns
                                ? 'bg-[#518E45]/12 border-[#518E45] text-[#20372F] font-semibold'
                                : 'bg-[#F9F6EB]/70 border-[#518E45]/20 text-stone-600'
                            }`}
                          >
                            {isAns && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#518E45] shrink-0 mt-0.5" />
                            )}
                            <span>{opt}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => openEditQuizQuestion(qItem)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-[#F9F6EB] border border-[#518E45]/30 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F1CA30]/25"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>แก้ไข</span>
                    </button>
                    <button
                      type="button"
                      disabled={quizQuestions.length <= 1}
                      onClick={() =>
                        setConfirmState({
                          title: 'ยืนยันการลบข้อสอบ',
                          description: `ต้องการลบข้อสอบ "${qItem.question}" ออกจากระบบใช่หรือไม่?`,
                          confirmLabel: 'ลบข้อสอบ',
                          isDanger: true,
                          action: async () => {
                            await deleteQuizQuestionOfficer(qItem.id, user.uid);
                            await onRefreshAll();
                          },
                        })
                      }
                      className="p-1.5 text-stone-500 hover:text-red-700 disabled:opacity-35"
                      aria-label="ลบข้อสอบ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ─── TAB 4: GALLERY & DRIVE PHOTO UPLOAD ──────────────────────────── */}
        {activeTab === 'gallery' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleAddGalleryPhoto}
              className="lg:col-span-5 bg-white border border-[#518E45]/30 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-stone-200 pb-3">
                <ImagePlus className="w-5 h-5 text-[#518E45]" />
                <h3 className="font-serif font-semibold text-base text-[#20372F]">
                  เพิ่มรูปภาพใหม่เข้าคลังภาพ
                </h3>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  ชื่อภาพ
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={photoTitle}
                  onChange={(e) => setPhotoTitle(e.target.value)}
                  placeholder="เช่น จุดชมวิวผาแง่มหลวงยามเช้า"
                  className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  หมวดหมู่
                </label>
                <select
                  value={photoCategory}
                  onChange={(e) => setPhotoCategory(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                >
                  <option value="เส้นทางเดินป่า">เส้นทางเดินป่า</option>
                  <option value="ห้องเรียนรู้">ห้องเรียนรู้</option>
                  <option value="ระบบนิเวศป่าไม้">ระบบนิเวศป่าไม้</option>
                  <option value="Leave No Trace">Leave No Trace</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  คำบรรยายใต้ภาพ
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={photoCaption}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                />
              </div>

              <div className="p-4 bg-[#F9F6EB] border border-[#518E45]/30 rounded-lg space-y-2">
                <label className="block text-xs font-semibold text-[#20372F]">
                  วิธีที่ 1: อัปโหลดไฟล์รูปภาพขึ้น Google Drive
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-stone-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#518E45]/40 file:text-xs file:font-medium file:bg-white file:text-[#20372F]"
                />
                {selectedFile && !workspaceToken && (
                  <p className="text-[11px] text-amber-800">
                    กรุณากดปุ่ม "เชื่อมต่อ Google Workspace" ด้านบนก่อนอัปโหลดไฟล์เข้า Drive
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#20372F] mb-1">
                  วิธีที่ 2: หรือระบุ URL รูปภาพ (https://)
                </label>
                <input
                  type="url"
                  disabled={Boolean(selectedFile)}
                  value={photoUrlInput}
                  onChange={(e) => setPhotoUrlInput(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm disabled:opacity-40"
                />
              </div>

              <button
                type="submit"
                disabled={Boolean(selectedFile && !workspaceToken)}
                className="w-full py-2.5 px-4 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90 disabled:opacity-40 flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>เพิ่มรูปภาพเข้าคลังภาพ</span>
              </button>
            </form>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {gallery.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-[#518E45]/30 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div className="aspect-[4/3] bg-[#F9F6EB]">
                    <SafeImage
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-4 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-[#518E45]">{item.category}</p>
                      <p className="font-serif font-semibold text-sm text-[#20372F]">
                        {item.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'ยืนยันการลบรูปภาพ',
                          description: `ต้องการลบรูปภาพ "${item.title}" ออกจากคลังภาพหน้าเว็บใช่หรือไม่?`,
                          confirmLabel: 'ลบรูปภาพ',
                          isDanger: true,
                          action: async () => {
                            await deleteGalleryPhotoOfficer(item.id);
                            await onRefreshAll();
                          },
                        })
                      }
                      className="p-1.5 text-stone-400 hover:text-red-700 shrink-0"
                      aria-label="ลบรูปภาพ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel}
        isDanger={confirmState?.isDanger}
        isBusy={confirmBusy}
        onConfirm={() => void runConfirmedAction()}
        onCancel={() => setConfirmState(null)}
      />

      <EditBookingModal
        booking={editingBooking}
        trails={trails}
        timeSlots={bookingSchedule.timeSlots}
        isOfficer
        onClose={() => setEditingBooking(null)}
        onSaved={async (updated) => {
          setFeedback({
            type: 'success',
            text: `แก้ไขข้อมูลการจองและรายชื่อผู้เดินป่า (${updated.bookingCode}) เรียบร้อยแล้ว`,
          });
          await Promise.all([
            loadBookings(),
            loadMonthlyBookings(),
            onRefreshAll(),
          ]);
        }}
      />
    </section>
  );
};
