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
  updatedAt?: unknown;
  updatedBy?: string;
}

export function isDateBookable(
  dateIso: string,
  schedule: BookingSchedule | null | undefined,
  todayIso: string
): boolean {
  if (!DATE_PATTERN.test(dateIso)) return false;
  if (dateIso < todayIso) return false;
  if (!schedule) return true;
  if (schedule.minDate && DATE_PATTERN.test(schedule.minDate) && dateIso < schedule.minDate) {
    return false;
  }
  if (schedule.maxDate && DATE_PATTERN.test(schedule.maxDate) && dateIso > schedule.maxDate) {
    return false;
  }
  if (schedule.mode === 'only_open_dates') {
    return schedule.openDates.includes(dateIso);
  }
  return !schedule.closedDates.includes(dateIso);
}

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const BOOKING_CODE_PATTERN = /^[A-Z0-9-]+$/;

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

