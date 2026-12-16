import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Crop,
  Crosshair,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderUp,
  HeartPulse,
  ImagePlus,
  Leaf,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  PlayCircle,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_BOOKING_RULES_CONFIG,
  DEFAULT_FIRST_AID_BAG_CONFIG,
  PARK_OFFICIAL_INFO,
} from '../data/defaultParkData';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { FIRESTORE_UPGRADE_CONSOLE_URL } from '../services/firebase';
import {
  addGalleryPhotoOfficer,
  deleteBookingOfficer,
  deleteEcologyEntryOfficer,
  deleteFirstAidEquipmentOfficer,
  deleteFirstAidTopicOfficer,
  deleteGalleryPhotoOfficer,
  deleteHandbookItemOfficer,
  deleteLearningModuleOfficer,
  deleteQuizQuestionOfficer,
  deleteTrailOfficer,
  fetchAllBookingsForOfficer,
  fetchFirestoreCollectionStats,
  fetchMonthlyBookingsForOfficer,
  formatFirestoreErrorMessage,
  restoreSettingsFromBackupOfficer,
  saveBackupSheetConfigOfficer,
  saveBookingRulesConfigOfficer,
  saveEcologyEntryOfficer,
  saveFirstAidBagConfigOfficer,
  saveFirstAidEquipmentOfficer,
  saveFirstAidTopicOfficer,
  saveHandbookItemOfficer,
  saveLearningModuleOfficer,
  saveQuizQuestionOfficer,
  saveTrailOfficer,
  seedDefaultParkDataOfficer,
  updateBookingStatus,
  type FirestoreCollectionStats,
} from '../services/parkFirestore';
import {
  backupAllDataToGoogleSheet,
  createBackupJsonContent,
  exportDailyRosterToSheets,
  generateCsvContent,
  parseBackupSnapshotJson,
  syncDayScheduleToCalendar,
  uploadFullBackupJsonToDrive,
  uploadPhotoToDrive,
  uploadRosterReportToDrive,
  type ParkBackupSnapshot,
} from '../services/workspaceService';
import {
  extractYouTubeVideoId,
  formatAnnualClosureSummary,
  formatLocalDateIso,
  isSafeHttpUrl,
  isTrailWalkInNoBooking,
  sanitizeId,
  type BackupSheetConfig,
  type Booking,
  type BookingRulesConfig,
  type BookingSchedule,
  type BookingStatus,
  type EcologyEntry,
  type FirstAidBagConfig,
  type FirstAidEquipmentItem,
  type FirstAidEquipmentPlacement,
  type FirstAidStep,
  type FirstAidTopic,
  type GalleryPhoto,
  type LearningModule,
  type NatureHandbookCategory,
  type NatureHandbookItem,
  type QuizQuestion,
  type Trail,
  type TrailDifficulty,
} from '../types/park';
import { readImageFileAsDataUrl } from '../utils/imageUpload';
import { BookingCalendar } from './BookingCalendar';
import { ConfirmDialog } from './ConfirmDialog';
import { EditBookingModal } from './EditBookingModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { ImageCropperModal } from './ImageCropperModal';
import { SafeImage } from './SafeImage';
import { ScheduleManagerPanel } from './ScheduleManagerPanel';

interface Props {
  user: User | null;
  isAdmin: boolean;
  workspaceToken: string | null;
  signingIn?: boolean;
  authError?: string | null;
  onClearAuthError?: () => void;
  firestoreQuotaExceeded?: boolean;
  onDismissFirestoreQuota?: () => void;
  trails: Trail[];
  modules: LearningModule[];
  handbookItems: NatureHandbookItem[];
  firstAidBag: FirstAidBagConfig;
  firstAidEquipment: FirstAidEquipmentItem[];
  firstAidTopics: FirstAidTopic[];
  ecologyEntries: EcologyEntry[];
  quizQuestions: QuizQuestion[];
  bookingRules: BookingRulesConfig;
  backupConfig: BackupSheetConfig | null;
  gallery: GalleryPhoto[];
  bookingSchedule: BookingSchedule;
  rosterRefreshKey?: number;
  onScheduleUpdated: (nextSchedule: BookingSchedule) => void;
  onBackupCompleted: (cfg: BackupSheetConfig) => void;
  onBookingDeleted?: (bookingId: string) => void;
  onRefreshAll: () => Promise<void>;
  onSignIn: (requestConsent?: boolean) => Promise<void>;
  onSignOut?: () => Promise<void>;
  onPrintPass: (booking: Booking) => void;
  onOpenGmailCompose: (booking: Booking) => void;
  onPrintDailyRoster: (payload: {
    dateLabel: string;
    trailFilterLabel: string;
    bookings: Booking[];
  }) => void;
  onBackHome?: () => void;
}

type StaffTab =
  | 'roster'
  | 'schedule'
  | 'trails'
  | 'handbook'
  | 'firstaid'
  | 'modules'
  | 'quiz'
  | 'rules'
  | 'ecology'
  | 'gallery'
  | 'backup';

const HANDBOOK_CATEGORY_LABELS: Record<NatureHandbookCategory, string> = {
  prep: 'การเตรียมตัวและอุปกรณ์',
  firstaid: 'การปฐมพยาบาลเบื้องต้น (แถบแยก)',
  survival: 'การดำรงชีพในป่า',
  checklist: 'เช็กลิสต์ก่อนออกเดิน',
};

const EQUIPMENT_PLACEMENT_LABELS: Record<FirstAidEquipmentPlacement, string> = {
  left: 'ฝั่งซ้ายของกระเป๋ายา',
  right: 'ฝั่งขวาของกระเป๋ายา',
  bottom: 'ด้านล่างของกระเป๋ายา',
};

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
  firestoreQuotaExceeded = false,
  onDismissFirestoreQuota,
  trails,
  modules,
  handbookItems,
  firstAidBag,
  firstAidEquipment,
  firstAidTopics,
  ecologyEntries,
  quizQuestions,
  bookingRules,
  backupConfig,
  gallery,
  bookingSchedule,
  rosterRefreshKey = 0,
  onScheduleUpdated,
  onBackupCompleted,
  onBookingDeleted,
  onRefreshAll,
  onSignIn,
  onSignOut,
  onPrintPass,
  onOpenGmailCompose,
  onPrintDailyRoster,
  onBackHome,
}) => {
  const placesLib = useMapsLibrary('places');

  const [activeTab, setActiveTab] = useState<StaffTab>('roster');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  const [dateFilter, setDateFilter] = useState<string>(
    formatLocalDateIso()
  );
  const [officerMonth, setOfficerMonth] = useState<string>(
    formatLocalDateIso().slice(0, 7)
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
  const [uploadingModuleImage, setUploadingModuleImage] = useState(false);
  const [moduleImageError, setModuleImageError] = useState<string | null>(null);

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

  // Handbook Editor State
  const [handbookCategoryFilter, setHandbookCategoryFilter] = useState<
    'all' | NatureHandbookCategory
  >('all');
  const [editingHandbook, setEditingHandbook] =
    useState<NatureHandbookItem | null>(null);
  const [savingHandbook, setSavingHandbook] = useState(false);
  const [uploadingHandbookImage, setUploadingHandbookImage] = useState(false);
  const [handbookImageError, setHandbookImageError] = useState<string | null>(
    null
  );

  // Booking Rules Editor State
  const [rulesDraft, setRulesDraft] = useState<BookingRulesConfig>(bookingRules);
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    setRulesDraft(bookingRules);
  }, [bookingRules]);

  // Gallery Upload State
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoCategory, setPhotoCategory] = useState('เส้นทางเดินป่า');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFilePreview, setSelectedFilePreview] = useState<string | null>(
    null
  );
  const [selectedFileSource, setSelectedFileSource] = useState<{
    src: string;
    fileName: string;
  } | null>(null);
  const [galleryImageError, setGalleryImageError] = useState<string | null>(
    null
  );

  // First-Aid Two-Part Editor State
  const [bagDraft, setBagDraft] = useState<FirstAidBagConfig>(
    firstAidBag || DEFAULT_FIRST_AID_BAG_CONFIG
  );
  const [savingBagConfig, setSavingBagConfig] = useState(false);
  const [uploadingBagImage, setUploadingBagImage] = useState(false);
  const [bagImageError, setBagImageError] = useState<string | null>(null);

  useEffect(() => {
    if (firstAidBag) {
      setBagDraft(firstAidBag);
    }
  }, [firstAidBag]);

  const [editingFirstAidEquipment, setEditingFirstAidEquipment] =
    useState<FirstAidEquipmentItem | null>(null);
  const [savingFirstAidEquipment, setSavingFirstAidEquipment] = useState(false);
  const [uploadingFirstAidEquipImage, setUploadingFirstAidEquipImage] =
    useState(false);
  const [firstAidEquipImageError, setFirstAidEquipImageError] = useState<
    string | null
  >(null);

  const [editingFirstAidTopic, setEditingFirstAidTopic] =
    useState<FirstAidTopic | null>(null);
  const [savingFirstAidTopic, setSavingFirstAidTopic] = useState(false);
  const [uploadingFirstAidStepIndex, setUploadingFirstAidStepIndex] = useState<
    number | null
  >(null);
  const [firstAidStepImageError, setFirstAidStepImageError] = useState<
    string | null
  >(null);

  // Unified Image Cropper Modal State
  const [cropperState, setCropperState] = useState<{
    target:
      | 'trail'
      | 'module'
      | 'ecology'
      | 'handbook'
      | 'gallery'
      | 'firstAidBag'
      | 'firstAidEquip'
      | 'firstAidStep';
    stepIndex?: number;
    imageSrc: string;
    title: string;
    recommendedPresetId: string;
    maxWidth: number;
    maxChars: number;
    outputMode: 'dataUrl' | 'file';
    originalFileName?: string;
  } | null>(null);

  // Backup & Restore State
  const [seedingData, setSeedingData] = useState(false);
  const [collectionStats, setCollectionStats] =
    useState<FirestoreCollectionStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [pendingRestoreBackup, setPendingRestoreBackup] = useState<{
    fileName: string;
    snapshot: ParkBackupSnapshot;
  } | null>(null);
  const [restoreFileError, setRestoreFileError] = useState<string | null>(null);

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
        text: formatFirestoreErrorMessage(err),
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

  const loadCollectionStats = async () => {
    if (!user || !isAdmin) return;
    setLoadingStats(true);
    try {
      const stats = await fetchFirestoreCollectionStats();
      setCollectionStats(stats);
    } catch {
      // Keep previous stats if transient failure
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    if (user && isAdmin) {
      void loadBookings();
    }
  }, [user, isAdmin, dateFilter, showAllDates, rosterRefreshKey]);

  useEffect(() => {
    if (user && isAdmin) {
      void loadMonthlyBookings();
    }
  }, [user, isAdmin, officerMonth, rosterRefreshKey]);

  useEffect(() => {
    if (user && isAdmin && activeTab === 'backup') {
      void loadCollectionStats();
    }
  }, [user, isAdmin, activeTab, rosterRefreshKey]);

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
            ? `อนุมัติใบจอง ${booking.bookingCode} เรียบร้อยแล้ว สามารถกดปุ่ม "ส่งอีเมล (Gmail)" เพื่อตรวจสอบและส่งให้นักท่องเที่ยวได้เลย`
            : `อัปเดตสถานะใบจอง ${booking.bookingCode} เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ',
      });
    }
  };

  const handleRequestDeleteBooking = (booking: Booking) => {
    setConfirmState({
      title: 'ยืนยันการลบรายการจองเดินป่า',
      description: `ต้องการลบรายการจอง ${booking.bookingCode} (${booking.leaderName} · ${booking.participantCount} ท่าน) วันที่ ${booking.date} ออกจากระบบถาวรใช่หรือไม่? ระบบจะคืนโควตาที่นั่งให้อัตโนมัติ`,
      details: [
        `รหัสจอง: ${booking.bookingCode}`,
        `เส้นทาง: ${booking.trailName}`,
        `วันที่เดินป่า: ${booking.date} (${booking.timeSlot})`,
      ],
      confirmLabel: 'ยืนยันลบการจองถาวร',
      isDanger: true,
      action: async () => {
        await deleteBookingOfficer(booking);
        onBookingDeleted?.(booking.id);
        await Promise.all([
          loadBookings(),
          loadMonthlyBookings(),
          onRefreshAll(),
        ]);
        setFeedback({
          type: 'success',
          text: `ลบรายการจอง ${booking.bookingCode} และคืนโควตาวันที่ ${booking.date} เรียบร้อยแล้ว`,
        });
      },
    });
  };

  const handleFullBackupToGoogleSheet = () => {
    if (!user) return;
    if (!workspaceToken) {
      void onSignIn(true);
      return;
    }
    setConfirmState({
      title: 'สำรองข้อมูลตั้งค่า & รายชื่อทั้งหมดลง Google Sheet',
      description: backupConfig?.spreadsheetId
        ? `ระบบจะอัปเดตข้อมูลล่าสุด (รายชื่อผู้จองทั้งหมดทุกวัน + การตั้งค่าระบบครบทั้ง 8 หมวด) ลงในไฟล์ Google Sheet สำรองข้อมูล (${backupConfig.spreadsheetId})`
        : `ระบบจะสร้างไฟล์ Google Sheet ใหม่ใน Google Drive ของเจ้าหน้าที่ (${user.email}) เพื่อเก็บสำรองข้อมูลการตั้งค่าและรายชื่อนักท่องเที่ยวทั้งหมด`,
      details: [
        `ประกอบด้วย 11 แผ่นงาน: รายชื่อผู้จองทั้งหมด, เส้นทาง, บทเรียน, คู่มือห้องเรียน, กฎระเบียบใบจอง, ข้อสอบ, ตารางวัน-เวลาจอง, สารานุกรมสิ่งมีชีวิต, คลังภาพกิจกรรม, กระเป๋ายาปฐมพยาบาล, ขั้นตอนปฐมพยาบาล`,
      ],
      confirmLabel: backupConfig?.spreadsheetId
        ? 'อัปเดตสำรองข้อมูลเดี๋ยวนี้'
        : 'สร้าง Google Sheet สำรองข้อมูล',
      action: async () => {
        const allBookings = await fetchAllBookingsForOfficer();
        const res = await backupAllDataToGoogleSheet(
          workspaceToken,
          backupConfig?.spreadsheetId,
          {
            bookings: allBookings,
            trails,
            modules,
            handbookItems,
            firstAidBag,
            firstAidEquipment,
            firstAidTopics,
            bookingRules,
            quizQuestions,
            bookingSchedule,
            ecologyEntries,
            galleryPhotos: gallery,
          }
        );
        const savedCfg = await saveBackupSheetConfigOfficer(
          {
            spreadsheetId: res.spreadsheetId,
            spreadsheetUrl: res.spreadsheetUrl,
            lastBackedUpAt: new Date().toISOString(),
            lastBackedUpBy: user.email || '',
          },
          user.uid
        );
        onBackupCompleted(savedCfg);
        setFeedback({
          type: 'success',
          text: `สำรองข้อมูลทั้งหมด (${allBookings.length} รายการจอง และข้อมูลตั้งค่าครบทั้ง 10 หมวด) ลง Google Sheet เรียบร้อยแล้ว`,
          linkUrl: res.spreadsheetUrl,
          linkLabel: 'เปิดไฟล์ Google Sheet สำรองข้อมูล',
        });
      },
    });
  };

  const handleDownloadFullJsonBackup = async () => {
    if (!user || downloadingBackup) return;
    setDownloadingBackup(true);
    try {
      const allBookings = await fetchAllBookingsForOfficer();
      const jsonText = createBackupJsonContent(
        {
          bookings: allBookings,
          trails,
          modules,
          handbookItems,
          firstAidBag,
          firstAidEquipment,
          firstAidTopics,
          bookingRules,
          quizQuestions,
          bookingSchedule,
          ecologyEntries,
          galleryPhotos: gallery,
        },
        user.email || user.uid
      );
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `สำรองระบบ_ฅนเดินป่า_แม่วาง_${formatLocalDateIso()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback({
        type: 'success',
        text: `ดาวน์โหลดไฟล์สำรองข้อมูลครบชุด (.json) เรียบร้อยแล้ว (${allBookings.length} รายการจอง, ${trails.length} เส้นทาง, ${modules.length} บทเรียน, ปฐมพยาบาล ${firstAidEquipment.length} อุปกรณ์/${firstAidTopics.length} หัวข้อ, ${gallery.length} ภาพ)`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreErrorMessage(err),
      });
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleUploadFullJsonToDrive = () => {
    if (!user) return;
    if (!workspaceToken) {
      void onSignIn(true);
      return;
    }
    const fileName = `สำรองระบบ_ฅนเดินป่า_แม่วาง_${formatLocalDateIso()}.json`;
    setConfirmState({
      title: 'สำรองไฟล์ฉบับเต็ม (.json) เก็บลง Google Drive',
      description: `ระบบจะอัปโหลดไฟล์สำรองข้อมูลฉบับสมบูรณ์ (เก็บทั้งการตั้งค่าทั้งหมด รูปภาพที่อัปโหลด/ครอป และรายชื่อผู้จอง) ไปเก็บไว้ใน Google Drive ของบัญชี ${user.email}`,
      details: [
        `ชื่อไฟล์: ${fileName}`,
        `เส้นทาง ${trails.length} · บทเรียน ${modules.length} · คู่มือ ${handbookItems.length} · ปฐมพยาบาล ${firstAidEquipment.length} อุปกรณ์/${firstAidTopics.length} หัวข้อ · ข้อสอบ ${quizQuestions.length} · สารานุกรม ${ecologyEntries.length} · คลังภาพ ${gallery.length}`,
      ],
      confirmLabel: 'อัปโหลดไฟล์สำรองลง Drive',
      action: async () => {
        const allBookings = await fetchAllBookingsForOfficer();
        const jsonText = createBackupJsonContent(
          {
            bookings: allBookings,
            trails,
            modules,
            handbookItems,
            firstAidBag,
            firstAidEquipment,
            firstAidTopics,
            bookingRules,
            quizQuestions,
            bookingSchedule,
            ecologyEntries,
            galleryPhotos: gallery,
          },
          user.email || user.uid
        );
        const res = await uploadFullBackupJsonToDrive(workspaceToken, jsonText, fileName);
        setFeedback({
          type: 'success',
          text: `อัปโหลดไฟล์สำรองข้อมูลฉบับเต็ม (.json) ไปยัง Google Drive เรียบร้อยแล้ว`,
          linkUrl: res.webViewLink,
          linkLabel: 'เปิดไฟล์สำรองใน Google Drive',
        });
      },
    });
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreFileError(null);
    try {
      const text = await file.text();
      const snapshot = parseBackupSnapshotJson(text);
      setPendingRestoreBackup({
        fileName: file.name,
        snapshot,
      });
    } catch (err) {
      setPendingRestoreBackup(null);
      setRestoreFileError(
        err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์สำรองข้อมูลได้'
      );
    }
  };

  const handleConfirmRestoreBackup = () => {
    if (!user || !pendingRestoreBackup) return;
    const { fileName, snapshot } = pendingRestoreBackup;
    const { data } = snapshot;
    setConfirmState({
      title: 'ยืนยันการกู้คืนการตั้งค่าจากไฟล์สำรองลงฐานข้อมูล',
      description: `ระบบจะเขียนทับข้อมูลการตั้งค่าปัจจุบันใน Firestore ด้วยข้อมูลจากไฟล์ "${fileName}" (รายชื่อผู้จองที่มีอยู่เดิมในระบบจะไม่ถูกลบหรือเขียนทับ)`,
      details: [
        `เส้นทางเดินป่า: ${data.trails.length} เส้นทาง`,
        `บทเรียนห้องเรียนรู้: ${data.modules.length} บทเรียน`,
        `คู่มือห้องเรียนธรรมชาติ: ${data.handbookItems.length} รายการ`,
        `ปฐมพยาบาล (2 ส่วน): อุปกรณ์ ${data.firstAidEquipment?.length ?? 0} ชิ้น · หัวข้อขั้นตอน ${data.firstAidTopics?.length ?? 0} หัวข้อ`,
        `แบบทดสอบ: ${data.quizQuestions.length} ข้อ · สารานุกรม: ${data.ecologyEntries.length} รายการ`,
        `คลังภาพกิจกรรม: ${data.galleryPhotos.length} ภาพ + กฎระเบียบ & กำหนดวัน-เวลาจอง`,
      ],
      confirmLabel: 'กู้คืนการตั้งค่าเดี๋ยวนี้',
      isDanger: true,
      action: async () => {
        const res = await restoreSettingsFromBackupOfficer(data, user.uid);
        await onRefreshAll();
        await loadCollectionStats();
        setPendingRestoreBackup(null);
        setFeedback({
          type: 'success',
          text: `กู้คืนข้อมูลจากไฟล์สำรองสำเร็จแล้ว (เส้นทาง ${res.trailsCount}, บทเรียน ${res.modulesCount}, คู่มือ ${res.handbookCount}, อุปกรณ์กระเป๋ายา ${res.firstAidEquipmentCount}, ขั้นตอนปฐมพยาบาล ${res.firstAidTopicsCount}, ข้อสอบ ${res.quizCount}, สารานุกรม ${res.ecologyCount}, คลังภาพ ${res.galleryCount} ภาพ)`,
        });
      },
    });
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
      ? formatLocalDateIso()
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
  const buildDefaultWalkInPeriodText = () => {
    const hours =
      bookingSchedule.parkOpenHoursText ||
      PARK_OFFICIAL_INFO.hoursTh;
    const closure = formatAnnualClosureSummary(bookingSchedule);
    return closure
      ? `${hours} (ไม่ต้องจองล่วงหน้า) · ปิดฟื้นฟูทรัพยากรประจำปี เดือน${closure}`
      : `${hours} (ไม่ต้องจองล่วงหน้า)`;
  };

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
      requiresBooking: true,
      openPeriodText: '',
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
    setEditingTrail({
      ...t,
      requiresBooking: !isTrailWalkInNoBooking(t),
      openPeriodText: t.openPeriodText || '',
    });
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
    const nextOrder =
      modules.reduce((max, item) => Math.max(max, item.order || 0), 0) + 1;
    setEditingModule({
      id: `mod-${Date.now()}`,
      order: nextOrder,
      category: 'หลักสูตรฅนเดินป่า',
      title: '',
      subtitle: '',
      content: '',
      keyTakeaways: [],
      imageUrl: '/src/assets/images/classroom_learning_hall_1796963022469.jpg',
    });
    setModuleTakeawaysText('');
    setModuleImageError(null);
  };

  const openEditModule = (m: LearningModule) => {
    setEditingModule({ ...m });
    setModuleTakeawaysText((m.keyTakeaways || []).join('\n'));
    setModuleImageError(null);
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

  // ─── Handbook Editor Handlers ───────────────────────────────────────────────
  const openNewHandbookItem = (
    defaultCat: NatureHandbookCategory = handbookCategoryFilter === 'all'
      ? 'prep'
      : handbookCategoryFilter
  ) => {
    const countInCat = handbookItems.filter((h) => h.category === defaultCat).length;
    setHandbookImageError(null);
    setEditingHandbook({
      id: `hb-${Date.now()}`,
      category: defaultCat,
      order: countInCat + 1,
      title: '',
      detail: '',
      imageUrl: '',
    });
  };

  const handleSaveHandbookItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHandbook || !user) return;
    setSavingHandbook(true);
    try {
      await saveHandbookItemOfficer(
        {
          ...editingHandbook,
          id: sanitizeId(editingHandbook.id || `hb-${Date.now()}`),
        },
        user.uid
      );
      setEditingHandbook(null);
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: 'บันทึกข้อมูลคู่มือห้องเรียนธรรมชาติเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'บันทึกคู่มือห้องเรียนธรรมชาติไม่สำเร็จ',
      });
    } finally {
      setSavingHandbook(false);
    }
  };

  // ─── First-Aid Two-Part Handlers ────────────────────────────────────────────
  const handleSaveFirstAidBagConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingBagConfig(true);
    try {
      await saveFirstAidBagConfigOfficer(
        {
          title: bagDraft.title,
          subtitle: bagDraft.subtitle,
          bagImageUrl: bagDraft.bagImageUrl,
        },
        user.uid
      );
      await onRefreshAll();
      await loadCollectionStats();
      setFeedback({
        type: 'success',
        text: 'บันทึกข้อมูลกระเป๋ายาปฐมพยาบาลหลัก (ส่วนที่ 1) เรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'บันทึกข้อมูลกระเป๋ายาปฐมพยาบาลไม่สำเร็จ',
      });
    } finally {
      setSavingBagConfig(false);
    }
  };

  const openNewFirstAidEquipment = () => {
    setFirstAidEquipImageError(null);
    setEditingFirstAidEquipment({
      id: `fa-eq-${Date.now()}`,
      order: firstAidEquipment.length + 1,
      name: '',
      detail: '',
      imageUrl: '',
      placement: 'left',
      anchorX: 50,
      anchorY: 50,
    });
  };

  const handleSaveFirstAidEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFirstAidEquipment || !user) return;
    setSavingFirstAidEquipment(true);
    try {
      await saveFirstAidEquipmentOfficer(
        {
          ...editingFirstAidEquipment,
          id: sanitizeId(editingFirstAidEquipment.id || `fa-eq-${Date.now()}`),
        },
        user.uid
      );
      setEditingFirstAidEquipment(null);
      await onRefreshAll();
      await loadCollectionStats();
      setFeedback({
        type: 'success',
        text: 'บันทึกอุปกรณ์ปฐมพยาบาลและจุดโยงจากกระเป๋ายาเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'บันทึกอุปกรณ์ปฐมพยาบาลไม่สำเร็จ',
      });
    } finally {
      setSavingFirstAidEquipment(false);
    }
  };

  const openNewFirstAidTopic = () => {
    setFirstAidStepImageError(null);
    setEditingFirstAidTopic({
      id: `fa-topic-${Date.now()}`,
      order: firstAidTopics.length + 1,
      title: '',
      summary: '',
      cautionNote: '',
      steps: [
        {
          order: 1,
          title: '',
          description: '',
          imageUrl: '',
        },
      ],
    });
  };

  const handleSaveFirstAidTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFirstAidTopic || !user) return;
    setSavingFirstAidTopic(true);
    try {
      await saveFirstAidTopicOfficer(
        {
          ...editingFirstAidTopic,
          id: sanitizeId(editingFirstAidTopic.id || `fa-topic-${Date.now()}`),
          steps: editingFirstAidTopic.steps.map((s, idx) => ({
            ...s,
            order: idx + 1,
          })),
        },
        user.uid
      );
      setEditingFirstAidTopic(null);
      await onRefreshAll();
      await loadCollectionStats();
      setFeedback({
        type: 'success',
        text: 'บันทึกหัวข้อและขั้นตอนการปฐมพยาบาล (ส่วนที่ 2) เรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'บันทึกหัวข้อการปฐมพยาบาลไม่สำเร็จ',
      });
    } finally {
      setSavingFirstAidTopic(false);
    }
  };

  // ─── Booking Rules Editor Handlers ──────────────────────────────────────────
  const handleSaveBookingRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanRules = rulesDraft.rules
      .map((r) => ({ title: r.title.trim(), detail: r.detail.trim() }))
      .filter((r) => r.title.length > 0 && r.detail.length > 0);
    if (cleanRules.length === 0) {
      setFeedback({
        type: 'error',
        text: 'กรุณาระบุกฎระเบียบอย่างน้อย 1 ข้อ',
      });
      return;
    }
    setSavingRules(true);
    try {
      await saveBookingRulesConfigOfficer(
        {
          ...rulesDraft,
          rules: cleanRules,
        },
        user.uid
      );
      await onRefreshAll();
      setFeedback({
        type: 'success',
        text: 'บันทึกกฎระเบียบข้อบังคับสำหรับพิมพ์ใบจองเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'บันทึกกฎระเบียบไม่สำเร็จ',
      });
    } finally {
      setSavingRules(false);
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
          setSelectedFilePreview(null);
          setSelectedFileSource(null);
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
    if (!user || seedingData) return;
    setSeedingData(true);
    try {
      const result = await seedDefaultParkDataOfficer(user.uid, {
        trails,
        modules,
        handbookItems,
        firstAidBag,
        firstAidEquipment,
        firstAidTopics,
        bookingRules,
        quizQuestions,
        bookingSchedule,
        ecologyEntries,
        galleryPhotos: gallery,
      });
      await onRefreshAll();
      await loadCollectionStats();
      const preservedText =
        result.preservedCollections.length > 0
          ? ` และคงข้อมูลปัจจุบันที่บันทึกไว้รวมถึงรายการที่ลบถาวรแล้ว (${result.preservedCollections.join(', ')})`
          : '';
      setFeedback({
        type: 'success',
        text:
          result.createdCount > 0
            ? `ซิงค์ข้อมูลปัจจุบันในหมวดที่ยังไม่มีลงฐานข้อมูลเรียบร้อย ${result.createdCount} รายการ (${result.collectionsSeeded.join(', ')})${preservedText}`
            : `ซิงค์สถานะฐานข้อมูลเรียบร้อยแล้ว: คงข้อมูลปัจจุบันทั้งหมด (${result.skippedCount} รายการ) โดยไม่นำรายการที่เคยลบถาวรกลับมา`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreErrorMessage(err),
      });
    } finally {
      setSeedingData(false);
    }
  };

  // ─── Admin Guard (Login handled cleanly via discreet StaffLoginModal) ──────
  if (!user || !isAdmin) {
    return null;
  }

  return (
    <section
      id="staff-portal"
      className="no-print max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 space-y-8"
    >
      {/* Screen Staff Back-Office Interface */}
      <div className="rounded-2xl bg-[#F9F6EB]/95 backdrop-blur-md border border-[#518E45]/40 p-6 sm:p-8 lg:p-10 space-y-6 shadow-xl">
        <div className="border-b border-[#518E45]/25 pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#518E45] hover:text-[#20372F] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>กลับหน้าหลักเว็บไซต์</span>
              </button>
            )}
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
              onClick={() => void handleSeedInitialData()}
              disabled={seedingData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#518E45]/40 text-xs font-medium text-[#20372F] rounded-lg hover:bg-[#F1CA30]/20 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 text-[#518E45]" />
              <span>
                {seedingData
                  ? 'กำลังซิงค์ข้อมูลลงฐานข้อมูล...'
                  : 'ซิงค์ข้อมูลปัจจุบันลงฐานข้อมูล'}
              </span>
            </button>
            {onSignOut && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-red-200 text-xs font-medium text-red-700 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกจากระบบ</span>
              </button>
            )}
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

        {firestoreQuotaExceeded && (
          <div
            role="alert"
            className="p-4 rounded-xl border bg-amber-50 border-amber-300 text-amber-950 text-xs flex flex-wrap items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 flex-1 min-w-[240px]">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  โควตาการอ่านข้อมูลฟรีรายวันของฐานข้อมูล Firestore เต็มชั่วคราว
                </p>
                <p className="text-amber-900/90 leading-relaxed">
                  ระบบแสดงข้อมูลแคชให้ใช้งานต่อได้ และโควตาจะรีเซ็ตอัตโนมัติในวันถัดไป (เวลาเที่ยงคืน Pacific / ประมาณ 15:00 น. เวลาไทย){' '}
                  <a
                    href={FIRESTORE_UPGRADE_CONSOLE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline font-semibold text-amber-950 hover:text-amber-800"
                  >
                    <span>ตรวจสอบโควตา / อัปเกรดใน Firebase Console</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
              </div>
            </div>
            {onDismissFirestoreQuota && (
              <button
                type="button"
                onClick={onDismissFirestoreQuota}
                aria-label="ปิดข้อความแจ้งเตือนโควตา"
                className="text-amber-700 hover:text-amber-950 shrink-0"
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
            { id: 'handbook', label: 'คู่มือห้องเรียนธรรมชาติ' },
            { id: 'firstaid', label: 'ปฐมพยาบาล (2 ส่วน)' },
            { id: 'modules', label: 'จัดการบทเรียนห้องเรียนรู้' },
            { id: 'quiz', label: 'แบบทดสอบรับเกียรติบัตร' },
            { id: 'rules', label: 'กฎระเบียบใบจอง' },
            { id: 'ecology', label: 'สารานุกรมสิ่งมีชีวิต' },
            { id: 'gallery', label: 'เพิ่มรูปภาพ & คลังภาพ' },
            { id: 'backup', label: 'สำรอง & กู้คืนข้อมูล' },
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

              {/* Persistent Google Sheet Full System Backup Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F9F6EB]/80 rounded-xl p-3.5 border border-[#518E45]/25">
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-[#20372F] flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-[#518E45]" />
                    <span>สำรองข้อมูลตั้งค่า &amp; รายชื่อนักท่องเที่ยวทั้งหมดลง Google Sheet</span>
                  </p>
                  <p className="text-[11px] text-[#20372F]/75">
                    {backupConfig?.lastBackedUpAt
                      ? `สำรองข้อมูลล่าสุดเมื่อ ${new Date(
                          backupConfig.lastBackedUpAt
                        ).toLocaleString('th-TH')} โดย ${backupConfig.lastBackedUpBy || user.email}`
                      : 'สร้างไฟล์ Google Sheet แยก 9 แท็บ เก็บทั้งรายชื่อผู้จองทั้งหมด เส้นทาง ตารางเวลา บทเรียน คู่มือ ข้อสอบ กฎระเบียบ สารานุกรม และคลังภาพ'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {backupConfig?.spreadsheetUrl && (
                    <a
                      href={backupConfig.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#518E45]/40 text-[#518E45] text-xs font-semibold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>เปิด Google Sheet สำรองข้อมูล</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleFullBackupToGoogleSheet}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#518E45] text-white text-xs font-semibold rounded-lg hover:bg-[#20372F] transition-colors whitespace-nowrap"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>
                      {!workspaceToken
                        ? 'เชื่อมต่อ Google เพื่อสำรองข้อมูล Sheet'
                        : backupConfig?.spreadsheetId
                        ? 'อัปเดตสำรองข้อมูลลง Google Sheet'
                        : 'สร้าง Google Sheet สำรองข้อมูลทั้งหมด'}
                    </span>
                  </button>
                </div>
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
                          <td className="py-3 px-4 whitespace-nowrap font-medium text-[#20372F] space-y-1.5">
                            <p>
                              {b.status === 'approved'
                                ? 'อนุมัติแล้ว'
                                : b.status === 'checked_in'
                                ? 'เช็คอินแล้ว'
                                : b.status === 'cancelled'
                                ? 'ยกเลิก'
                                : 'รอยืนยัน/อนุมัติ'}
                            </p>
                            {b.emailSentAt ? (
                              <span
                                title={`ส่งเมื่อ ${new Date(
                                  b.emailSentAt
                                ).toLocaleString('th-TH')}${
                                  b.emailSentTo ? ` ถึง ${b.emailSentTo}` : ''
                                }`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#518E45]/15 border border-[#518E45]/40 text-[11px] font-semibold text-[#518E45]"
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>ส่งอีเมลแล้ว</span>
                              </span>
                            ) : (
                              b.status !== 'cancelled' && (
                                <span className="inline-block text-[11px] text-stone-400">
                                  ยังไม่ส่งอีเมล
                                </span>
                              )
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex flex-col items-end gap-1.5">
                              <div className="flex flex-wrap justify-end items-center gap-1">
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
                                {(b.status === 'confirmed' ||
                                  b.status === 'approved' ||
                                  b.status === 'checked_in') && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenGmailCompose(b)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                                      b.emailSentAt
                                        ? 'bg-white border-[#518E45]/45 text-[#518E45] hover:bg-[#F9F6EB]'
                                        : 'bg-[#518E45] border-[#518E45] text-white hover:bg-[#20372F]'
                                    }`}
                                  >
                                    <Mail className="w-3 h-3" />
                                    <span>
                                      {b.emailSentAt
                                        ? 'ส่งเมลอีกครั้ง (Gmail)'
                                        : 'ส่งอีเมล (Gmail)'}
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
                              <div className="flex items-center gap-3">
                                {b.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleStatusChange(b, 'cancelled')
                                    }
                                    className="text-[11px] text-amber-800 hover:underline"
                                  >
                                    ยกเลิกรายการ
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRequestDeleteBooking(b)}
                                  className="inline-flex items-center gap-1 text-[11px] text-red-700 hover:text-red-900 hover:underline font-medium"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>ลบการจอง</span>
                                </button>
                              </div>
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
                      onChange={(e) => {
                        const nextCat = e.target.value;
                        const isGeo = nextCat.includes('ธรณีวิทยา');
                        setEditingTrail({
                          ...editingTrail,
                          trailCategory: nextCat,
                          ...(isGeo
                            ? {
                                requiresBooking: false,
                                openPeriodText:
                                  editingTrail.openPeriodText?.trim() ||
                                  buildDefaultWalkInPeriodText(),
                              }
                            : {}),
                        });
                      }}
                      placeholder="เช่น เดินป่าระยะไกล หรือ เส้นทางศึกษาธรณีวิทยา"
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
                          onClick={() => {
                            const isGeo = preset.includes('ธรณีวิทยา');
                            setEditingTrail({
                              ...editingTrail,
                              trailCategory: preset,
                              requiresBooking: !isGeo,
                              openPeriodText: isGeo
                                ? editingTrail.openPeriodText?.trim() ||
                                  buildDefaultWalkInPeriodText()
                                : editingTrail.openPeriodText || '',
                            });
                          }}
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
                      {editingTrail.requiresBooking === false
                        ? ' — ไม่ใช้จำกัดคิวเมื่อปิดการจอง'
                        : ''}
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
                  <div className="sm:col-span-2 bg-[#F9F6EB] p-4 rounded-xl border border-[#518E45]/35 space-y-3">
                    <label className="flex items-start gap-2.5 text-xs text-[#20372F] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingTrail.requiresBooking !== false}
                        onChange={(e) => {
                          const needBooking = e.target.checked;
                          setEditingTrail({
                            ...editingTrail,
                            requiresBooking: needBooking,
                            openPeriodText:
                              !needBooking && !editingTrail.openPeriodText?.trim()
                                ? buildDefaultWalkInPeriodText()
                                : editingTrail.openPeriodText,
                          });
                        }}
                        className="mt-0.5 accent-[#518E45]"
                      />
                      <span>
                        <strong>ต้องจองคิวล่วงหน้า</strong>{' '}
                        <span className="text-[#20372F]/80">
                          (ยกเลิกการติ๊กสำหรับเส้นทางศึกษาธรณีวิทยา หรือเส้นทางที่เข้าชมได้เลยโดยไม่ต้องจอง ระบบจะแสดงห้วงเวลาเปิดให้บริการแทนปุ่มจอง)
                        </span>
                      </span>
                    </label>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-medium text-[#20372F]">
                          ห้วงเวลาที่เปิดให้บริการ (เช่น เวลาเปิด–ปิด และช่วงปิดฟื้นฟูประจำปี)
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingTrail({
                              ...editingTrail,
                              openPeriodText: buildDefaultWalkInPeriodText(),
                            })
                          }
                          className="text-[11px] text-[#518E45] hover:underline font-medium"
                        >
                          ดึงเวลาเปิดอุทยานฯ &amp; ปิดฟื้นฟูปัจจุบัน
                        </button>
                      </div>
                      <input
                        type="text"
                        maxLength={300}
                        value={editingTrail.openPeriodText || ''}
                        onChange={(e) =>
                          setEditingTrail({
                            ...editingTrail,
                            openPeriodText: e.target.value,
                          })
                        }
                        placeholder="เช่น เปิดให้เข้าชมทุกวัน 08:00 – 16:30 น. (ไม่ต้องจองล่วงหน้า) · ปิดฟื้นฟูประจำปี เดือนมีนาคม – เมษายน"
                        className="w-full px-3 py-2 bg-white border border-[#518E45]/40 rounded-lg text-xs text-[#20372F]"
                      />
                    </div>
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
                        <div className="flex items-center gap-3">
                          {editingTrail.imageUrl.startsWith('data:image/') && (
                            <button
                              type="button"
                              onClick={() =>
                                setCropperState({
                                  target: 'trail',
                                  imageSrc: editingTrail.imageUrl!,
                                  title: 'ครอปและจัดองค์ประกอบรูปภาพปกเส้นทาง',
                                  recommendedPresetId: '16:10',
                                  maxWidth: 1080,
                                  maxChars: 320000,
                                  outputMode: 'dataUrl',
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-[#20372F] hover:text-[#518E45] font-semibold"
                            >
                              <Crop className="w-3.5 h-3.5" />
                              <span>ครอป / ปรับภาพ</span>
                            </button>
                          )}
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
                        </div>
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
                              ? 'กำลังโหลดรูปภาพ...'
                              : 'อัปโหลดและครอปรูปปกเส้นทาง'}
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
                                const rawDataUrl =
                                  await readImageFileAsDataUrl(file);
                                setCropperState({
                                  target: 'trail',
                                  imageSrc: rawDataUrl,
                                  title: 'ครอปและจัดองค์ประกอบรูปภาพปกเส้นทาง',
                                  recommendedPresetId: '16:10',
                                  maxWidth: 1080,
                                  maxChars: 320000,
                                  outputMode: 'dataUrl',
                                });
                              } catch (err) {
                                setTrailCoverError(
                                  err instanceof Error
                                    ? err.message
                                    : 'ไม่สามารถอ่านรูปภาพได้'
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
              {trails.map((t) => {
                const walkIn = isTrailWalkInNoBooking(t);
                return (
                <div
                  key={t.id}
                  className="bg-white border border-[#518E45]/30 rounded-xl p-5 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-[#518E45]">
                      <span>{t.isActive ? 'เปิดให้บริการ' : 'ปิดชั่วคราว'}</span>
                      <span className="font-mono tabular-nums">
                        {walkIn ? 'ไม่ต้องจองล่วงหน้า' : `โควตา ${t.maxDailyQuota}/วัน`}
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-[#518E45]">
                      ประเภท: {t.trailCategory || 'เดินป่าระยะไกล'}
                    </p>
                    <h4 className="font-serif font-semibold text-base text-[#20372F]">
                      {t.name}
                    </h4>
                    {t.openPeriodText && (
                      <p className="text-[11px] text-[#20372F] bg-[#F9F6EB] px-2.5 py-1.5 rounded-md border border-[#518E45]/25">
                        {t.openPeriodText}
                      </p>
                    )}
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
                );
              })}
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
                  <div className="sm:col-span-2 bg-[#F9F6EB] p-4 rounded-xl border border-[#518E45]/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <label className="block text-xs font-bold text-[#20372F]">
                          รูปภาพประกอบบทเรียน (อัปโหลดไฟล์รูปภาพได้เลย)
                        </label>
                        <p className="text-[11px] text-[#20372F]/75">
                          เลือกรูปภาพจากเครื่องหรือมือถือได้โดยตรง (ระบบจะย่อขนาดให้อัตโนมัติ) หรือวางลิงก์รูปภาพด้านล่าง
                        </p>
                      </div>
                      {editingModule.imageUrl && (
                        <div className="flex items-center gap-3">
                          {editingModule.imageUrl.startsWith('data:image/') && (
                            <button
                              type="button"
                              onClick={() =>
                                setCropperState({
                                  target: 'module',
                                  imageSrc: editingModule.imageUrl!,
                                  title: 'ครอปและจัดองค์ประกอบรูปภาพประกอบบทเรียน',
                                  recommendedPresetId: '16:10',
                                  maxWidth: 1080,
                                  maxChars: 320000,
                                  outputMode: 'dataUrl',
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-[#20372F] hover:text-[#518E45] font-semibold"
                            >
                              <Crop className="w-3.5 h-3.5" />
                              <span>ครอป / ปรับภาพ</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingModule({
                                ...editingModule,
                                imageUrl: '',
                              })
                            }
                            className="text-[11px] text-red-700 hover:underline font-medium"
                          >
                            ลบรูปภาพปัจจุบัน
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                      <div className="w-full sm:w-44 aspect-[16/10] rounded-lg overflow-hidden border border-[#518E45]/40 bg-white shrink-0">
                        <SafeImage
                          src={editingModule.imageUrl}
                          alt={editingModule.title || 'ตัวอย่างรูปภาพประกอบบทเรียน'}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 space-y-2 w-full">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors cursor-pointer">
                            <ImagePlus className="w-4 h-4" />
                            <span>
                              {uploadingModuleImage
                                ? 'กำลังโหลดรูปภาพ...'
                                : 'อัปโหลดและครอปรูปประกอบ'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingModuleImage}
                              className="sr-only"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (!file) return;
                                setModuleImageError(null);
                                setUploadingModuleImage(true);
                                try {
                                  const rawDataUrl =
                                    await readImageFileAsDataUrl(file);
                                  setCropperState({
                                    target: 'module',
                                    imageSrc: rawDataUrl,
                                    title: 'ครอปและจัดองค์ประกอบรูปภาพประกอบบทเรียน',
                                    recommendedPresetId: '16:10',
                                    maxWidth: 1080,
                                    maxChars: 320000,
                                    outputMode: 'dataUrl',
                                  });
                                } catch (err) {
                                  setModuleImageError(
                                    err instanceof Error
                                      ? err.message
                                      : 'ไม่สามารถอ่านรูปภาพได้'
                                  );
                                } finally {
                                  setUploadingModuleImage(false);
                                }
                              }}
                            />
                          </label>
                          {editingModule.imageUrl?.startsWith('data:image/') && (
                            <span className="text-[11px] font-semibold text-[#518E45]">
                              อัปโหลดรูปภาพจากเครื่องแล้ว
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          maxLength={1000}
                          value={
                            editingModule.imageUrl?.startsWith('data:image/')
                              ? ''
                              : editingModule.imageUrl || ''
                          }
                          onChange={(e) =>
                            setEditingModule({
                              ...editingModule,
                              imageUrl: e.target.value,
                            })
                          }
                          placeholder="หรือวางลิงก์รูปภาพ (https://...) กรณีไม่ใช้อัปโหลดไฟล์"
                          className="w-full px-3 py-1.5 bg-white border border-[#518E45]/40 rounded-lg text-xs"
                        />
                        <p className="text-[11px] text-[#20372F]/70">
                          รองรับไฟล์ JPG, PNG, WebP จากคอมพิวเตอร์หรือมือถือ
                        </p>
                        {moduleImageError && (
                          <p className="text-[11px] text-red-700 font-medium">
                            {moduleImageError}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="sm:col-span-2 bg-[#F9F6EB] p-4 rounded-xl border border-[#518E45]/30 space-y-2">
                    <label className="block text-xs font-semibold text-[#20372F] flex items-center gap-1.5">
                      <PlayCircle className="w-4 h-4 text-[#518E45]" />
                      <span>ลิงก์วิดีโอ YouTube สำหรับอบรมเบื้องต้น (เล่นได้โดยไม่ต้องลงชื่อเข้าใช้)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={800}
                      value={editingModule.youtubeUrl || ''}
                      onChange={(e) =>
                        setEditingModule({
                          ...editingModule,
                          youtubeUrl: e.target.value,
                        })
                      }
                      placeholder="วางลิงก์ YouTube เช่น https://www.youtube.com/watch?v=... หรือ https://youtu.be/... หรือโค้ด Embed"
                      className="w-full px-3 py-2 bg-white border border-[#518E45]/40 rounded-lg text-sm font-mono"
                    />
                    <p className="text-[11px] text-[#20372F]/75">
                      รองรับทุกรูปแบบลิงก์ YouTube (watch?v=, youtu.be, Shorts, Live หรือ iframe embed) — แนะนำตั้งค่าวิดีโอเป็น &quot;สาธารณะ&quot; หรือ &quot;ไม่แสดงในรายการ&quot; และเปิดอนุญาตการฝัง (Allow embedding) เพื่อให้นักท่องเที่ยวเล่นได้ทันทีโดยไม่ต้องลงชื่อเข้าใช้ YouTube
                    </p>
                    {editingModule.youtubeUrl &&
                      editingModule.youtubeUrl.trim().length > 0 && (
                        <p
                          className={`text-[11px] font-medium ${
                            extractYouTubeVideoId(editingModule.youtubeUrl)
                              ? 'text-[#518E45]'
                              : 'text-red-700'
                          }`}
                        >
                          {extractYouTubeVideoId(editingModule.youtubeUrl)
                            ? `พบวิดีโอ YouTube รหัส: ${extractYouTubeVideoId(
                                editingModule.youtubeUrl
                              )} (จะแสดงตัวเล่นวิดีโอในบทเรียนทันที)`
                            : 'รูปแบบลิงก์ YouTube ไม่ถูกต้อง กรุณาวางลิงก์ watch?v= หรือ youtu.be/'}
                        </p>
                      )}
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
                    <p className="text-xs text-[#518E45] flex flex-wrap items-center gap-2">
                      <span>
                        ลำดับที่ {m.order} · {m.category}
                      </span>
                      {m.youtubeUrl && extractYouTubeVideoId(m.youtubeUrl) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#20372F] text-[#F1CA30] text-[10px] font-semibold">
                          <PlayCircle className="w-3 h-3" />
                          <span>มีวิดีโอ YouTube</span>
                        </span>
                      )}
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
                          title: 'ยืนยันการลบบทเรียนถาวร',
                          description: `ต้องการลบบทเรียน "${m.title}" ออกจากฐานข้อมูลอย่างถาวรใช่หรือไม่? บทเรียนที่ลบแล้วจะไม่ถูกนำกลับมาเมื่อซิงค์ข้อมูล`,
                          confirmLabel: 'ลบบทเรียนถาวร',
                          isDanger: true,
                          action: async () => {
                            await deleteLearningModuleOfficer(m.id, user.uid);
                            if (editingModule?.id === m.id) {
                              setEditingModule(null);
                            }
                            await onRefreshAll();
                            await loadCollectionStats();
                            setFeedback({
                              type: 'success',
                              text: `ลบบทเรียน "${m.title}" ออกจากระบบถาวรเรียบร้อยแล้ว`,
                            });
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
              {modules.length === 0 && (
                <div className="bg-white border border-dashed border-[#518E45]/45 rounded-xl p-8 text-center space-y-2">
                  <p className="font-serif font-semibold text-base text-[#20372F]">
                    ยังไม่มีบทเรียนในห้องเรียนรู้การท่องเที่ยวเชิงนิเวศน์
                  </p>
                  <p className="text-xs text-[#20372F]/70">
                    บทเรียนที่ลบแล้วจะไม่กลับมาอัตโนมัติ คุณสามารถกด &ldquo;เพิ่มบทเรียนใหม่&rdquo; เพื่อจัดโครงสร้างบทเรียนตามต้องการได้ทันที
                  </p>
                </div>
              )}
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
                        <div className="flex items-center gap-3">
                          {editingEcology.imageUrl.startsWith('data:image/') && (
                            <button
                              type="button"
                              onClick={() =>
                                setCropperState({
                                  target: 'ecology',
                                  imageSrc: editingEcology.imageUrl!,
                                  title: 'ครอปและจัดองค์ประกอบรูปภาพสิ่งมีชีวิต',
                                  recommendedPresetId: '16:10',
                                  maxWidth: 1080,
                                  maxChars: 320000,
                                  outputMode: 'dataUrl',
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-[#20372F] hover:text-[#518E45] font-semibold"
                            >
                              <Crop className="w-3.5 h-3.5" />
                              <span>ครอป / ปรับภาพ</span>
                            </button>
                          )}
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
                        </div>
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
                              ? 'กำลังโหลดรูปภาพ...'
                              : 'อัปโหลดและครอปรูปสิ่งมีชีวิต'}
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
                                const rawDataUrl =
                                  await readImageFileAsDataUrl(file);
                                setCropperState({
                                  target: 'ecology',
                                  imageSrc: rawDataUrl,
                                  title: 'ครอปและจัดองค์ประกอบรูปภาพสิ่งมีชีวิต',
                                  recommendedPresetId: '16:10',
                                  maxWidth: 1080,
                                  maxChars: 320000,
                                  outputMode: 'dataUrl',
                                });
                              } catch (err) {
                                setEcologyImageError(
                                  err instanceof Error
                                    ? err.message
                                    : 'ไม่สามารถอ่านรูปภาพได้'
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

        {/* ─── TAB 3.7: MANAGE NATURE HANDBOOK ITEMS ───────────────────────── */}
        {activeTab === 'handbook' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif font-semibold text-lg text-[#20372F]">
                  คู่มือห้องเรียนธรรมชาติ ({handbookItems.length} รายการ)
                </h3>
                <p className="text-xs text-[#20372F]/75">
                  เพิ่ม ลด หรือแก้ไขเนื้อหาการเตรียมตัว การดำรงชีพในป่า และเช็กลิสต์ก่อนออกเดินหน้าเว็บไซต์ (ส่วนปฐมพยาบาลถูกย้ายไปรวมไว้ที่แถบ “การปฐมพยาบาล” แล้ว)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('firstaid')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F9F6EB] border border-[#518E45]/40 text-[#20372F] text-xs font-semibold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors whitespace-nowrap"
                >
                  <HeartPulse className="w-4 h-4 text-[#518E45]" />
                  <span>ไปหน้าจัดการแถบการปฐมพยาบาล (2 ส่วน)</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNewHandbookItem()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มรายการคู่มือใหม่</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white border border-[#518E45]/30 rounded-xl w-fit">
              {(
                [
                  ['all', 'ทั้งหมด'],
                  ['prep', HANDBOOK_CATEGORY_LABELS.prep],
                  ['firstaid', HANDBOOK_CATEGORY_LABELS.firstaid],
                  ['survival', HANDBOOK_CATEGORY_LABELS.survival],
                  ['checklist', HANDBOOK_CATEGORY_LABELS.checklist],
                ] as const
              ).map(([catKey, catLabel]) => (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setHandbookCategoryFilter(catKey)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    handbookCategoryFilter === catKey
                      ? 'bg-[#518E45] text-white'
                      : 'text-[#20372F] hover:bg-[#F9F6EB]'
                  }`}
                >
                  {catLabel}
                </button>
              ))}
            </div>

            {editingHandbook && (
              <form
                onSubmit={handleSaveHandbookItem}
                className="bg-white border border-[#518E45]/40 rounded-xl p-6 space-y-4 shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#518E45]" />
                    <h4 className="font-serif font-semibold text-base text-[#20372F]">
                      เพิ่ม / แก้ไขรายการคู่มือห้องเรียนธรรมชาติ
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingHandbook(null)}
                    className="text-xs text-stone-500 hover:text-[#20372F]"
                  >
                    ปิดฟอร์ม
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      หมวดหมู่ *
                    </label>
                    <select
                      value={editingHandbook.category}
                      onChange={(e) =>
                        setEditingHandbook({
                          ...editingHandbook,
                          category: e.target.value as NatureHandbookCategory,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    >
                      {(Object.keys(HANDBOOK_CATEGORY_LABELS) as NatureHandbookCategory[]).map(
                        (k) => (
                          <option key={k} value={k}>
                            {HANDBOOK_CATEGORY_LABELS[k]}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      ลำดับที่แสดง
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      required
                      value={editingHandbook.order}
                      onChange={(e) =>
                        setEditingHandbook({
                          ...editingHandbook,
                          order: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      หัวข้อคู่มือ / รายการเช็กลิสต์ *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={editingHandbook.title}
                      onChange={(e) =>
                        setEditingHandbook({
                          ...editingHandbook,
                          title: e.target.value,
                        })
                      }
                      placeholder="เช่น น้ำดื่มและอาหารกลางวันแบบไร้ขยะ"
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      รายละเอียดคำแนะนำ (ถ้าเป็นหมวดเช็กลิสต์ สามารถเว้นว่างได้)
                    </label>
                    <textarea
                      rows={3}
                      maxLength={2500}
                      value={editingHandbook.detail}
                      onChange={(e) =>
                        setEditingHandbook({
                          ...editingHandbook,
                          detail: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>

                  {/* Optional Small Illustrative Photo Upload */}
                  <div className="sm:col-span-3 bg-[#F9F6EB] p-4 rounded-xl border border-[#518E45]/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <label className="block text-xs font-bold text-[#20372F]">
                          รูปภาพประกอบขนาดเล็ก (ไม่บังคับ — อัปโหลดจากเครื่องได้เลย)
                        </label>
                        <p className="text-[11px] text-[#20372F]/75">
                          ช่วยให้เห็นภาพอุปกรณ์หรือวิธีการปฏิบัติชัดเจนขึ้น (แสดงขนาดเล็กบนการ์ดคู่มือ)
                        </p>
                      </div>
                      {editingHandbook.imageUrl && (
                        <div className="flex items-center gap-3">
                          {editingHandbook.imageUrl.startsWith('data:image/') && (
                            <button
                              type="button"
                              onClick={() =>
                                setCropperState({
                                  target: 'handbook',
                                  imageSrc: editingHandbook.imageUrl!,
                                  title: 'ครอปและจัดองค์ประกอบรูปประกอบคู่มือ',
                                  recommendedPresetId: '3:2',
                                  maxWidth: 720,
                                  maxChars: 220000,
                                  outputMode: 'dataUrl',
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-[#20372F] hover:text-[#518E45] font-semibold"
                            >
                              <Crop className="w-3.5 h-3.5" />
                              <span>ครอป / ปรับภาพ</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingHandbook({
                                ...editingHandbook,
                                imageUrl: '',
                              })
                            }
                            className="text-[11px] text-red-700 hover:underline font-medium"
                          >
                            ลบรูปภาพปัจจุบัน
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                      {editingHandbook.imageUrl ? (
                        <div className="w-36 h-24 rounded-lg overflow-hidden border border-[#518E45]/40 bg-white shrink-0">
                          <SafeImage
                            src={editingHandbook.imageUrl}
                            alt={editingHandbook.title || 'ตัวอย่างรูปประกอบคู่มือ'}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="w-36 h-24 rounded-lg border border-dashed border-[#518E45]/40 bg-white flex flex-col items-center justify-center text-[10px] text-[#20372F]/55 shrink-0">
                          <ImagePlus className="w-5 h-5 mb-1 text-[#518E45]/60" />
                          <span>ยังไม่มีรูป</span>
                        </div>
                      )}

                      <div className="flex-1 space-y-1.5 w-full">
                        <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors cursor-pointer">
                          <ImagePlus className="w-4 h-4" />
                          <span>
                            {uploadingHandbookImage
                              ? 'กำลังโหลดรูปภาพ...'
                              : editingHandbook.imageUrl
                              ? 'เปลี่ยนและครอปรูปประกอบ'
                              : 'อัปโหลดและครอปรูปประกอบ'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingHandbookImage}
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              setHandbookImageError(null);
                              setUploadingHandbookImage(true);
                              try {
                                const rawDataUrl =
                                  await readImageFileAsDataUrl(file);
                                setCropperState({
                                  target: 'handbook',
                                  imageSrc: rawDataUrl,
                                  title: 'ครอปและจัดองค์ประกอบรูปประกอบคู่มือ',
                                  recommendedPresetId: '3:2',
                                  maxWidth: 720,
                                  maxChars: 220000,
                                  outputMode: 'dataUrl',
                                });
                              } catch (err) {
                                setHandbookImageError(
                                  err instanceof Error
                                    ? err.message
                                    : 'ไม่สามารถอ่านรูปภาพได้'
                                );
                              } finally {
                                setUploadingHandbookImage(false);
                              }
                            }}
                          />
                        </label>
                        <p className="text-[11px] text-[#20372F]/70">
                          รองรับไฟล์ JPG, PNG, WebP (ระบบย่อขนาดให้อัตโนมัติ)
                        </p>
                        {handbookImageError && (
                          <p className="text-[11px] text-red-700 font-medium">
                            {handbookImageError}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingHandbook(null)}
                    className="px-4 py-2 bg-stone-100 text-[#20372F] text-xs font-medium rounded-lg"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={savingHandbook || uploadingHandbookImage}
                    className="px-5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg disabled:opacity-50"
                  >
                    {savingHandbook ? 'กำลังบันทึก...' : 'บันทึกรายการคู่มือ'}
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {handbookItems
                .filter(
                  (item) =>
                    handbookCategoryFilter === 'all' ||
                    item.category === handbookCategoryFilter
                )
                .map((item) => (
                  <div
                    key={item.id}
                    className="bg-white border border-[#518E45]/30 rounded-xl p-5 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <p className="text-[11px] font-semibold text-[#518E45]">
                          {HANDBOOK_CATEGORY_LABELS[item.category]} · ลำดับ {item.order}
                        </p>
                        <h4 className="font-serif font-semibold text-base text-[#20372F]">
                          {item.title}
                        </h4>
                        {item.detail && (
                          <p className="text-xs text-stone-600 leading-relaxed whitespace-pre-line">
                            {item.detail}
                          </p>
                        )}
                      </div>
                      {item.imageUrl && (
                        <div className="w-20 h-20 rounded-lg overflow-hidden border border-[#518E45]/30 bg-[#F9F6EB] shrink-0">
                          <SafeImage
                            src={item.imageUrl}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 pt-3 border-t border-stone-100">
                      <button
                        type="button"
                        onClick={() => {
                          setHandbookImageError(null);
                          setEditingHandbook({ ...item });
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-[#F9F6EB] border border-[#518E45]/30 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F1CA30]/25"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>แก้ไข</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            title: 'ยืนยันการลบรายการคู่มือ',
                            description: `ต้องการลบ "${item.title}" ออกจากคู่มือห้องเรียนธรรมชาติใช่หรือไม่?`,
                            confirmLabel: 'ลบรายการ',
                            isDanger: true,
                            action: async () => {
                              await deleteHandbookItemOfficer(item.id, user.uid);
                              await onRefreshAll();
                            },
                          })
                        }
                        className="p-1.5 text-stone-500 hover:text-red-700"
                        aria-label="ลบรายการคู่มือ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ─── TAB 3.75: MANAGE TWO-PART FIRST AID (BAG CALLOUT + TOPICS) ──── */}
        {activeTab === 'firstaid' && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif font-semibold text-lg text-[#20372F] flex items-center gap-2">
                  <HeartPulse className="w-5 h-5 text-[#518E45]" />
                  <span>จัดการการปฐมพยาบาลเบื้องต้น (แบ่ง 2 ส่วน)</span>
                </h3>
                <p className="text-xs text-[#20372F]/75">
                  ส่วนที่ 1 ตั้งค่ารูปกระเป๋ายาและอุปกรณ์ที่โยงจุดจากกระเป๋ายา · ส่วนที่ 2 ตั้งค่าหัวข้อและขั้นตอนการปฐมพยาบาลพร้อมรูปภาพ
                </p>
              </div>
            </div>

            {/* ── Part 1A: Central First-Aid Bag Config ─────────────────────── */}
            <form
              onSubmit={handleSaveFirstAidBagConfig}
              className="bg-white border border-[#518E45]/35 rounded-xl p-6 space-y-4 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
                <div>
                  <h4 className="font-serif font-semibold text-base text-[#20372F]">
                    ส่วนที่ 1 · ภาพกระเป๋ายาตรงกลาง &amp; หัวข้อแผนภาพอุปกรณ์
                  </h4>
                  <p className="text-[11px] text-[#20372F]/70">
                    อัปโหลดภาพกระเป๋ายาของอุทยานฯ เพื่อให้รายการอุปกรณ์ด้านล่างโยงเส้นจุดชี้มาที่ตำแหน่งในกระเป๋านี้
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingBagConfig || uploadingBagImage}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#518E45] hover:text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {savingBagConfig ? 'กำลังบันทึก...' : 'บันทึกกระเป๋ายาหลัก'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 space-y-2.5">
                  <div className="w-full aspect-[4/3] rounded-xl overflow-hidden border-2 border-[#20372F]/75 bg-[#162721]">
                    <SafeImage
                      src={bagDraft.bagImageUrl}
                      alt={bagDraft.title || 'ภาพกระเป๋ายาปฐมพยาบาล'}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors cursor-pointer">
                      <ImagePlus className="w-4 h-4" />
                      <span>
                        {uploadingBagImage
                          ? 'กำลังโหลดรูปภาพ...'
                          : 'อัปโหลดและครอปภาพกระเป๋ายา'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingBagImage}
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setBagImageError(null);
                          setUploadingBagImage(true);
                          try {
                            const rawDataUrl = await readImageFileAsDataUrl(file);
                            setCropperState({
                              target: 'firstAidBag',
                              imageSrc: rawDataUrl,
                              title: 'ครอปภาพกระเป๋ายาปฐมพยาบาลตรงกลาง',
                              recommendedPresetId: '4:3',
                              maxWidth: 960,
                              maxChars: 240000,
                              outputMode: 'dataUrl',
                            });
                          } catch (err) {
                            setBagImageError(
                              err instanceof Error
                                ? err.message
                                : 'ไม่สามารถอ่านรูปภาพได้'
                            );
                          } finally {
                            setUploadingBagImage(false);
                          }
                        }}
                      />
                    </label>
                    {bagDraft.bagImageUrl?.startsWith('data:image/') && (
                      <button
                        type="button"
                        onClick={() =>
                          setCropperState({
                            target: 'firstAidBag',
                            imageSrc: bagDraft.bagImageUrl,
                            title: 'ครอปภาพกระเป๋ายาปฐมพยาบาลตรงกลาง',
                            recommendedPresetId: '4:3',
                            maxWidth: 960,
                            maxChars: 240000,
                            outputMode: 'dataUrl',
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/35 rounded-lg text-xs font-semibold text-[#20372F]"
                      >
                        <Crop className="w-3.5 h-3.5" />
                        <span>ครอปภาพเดิม</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setBagDraft((prev) => ({
                          ...prev,
                          bagImageUrl: DEFAULT_FIRST_AID_BAG_CONFIG.bagImageUrl,
                        }))
                      }
                      className="text-[11px] text-[#518E45] hover:underline font-medium"
                    >
                      ใช้ภาพกระเป๋ายามาตรฐาน
                    </button>
                  </div>
                  {bagImageError && (
                    <p className="text-[11px] text-red-700 font-medium">
                      {bagImageError}
                    </p>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      หัวข้อแผนภาพกระเป๋ายา *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={bagDraft.title}
                      onChange={(e) =>
                        setBagDraft({ ...bagDraft, title: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      คำอธิบายย่อยใต้หัวข้อ
                    </label>
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={bagDraft.subtitle}
                      onChange={(e) =>
                        setBagDraft({ ...bagDraft, subtitle: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#20372F] mb-1">
                      หรือระบุ URL รูปภาพกระเป๋ายา (กรณีไม่ได้อัปโหลดไฟล์)
                    </label>
                    <input
                      type="text"
                      maxLength={1000}
                      value={
                        bagDraft.bagImageUrl?.startsWith('data:image/')
                          ? ''
                          : bagDraft.bagImageUrl || ''
                      }
                      onChange={(e) =>
                        setBagDraft({ ...bagDraft, bagImageUrl: e.target.value })
                      }
                      placeholder="/assets/firstaid/kit-bag.jpg หรือ https://..."
                      className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs"
                    />
                  </div>
                </div>
              </div>
            </form>

            {/* ── Part 1B: First-Aid Equipment Items & Pin Picker ───────────── */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-serif font-semibold text-base text-[#20372F]">
                    รายการอุปกรณ์ที่โยงจุดจากกระเป๋ายา ({firstAidEquipment.length} ชิ้น)
                  </h4>
                  <p className="text-xs text-[#20372F]/75">
                    คลิกบนภาพกระเป๋ายาในฟอร์มแก้ไขเพื่อกำหนดตำแหน่งปลายเส้นที่โยงมายังอุปกรณ์แต่ละชิ้น
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewFirstAidEquipment}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มอุปกรณ์ปฐมพยาบาล</span>
                </button>
              </div>

              {editingFirstAidEquipment && (
                <form
                  onSubmit={handleSaveFirstAidEquipment}
                  className="bg-white border border-[#518E45]/40 rounded-xl p-6 space-y-5 shadow-xs"
                >
                  <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                    <h5 className="font-serif font-semibold text-base text-[#20372F]">
                      เพิ่ม / แก้ไขอุปกรณ์ปฐมพยาบาลและจุดโยงจากกระเป๋ายา
                    </h5>
                    <button
                      type="button"
                      onClick={() => setEditingFirstAidEquipment(null)}
                      className="text-xs text-stone-500 hover:text-[#20372F]"
                    >
                      ปิดฟอร์ม
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-6 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-[#20372F] mb-1">
                            ชื่ออุปกรณ์ *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={160}
                            value={editingFirstAidEquipment.name}
                            onChange={(e) =>
                              setEditingFirstAidEquipment({
                                ...editingFirstAidEquipment,
                                name: e.target.value,
                              })
                            }
                            placeholder="เช่น น้ำเกลือล้างแผล"
                            className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#20372F] mb-1">
                            ลำดับแสดง
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={999}
                            required
                            value={editingFirstAidEquipment.order}
                            onChange={(e) =>
                              setEditingFirstAidEquipment({
                                ...editingFirstAidEquipment,
                                order: Number(e.target.value),
                              })
                            }
                            className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#20372F] mb-1">
                          ตำแหน่งการจัดวางรอบกระเป๋ายา (Desktop)
                        </label>
                        <select
                          value={editingFirstAidEquipment.placement}
                          onChange={(e) =>
                            setEditingFirstAidEquipment({
                              ...editingFirstAidEquipment,
                              placement: e.target
                                .value as FirstAidEquipmentPlacement,
                            })
                          }
                          className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                        >
                          {(
                            Object.keys(
                              EQUIPMENT_PLACEMENT_LABELS
                            ) as FirstAidEquipmentPlacement[]
                          ).map((key) => (
                            <option key={key} value={key}>
                              {EQUIPMENT_PLACEMENT_LABELS[key]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#20372F] mb-1">
                          คำอธิบายสรรพคุณ / วิธีใช้งาน *
                        </label>
                        <textarea
                          rows={2}
                          required
                          maxLength={600}
                          value={editingFirstAidEquipment.detail}
                          onChange={(e) =>
                            setEditingFirstAidEquipment({
                              ...editingFirstAidEquipment,
                              detail: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                        />
                      </div>

                      {/* Equipment Icon Image Upload */}
                      <div className="bg-[#F9F6EB] p-4 rounded-xl border border-[#518E45]/35 space-y-2.5">
                        <label className="block text-xs font-bold text-[#20372F]">
                          รูปภาพอุปกรณ์ปฐมพยาบาล
                        </label>
                        <div className="flex items-center gap-3">
                          <div className="w-16 h-16 rounded-lg overflow-hidden border border-[#518E45]/35 bg-white p-1 shrink-0 flex items-center justify-center">
                            {editingFirstAidEquipment.imageUrl ? (
                              <SafeImage
                                src={editingFirstAidEquipment.imageUrl}
                                alt={editingFirstAidEquipment.name || 'ตัวอย่างอุปกรณ์'}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <HeartPulse className="w-6 h-6 text-[#518E45]/50" />
                            )}
                          </div>
                          <div className="flex-1 space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-lg hover:bg-[#518E45] hover:text-white cursor-pointer">
                                <ImagePlus className="w-3.5 h-3.5" />
                                <span>
                                  {uploadingFirstAidEquipImage
                                    ? 'กำลังโหลด...'
                                    : 'อัปโหลดและครอปรูปอุปกรณ์'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={uploadingFirstAidEquipImage}
                                  className="sr-only"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!file) return;
                                    setFirstAidEquipImageError(null);
                                    setUploadingFirstAidEquipImage(true);
                                    try {
                                      const rawDataUrl =
                                        await readImageFileAsDataUrl(file);
                                      setCropperState({
                                        target: 'firstAidEquip',
                                        imageSrc: rawDataUrl,
                                        title: 'ครอปภาพอุปกรณ์ปฐมพยาบาล',
                                        recommendedPresetId: '1:1',
                                        maxWidth: 420,
                                        maxChars: 75000,
                                        outputMode: 'dataUrl',
                                      });
                                    } catch (err) {
                                      setFirstAidEquipImageError(
                                        err instanceof Error
                                          ? err.message
                                          : 'ไม่สามารถอ่านรูปภาพได้'
                                      );
                                    } finally {
                                      setUploadingFirstAidEquipImage(false);
                                    }
                                  }}
                                />
                              </label>
                              {editingFirstAidEquipment.imageUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingFirstAidEquipment({
                                      ...editingFirstAidEquipment,
                                      imageUrl: '',
                                    })
                                  }
                                  className="text-[11px] text-red-700 hover:underline font-medium"
                                >
                                  ลบรูป
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              maxLength={1000}
                              value={
                                editingFirstAidEquipment.imageUrl?.startsWith(
                                  'data:image/'
                                )
                                  ? ''
                                  : editingFirstAidEquipment.imageUrl || ''
                              }
                              onChange={(e) =>
                                setEditingFirstAidEquipment({
                                  ...editingFirstAidEquipment,
                                  imageUrl: e.target.value,
                                })
                              }
                              placeholder="หรือวาง URL รูปภาพอุปกรณ์ (https://...)"
                              className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/40 rounded-lg text-xs"
                            />
                            {firstAidEquipImageError && (
                              <p className="text-[11px] text-red-700 font-medium">
                                {firstAidEquipImageError}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Interactive Click-on-Bag Pin Picker */}
                    <div className="lg:col-span-6 bg-[#F9F6EB] p-4 rounded-xl border border-[#518E45]/35 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#20372F] flex items-center gap-1.5">
                          <Crosshair className="w-4 h-4 text-[#518E45]" />
                          <span>คลิกบนภาพกระเป๋ายาเพื่อกำหนดจุดโยงเส้น</span>
                        </p>
                        <span className="font-mono text-xs font-semibold text-[#518E45] tabular-nums">
                          X {editingFirstAidEquipment.anchorX}% · Y{' '}
                          {editingFirstAidEquipment.anchorY}%
                        </span>
                      </div>

                      <div
                        role="button"
                        tabIndex={0}
                        aria-label="คลิกเพื่อเลือกจุดตำแหน่งบนกระเป๋ายา"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          if (rect.width <= 0 || rect.height <= 0) return;
                          const xPct =
                            Math.round(
                              Math.min(
                                100,
                                Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)
                              ) * 10
                            ) / 10;
                          const yPct =
                            Math.round(
                              Math.min(
                                100,
                                Math.max(0, ((e.clientY - rect.top) / rect.height) * 100)
                              ) * 10
                            ) / 10;
                          setEditingFirstAidEquipment({
                            ...editingFirstAidEquipment,
                            anchorX: xPct,
                            anchorY: yPct,
                          });
                        }}
                        className="relative w-full rounded-xl overflow-hidden border-2 border-[#20372F] bg-[#162721] cursor-crosshair select-none"
                      >
                        <img
                          src={bagDraft.bagImageUrl}
                          alt={bagDraft.title}
                          className="w-full h-auto block pointer-events-none"
                        />
                        {firstAidEquipment
                          .filter((x) => x.id !== editingFirstAidEquipment.id)
                          .map((other, idx) => (
                            <span
                              key={`ref-pin-${other.id}`}
                              title={other.name}
                              style={{
                                left: `${other.anchorX}%`,
                                top: `${other.anchorY}%`,
                              }}
                              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white/80 text-[#20372F] border border-[#20372F]/60 text-[10px] font-mono font-semibold flex items-center justify-center"
                            >
                              {idx + 1}
                            </span>
                          ))}
                        <span
                          style={{
                            left: `${editingFirstAidEquipment.anchorX}%`,
                            top: `${editingFirstAidEquipment.anchorY}%`,
                          }}
                          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#F1CA30] text-[#20372F] border-2 border-[#20372F] ring-4 ring-[#F1CA30]/50 flex items-center justify-center shadow-lg z-20"
                        >
                          <Crosshair className="w-4 h-4" />
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-[#20372F] mb-1">
                            พิกัดแนวนอน X (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={editingFirstAidEquipment.anchorX}
                            onChange={(e) =>
                              setEditingFirstAidEquipment({
                                ...editingFirstAidEquipment,
                                anchorX: Math.min(
                                  100,
                                  Math.max(0, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/40 rounded-lg text-xs font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#20372F] mb-1">
                            พิกัดแนวตั้ง Y (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={editingFirstAidEquipment.anchorY}
                            onChange={(e) =>
                              setEditingFirstAidEquipment({
                                ...editingFirstAidEquipment,
                                anchorY: Math.min(
                                  100,
                                  Math.max(0, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-[#518E45]/40 rounded-lg text-xs font-mono tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-stone-200">
                    <button
                      type="button"
                      onClick={() => setEditingFirstAidEquipment(null)}
                      className="px-4 py-2 bg-stone-100 text-[#20372F] text-xs font-medium rounded-lg"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      disabled={savingFirstAidEquipment || uploadingFirstAidEquipImage}
                      className="px-5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg disabled:opacity-50"
                    >
                      {savingFirstAidEquipment
                        ? 'กำลังบันทึก...'
                        : 'บันทึกอุปกรณ์ปฐมพยาบาล'}
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[...firstAidEquipment]
                  .sort((a, b) => a.order - b.order)
                  .map((eq) => (
                    <div
                      key={eq.id}
                      className="bg-white border border-[#518E45]/30 rounded-xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-14 h-14 rounded-lg bg-[#F9F6EB] border border-[#518E45]/25 p-1 shrink-0 overflow-hidden flex items-center justify-center">
                          {eq.imageUrl ? (
                            <SafeImage
                              src={eq.imageUrl}
                              alt={eq.name}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <HeartPulse className="w-6 h-6 text-[#518E45]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="font-mono text-[11px] font-semibold text-[#518E45] tabular-nums">
                            จุดที่ {eq.order} · {EQUIPMENT_PLACEMENT_LABELS[eq.placement]} ({eq.anchorX}%, {eq.anchorY}%)
                          </p>
                          <h5 className="font-serif font-semibold text-sm text-[#20372F]">
                            {eq.name}
                          </h5>
                          <p className="text-xs text-stone-600 line-clamp-2">
                            {eq.detail}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-stone-100">
                        <button
                          type="button"
                          onClick={() => {
                            setFirstAidEquipImageError(null);
                            setEditingFirstAidEquipment({ ...eq });
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-[#F9F6EB] border border-[#518E45]/30 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F1CA30]/25"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>แก้ไข</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'ยืนยันการลบอุปกรณ์ปฐมพยาบาล',
                              description: `ต้องการลบ "${eq.name}" ออกจากแผนภาพกระเป๋ายาอย่างถาวรใช่หรือไม่?`,
                              confirmLabel: 'ลบอุปกรณ์',
                              isDanger: true,
                              action: async () => {
                                await deleteFirstAidEquipmentOfficer(
                                  eq.id,
                                  user.uid
                                );
                                await onRefreshAll();
                                await loadCollectionStats();
                              },
                            })
                          }
                          className="p-1.5 text-stone-500 hover:text-red-700"
                          aria-label="ลบอุปกรณ์"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {/* ── Part 2: First-Aid Topics & Multi-Step Photo Guides ────────── */}
            <div className="border-t border-[#518E45]/25 pt-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-serif font-semibold text-base text-[#20372F]">
                    ส่วนที่ 2 · หัวข้อและขั้นตอนการปฐมพยาบาล ({firstAidTopics.length} หัวข้อ)
                  </h4>
                  <p className="text-xs text-[#20372F]/75">
                    สร้างและจัดลำดับหัวข้อสถานการณ์ พร้อมใส่รูปภาพประกอบและคำอธิบายได้ในทุกขั้นตอน (สูงสุด 10 ขั้นตอน/หัวข้อ)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewFirstAidTopic}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มหัวข้อการปฐมพยาบาล</span>
                </button>
              </div>

              {editingFirstAidTopic && (
                <form
                  onSubmit={handleSaveFirstAidTopic}
                  className="bg-white border border-[#518E45]/40 rounded-xl p-6 space-y-5 shadow-xs"
                >
                  <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                    <h5 className="font-serif font-semibold text-base text-[#20372F]">
                      เพิ่ม / แก้ไขหัวข้อและขั้นตอนการปฐมพยาบาล
                    </h5>
                    <button
                      type="button"
                      onClick={() => setEditingFirstAidTopic(null)}
                      className="text-xs text-stone-500 hover:text-[#20372F]"
                    >
                      ปิดฟอร์ม
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#20372F] mb-1">
                        ลำดับหัวข้อ
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        required
                        value={editingFirstAidTopic.order}
                        onChange={(e) =>
                          setEditingFirstAidTopic({
                            ...editingFirstAidTopic,
                            order: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-mono tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-[#20372F] mb-1">
                        ชื่อหัวข้อการปฐมพยาบาล *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={editingFirstAidTopic.title}
                        onChange={(e) =>
                          setEditingFirstAidTopic({
                            ...editingFirstAidTopic,
                            title: e.target.value,
                          })
                        }
                        placeholder="เช่น ตะคริวและข้อเท้าแพลงระหว่างเดินป่า"
                        className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-[#20372F] mb-1">
                        คำอธิบายภาพรวมสถานการณ์
                      </label>
                      <textarea
                        rows={2}
                        maxLength={1500}
                        value={editingFirstAidTopic.summary}
                        onChange={(e) =>
                          setEditingFirstAidTopic({
                            ...editingFirstAidTopic,
                            summary: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-[#20372F] mb-1">
                        ข้อควรระวังพิเศษ / สัญญาณอันตราย (ถ้ามี)
                      </label>
                      <input
                        type="text"
                        maxLength={600}
                        value={editingFirstAidTopic.cautionNote || ''}
                        onChange={(e) =>
                          setEditingFirstAidTopic({
                            ...editingFirstAidTopic,
                            cautionNote: e.target.value,
                          })
                        }
                        placeholder="เช่น หากข้อเท้าบวมผิดรูปให้หยุดเดินและแจ้งเจ้าหน้าที่ทันที"
                        className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  {/* Dynamic Steps List */}
                  <div className="space-y-3 bg-[#F9F6EB] border border-[#518E45]/30 rounded-xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-bold text-[#20372F]">
                        ขั้นตอนการปฐมพยาบาล ({editingFirstAidTopic.steps.length}/10 ขั้นตอน)
                      </label>
                      {editingFirstAidTopic.steps.length < 10 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingFirstAidTopic({
                              ...editingFirstAidTopic,
                              steps: [
                                ...editingFirstAidTopic.steps,
                                {
                                  order: editingFirstAidTopic.steps.length + 1,
                                  title: '',
                                  description: '',
                                  imageUrl: '',
                                },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#518E45]/40 rounded-lg text-xs font-semibold text-[#518E45] hover:bg-[#518E45] hover:text-white transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>เพิ่มขั้นตอน</span>
                        </button>
                      )}
                    </div>

                    {firstAidStepImageError && (
                      <p className="text-[11px] text-red-700 font-medium">
                        {firstAidStepImageError}
                      </p>
                    )}

                    <div className="space-y-3">
                      {editingFirstAidTopic.steps.map((step, sIdx) => (
                        <div
                          key={`edit-step-${sIdx}`}
                          className="bg-white border border-[#518E45]/30 rounded-xl p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[#518E45] tabular-nums">
                              ขั้นตอนที่ {sIdx + 1}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={sIdx === 0}
                                onClick={() => {
                                  const next = [...editingFirstAidTopic.steps];
                                  [next[sIdx - 1], next[sIdx]] = [
                                    next[sIdx],
                                    next[sIdx - 1],
                                  ];
                                  setEditingFirstAidTopic({
                                    ...editingFirstAidTopic,
                                    steps: next,
                                  });
                                }}
                                className="p-1 text-stone-600 hover:text-[#20372F] disabled:opacity-30"
                                aria-label="เลื่อนขั้นตอนขึ้น"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  sIdx === editingFirstAidTopic.steps.length - 1
                                }
                                onClick={() => {
                                  const next = [...editingFirstAidTopic.steps];
                                  [next[sIdx + 1], next[sIdx]] = [
                                    next[sIdx],
                                    next[sIdx + 1],
                                  ];
                                  setEditingFirstAidTopic({
                                    ...editingFirstAidTopic,
                                    steps: next,
                                  });
                                }}
                                className="p-1 text-stone-600 hover:text-[#20372F] disabled:opacity-30"
                                aria-label="เลื่อนขั้นตอนลง"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              {editingFirstAidTopic.steps.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingFirstAidTopic({
                                      ...editingFirstAidTopic,
                                      steps: editingFirstAidTopic.steps.filter(
                                        (_, idx) => idx !== sIdx
                                      ),
                                    })
                                  }
                                  className="p-1 text-stone-500 hover:text-red-700"
                                  aria-label="ลบขั้นตอนนี้"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                            <div className="md:col-span-8 space-y-2.5">
                              <input
                                type="text"
                                required
                                maxLength={200}
                                value={step.title}
                                onChange={(e) => {
                                  const next = [...editingFirstAidTopic.steps];
                                  next[sIdx] = {
                                    ...next[sIdx],
                                    title: e.target.value,
                                  };
                                  setEditingFirstAidTopic({
                                    ...editingFirstAidTopic,
                                    steps: next,
                                  });
                                }}
                                placeholder={`หัวข้อขั้นตอนที่ ${sIdx + 1} *`}
                                className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-semibold"
                              />
                              <textarea
                                rows={3}
                                maxLength={1200}
                                value={step.description}
                                onChange={(e) => {
                                  const next = [...editingFirstAidTopic.steps];
                                  next[sIdx] = {
                                    ...next[sIdx],
                                    description: e.target.value,
                                  };
                                  setEditingFirstAidTopic({
                                    ...editingFirstAidTopic,
                                    steps: next,
                                  });
                                }}
                                placeholder="คำอธิบายวิธีปฏิบัติในขั้นตอนนี้..."
                                className="w-full px-3 py-2 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs"
                              />
                            </div>

                            <div className="md:col-span-4 space-y-2">
                              <div className="w-full aspect-[3/2] rounded-lg overflow-hidden border border-[#518E45]/35 bg-[#F9F6EB] flex items-center justify-center">
                                {step.imageUrl ? (
                                  <SafeImage
                                    src={step.imageUrl}
                                    alt={step.title || `รูปขั้นตอน ${sIdx + 1}`}
                                    className="w-full h-full object-contain bg-white"
                                  />
                                ) : (
                                  <span className="text-[11px] text-[#20372F]/55">
                                    ยังไม่มีรูปขั้นตอน
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#20372F] text-[#F1CA30] text-[11px] font-bold rounded-lg hover:bg-[#518E45] hover:text-white cursor-pointer">
                                  <ImagePlus className="w-3.5 h-3.5" />
                                  <span>
                                    {uploadingFirstAidStepIndex === sIdx
                                      ? 'กำลังโหลด...'
                                      : 'อัปโหลดรูปขั้นตอน'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    disabled={uploadingFirstAidStepIndex !== null}
                                    className="sr-only"
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      e.target.value = '';
                                      if (!file) return;
                                      setFirstAidStepImageError(null);
                                      setUploadingFirstAidStepIndex(sIdx);
                                      try {
                                        const rawDataUrl =
                                          await readImageFileAsDataUrl(file);
                                        setCropperState({
                                          target: 'firstAidStep',
                                          stepIndex: sIdx,
                                          imageSrc: rawDataUrl,
                                          title: `ครอปรูปขั้นตอนที่ ${sIdx + 1}`,
                                          recommendedPresetId: '3:2',
                                          maxWidth: 720,
                                          maxChars: 110000,
                                          outputMode: 'dataUrl',
                                        });
                                      } catch (err) {
                                        setFirstAidStepImageError(
                                          err instanceof Error
                                            ? err.message
                                            : 'ไม่สามารถอ่านรูปภาพได้'
                                        );
                                      } finally {
                                        setUploadingFirstAidStepIndex(null);
                                      }
                                    }}
                                  />
                                </label>
                                {step.imageUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = [
                                        ...editingFirstAidTopic.steps,
                                      ];
                                      next[sIdx] = {
                                        ...next[sIdx],
                                        imageUrl: '',
                                      };
                                      setEditingFirstAidTopic({
                                        ...editingFirstAidTopic,
                                        steps: next,
                                      });
                                    }}
                                    className="text-[11px] text-red-700 hover:underline font-medium"
                                  >
                                    ลบรูป
                                  </button>
                                )}
                              </div>
                              <input
                                type="text"
                                maxLength={1000}
                                value={
                                  step.imageUrl?.startsWith('data:image/')
                                    ? ''
                                    : step.imageUrl || ''
                                }
                                onChange={(e) => {
                                  const next = [...editingFirstAidTopic.steps];
                                  next[sIdx] = {
                                    ...next[sIdx],
                                    imageUrl: e.target.value,
                                  };
                                  setEditingFirstAidTopic({
                                    ...editingFirstAidTopic,
                                    steps: next,
                                  });
                                }}
                                placeholder="หรือวาง URL รูป (https://...)"
                                className="w-full px-2.5 py-1 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-[11px]"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-stone-200">
                    <button
                      type="button"
                      onClick={() => setEditingFirstAidTopic(null)}
                      className="px-4 py-2 bg-stone-100 text-[#20372F] text-xs font-medium rounded-lg"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      disabled={
                        savingFirstAidTopic || uploadingFirstAidStepIndex !== null
                      }
                      className="px-5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg disabled:opacity-50"
                    >
                      {savingFirstAidTopic
                        ? 'กำลังบันทึก...'
                        : 'บันทึกหัวข้อการปฐมพยาบาล'}
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[...firstAidTopics]
                  .sort((a, b) => a.order - b.order)
                  .map((topic) => (
                    <div
                      key={topic.id}
                      className="bg-white border border-[#518E45]/30 rounded-xl p-5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <p className="font-mono text-[11px] font-semibold text-[#518E45] tabular-nums">
                          ลำดับที่ {topic.order} · {topic.steps.length} ขั้นตอน
                        </p>
                        <h5 className="font-serif font-semibold text-base text-[#20372F]">
                          {topic.title}
                        </h5>
                        {topic.summary && (
                          <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">
                            {topic.summary}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pt-3 border-t border-stone-100">
                        <button
                          type="button"
                          onClick={() => {
                            setFirstAidStepImageError(null);
                            setEditingFirstAidTopic({
                              ...topic,
                              steps: topic.steps.map((s) => ({ ...s })),
                            });
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-[#F9F6EB] border border-[#518E45]/30 text-[#20372F] text-xs font-medium rounded-lg hover:bg-[#F1CA30]/25"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>แก้ไขหัวข้อและขั้นตอน</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'ยืนยันการลบหัวข้อการปฐมพยาบาล',
                              description: `ต้องการลบหัวข้อ "${topic.title}" และขั้นตอนทั้งหมดออกจากระบบถาวรใช่หรือไม่?`,
                              confirmLabel: 'ลบหัวข้อถาวร',
                              isDanger: true,
                              action: async () => {
                                await deleteFirstAidTopicOfficer(
                                  topic.id,
                                  user.uid
                                );
                                await onRefreshAll();
                                await loadCollectionStats();
                              },
                            })
                          }
                          className="p-1.5 text-stone-500 hover:text-red-700"
                          aria-label="ลบหัวข้อการปฐมพยาบาล"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* ─── TAB 3.8: MANAGE BOOKING PASS RULES & REGULATIONS ────────────── */}
        {activeTab === 'rules' && (
          <form onSubmit={handleSaveBookingRules} className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif font-semibold text-lg text-[#20372F] flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-[#518E45]" />
                  <span>ปรับปรุงกฎระเบียบและข้อบังคับสำหรับพิมพ์ใบจอง</span>
                </h3>
                <p className="text-xs text-[#20372F]/75">
                  ข้อมูลในหน้านี้จะแสดงโดยตรงบนใบยืนยันการจองเดินป่า (ทั้งหน้าพิมพ์และไฟล์ PDF ที่ส่งให้นักท่องเที่ยว)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRulesDraft(DEFAULT_BOOKING_RULES_CONFIG)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#518E45]/40 text-xs font-medium text-[#20372F] rounded-lg hover:bg-[#F9F6EB]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>คืนค่าเริ่มต้น</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRulesDraft((prev) => ({
                      ...prev,
                      rules: [
                        ...prev.rules,
                        { title: `ข้อ ${prev.rules.length + 1}`, detail: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#518E45] text-white text-xs font-semibold rounded-lg hover:bg-[#20372F]"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มข้อระเบียบ</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#518E45]/35 rounded-xl p-6 space-y-5 shadow-xs">
              <div>
                <label className="block text-xs font-semibold text-[#20372F] mb-1.5">
                  หัวข้อกรอบกฎระเบียบบนใบจอง *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={rulesDraft.headerTitle}
                  onChange={(e) =>
                    setRulesDraft({ ...rulesDraft, headerTitle: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-sm font-semibold text-[#20372F]"
                />
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-semibold text-[#20372F]">
                  รายการข้อบังคับและคำแนะนำ ({rulesDraft.rules.length} ข้อ)
                </label>
                {rulesDraft.rules.map((rule, rIdx) => (
                  <div
                    key={rIdx}
                    className="p-4 rounded-xl bg-[#F9F6EB] border border-[#518E45]/30 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-mono font-bold text-[#518E45]">
                        ข้อที่ {rIdx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={rIdx === 0}
                          onClick={() => {
                            const next = [...rulesDraft.rules];
                            [next[rIdx - 1], next[rIdx]] = [next[rIdx], next[rIdx - 1]];
                            setRulesDraft({ ...rulesDraft, rules: next });
                          }}
                          className="p-1 text-stone-600 hover:text-[#20372F] disabled:opacity-30"
                          aria-label="เลื่อนขึ้น"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={rIdx === rulesDraft.rules.length - 1}
                          onClick={() => {
                            const next = [...rulesDraft.rules];
                            [next[rIdx + 1], next[rIdx]] = [next[rIdx], next[rIdx + 1]];
                            setRulesDraft({ ...rulesDraft, rules: next });
                          }}
                          className="p-1 text-stone-600 hover:text-[#20372F] disabled:opacity-30"
                          aria-label="เลื่อนลง"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        {rulesDraft.rules.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRulesDraft({
                                ...rulesDraft,
                                rules: rulesDraft.rules.filter((_, i) => i !== rIdx),
                              })
                            }
                            className="p-1 text-stone-500 hover:text-red-700"
                            aria-label="ลบข้อนี้"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          required
                          maxLength={140}
                          value={rule.title}
                          onChange={(e) => {
                            const next = [...rulesDraft.rules];
                            next[rIdx] = { ...next[rIdx], title: e.target.value };
                            setRulesDraft({ ...rulesDraft, rules: next });
                          }}
                          placeholder="หัวข้อย่อย"
                          className="w-full px-3 py-2 bg-white border border-[#518E45]/40 rounded-lg text-xs font-semibold"
                        />
                      </div>
                      <div className="sm:col-span-8">
                        <textarea
                          rows={2}
                          required
                          maxLength={600}
                          value={rule.detail}
                          onChange={(e) => {
                            const next = [...rulesDraft.rules];
                            next[rIdx] = { ...next[rIdx], detail: e.target.value };
                            setRulesDraft({ ...rulesDraft, rules: next });
                          }}
                          placeholder="รายละเอียดข้อบังคับ..."
                          className="w-full px-3 py-2 bg-white border border-[#518E45]/40 rounded-lg text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#20372F] mb-1.5">
                  ข้อความท้ายกรอบกฎระเบียบ (เช่น อัตราค่าบริการเข้าอุทยานฯ)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={rulesDraft.feeFooterNote}
                  onChange={(e) =>
                    setRulesDraft({ ...rulesDraft, feeFooterNote: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 bg-[#F9F6EB] border border-[#518E45]/40 rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end pt-2 border-t border-stone-200">
                <button
                  type="submit"
                  disabled={savingRules}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-full hover:bg-[#518E45] hover:text-white transition-colors disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {savingRules
                      ? 'กำลังบันทึก...'
                      : 'บันทึกกฎระเบียบใบจองทั้งหมด'}
                  </span>
                </button>
              </div>
            </div>
          </form>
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

              <div className="p-4 bg-[#F9F6EB] border border-[#518E45]/30 rounded-lg space-y-3">
                <label className="block text-xs font-semibold text-[#20372F]">
                  วิธีที่ 1: เลือกและครอปไฟล์รูปภาพขึ้น Google Drive
                </label>
                <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-bold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors cursor-pointer">
                  <ImagePlus className="w-4 h-4" />
                  <span>
                    {selectedFile ? 'เลือกและครอปภาพใหม่' : 'เลือกรูปภาพเพื่อครอป'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setGalleryImageError(null);
                      try {
                        const rawDataUrl = await readImageFileAsDataUrl(file);
                        setSelectedFileSource({
                          src: rawDataUrl,
                          fileName: file.name,
                        });
                        setCropperState({
                          target: 'gallery',
                          imageSrc: rawDataUrl,
                          title: 'ครอปและจัดองค์ประกอบรูปภาพคลังภาพ',
                          recommendedPresetId: '4:3',
                          maxWidth: 1600,
                          maxChars: 1500000,
                          outputMode: 'file',
                          originalFileName: file.name,
                        });
                      } catch (err) {
                        setGalleryImageError(
                          err instanceof Error
                            ? err.message
                            : 'ไม่สามารถอ่านรูปภาพได้'
                        );
                      }
                    }}
                  />
                </label>

                {selectedFilePreview && selectedFile && (
                  <div className="flex items-center gap-3 pt-1">
                    <div className="w-28 aspect-[4/3] rounded-lg overflow-hidden border border-[#518E45]/40 bg-white shrink-0">
                      <img
                        src={selectedFilePreview}
                        alt="ตัวอย่างภาพที่ครอปแล้ว"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#20372F] truncate">
                        {selectedFile.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedFileSource && (
                          <button
                            type="button"
                            onClick={() =>
                              setCropperState({
                                target: 'gallery',
                                imageSrc: selectedFileSource.src,
                                title: 'ครอปและจัดองค์ประกอบรูปภาพคลังภาพ',
                                recommendedPresetId: '4:3',
                                maxWidth: 1600,
                                maxChars: 1500000,
                                outputMode: 'file',
                                originalFileName: selectedFileSource.fileName,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] text-[#20372F] hover:text-[#518E45] font-semibold"
                          >
                            <Crop className="w-3.5 h-3.5" />
                            <span>ครอปภาพใหม่</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFile(null);
                            setSelectedFilePreview(null);
                            setSelectedFileSource(null);
                          }}
                          className="text-[11px] text-red-700 hover:underline font-medium"
                        >
                          ล้างไฟล์
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {galleryImageError && (
                  <p className="text-[11px] text-red-700 font-medium">
                    {galleryImageError}
                  </p>
                )}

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
                            await deleteGalleryPhotoOfficer(item.id, user.uid);
                            await onRefreshAll();
                            await loadCollectionStats();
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

        {/* ─── TAB 10: BACKUP, SYNC & DISASTER RECOVERY ──────────────────────── */}
        {activeTab === 'backup' && (
          <div className="space-y-6">
            {/* 1. Live Database Status & Initial Seed Sync */}
            <div className="bg-white border border-[#518E45]/30 rounded-xl p-6 space-y-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
                <div className="space-y-1">
                  <h3 className="font-serif font-bold text-lg text-[#20372F] flex items-center gap-2">
                    <Database className="w-5 h-5 text-[#518E45]" />
                    <span>สถานะการจัดเก็บข้อมูลในฐานข้อมูลหลัก (Firestore) &amp; ซิงค์ข้อมูลปัจจุบัน</span>
                  </h3>
                  <p className="text-xs text-[#20372F]/75 leading-relaxed">
                    ตรวจสอบจำนวนข้อมูลที่บันทึกจริงอยู่ในฐานข้อมูล และซิงค์ข้อมูลปัจจุบันลงฐานข้อมูลเฉพาะหมวดที่ยังไม่มี โดยคงรายการที่แก้ไขและไม่นำรายการที่เคยลบถาวรกลับมา
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadCollectionStats()}
                    disabled={loadingStats}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F9F6EB] border border-[#518E45]/35 text-xs font-semibold text-[#20372F] rounded-lg hover:bg-[#518E45]/10 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#518E45] ${loadingStats ? 'animate-spin' : ''}`} />
                    <span>รีเฟรชสถานะ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSeedInitialData()}
                    disabled={seedingData}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90 disabled:opacity-50"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>
                      {seedingData
                        ? 'กำลังซิงค์ข้อมูลลงฐานข้อมูล...'
                        : 'ซิงค์ข้อมูลปัจจุบันลงฐานข้อมูล'}
                    </span>
                  </button>
                </div>
              </div>

              {loadingStats && !collectionStats ? (
                <p className="text-xs text-stone-500 py-4 text-center">
                  กำลังตรวจสอบสถานะเอกสารในฐานข้อมูล Firestore...
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {[
                    { label: 'เส้นทางเดินป่า', value: collectionStats ? `${collectionStats.trails} เส้นทาง` : `${trails.length} (ใช้งาน)` },
                    { label: 'บทเรียนห้องเรียนรู้', value: collectionStats ? `${collectionStats.learningModules} บทเรียน` : `${modules.length} (ใช้งาน)` },
                    { label: 'คู่มือห้องเรียน', value: collectionStats ? `${collectionStats.handbookItems} หัวข้อ` : `${handbookItems.length} (ใช้งาน)` },
                    {
                      label: 'กระเป๋ายาปฐมพยาบาล',
                      value: collectionStats
                        ? collectionStats.hasFirstAidBag
                          ? 'บันทึกในฐานข้อมูลแล้ว'
                          : 'ยังใช้ค่าเริ่มต้น'
                        : '-',
                    },
                    { label: 'อุปกรณ์ปฐมพยาบาล', value: collectionStats ? `${collectionStats.firstAidEquipment} ชิ้น` : `${firstAidEquipment.length} (ใช้งาน)` },
                    { label: 'ขั้นตอนปฐมพยาบาล', value: collectionStats ? `${collectionStats.firstAidTopics} หัวข้อ` : `${firstAidTopics.length} (ใช้งาน)` },
                    { label: 'สารานุกรมสิ่งมีชีวิต', value: collectionStats ? `${collectionStats.ecologyEntries} รายการ` : `${ecologyEntries.length} (ใช้งาน)` },
                    { label: 'แบบทดสอบ', value: collectionStats ? `${collectionStats.quizQuestions} ข้อ` : `${quizQuestions.length} (ใช้งาน)` },
                    { label: 'คลังภาพกิจกรรม', value: collectionStats ? `${collectionStats.galleryPhotos} ภาพ` : `${gallery.length} (ใช้งาน)` },
                    {
                      label: 'กฎระเบียบใบจอง',
                      value: collectionStats
                        ? collectionStats.hasBookingRules
                          ? 'บันทึกในฐานข้อมูลแล้ว'
                          : 'ยังใช้ค่าเริ่มต้น'
                        : '-',
                    },
                    {
                      label: 'กำหนดวัน-เวลาจอง',
                      value: collectionStats
                        ? collectionStats.hasBookingSchedule
                          ? 'บันทึกในฐานข้อมูลแล้ว'
                          : 'ยังใช้ค่าเริ่มต้น'
                        : '-',
                    },
                    { label: 'รายการจองสะสม', value: collectionStats ? `${collectionStats.bookings} คณะ` : '-' },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-lg bg-[#F9F6EB]/80 border border-[#518E45]/25 px-3.5 py-2.5 space-y-0.5"
                    >
                      <p className="text-[11px] text-[#20372F]/70">{stat.label}</p>
                      <p className="text-xs font-bold text-[#20372F]">{stat.value}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Google Sheet & Google Drive Cloud Backup */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-[#518E45]/30 rounded-xl p-6 space-y-4 shadow-xs flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif font-bold text-base text-[#20372F] flex items-center gap-2">
                      <FileSpreadsheet className="w-5 h-5 text-[#518E45]" />
                      <span>สำรองข้อมูลลง Google Sheet (แยก 9 แผ่นงาน)</span>
                    </h3>
                    {workspaceToken ? (
                      <span className="text-[11px] font-semibold text-[#518E45] bg-[#518E45]/10 px-2.5 py-0.5 rounded-full">
                        เชื่อมต่อ Google แล้ว
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full">
                        ยังไม่เชื่อมต่อสิทธิ์
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#20372F]/75 leading-relaxed">
                    จัดเก็บรายชื่อผู้จองเดินป่าทั้งหมด เส้นทาง บทเรียน คู่มือ กฎระเบียบ ข้อสอบ กำหนดวัน-เวลา สารานุกรม และคลังภาพ ลงสเปรดชีตใน Google Drive ของเจ้าหน้าที่ เพื่อให้เปิดอ่านและพิมพ์ได้ง่ายทุกเมื่อ
                  </p>
                  {backupConfig?.lastBackedUpAt && (
                    <p className="text-[11px] text-[#518E45] font-medium">
                      อัปเดตล่าสุดเมื่อ {new Date(backupConfig.lastBackedUpAt).toLocaleString('th-TH')} โดย{' '}
                      {backupConfig.lastBackedUpBy || user.email}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {backupConfig?.spreadsheetUrl && (
                    <a
                      href={backupConfig.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F9F6EB] border border-[#518E45]/40 text-[#518E45] text-xs font-semibold rounded-lg hover:bg-[#518E45] hover:text-white transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>เปิด Google Sheet สำรองข้อมูล</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleFullBackupToGoogleSheet}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#518E45] text-white text-xs font-semibold rounded-lg hover:bg-[#20372F] transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>
                      {!workspaceToken
                        ? 'เชื่อมต่อ Google เพื่อสำรองลง Sheet'
                        : backupConfig?.spreadsheetId
                        ? 'อัปเดตสำรองข้อมูลลง Google Sheet'
                        : 'สร้าง Google Sheet สำรองข้อมูลทั้งหมด'}
                    </span>
                  </button>
                </div>
              </div>

              {/* 3. Lossless JSON Backup (Offline Download & Google Drive) */}
              <div className="bg-white border border-[#518E45]/30 rounded-xl p-6 space-y-4 shadow-xs flex flex-col justify-between">
                <div className="space-y-2">
                  <h3 className="font-serif font-bold text-base text-[#20372F] flex items-center gap-2">
                    <Download className="w-5 h-5 text-[#518E45]" />
                    <span>สำรองข้อมูลฉบับสมบูรณ์ (.json) — ใช้กู้คืนระบบได้ 100%</span>
                  </h3>
                  <p className="text-xs text-[#20372F]/75 leading-relaxed">
                    ดาวน์โหลดไฟล์สำรองฉบับเต็มไว้ในเครื่องหรือบันทึกขึ้น Google Drive โดยเก็บข้อมูลการตั้งค่าทุกส่วน รูปภาพที่อัปโหลด/ครอปทั้งหมด และรายชื่อผู้จองไว้ครบถ้วน สามารถใช้ได้ทันทีแม้ไม่ได้เชื่อมต่อ Google Workspace
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleDownloadFullJsonBackup()}
                    disabled={downloadingBackup}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#20372F] text-[#F1CA30] text-xs font-semibold rounded-lg hover:bg-[#20372F]/90 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {downloadingBackup
                        ? 'กำลังเตรียมไฟล์สำรอง...'
                        : 'ดาวน์โหลดไฟล์สำรองทั้งหมด (.json)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleUploadFullJsonToDrive}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#518E45]/40 text-[#20372F] text-xs font-semibold rounded-lg hover:bg-[#F9F6EB]"
                  >
                    <FolderUp className="w-3.5 h-3.5 text-[#518E45]" />
                    <span>
                      {workspaceToken
                        ? 'สำรองไฟล์ .json ลง Google Drive'
                        : 'เชื่อมต่อ Google เพื่อเก็บลง Drive'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* 4. Restore Settings from JSON Backup */}
            <div className="bg-white border border-[#518E45]/30 rounded-xl p-6 space-y-4 shadow-xs">
              <div className="space-y-1">
                <h3 className="font-serif font-bold text-base text-[#20372F] flex items-center gap-2">
                  <RotateCcw className="w-5 h-5 text-[#518E45]" />
                  <span>กู้คืนการตั้งค่าและเนื้อหาจากไฟล์สำรอง (.json)</span>
                </h3>
                <p className="text-xs text-[#20372F]/75 leading-relaxed">
                  เลือกไฟล์ <code className="font-mono">.json</code> ที่เคยดาวน์โหลดจากระบบเพื่อกู้คืนเส้นทางเดินป่า บทเรียน คู่มือ ข้อสอบ กฎระเบียบ กำหนดวัน-เวลาจอง สารานุกรม และคลังภาพ กลับเข้าสู่ฐานข้อมูล Firestore (ข้อมูลการจองของนักท่องเที่ยวที่มีอยู่เดิมจะไม่ถูกเขียนทับ)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#F9F6EB] border border-[#518E45]/45 text-xs font-semibold text-[#20372F] rounded-lg hover:bg-[#518E45]/10 cursor-pointer">
                  <Upload className="w-4 h-4 text-[#518E45]" />
                  <span>เลือกไฟล์สำรองข้อมูล (.json)</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => void handleSelectRestoreFile(e)}
                    className="hidden"
                  />
                </label>

                {pendingRestoreBackup && (
                  <button
                    type="button"
                    onClick={handleConfirmRestoreBackup}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#518E45] text-white text-xs font-semibold rounded-lg hover:bg-[#20372F] transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>ยืนยันกู้คืนไฟล์ "{pendingRestoreBackup.fileName}" ลงฐานข้อมูล</span>
                  </button>
                )}
              </div>

              {restoreFileError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{restoreFileError}</span>
                </div>
              )}

              {pendingRestoreBackup && (
                <div className="p-4 rounded-xl bg-[#F9F6EB] border border-[#518E45]/35 space-y-2 text-xs">
                  <p className="font-semibold text-[#20372F]">
                    ตรวจสอบข้อมูลในไฟล์สำรอง: {pendingRestoreBackup.fileName}
                  </p>
                  <p className="text-[11px] text-[#20372F]/75">
                    ส่งออกเมื่อ {new Date(pendingRestoreBackup.snapshot.exportedAt).toLocaleString('th-TH')} โดย{' '}
                    {pendingRestoreBackup.snapshot.exportedBy}
                  </p>
                  <div className="flex flex-wrap gap-3 text-[11px] text-[#20372F] font-medium pt-1">
                    <span>เส้นทาง {pendingRestoreBackup.snapshot.data.trails.length}</span>
                    <span>· บทเรียน {pendingRestoreBackup.snapshot.data.modules.length}</span>
                    <span>· คู่มือ {pendingRestoreBackup.snapshot.data.handbookItems.length}</span>
                    <span>· อุปกรณ์ปฐมพยาบาล {pendingRestoreBackup.snapshot.data.firstAidEquipment?.length ?? 0}</span>
                    <span>· ขั้นตอนปฐมพยาบาล {pendingRestoreBackup.snapshot.data.firstAidTopics?.length ?? 0}</span>
                    <span>· ข้อสอบ {pendingRestoreBackup.snapshot.data.quizQuestions.length}</span>
                    <span>· สารานุกรม {pendingRestoreBackup.snapshot.data.ecologyEntries.length}</span>
                    <span>· คลังภาพ {pendingRestoreBackup.snapshot.data.galleryPhotos.length}</span>
                    <span>· รายชื่อผู้จองในไฟล์ {pendingRestoreBackup.snapshot.data.bookings.length}</span>
                  </div>
                </div>
              )}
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
        timeSlotQuotas={bookingSchedule.timeSlotQuotas}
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

      <ImageCropperModal
        isOpen={Boolean(cropperState)}
        imageSrc={cropperState?.imageSrc || ''}
        title={cropperState?.title}
        recommendedPresetId={cropperState?.recommendedPresetId}
        maxWidth={cropperState?.maxWidth}
        maxChars={cropperState?.maxChars}
        outputMode={cropperState?.outputMode}
        originalFileName={cropperState?.originalFileName}
        onCancel={() => {
          if (cropperState?.target === 'gallery' && !selectedFile) {
            setSelectedFileSource(null);
          }
          setCropperState(null);
        }}
        onConfirmDataUrl={(croppedDataUrl) => {
          if (cropperState?.target === 'trail') {
            setEditingTrail((prev) =>
              prev ? { ...prev, imageUrl: croppedDataUrl } : prev
            );
          } else if (cropperState?.target === 'module') {
            setEditingModule((prev) =>
              prev ? { ...prev, imageUrl: croppedDataUrl } : prev
            );
          } else if (cropperState?.target === 'ecology') {
            setEditingEcology((prev) =>
              prev ? { ...prev, imageUrl: croppedDataUrl } : prev
            );
          } else if (cropperState?.target === 'handbook') {
            setEditingHandbook((prev) =>
              prev ? { ...prev, imageUrl: croppedDataUrl } : prev
            );
          } else if (cropperState?.target === 'firstAidBag') {
            setBagDraft((prev) => ({ ...prev, bagImageUrl: croppedDataUrl }));
          } else if (cropperState?.target === 'firstAidEquip') {
            setEditingFirstAidEquipment((prev) =>
              prev ? { ...prev, imageUrl: croppedDataUrl } : prev
            );
          } else if (
            cropperState?.target === 'firstAidStep' &&
            typeof cropperState.stepIndex === 'number'
          ) {
            const targetIdx = cropperState.stepIndex;
            setEditingFirstAidTopic((prev) => {
              if (!prev) return prev;
              const nextSteps = [...prev.steps];
              if (nextSteps[targetIdx]) {
                nextSteps[targetIdx] = {
                  ...nextSteps[targetIdx],
                  imageUrl: croppedDataUrl,
                };
              }
              return { ...prev, steps: nextSteps };
            });
          }
          setCropperState(null);
        }}
        onConfirmFile={({ file, previewDataUrl }) => {
          setSelectedFile(file);
          setSelectedFilePreview(previewDataUrl);
          setCropperState(null);
        }}
      />
    </section>
  );
};
