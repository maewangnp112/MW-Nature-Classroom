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
