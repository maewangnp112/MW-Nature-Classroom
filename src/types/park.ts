export type TrailDifficulty = 'ง่าย' | 'ปานกลาง' | 'ท้าทาย';

export type BookingStatus = 'confirmed' | 'approved' | 'checked_in' | 'cancelled';

export interface Trail {
  id: string;
  name: string;
  englishName?: string;
  description: string;
  distanceKm: number;
  durationText: string;
  difficulty: TrailDifficulty;
  maxDailyQuota: number;
  elevationM?: number;
  highlights?: string[];
  imageUrl?: string;
  lat?: number;
  lng?: number;
  placeId?: string;
  placeAddress?: string;
  trailCategory?: string;
  startPointLabel?: string;
  endPointLabel?: string;
  startUtm?: string;
  endUtm?: string;
  requiresBooking?: boolean;
  openPeriodText?: string;
  isActive: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface LearningModule {
  id: string;
  order: number;
  category: string;
  title: string;
  subtitle?: string;
  content: string;
  keyTakeaways?: string[];
  imageUrl?: string;
  youtubeUrl?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface GalleryPhoto {
  id: string;
  title: string;
  caption?: string;
  category: string;
  imageUrl: string;
  driveFileId?: string;
  createdAt?: unknown;
  createdBy?: string;
}

export interface DailyQuota {
  trailId: string;
  date: string;
  bookedCount: number;
  slotBookedCounts?: Record<string, number>;
  updatedAt?: unknown;
}

export interface Participant {
  fullName: string;
  age: number;
  phone?: string;
  email?: string;
  address?: string;
  vehicleType?: string;
  licensePlate?: string;
  emergencyContact?: string;
  note?: string;
}

export interface Booking {
  id: string;
  bookingCode: string;
  ownerUid: string;
  trailId: string;
  trailName: string;
  date: string;
  timeSlot: string;
  leaderName: string;
  phone: string;
  email: string;
  emergencyContact: string;
  participantCount: number;
  participants: Participant[];
  ecoPledgeAccepted: boolean;
  notes?: string;
  status: BookingStatus;
  officerNote?: string;
  emailSentAt?: string;
  emailSentBy?: string;
  emailSentTo?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'officer' | 'head_officer';
  addedAt?: unknown;
}

export interface EcologyEntry {
  id: string;
  order: number;
  name: string;
  role: string;
  description: string;
  imageUrl?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface QuizQuestion {
  id: string;
  order: number;
  question: string;
  options: string[];
  correctIndex: number;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type NatureHandbookCategory = 'prep' | 'firstaid' | 'survival' | 'checklist';

export interface NatureHandbookItem {
  id: string;
  category: NatureHandbookCategory;
  order: number;
  title: string;
  detail: string;
  imageUrl?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type FirstAidEquipmentPlacement = 'left' | 'right' | 'bottom';

export interface FirstAidBagConfig {
  id: string;
  title: string;
  subtitle: string;
  bagImageUrl: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface FirstAidEquipmentItem {
  id: string;
  order: number;
  name: string;
  detail: string;
  imageUrl?: string;
  placement: FirstAidEquipmentPlacement;
  anchorX: number;
  anchorY: number;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface FirstAidStep {
  order: number;
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FirstAidTopic {
  id: string;
  order: number;
  title: string;
  summary: string;
  cautionNote?: string;
  steps: FirstAidStep[];
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface BookingRuleItem {
  title: string;
  detail: string;
}

export interface BookingRulesConfig {
  id: string;
  headerTitle: string;
  rules: BookingRuleItem[];
  feeFooterNote: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface BackupSheetConfig {
  id: string;
  spreadsheetId: string;
  spreadsheetUrl: string;
  lastBackedUpAt: string;
  lastBackedUpBy: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type BookingScheduleMode = 'open_except_closed' | 'only_open_dates';

export interface BookingSchedule {
  id: string;
  mode: BookingScheduleMode;
  openDates: string[];
  closedDates: string[];
  minDate?: string;
  maxDate?: string;
  note?: string;
  timeSlots?: string[];
  timeSlotQuotas?: Record<string, number>;
  parkOpenHoursText?: string;
  annualClosureEnabled?: boolean;
  annualClosureMonths?: number[];
  annualClosureNote?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export const DEFAULT_TIME_SLOT_CAPACITY = 15;

export function getTimeSlotCapacity(
  schedule: BookingSchedule | null | undefined,
  slot: string,
  trail?: Trail | null
): number {
  const cleanSlot = (slot || '').trim();
  const configured =
    cleanSlot && schedule?.timeSlotQuotas
      ? schedule.timeSlotQuotas[cleanSlot]
      : undefined;
  if (typeof configured === 'number' && Number.isFinite(configured) && configured >= 1) {
    return Math.min(500, Math.max(1, Math.round(configured)));
  }
  if (trail && typeof trail.maxDailyQuota === 'number' && trail.maxDailyQuota >= 1) {
    return Math.min(500, Math.max(1, Math.round(trail.maxDailyQuota)));
  }
  return DEFAULT_TIME_SLOT_CAPACITY;
}

export const THAI_MONTH_FULL_NAMES = [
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
] as const;

export function isTrailWalkInNoBooking(trail: Trail): boolean {
  if (trail.requiresBooking === false) return true;
  if (trail.requiresBooking === true) return false;
  const cat = (trail.trailCategory || '').trim();
  return cat.includes('ธรณีวิทยา');
}

export function getAnnualClosureMonths(
  schedule: BookingSchedule | null | undefined
): number[] {
  if (schedule && schedule.annualClosureEnabled === false) return [];
  if (schedule && Array.isArray(schedule.annualClosureMonths)) {
    return Array.from(
      new Set(
        schedule.annualClosureMonths
          .map((m) => Math.round(Number(m)))
          .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
      )
    ).sort((a, b) => a - b);
  }
  return [3, 4];
}

export function formatThaiMonthRangeList(months: number[]): string {
  const clean = Array.from(
    new Set(months.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))
  ).sort((a, b) => a - b);
  if (clean.length === 0) return '';
  if (clean.length === 12) return 'ตลอดทั้งปี';
  const groups: number[][] = [];
  for (const m of clean) {
    const last = groups[groups.length - 1];
    if (last && last[last.length - 1] === m - 1) {
      last.push(m);
    } else {
      groups.push([m]);
    }
  }
  return groups
    .map((g) =>
      g.length >= 2
        ? `${THAI_MONTH_FULL_NAMES[g[0] - 1]} – ${THAI_MONTH_FULL_NAMES[g[g.length - 1] - 1]}`
        : THAI_MONTH_FULL_NAMES[g[0] - 1]
    )
    .join(', ');
}

export function formatAnnualClosureSummary(
  schedule: BookingSchedule | null | undefined
): string {
  const closed = getAnnualClosureMonths(schedule);
  if (closed.length === 0) return '';
  return formatThaiMonthRangeList(closed);
}

export function isDateInAnnualClosure(
  dateIso: string,
  schedule: BookingSchedule | null | undefined
): boolean {
  if (!DATE_PATTERN.test(dateIso)) return false;
  const closedMonths = getAnnualClosureMonths(schedule);
  if (closedMonths.length === 0) return false;
  const month = Number(dateIso.slice(5, 7));
  return closedMonths.includes(month);
}

export type DateAvailabilityStatus =
  | 'past'
  | 'out_of_range'
  | 'annual_closure'
  | 'closed'
  | 'open';

export function getDateAvailabilityStatus(
  dateIso: string,
  schedule: BookingSchedule | null | undefined,
  todayIso: string
): DateAvailabilityStatus {
  if (!DATE_PATTERN.test(dateIso)) return 'closed';
  if (dateIso < todayIso) return 'past';
  if (!schedule) {
    return isDateInAnnualClosure(dateIso, null) ? 'annual_closure' : 'open';
  }
  if (
    schedule.minDate &&
    DATE_PATTERN.test(schedule.minDate) &&
    dateIso < schedule.minDate
  ) {
    return 'out_of_range';
  }
  if (
    schedule.maxDate &&
    DATE_PATTERN.test(schedule.maxDate) &&
    dateIso > schedule.maxDate
  ) {
    return 'out_of_range';
  }
  if (isDateInAnnualClosure(dateIso, schedule)) {
    return 'annual_closure';
  }
  if (schedule.mode === 'only_open_dates') {
    return schedule.openDates.includes(dateIso) ? 'open' : 'closed';
  }
  return schedule.closedDates.includes(dateIso) ? 'closed' : 'open';
}

export function isDateBookable(
  dateIso: string,
  schedule: BookingSchedule | null | undefined,
  todayIso: string
): boolean {
  return getDateAvailabilityStatus(dateIso, schedule, todayIso) === 'open';
}

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const BOOKING_CODE_PATTERN = /^[A-Z0-9-]+$/;

export function formatLocalDateIso(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `item-${Date.now()}`;
}

export function clampString(val: string, maxLength: number): string {
  return val.trim().slice(0, maxLength);
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 450000;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function unwrapYouTubeInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const iframeSrcMatch = trimmed.match(/src=["']([^"']+)["']/i);
  const candidate = iframeSrcMatch ? iframeSrcMatch[1].trim() : trimmed;
  if (/^(www\.)?(youtube\.com|m\.youtube\.com|music\.youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(candidate)) {
    return `https://${candidate}`;
  }
  return candidate;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const cleaned = unwrapYouTubeInput(rawUrl);
  if (!cleaned) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(cleaned)) return cleaned;
  try {
    const u = new URL(cleaned);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    let candidate: string | null = null;
    if (host === 'youtu.be') {
      candidate = u.pathname.split('/').filter(Boolean)[0] || null;
    } else if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      if (u.pathname === '/watch' || u.searchParams.has('v')) {
        candidate = u.searchParams.get('v');
      } else if (
        u.pathname.startsWith('/embed/') ||
        u.pathname.startsWith('/shorts/') ||
        u.pathname.startsWith('/live/') ||
        u.pathname.startsWith('/v/')
      ) {
        candidate = u.pathname.split('/').filter(Boolean)[1] || null;
      }
    }
    if (candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractYouTubeStartSeconds(rawUrl: string): number {
  const cleaned = unwrapYouTubeInput(rawUrl);
  if (!cleaned) return 0;
  try {
    const u = new URL(cleaned);
    const rawTime = u.searchParams.get('t') || u.searchParams.get('start') || '';
    if (!rawTime) return 0;
    if (/^\d+$/.test(rawTime)) return Math.max(0, Number(rawTime));
    const h = rawTime.match(/(\d+)h/i)?.[1];
    const m = rawTime.match(/(\d+)m/i)?.[1];
    const s = rawTime.match(/(\d+)s/i)?.[1];
    const total = (Number(h || 0) * 3600) + (Number(m || 0) * 60) + Number(s || 0);
    return Number.isFinite(total) ? Math.max(0, total) : 0;
  } catch {
    return 0;
  }
}

export function normalizeYouTubeWatchUrl(rawUrl: string): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  const start = extractYouTubeStartSeconds(rawUrl);
  return start > 0
    ? `https://www.youtube.com/watch?v=${videoId}&t=${start}`
    : `https://www.youtube.com/watch?v=${videoId}`;
}

export function buildYouTubeEmbedUrl(
  rawUrl: string,
  useNoCookie = false
): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  const start = extractYouTubeStartSeconds(rawUrl);
  const host = useNoCookie ? 'www.youtube-nocookie.com' : 'www.youtube.com';
  const params = new URLSearchParams({
    rel: '0',
    playsinline: '1',
    modestbranding: '1',
  });
  if (start > 0) {
    params.set('start', String(start));
  }
  return `https://${host}/embed/${videoId}?${params.toString()}`;
}

