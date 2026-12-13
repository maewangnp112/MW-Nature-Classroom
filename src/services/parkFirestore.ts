import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_BOOKING_RULES_CONFIG,
  DEFAULT_BOOKING_SCHEDULE,
  DEFAULT_ECO_QUIZ_QUESTIONS,
  DEFAULT_ECOLOGY_ENTRIES,
  DEFAULT_GALLERY_PHOTOS,
  DEFAULT_HANDBOOK_ITEMS,
  DEFAULT_LEARNING_MODULES,
  DEFAULT_TIME_SLOT_QUOTAS,
  DEFAULT_TRAILS,
  TIME_SLOTS,
} from '../data/defaultParkData';
import {
  BOOKING_CODE_PATTERN,
  clampString,
  DATE_PATTERN,
  DEFAULT_TIME_SLOT_CAPACITY,
  extractYouTubeVideoId,
  formatAnnualClosureSummary,
  formatLocalDateIso,
  getDateAvailabilityStatus,
  getTimeSlotCapacity,
  isTrailWalkInNoBooking,
  normalizeYouTubeWatchUrl,
  sanitizeId,
  type AdminUser,
  type BackupSheetConfig,
  type Booking,
  type BookingRulesConfig,
  type BookingSchedule,
  type BookingStatus,
  type DailyQuota,
  type EcologyEntry,
  type GalleryPhoto,
  type LearningModule,
  type NatureHandbookCategory,
  type NatureHandbookItem,
  type Participant,
  type QuizQuestion,
  type Trail,
} from '../types/park';
import { db, handleFirestoreError, OperationType } from './firebase';

const LEGACY_GUEST_UID_STORAGE_KEY = 'mw_guest_uid_v1';
const LEGACY_GUEST_BOOKINGS_STORAGE_KEY = 'mw_guest_bookings_v1';

function createRandomToken(length = 16): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(length);
    crypto.getRandomValues(arr);
    for (let i = 0; i < length; i += 1) {
      result += chars[arr[i] % chars.length];
    }
    return result;
  }
  while (result.length < length) {
    result += Math.random().toString(36).slice(2);
  }
  return result.slice(0, length);
}

export function createEphemeralGuestUid(): string {
  return `guest_${createRandomToken(24)}`;
}

/**
 * Clears any legacy tourist booking records or guest IDs previously cached in localStorage
 * so subsequent tourists on shared devices cannot view previous visitors' PII or booking codes.
 */
export function clearLegacyGuestBookingStorage(): void {
  try {
    localStorage.removeItem(LEGACY_GUEST_BOOKINGS_STORAGE_KEY);
    localStorage.removeItem(LEGACY_GUEST_UID_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function getTodayLocalIso(): string {
  return formatLocalDateIso();
}

function sanitizeTimeSlotsList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...TIME_SLOTS];
  const cleaned = Array.from(
    new Set(
      raw
        .filter((s): s is string => typeof s === 'string')
        .map((s) => clampString(s, 60))
        .filter((s) => s.length > 0)
    )
  ).slice(0, 20);
  return cleaned.length > 0 ? cleaned : [...TIME_SLOTS];
}

function sanitizeTimeSlotQuotasMap(
  raw: unknown,
  slots: string[],
  useDefaultsWhenMissing = false
): Record<string, number> {
  const source =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  const result: Record<string, number> = {};
  for (const slot of slots.slice(0, 20)) {
    const rawVal = source ? source[slot] : undefined;
    if (typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal >= 1) {
      result[slot] = Math.min(500, Math.max(1, Math.round(rawVal)));
    } else if (!source && useDefaultsWhenMissing) {
      result[slot] =
        DEFAULT_TIME_SLOT_QUOTAS[slot] ?? DEFAULT_TIME_SLOT_CAPACITY;
    } else if (source) {
      result[slot] =
        DEFAULT_TIME_SLOT_QUOTAS[slot] ?? DEFAULT_TIME_SLOT_CAPACITY;
    }
  }
  return result;
}

function sanitizeSlotBookedCountsMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = clampString(k, 60);
    if (!key) continue;
    const num = Math.round(Number(v));
    if (Number.isFinite(num) && num > 0) {
      result[key] = Math.min(500, num);
    }
    if (Object.keys(result).length >= 20) break;
  }
  return result;
}

function setSlotCountBounded(
  base: Record<string, number>,
  slot: string,
  count: number
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [k, v] of Object.entries(base)) {
    if (k === slot) continue;
    if (v > 0 && Object.keys(next).length < 19) {
      next[k] = Math.min(500, Math.round(v));
    }
  }
  if (count > 0 && slot) {
    next[slot] = Math.min(500, Math.round(count));
  }
  return next;
}

function sanitizeClosureMonthsList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [3, 4];
  return Array.from(
    new Set(
      raw
        .map((m) => Math.round(Number(m)))
        .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
    )
  )
    .sort((a, b) => a - b)
    .slice(0, 12);
}

export async function fetchBookingSchedule(): Promise<BookingSchedule> {
  try {
    const snap = await getDoc(doc(db, 'bookingSettings', 'global'));
    if (!snap.exists()) return DEFAULT_BOOKING_SCHEDULE;
    const raw = snap.data() as Partial<BookingSchedule>;
    const cleanSlots = sanitizeTimeSlotsList(raw.timeSlots);
    const cleanSlotQuotas = sanitizeTimeSlotQuotasMap(
      raw.timeSlotQuotas,
      cleanSlots,
      true
    );
    return {
      id: 'global',
      mode: raw.mode === 'only_open_dates' ? 'only_open_dates' : 'open_except_closed',
      openDates: Array.isArray(raw.openDates) ? raw.openDates : [],
      closedDates: Array.isArray(raw.closedDates) ? raw.closedDates : [],
      minDate: typeof raw.minDate === 'string' ? raw.minDate : '',
      maxDate: typeof raw.maxDate === 'string' ? raw.maxDate : '',
      note: typeof raw.note === 'string' ? raw.note : '',
      timeSlots: cleanSlots,
      timeSlotQuotas: cleanSlotQuotas,
      parkOpenHoursText:
        typeof raw.parkOpenHoursText === 'string' && raw.parkOpenHoursText.trim()
          ? raw.parkOpenHoursText.trim()
          : DEFAULT_BOOKING_SCHEDULE.parkOpenHoursText,
      annualClosureEnabled:
        typeof raw.annualClosureEnabled === 'boolean'
          ? raw.annualClosureEnabled
          : true,
      annualClosureMonths: sanitizeClosureMonthsList(raw.annualClosureMonths),
      annualClosureNote:
        typeof raw.annualClosureNote === 'string'
          ? raw.annualClosureNote
          : DEFAULT_BOOKING_SCHEDULE.annualClosureNote,
      updatedAt: raw.updatedAt,
      updatedBy: raw.updatedBy,
    };
  } catch {
    return DEFAULT_BOOKING_SCHEDULE;
  }
}

export async function saveBookingScheduleOfficer(
  schedule: Omit<BookingSchedule, 'id' | 'updatedAt' | 'updatedBy'>,
  officerUid: string
): Promise<BookingSchedule> {
  const cleanOpen = Array.from(
    new Set((schedule.openDates || []).filter((d) => DATE_PATTERN.test(d)))
  )
    .sort()
    .slice(0, 400);
  const cleanClosed = Array.from(
    new Set((schedule.closedDates || []).filter((d) => DATE_PATTERN.test(d)))
  )
    .sort()
    .slice(0, 400);
  const minDate =
    schedule.minDate && DATE_PATTERN.test(schedule.minDate) ? schedule.minDate : '';
  const maxDate =
    schedule.maxDate && DATE_PATTERN.test(schedule.maxDate) ? schedule.maxDate : '';
  const note = schedule.note ? clampString(schedule.note, 400) : '';
  const cleanTimeSlots = sanitizeTimeSlotsList(schedule.timeSlots);
  const cleanTimeSlotQuotas = sanitizeTimeSlotQuotasMap(
    schedule.timeSlotQuotas,
    cleanTimeSlots,
    true
  );
  const parkOpenHoursText =
    clampString(schedule.parkOpenHoursText || '', 200) ||
    DEFAULT_BOOKING_SCHEDULE.parkOpenHoursText ||
    'เปิดบริการทุกวัน 08:00 – 16:30 น.';
  const annualClosureEnabled = schedule.annualClosureEnabled !== false;
  const annualClosureMonths = Array.isArray(schedule.annualClosureMonths)
    ? sanitizeClosureMonthsList(schedule.annualClosureMonths)
    : [3, 4];
  const annualClosureNote =
    schedule.annualClosureNote !== undefined
      ? clampString(schedule.annualClosureNote, 300)
      : '';

  const payload = {
    id: 'global',
    mode: schedule.mode === 'only_open_dates' ? 'only_open_dates' : 'open_except_closed',
    openDates: cleanOpen,
    closedDates: cleanClosed,
    minDate,
    maxDate,
    note,
    timeSlots: cleanTimeSlots,
    timeSlotQuotas: cleanTimeSlotQuotas,
    parkOpenHoursText,
    annualClosureEnabled,
    annualClosureMonths,
    annualClosureNote,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };

  try {
    await setDoc(doc(db, 'bookingSettings', 'global'), payload);
    return {
      id: 'global',
      mode: payload.mode as BookingSchedule['mode'],
      openDates: cleanOpen,
      closedDates: cleanClosed,
      minDate,
      maxDate,
      note,
      timeSlots: cleanTimeSlots,
      timeSlotQuotas: cleanTimeSlotQuotas,
      parkOpenHoursText,
      annualClosureEnabled,
      annualClosureMonths,
      annualClosureNote,
      updatedBy: officerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'bookingSettings/global');
  }
}

export async function fetchTrails(): Promise<Trail[]> {
  try {
    const q = query(collection(db, 'trails'), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_TRAILS;
    return snap.docs.map((d) => d.data() as Trail);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'trails');
  }
}

export async function fetchLearningModules(): Promise<LearningModule[]> {
  try {
    const q = query(collection(db, 'learningModules'), orderBy('order', 'asc'), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_LEARNING_MODULES;
    return snap.docs.map((d) => d.data() as LearningModule);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'learningModules');
  }
}

export async function fetchEcologyEntries(): Promise<EcologyEntry[]> {
  try {
    const q = query(collection(db, 'ecologyEntries'), orderBy('order', 'asc'), limit(80));
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_ECOLOGY_ENTRIES;
    return snap.docs.map((d) => d.data() as EcologyEntry);
  } catch {
    return DEFAULT_ECOLOGY_ENTRIES;
  }
}

export async function fetchQuizQuestions(): Promise<QuizQuestion[]> {
  try {
    const q = query(collection(db, 'quizQuestions'), orderBy('order', 'asc'), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_ECO_QUIZ_QUESTIONS;
    return snap.docs.map((d) => d.data() as QuizQuestion);
  } catch {
    return DEFAULT_ECO_QUIZ_QUESTIONS;
  }
}

export async function fetchGalleryPhotos(): Promise<GalleryPhoto[]> {
  try {
    const q = query(collection(db, 'galleryPhotos'), limit(80));
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_GALLERY_PHOTOS;
    return snap.docs.map((d) => d.data() as GalleryPhoto);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'galleryPhotos');
  }
}

export async function fetchHandbookItems(): Promise<NatureHandbookItem[]> {
  try {
    const q = query(collection(db, 'handbookItems'), orderBy('order', 'asc'), limit(120));
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_HANDBOOK_ITEMS;
    return snap.docs.map((d) => d.data() as NatureHandbookItem);
  } catch {
    return DEFAULT_HANDBOOK_ITEMS;
  }
}

export async function fetchBookingRulesConfig(): Promise<BookingRulesConfig> {
  try {
    const snap = await getDoc(doc(db, 'bookingRules', 'global'));
    if (!snap.exists()) return DEFAULT_BOOKING_RULES_CONFIG;
    const raw = snap.data() as Partial<BookingRulesConfig>;
    return {
      id: 'global',
      headerTitle:
        typeof raw.headerTitle === 'string' && raw.headerTitle.trim()
          ? raw.headerTitle
          : DEFAULT_BOOKING_RULES_CONFIG.headerTitle,
      rules: Array.isArray(raw.rules) ? raw.rules : DEFAULT_BOOKING_RULES_CONFIG.rules,
      feeFooterNote:
        typeof raw.feeFooterNote === 'string'
          ? raw.feeFooterNote
          : DEFAULT_BOOKING_RULES_CONFIG.feeFooterNote,
      updatedAt: raw.updatedAt,
      updatedBy: raw.updatedBy,
    };
  } catch {
    return DEFAULT_BOOKING_RULES_CONFIG;
  }
}

export async function fetchBackupSheetConfig(): Promise<BackupSheetConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'backupConfig', 'global'));
    if (!snap.exists()) return null;
    return snap.data() as BackupSheetConfig;
  } catch {
    return null;
  }
}

export async function fetchDailyQuotaDetail(
  trailId: string,
  date: string
): Promise<{ bookedCount: number; slotBookedCounts: Record<string, number> }> {
  const safeTrailId = sanitizeId(trailId);
  if (!DATE_PATTERN.test(date)) {
    return { bookedCount: 0, slotBookedCounts: {} };
  }
  const quotaId = `${safeTrailId}_${date}`;
  try {
    const snap = await getDoc(doc(db, 'dailyQuotas', quotaId));
    if (!snap.exists()) {
      return { bookedCount: 0, slotBookedCounts: {} };
    }
    const data = snap.data() as DailyQuota;
    return {
      bookedCount: typeof data.bookedCount === 'number' ? data.bookedCount : 0,
      slotBookedCounts: sanitizeSlotBookedCountsMap(data.slotBookedCounts),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `dailyQuotas/${quotaId}`);
  }
}

export async function fetchDailyQuota(trailId: string, date: string): Promise<number> {
  const detail = await fetchDailyQuotaDetail(trailId, date);
  return detail.bookedCount;
}

export async function fetchMonthlyQuotas(
  trailId: string,
  yearMonth: string
): Promise<Record<string, number>> {
  const safeTrailId = sanitizeId(trailId);
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return {};
  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-31`;
  try {
    const q = query(
      collection(db, 'dailyQuotas'),
      where('date', '>=', monthStart),
      where('date', '<=', monthEnd),
      limit(200)
    );
    const snap = await getDocs(q);
    const result: Record<string, number> = {};
    for (const d of snap.docs) {
      const data = d.data() as DailyQuota;
      if (data.trailId === safeTrailId && typeof data.bookedCount === 'number') {
        result[data.date] = data.bookedCount;
      }
    }
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'dailyQuotas');
  }
}

export async function fetchAllBookingsForOfficer(dateFilter?: string): Promise<Booking[]> {
  try {
    const q = dateFilter
      ? query(collection(db, 'bookings'), where('date', '==', dateFilter), limit(200))
      : query(collection(db, 'bookings'), limit(200));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as Booking);
    return list.sort((a, b) => (b.date !== a.date ? (b.date > a.date ? 1 : -1) : b.bookingCode.localeCompare(a.bookingCode)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'bookings');
  }
}

export async function fetchMonthlyBookingsForOfficer(yearMonth: string): Promise<Booking[]> {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return [];
  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-31`;
  try {
    const q = query(
      collection(db, 'bookings'),
      where('date', '>=', monthStart),
      where('date', '<=', monthEnd),
      limit(300)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as Booking);
    return list.sort((a, b) => (b.date !== a.date ? (b.date > a.date ? 1 : -1) : b.bookingCode.localeCompare(a.bookingCode)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'bookings');
  }
}

export async function checkIsAdminOfficer(uid: string, email: string | null, emailVerified: boolean): Promise<boolean> {
  if (!emailVerified || !email) return false;
  if (email.toLowerCase() === 'maewang.np112@gmail.com') return true;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

function sanitizeParticipantsUniform(
  rawList: Participant[],
  fallback?: {
    phone?: string;
    email?: string;
    emergencyContact?: string;
  }
): Participant[] {
  const cleanedList: Participant[] = [];
  for (let i = 0; i < Math.min(15, rawList.length); i += 1) {
    const p = rawList[i];
    const fullName = clampString(p.fullName || '', 120);
    const age = Math.round(Number(p.age) || 0);
    const phone = clampString(p.phone || (i === 0 ? fallback?.phone || '' : ''), 25);
    const email = clampString(p.email || (i === 0 ? fallback?.email || '' : ''), 160);
    const address = clampString(p.address || '', 300);
    const vehicleType = clampString(p.vehicleType || '', 80);
    const licensePlate = clampString(p.licensePlate || '', 40);
    const emergencyContact = clampString(
      p.emergencyContact || (i === 0 ? fallback?.emergencyContact || '' : ''),
      160
    );
    const note = p.note ? clampString(p.note, 200) : '';

    if (fullName.length < 2) {
      throw new Error(`กรุณากรอกชื่อ-นามสกุลของนักท่องเที่ยวคนที่ ${i + 1} ให้ครบถ้วน`);
    }
    if (!Number.isFinite(age) || age < 1 || age > 120) {
      throw new Error(`กรุณาระบุอายุของนักท่องเที่ยวคนที่ ${i + 1} ให้ถูกต้อง (1–120 ปี)`);
    }
    if (phone.length < 8) {
      throw new Error(`กรุณากรอกเบอร์โทรศัพท์ของนักท่องเที่ยวคนที่ ${i + 1} ให้ครบถ้วน`);
    }
    if (email.length < 5 || !email.includes('@')) {
      throw new Error(`กรุณากรอกอีเมลของนักท่องเที่ยวคนที่ ${i + 1} ให้ถูกต้อง`);
    }
    if (address.length < 3) {
      throw new Error(`กรุณากรอกที่อยู่ของนักท่องเที่ยวคนที่ ${i + 1} ให้ครบถ้วน`);
    }
    if (vehicleType.length < 2) {
      throw new Error(`กรุณาเลือกประเภทของรถของนักท่องเที่ยวคนที่ ${i + 1}`);
    }
    if (licensePlate.length < 1) {
      throw new Error(`กรุณากรอกหมายเลขทะเบียนรถของนักท่องเที่ยวคนที่ ${i + 1} (หากไม่มีให้ระบุ -)`);
    }
    if (emergencyContact.length < 5) {
      throw new Error(`กรุณากรอกผู้ติดต่อฉุกเฉินของนักท่องเที่ยวคนที่ ${i + 1} ให้ครบถ้วน`);
    }

    const item: Participant = {
      fullName,
      age,
      phone,
      email,
      address,
      vehicleType,
      licensePlate,
      emergencyContact,
    };
    if (note) item.note = note;
    cleanedList.push(item);
  }

  if (cleanedList.length < 1) {
    throw new Error('กรุณากรอกข้อมูลนักท่องเที่ยวอย่างน้อย 1 ท่าน');
  }
  return cleanedList;
}

export async function createTrekBooking(params: {
  ownerUid?: string;
  trail: Trail;
  date: string;
  timeSlot: string;
  participants: Participant[];
  notes?: string;
}): Promise<Booking> {
  const cleanDate = params.date.trim();
  if (!DATE_PATTERN.test(cleanDate)) {
    throw new Error('รูปแบบวันที่ไม่ถูกต้อง');
  }

  if (isTrailWalkInNoBooking(params.trail)) {
    throw new Error(
      `เส้นทาง "${params.trail.name}" เปิดให้เข้าชมได้ตามห้วงเวลาให้บริการโดยไม่ต้องจองล่วงหน้า`
    );
  }

  const schedule = await fetchBookingSchedule();
  const availability = getDateAvailabilityStatus(
    cleanDate,
    schedule,
    getTodayLocalIso()
  );
  if (availability === 'annual_closure') {
    const closureSummary = formatAnnualClosureSummary(schedule);
    throw new Error(
      `วันที่ ${cleanDate} อยู่ในช่วงปิดเพื่อฟื้นฟูทรัพยากรธรรมชาติประจำปี (${closureSummary})`
    );
  }
  if (availability !== 'open') {
    throw new Error(
      `วันที่ ${cleanDate} ยังไม่ได้เปิดให้จองตามกำหนดการของอุทยานฯ กรุณาเลือกวันเปิดจองบนปฏิทิน`
    );
  }

  const sanitizedParticipants = sanitizeParticipantsUniform(params.participants);
  const firstPerson = sanitizedParticipants[0];
  const cleanTimeSlot = clampString(params.timeSlot, 60);

  const quotaId = `${params.trail.id}_${cleanDate}`;
  const quotaRef = doc(db, 'dailyQuotas', quotaId);

  let quotaDocExists = false;
  let currentBooked = 0;
  let currentSlotCounts: Record<string, number> = {};
  try {
    const existingQuota = await getDoc(quotaRef);
    if (existingQuota.exists()) {
      quotaDocExists = true;
      const qData = existingQuota.data() as DailyQuota;
      currentBooked = qData.bookedCount || 0;
      currentSlotCounts = sanitizeSlotBookedCountsMap(qData.slotBookedCounts);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `dailyQuotas/${quotaId}`);
  }

  const slotMaxQuota = getTimeSlotCapacity(schedule, cleanTimeSlot, params.trail);
  const currentSlotBooked = currentSlotCounts[cleanTimeSlot] || 0;
  const nextSlotBooked = currentSlotBooked + sanitizedParticipants.length;
  if (nextSlotBooked > slotMaxQuota) {
    throw new Error(
      `รอบเวลา "${cleanTimeSlot}" วันที่ ${cleanDate} เหลือไม่เพียงพอ (รับได้สูงสุด ${slotMaxQuota} คน · เหลือ ${Math.max(
        0,
        slotMaxQuota - currentSlotBooked
      )} ที่นั่ง)`
    );
  }

  const nextBooked = currentBooked + sanitizedParticipants.length;
  if (nextBooked > params.trail.maxDailyQuota) {
    throw new Error(
      `โควตาวันที่ ${cleanDate} เหลือไม่เพียงพอ (เหลือ ${Math.max(
        0,
        params.trail.maxDailyQuota - currentBooked
      )} ที่นั่ง)`
    );
  }

  const nextSlotCounts = setSlotCountBounded(
    currentSlotCounts,
    cleanTimeSlot,
    nextSlotBooked
  );

  const effectiveOwnerUid =
    params.ownerUid && params.ownerUid.trim().length > 0
      ? params.ownerUid.trim()
      : createEphemeralGuestUid();
  const bookingId = `bk_${Date.now()}_${createRandomToken(14)}`;
  const rawCode = `MW-${cleanDate.replace(/-/g, '')}-${createRandomToken(4).toUpperCase()}`;
  const bookingCode = BOOKING_CODE_PATTERN.test(rawCode) ? rawCode : `MW-${Date.now()}`;

  const bookingPayload = {
    id: bookingId,
    bookingCode,
    ownerUid: effectiveOwnerUid,
    trailId: params.trail.id,
    trailName: clampString(params.trail.name, 180),
    date: cleanDate,
    timeSlot: cleanTimeSlot,
    leaderName: firstPerson.fullName,
    phone: firstPerson.phone || '',
    email: firstPerson.email || '',
    emergencyContact: firstPerson.emergencyContact || '',
    participantCount: sanitizedParticipants.length,
    participants: sanitizedParticipants,
    ecoPledgeAccepted: true,
    ...(params.notes?.trim() ? { notes: clampString(params.notes, 600) } : {}),
    status: 'confirmed' as BookingStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    if (quotaDocExists) {
      batch.update(quotaRef, {
        bookedCount: nextBooked,
        slotBookedCounts: nextSlotCounts,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(quotaRef, {
        trailId: params.trail.id,
        date: cleanDate,
        bookedCount: nextBooked,
        slotBookedCounts: nextSlotCounts,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'bookings', bookingId), bookingPayload);
    await batch.commit();

    const createdBooking: Booking = {
      ...bookingPayload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return createdBooking;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `bookings/${bookingId}`);
  }
}

export async function updateBookingStatus(
  booking: Booking,
  nextStatus: BookingStatus,
  officerNote?: string
): Promise<void> {
  const ref = doc(db, 'bookings', booking.id);
  try {
    const updateData: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (officerNote !== undefined) {
      updateData.officerNote = clampString(officerNote, 400);
    }

    // If officer cancels an active booking, also release capacity in dailyQuotas
    if (nextStatus === 'cancelled' && booking.status !== 'cancelled') {
      const quotaId = `${booking.trailId}_${booking.date}`;
      const quotaRef = doc(db, 'dailyQuotas', quotaId);
      const qSnap = await getDoc(quotaRef);
      const batch = writeBatch(db);
      batch.update(ref, updateData);
      if (qSnap.exists()) {
        const existingData = qSnap.data() as DailyQuota;
        const cur = existingData.bookedCount || 0;
        const curSlotCounts = sanitizeSlotBookedCountsMap(
          existingData.slotBookedCounts
        );
        if (booking.timeSlot && booking.timeSlot in curSlotCounts) {
          curSlotCounts[booking.timeSlot] = Math.max(
            0,
            curSlotCounts[booking.timeSlot] - booking.participantCount
          );
        }
        batch.update(quotaRef, {
          bookedCount: Math.max(0, cur - booking.participantCount),
          slotBookedCounts: curSlotCounts,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return;
    }

    await updateDoc(ref, updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
  }
}

export async function deleteBookingOfficer(booking: Booking): Promise<void> {
  const bookingRef = doc(db, 'bookings', booking.id);
  try {
    const batch = writeBatch(db);
    batch.delete(bookingRef);
    if (booking.status !== 'cancelled') {
      const quotaId = `${booking.trailId}_${booking.date}`;
      const quotaRef = doc(db, 'dailyQuotas', quotaId);
      const qSnap = await getDoc(quotaRef);
      if (qSnap.exists()) {
        const existingData = qSnap.data() as DailyQuota;
        const cur = existingData.bookedCount || 0;
        const curSlotCounts = sanitizeSlotBookedCountsMap(
          existingData.slotBookedCounts
        );
        if (booking.timeSlot && booking.timeSlot in curSlotCounts) {
          curSlotCounts[booking.timeSlot] = Math.max(
            0,
            curSlotCounts[booking.timeSlot] - booking.participantCount
          );
        }
        batch.update(quotaRef, {
          bookedCount: Math.max(0, cur - booking.participantCount),
          slotBookedCounts: curSlotCounts,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `bookings/${booking.id}`);
  }
}

export async function markBookingEmailSentOfficer(
  bookingId: string,
  sentBy: string,
  sentTo: string,
  clear = false
): Promise<{ emailSentAt: string; emailSentBy: string; emailSentTo: string }> {
  const ref = doc(db, 'bookings', bookingId);
  const sentAt = clear ? '' : new Date().toISOString();
  const cleanBy = clear ? '' : clampString(sentBy || 'เจ้าหน้าที่อุทยานฯ', 160);
  const cleanTo = clear ? '' : clampString(sentTo || '', 400);
  try {
    await updateDoc(ref, {
      emailSentAt: sentAt,
      emailSentBy: cleanBy,
      emailSentTo: cleanTo,
      updatedAt: serverTimestamp(),
    });
    return {
      emailSentAt: sentAt,
      emailSentBy: cleanBy,
      emailSentTo: cleanTo,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function updateTrekBookingDetails(params: {
  booking: Booking;
  trail: Trail;
  date: string;
  timeSlot: string;
  participants: Participant[];
  notes?: string;
  officerNote?: string;
  isOfficer?: boolean;
}): Promise<Booking> {
  const cleanDate = params.date.trim();
  if (!DATE_PATTERN.test(cleanDate)) {
    throw new Error('รูปแบบวันที่ไม่ถูกต้อง');
  }

  const sanitizedParticipants = sanitizeParticipantsUniform(params.participants, {
    phone: params.booking.phone,
    email: params.booking.email,
    emergencyContact: params.booking.emergencyContact,
  });
  const firstPerson = sanitizedParticipants[0];
  const cleanLeader = firstPerson.fullName;
  const cleanPhone = firstPerson.phone || params.booking.phone;
  const cleanEmail = firstPerson.email || params.booking.email;
  const cleanEmergency = firstPerson.emergencyContact || params.booking.emergencyContact;

  const bookingRef = doc(db, 'bookings', params.booking.id);
  const batch = writeBatch(db);
  const cleanTimeSlot = clampString(params.timeSlot, 60);
  const oldTimeSlot = clampString(params.booking.timeSlot || '', 60);

  if (params.booking.status !== 'cancelled') {
    const schedule = await fetchBookingSchedule();
    const slotMaxQuota = getTimeSlotCapacity(schedule, cleanTimeSlot, params.trail);
    const oldQuotaId = `${params.booking.trailId}_${params.booking.date}`;
    const newQuotaId = `${params.trail.id}_${cleanDate}`;
    const oldQuotaRef = doc(db, 'dailyQuotas', oldQuotaId);
    const newQuotaRef = doc(db, 'dailyQuotas', newQuotaId);

    if (oldQuotaId === newQuotaId) {
      const delta = sanitizedParticipants.length - params.booking.participantCount;
      const snap = await getDoc(newQuotaRef);
      const snapData = snap.exists() ? (snap.data() as DailyQuota) : null;
      const currentBooked = snapData?.bookedCount || 0;
      const nextBooked = Math.max(0, currentBooked + delta);
      if (delta > 0 && nextBooked > params.trail.maxDailyQuota) {
        throw new Error(
          `โควตาวันที่ ${cleanDate} เหลือไม่เพียงพอ (เพิ่มได้อีก ${Math.max(
            0,
            params.trail.maxDailyQuota - currentBooked
          )} ท่าน)`
        );
      }

      const nextSlotCounts = sanitizeSlotBookedCountsMap(
        snapData?.slotBookedCounts
      );
      if (oldTimeSlot === cleanTimeSlot) {
        const curSlotBooked = nextSlotCounts[cleanTimeSlot] || 0;
        const nextSlotBooked = Math.max(0, curSlotBooked + delta);
        if (delta > 0 && nextSlotBooked > slotMaxQuota) {
          throw new Error(
            `รอบเวลา "${cleanTimeSlot}" เหลือไม่เพียงพอ (รับได้สูงสุด ${slotMaxQuota} คน · เพิ่มได้อีก ${Math.max(
              0,
              slotMaxQuota - curSlotBooked
            )} ท่าน)`
          );
        }
        nextSlotCounts[cleanTimeSlot] = nextSlotBooked;
      } else {
        if (oldTimeSlot && oldTimeSlot in nextSlotCounts) {
          nextSlotCounts[oldTimeSlot] = Math.max(
            0,
            nextSlotCounts[oldTimeSlot] - params.booking.participantCount
          );
        }
        const targetCurSlot = nextSlotCounts[cleanTimeSlot] || 0;
        const targetNextSlot = targetCurSlot + sanitizedParticipants.length;
        if (targetNextSlot > slotMaxQuota) {
          throw new Error(
            `รอบเวลา "${cleanTimeSlot}" เหลือไม่เพียงพอ (รับได้สูงสุด ${slotMaxQuota} คน · เหลือ ${Math.max(
              0,
              slotMaxQuota - targetCurSlot
            )} ที่นั่ง)`
          );
        }
        nextSlotCounts[cleanTimeSlot] = targetNextSlot;
      }

      if (snap.exists()) {
        batch.update(newQuotaRef, {
          bookedCount: nextBooked,
          slotBookedCounts: nextSlotCounts,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(newQuotaRef, {
          trailId: params.trail.id,
          date: cleanDate,
          bookedCount: nextBooked,
          slotBookedCounts: nextSlotCounts,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const [oldSnap, newSnap] = await Promise.all([
        getDoc(oldQuotaRef),
        getDoc(newQuotaRef),
      ]);
      const oldData = oldSnap.exists() ? (oldSnap.data() as DailyQuota) : null;
      const newData = newSnap.exists() ? (newSnap.data() as DailyQuota) : null;
      const oldBooked = oldData?.bookedCount || 0;
      const newBooked = newData?.bookedCount || 0;
      const nextNewBooked = newBooked + sanitizedParticipants.length;

      const newSlotCounts = sanitizeSlotBookedCountsMap(newData?.slotBookedCounts);
      const curNewSlotBooked = newSlotCounts[cleanTimeSlot] || 0;
      const nextNewSlotBooked = curNewSlotBooked + sanitizedParticipants.length;
      if (nextNewSlotBooked > slotMaxQuota) {
        throw new Error(
          `รอบเวลา "${cleanTimeSlot}" วันที่ ${cleanDate} เหลือไม่เพียงพอ (รับได้สูงสุด ${slotMaxQuota} คน · เหลือ ${Math.max(
            0,
            slotMaxQuota - curNewSlotBooked
          )} ที่นั่ง)`
        );
      }

      if (nextNewBooked > params.trail.maxDailyQuota) {
        throw new Error(
          `โควตาวันที่ ${cleanDate} เหลือไม่เพียงพอ (เหลือ ${Math.max(
            0,
            params.trail.maxDailyQuota - newBooked
          )} ที่นั่ง)`
        );
      }

      newSlotCounts[cleanTimeSlot] = nextNewSlotBooked;

      if (oldSnap.exists()) {
        const oldSlotCounts = sanitizeSlotBookedCountsMap(
          oldData?.slotBookedCounts
        );
        if (oldTimeSlot && oldTimeSlot in oldSlotCounts) {
          oldSlotCounts[oldTimeSlot] = Math.max(
            0,
            oldSlotCounts[oldTimeSlot] - params.booking.participantCount
          );
        }
        batch.update(oldQuotaRef, {
          bookedCount: Math.max(0, oldBooked - params.booking.participantCount),
          slotBookedCounts: oldSlotCounts,
          updatedAt: serverTimestamp(),
        });
      }
      if (newSnap.exists()) {
        batch.update(newQuotaRef, {
          bookedCount: nextNewBooked,
          slotBookedCounts: newSlotCounts,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(newQuotaRef, {
          trailId: params.trail.id,
          date: cleanDate,
          bookedCount: nextNewBooked,
          slotBookedCounts: newSlotCounts,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  const updateFields: Record<string, unknown> = {
    timeSlot: clampString(params.timeSlot, 60),
    leaderName: cleanLeader,
    phone: cleanPhone,
    email: cleanEmail,
    emergencyContact: cleanEmergency,
    participantCount: sanitizedParticipants.length,
    participants: sanitizedParticipants,
    updatedAt: serverTimestamp(),
  };

  if (params.notes !== undefined) {
    const trimmedNotes = params.notes.trim();
    if (trimmedNotes) {
      updateFields.notes = clampString(trimmedNotes, 600);
    } else if (params.booking.notes !== undefined) {
      updateFields.notes = '';
    }
  }

  if (params.isOfficer) {
    updateFields.trailId = params.trail.id;
    updateFields.trailName = clampString(params.trail.name, 180);
    updateFields.date = cleanDate;
    if (params.officerNote !== undefined) {
      updateFields.officerNote = clampString(params.officerNote, 400);
    }
  }

  batch.update(bookingRef, updateFields);

  try {
    await batch.commit();
    return {
      ...params.booking,
      trailId: params.isOfficer ? params.trail.id : params.booking.trailId,
      trailName: params.isOfficer ? clampString(params.trail.name, 180) : params.booking.trailName,
      date: params.isOfficer ? cleanDate : params.booking.date,
      timeSlot: clampString(params.timeSlot, 60),
      leaderName: cleanLeader,
      phone: cleanPhone,
      email: cleanEmail,
      emergencyContact: cleanEmergency,
      participantCount: sanitizedParticipants.length,
      participants: sanitizedParticipants,
      ...(params.notes !== undefined ? { notes: clampString(params.notes.trim(), 600) } : {}),
      ...(params.isOfficer && params.officerNote !== undefined
        ? { officerNote: clampString(params.officerNote, 400) }
        : {}),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${params.booking.id}`);
  }
}

export async function saveTrailOfficer(trail: Trail, officerUid: string): Promise<Trail> {
  const id = sanitizeId(trail.id || trail.name);
  const payload: Record<string, unknown> = {
    id,
    name: clampString(trail.name, 180),
    description: clampString(trail.description, 2000),
    distanceKm: Math.min(200, Math.max(0, Number(trail.distanceKm) || 0)),
    durationText: clampString(trail.durationText, 80),
    difficulty: trail.difficulty,
    maxDailyQuota: Math.min(500, Math.max(1, Math.round(Number(trail.maxDailyQuota) || 20))),
    requiresBooking: trail.requiresBooking !== false,
    isActive: Boolean(trail.isActive),
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };

  if (trail.englishName?.trim()) payload.englishName = clampString(trail.englishName, 180);
  if (typeof trail.elevationM === 'number') payload.elevationM = Math.min(4000, Math.max(0, trail.elevationM));
  if (trail.highlights && trail.highlights.length > 0) {
    payload.highlights = trail.highlights.slice(0, 10).map((h) => clampString(h, 200));
  }
  if (trail.imageUrl?.trim()) {
    const cleanedUrl = trail.imageUrl.trim();
    if (cleanedUrl.length > 350000) {
      throw new Error('ขนาดรูปภาพปกเส้นทางใหญ่เกินกำหนด กรุณาอัปโหลดรูปภาพใหม่');
    }
    payload.imageUrl = cleanedUrl;
  }
  if (typeof trail.lat === 'number' && typeof trail.lng === 'number') {
    payload.lat = trail.lat;
    payload.lng = trail.lng;
  }
  if (trail.placeId?.trim()) payload.placeId = clampString(trail.placeId, 200);
  if (trail.placeAddress?.trim()) payload.placeAddress = clampString(trail.placeAddress, 300);
  if (trail.trailCategory?.trim()) payload.trailCategory = clampString(trail.trailCategory, 80);
  if (trail.openPeriodText?.trim()) payload.openPeriodText = clampString(trail.openPeriodText, 300);
  if (trail.startPointLabel?.trim()) payload.startPointLabel = clampString(trail.startPointLabel, 120);
  if (trail.endPointLabel?.trim()) payload.endPointLabel = clampString(trail.endPointLabel, 120);
  if (trail.startUtm?.trim()) payload.startUtm = clampString(trail.startUtm, 80);
  if (trail.endUtm?.trim()) payload.endUtm = clampString(trail.endUtm, 80);

  try {
    const existingSnap = await getDocs(query(collection(db, 'trails'), limit(1)));
    if (existingSnap.empty) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_TRAILS) {
        if (def.id === id) continue;
        batch.set(doc(db, 'trails', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      batch.set(doc(db, 'trails', id), payload);
      await batch.commit();
    } else {
      await setDoc(doc(db, 'trails', id), payload);
    }
    return { ...trail, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `trails/${id}`);
  }
}

export async function deleteTrailOfficer(
  trailId: string,
  officerUid?: string
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'trails'), limit(1)));
    if (existingSnap.empty && officerUid) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_TRAILS) {
        if (def.id === trailId) continue;
        batch.set(doc(db, 'trails', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      await batch.commit();
      return;
    }
    await deleteDoc(doc(db, 'trails', trailId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `trails/${trailId}`);
  }
}

export async function saveLearningModuleOfficer(
  mod: LearningModule,
  officerUid: string
): Promise<LearningModule> {
  const id = sanitizeId(mod.id || `module-${Date.now()}`);
  const rawYoutube = (mod.youtubeUrl || '').trim();
  const normalizedYoutube = rawYoutube ? normalizeYouTubeWatchUrl(rawYoutube) : null;
  if (rawYoutube && !normalizedYoutube) {
    throw new Error('ลิงก์ YouTube ไม่ถูกต้อง กรุณาวางลิงก์จาก youtube.com หรือ youtu.be');
  }

  const payload: Record<string, unknown> = {
    id,
    order: Math.min(999, Math.max(0, Math.round(Number(mod.order) || 1))),
    category: clampString(mod.category, 100),
    title: clampString(mod.title, 200),
    content: clampString(mod.content, 4000),
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (mod.subtitle?.trim()) payload.subtitle = clampString(mod.subtitle, 300);
  if (mod.keyTakeaways && mod.keyTakeaways.length > 0) {
    payload.keyTakeaways = mod.keyTakeaways.slice(0, 10).map((k) => clampString(k, 300));
  }
  const cleanedImageUrl = mod.imageUrl?.trim() || '';
  if (cleanedImageUrl) {
    if (cleanedImageUrl.length > 350000) {
      throw new Error('ขนาดรูปภาพประกอบบทเรียนใหญ่เกินกำหนด กรุณาอัปโหลดรูปภาพใหม่');
    }
    payload.imageUrl = cleanedImageUrl;
  }
  if (normalizedYoutube) payload.youtubeUrl = clampString(normalizedYoutube, 300);

  try {
    const existingSnap = await getDocs(query(collection(db, 'learningModules'), limit(1)));
    if (existingSnap.empty) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_LEARNING_MODULES) {
        if (def.id === id) continue;
        batch.set(doc(db, 'learningModules', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      batch.set(doc(db, 'learningModules', id), payload);
      await batch.commit();
    } else {
      await setDoc(doc(db, 'learningModules', id), payload);
    }
    return {
      ...mod,
      id,
      imageUrl: cleanedImageUrl || undefined,
      youtubeUrl: normalizedYoutube || undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `learningModules/${id}`);
  }
}

export async function deleteLearningModuleOfficer(moduleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'learningModules', moduleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `learningModules/${moduleId}`);
  }
}

export async function saveEcologyEntryOfficer(
  entry: EcologyEntry,
  officerUid: string
): Promise<EcologyEntry> {
  const id = sanitizeId(entry.id || `eco-${Date.now()}`);
  const payload: Record<string, unknown> = {
    id,
    order: Math.min(999, Math.max(0, Math.round(Number(entry.order) || 1))),
    name: clampString(entry.name, 180),
    role: clampString(entry.role, 180),
    description: clampString(entry.description, 2000),
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (entry.imageUrl?.trim()) {
    const cleanedUrl = entry.imageUrl.trim();
    if (cleanedUrl.length > 350000) {
      throw new Error('ขนาดรูปภาพสิ่งมีชีวิตใหญ่เกินกำหนด กรุณาอัปโหลดรูปภาพใหม่');
    }
    payload.imageUrl = cleanedUrl;
  }

  try {
    const existingSnap = await getDocs(query(collection(db, 'ecologyEntries'), limit(1)));
    if (existingSnap.empty) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_ECOLOGY_ENTRIES) {
        if (def.id === id) continue;
        batch.set(doc(db, 'ecologyEntries', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      batch.set(doc(db, 'ecologyEntries', id), payload);
      await batch.commit();
    } else {
      await setDoc(doc(db, 'ecologyEntries', id), payload);
    }
    return { ...entry, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ecologyEntries/${id}`);
  }
}

export async function deleteEcologyEntryOfficer(
  entryId: string,
  officerUid?: string
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'ecologyEntries'), limit(1)));
    if (existingSnap.empty && officerUid) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_ECOLOGY_ENTRIES) {
        if (def.id === entryId) continue;
        batch.set(doc(db, 'ecologyEntries', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      await batch.commit();
      return;
    }
    await deleteDoc(doc(db, 'ecologyEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ecologyEntries/${entryId}`);
  }
}

export async function saveQuizQuestionOfficer(
  qItem: QuizQuestion,
  officerUid: string
): Promise<QuizQuestion> {
  const id = sanitizeId(qItem.id || `quiz-${Date.now()}`);
  const cleanQuestion = clampString(qItem.question || '', 500);
  if (cleanQuestion.length < 3) {
    throw new Error('กรุณากรอกคำถามแบบทดสอบอย่างน้อย 3 ตัวอักษร');
  }
  const cleanOptions = (qItem.options || [])
    .map((opt) => clampString(opt || '', 300))
    .filter((opt) => opt.length > 0)
    .slice(0, 6);
  if (cleanOptions.length < 2) {
    throw new Error('กรุณาระบุตัวเลือกคำตอบอย่างน้อย 2 ข้อ');
  }
  const safeCorrectIndex = Math.min(
    cleanOptions.length - 1,
    Math.max(0, Math.round(Number(qItem.correctIndex) || 0))
  );
  const safeOrder = Math.min(999, Math.max(0, Math.round(Number(qItem.order) || 1)));

  const payload = {
    id,
    order: safeOrder,
    question: cleanQuestion,
    options: cleanOptions,
    correctIndex: safeCorrectIndex,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };

  try {
    const existingSnap = await getDocs(query(collection(db, 'quizQuestions'), limit(1)));
    if (existingSnap.empty) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_ECO_QUIZ_QUESTIONS) {
        if (def.id === id) continue;
        batch.set(doc(db, 'quizQuestions', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      batch.set(doc(db, 'quizQuestions', id), payload);
      await batch.commit();
    } else {
      await setDoc(doc(db, 'quizQuestions', id), payload);
    }
    return {
      id,
      order: safeOrder,
      question: cleanQuestion,
      options: cleanOptions,
      correctIndex: safeCorrectIndex,
      updatedBy: officerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `quizQuestions/${id}`);
  }
}

export async function deleteQuizQuestionOfficer(
  questionId: string,
  officerUid?: string
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'quizQuestions'), limit(1)));
    if (existingSnap.empty && officerUid) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_ECO_QUIZ_QUESTIONS) {
        if (def.id === questionId) continue;
        batch.set(doc(db, 'quizQuestions', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      await batch.commit();
      return;
    }
    await deleteDoc(doc(db, 'quizQuestions', questionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `quizQuestions/${questionId}`);
  }
}

export async function addGalleryPhotoOfficer(
  photo: Omit<GalleryPhoto, 'id' | 'createdAt' | 'createdBy'>,
  officerUid: string
): Promise<GalleryPhoto> {
  const id = sanitizeId(`photo_${Date.now()}`);
  const payload: Record<string, unknown> = {
    id,
    title: clampString(photo.title, 200),
    category: clampString(photo.category, 80),
    imageUrl: photo.imageUrl.trim().slice(0, 350000),
    createdAt: serverTimestamp(),
    createdBy: officerUid,
  };
  if (photo.caption?.trim()) payload.caption = clampString(photo.caption, 500);
  if (photo.driveFileId?.trim()) payload.driveFileId = clampString(photo.driveFileId, 200);

  try {
    await setDoc(doc(db, 'galleryPhotos', id), payload);
    return { ...photo, id, createdBy: officerUid };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `galleryPhotos/${id}`);
  }
}

export async function deleteGalleryPhotoOfficer(photoId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'galleryPhotos', photoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `galleryPhotos/${photoId}`);
  }
}

export async function fetchAdminUsers(): Promise<AdminUser[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
    return snap.docs.map((d) => d.data() as AdminUser);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function saveHandbookItemOfficer(
  item: NatureHandbookItem,
  officerUid: string
): Promise<NatureHandbookItem> {
  const id = sanitizeId(item.id || `hb-${Date.now()}`);
  const allowedCategories: NatureHandbookCategory[] = [
    'prep',
    'firstaid',
    'survival',
    'checklist',
  ];
  const category = allowedCategories.includes(item.category)
    ? item.category
    : 'prep';
  const cleanTitle = clampString(item.title || '', 200);
  if (cleanTitle.length < 1) {
    throw new Error('กรุณากรอกหัวข้อคู่มือห้องเรียนธรรมชาติ');
  }
  const cleanDetail = clampString(item.detail || '', 2000);
  const safeOrder = Math.min(999, Math.max(0, Math.round(Number(item.order) || 1)));
  const cleanedImageUrl = item.imageUrl?.trim() || '';
  if (cleanedImageUrl && cleanedImageUrl.length > 350000) {
    throw new Error('ขนาดรูปภาพประกอบคู่มือใหญ่เกินกำหนด กรุณาอัปโหลดรูปภาพใหม่');
  }

  const payload: Record<string, unknown> = {
    id,
    category,
    order: safeOrder,
    title: cleanTitle,
    detail: cleanDetail,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (cleanedImageUrl) {
    payload.imageUrl = cleanedImageUrl;
  }

  try {
    const existingSnap = await getDocs(query(collection(db, 'handbookItems'), limit(1)));
    if (existingSnap.empty) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_HANDBOOK_ITEMS) {
        if (def.id === id) continue;
        batch.set(doc(db, 'handbookItems', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      batch.set(doc(db, 'handbookItems', id), payload);
      await batch.commit();
    } else {
      await setDoc(doc(db, 'handbookItems', id), payload);
    }
    return {
      id,
      category,
      order: safeOrder,
      title: cleanTitle,
      detail: cleanDetail,
      imageUrl: cleanedImageUrl || undefined,
      updatedBy: officerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `handbookItems/${id}`);
  }
}

export async function deleteHandbookItemOfficer(
  itemId: string,
  officerUid?: string
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'handbookItems'), limit(1)));
    if (existingSnap.empty && officerUid) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_HANDBOOK_ITEMS) {
        if (def.id === itemId) continue;
        batch.set(doc(db, 'handbookItems', def.id), {
          ...def,
          updatedAt: serverTimestamp(),
          updatedBy: officerUid,
        });
      }
      await batch.commit();
      return;
    }
    await deleteDoc(doc(db, 'handbookItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `handbookItems/${itemId}`);
  }
}

export async function saveBookingRulesConfigOfficer(
  config: Omit<BookingRulesConfig, 'id' | 'updatedAt' | 'updatedBy'>,
  officerUid: string
): Promise<BookingRulesConfig> {
  const headerTitle =
    clampString(config.headerTitle || '', 200) ||
    DEFAULT_BOOKING_RULES_CONFIG.headerTitle;
  const rules = (config.rules || [])
    .map((r) => ({
      title: clampString(r.title || '', 200),
      detail: clampString(r.detail || '', 1000),
    }))
    .filter((r) => r.title.length > 0)
    .slice(0, 30);
  const feeFooterNote = clampString(config.feeFooterNote || '', 400);

  const payload = {
    id: 'global',
    headerTitle,
    rules,
    feeFooterNote,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };

  try {
    await setDoc(doc(db, 'bookingRules', 'global'), payload);
    return {
      id: 'global',
      headerTitle,
      rules,
      feeFooterNote,
      updatedBy: officerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'bookingRules/global');
  }
}

export async function saveBackupSheetConfigOfficer(
  config: Omit<BackupSheetConfig, 'id' | 'updatedAt' | 'updatedBy'>,
  officerUid: string
): Promise<BackupSheetConfig> {
  const payload = {
    id: 'global',
    spreadsheetId: clampString(config.spreadsheetId, 200),
    spreadsheetUrl: clampString(config.spreadsheetUrl, 400),
    lastBackedUpAt: clampString(config.lastBackedUpAt, 64),
    lastBackedUpBy: clampString(config.lastBackedUpBy, 160),
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  try {
    await setDoc(doc(db, 'backupConfig', 'global'), payload);
    return {
      ...config,
      id: 'global',
      updatedBy: officerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'backupConfig/global');
  }
}

export async function seedDefaultParkDataOfficer(officerUid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const trail of DEFAULT_TRAILS) {
      batch.set(doc(db, 'trails', trail.id), {
        ...trail,
        updatedAt: serverTimestamp(),
        updatedBy: officerUid,
      });
    }
    for (const mod of DEFAULT_LEARNING_MODULES) {
      batch.set(doc(db, 'learningModules', mod.id), {
        ...mod,
        updatedAt: serverTimestamp(),
        updatedBy: officerUid,
      });
    }
    for (const eco of DEFAULT_ECOLOGY_ENTRIES) {
      batch.set(doc(db, 'ecologyEntries', eco.id), {
        ...eco,
        updatedAt: serverTimestamp(),
        updatedBy: officerUid,
      });
    }
    for (const quiz of DEFAULT_ECO_QUIZ_QUESTIONS) {
      batch.set(doc(db, 'quizQuestions', quiz.id), {
        ...quiz,
        updatedAt: serverTimestamp(),
        updatedBy: officerUid,
      });
    }
    for (const hb of DEFAULT_HANDBOOK_ITEMS) {
      batch.set(doc(db, 'handbookItems', hb.id), {
        ...hb,
        updatedAt: serverTimestamp(),
        updatedBy: officerUid,
      });
    }
    batch.set(doc(db, 'bookingRules', 'global'), {
      ...DEFAULT_BOOKING_RULES_CONFIG,
      updatedAt: serverTimestamp(),
      updatedBy: officerUid,
    });
    for (const photo of DEFAULT_GALLERY_PHOTOS) {
      batch.set(doc(db, 'galleryPhotos', photo.id), {
        ...photo,
        createdAt: serverTimestamp(),
        createdBy: officerUid,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_park_data');
  }
}
