import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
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
  DEFAULT_FIRST_AID_BAG_CONFIG,
  DEFAULT_FIRST_AID_EQUIPMENT,
  DEFAULT_FIRST_AID_TOPICS,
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
  type FirstAidBagConfig,
  type FirstAidEquipmentItem,
  type FirstAidEquipmentPlacement,
  type FirstAidStep,
  type FirstAidTopic,
  type GalleryPhoto,
  type LearningModule,
  type NatureHandbookCategory,
  type NatureHandbookItem,
  type Participant,
  type QuizQuestion,
  type Trail,
  type TrailDifficulty,
} from '../types/park';
import {
  db,
  handleFirestoreError,
  isQuotaExceededError,
  notifyFirestoreQuotaExceeded,
  OperationType,
} from './firebase';

const LEGACY_GUEST_UID_STORAGE_KEY = 'mw_guest_uid_v1';
const LEGACY_GUEST_BOOKINGS_STORAGE_KEY = 'mw_guest_bookings_v1';
const PUBLIC_CACHE_STORAGE_PREFIX = 'mw_pub_cache_v1_';
const PUBLIC_CATALOG_TTL_MS = 60 * 1000;
const QUOTA_READ_TTL_MS = 30 * 1000;

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}

const memoryCatalogCache = new Map<string, CacheEntry<unknown>>();
const inFlightCatalogFetches = new Map<string, Promise<unknown>>();
const memoryDailyQuotaCache = new Map<
  string,
  CacheEntry<{ bookedCount: number; slotBookedCounts: Record<string, number> }>
>();
const inFlightDailyQuotaFetches = new Map<
  string,
  Promise<{ bookedCount: number; slotBookedCounts: Record<string, number> }>
>();
const memoryMonthlyQuotaCache = new Map<string, CacheEntry<Record<string, number>>>();
const inFlightMonthlyQuotaFetches = new Map<string, Promise<Record<string, number>>>();

function readPublicCache<T>(key: string, allowStale = false): T | null {
  const now = Date.now();
  const mem = memoryCatalogCache.get(key) as CacheEntry<T> | undefined;
  if (mem && (allowStale || now - mem.fetchedAt < PUBLIC_CATALOG_TTL_MS)) {
    return mem.data;
  }
  try {
    const raw = localStorage.getItem(`${PUBLIC_CACHE_STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (
      parsed &&
      typeof parsed.fetchedAt === 'number' &&
      'data' in parsed &&
      (allowStale || now - parsed.fetchedAt < PUBLIC_CATALOG_TTL_MS)
    ) {
      memoryCatalogCache.set(key, parsed);
      return parsed.data;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writePublicCache<T>(key: string, data: T): void {
  const entry: CacheEntry<T> = { data, fetchedAt: Date.now() };
  memoryCatalogCache.set(key, entry);
  try {
    localStorage.setItem(
      `${PUBLIC_CACHE_STORAGE_PREFIX}${key}`,
      JSON.stringify(entry)
    );
  } catch {
    // Ignore storage quota exceeded when base64 payloads are large
  }
}

export function invalidatePublicCatalogCache(keys?: string[]): void {
  if (!keys || keys.length === 0) {
    memoryCatalogCache.clear();
    inFlightCatalogFetches.clear();
    try {
      for (const k of [
        'catalogState',
        'trails',
        'learningModules',
        'ecologyEntries',
        'quizQuestions',
        'galleryPhotos',
        'handbookItems',
        'bookingRules',
        'bookingSchedule',
        'firstAidBag',
        'firstAidEquipment',
        'firstAidTopics',
      ]) {
        localStorage.removeItem(`${PUBLIC_CACHE_STORAGE_PREFIX}${k}`);
      }
    } catch {
      // Ignore storage errors
    }
    return;
  }
  for (const key of keys) {
    memoryCatalogCache.delete(key);
    inFlightCatalogFetches.delete(key);
    try {
      localStorage.removeItem(`${PUBLIC_CACHE_STORAGE_PREFIX}${key}`);
    } catch {
      // Ignore
    }
  }
}

export function invalidateQuotaCache(): void {
  memoryDailyQuotaCache.clear();
  inFlightDailyQuotaFetches.clear();
  memoryMonthlyQuotaCache.clear();
  inFlightMonthlyQuotaFetches.clear();
}

async function fetchPublicWithCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  defaultFallback: T
): Promise<T> {
  const cached = readPublicCache<T>(key, false);
  if (cached !== null) {
    return cached;
  }

  const existingInFlight = inFlightCatalogFetches.get(key) as
    | Promise<T>
    | undefined;
  if (existingInFlight) {
    return existingInFlight;
  }

  const run = (async () => {
    try {
      const data = await fetcher();
      writePublicCache(key, data);
      return data;
    } catch (error) {
      if (isQuotaExceededError(error)) {
        notifyFirestoreQuotaExceeded();
        const stale = readPublicCache<T>(key, true);
        return stale !== null ? stale : defaultFallback;
      }
      throw error;
    } finally {
      inFlightCatalogFetches.delete(key);
    }
  })();

  inFlightCatalogFetches.set(key, run);
  return run;
}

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
  return fetchPublicWithCache<BookingSchedule>(
    'bookingSchedule',
    async () => {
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
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return DEFAULT_BOOKING_SCHEDULE;
      }
    },
    DEFAULT_BOOKING_SCHEDULE
  );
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
    invalidatePublicCatalogCache(['bookingSchedule']);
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

export interface CatalogState {
  id: 'global';
  initializedCollections: string[];
  deletedDefaultIds: string[];
}

const ALL_MANAGED_CATALOG_COLLECTIONS = [
  'trails',
  'learningModules',
  'ecologyEntries',
  'quizQuestions',
  'handbookItems',
  'galleryPhotos',
  'firstAidEquipment',
  'firstAidTopics',
] as const;

const KNOWN_DEFAULT_ID_SET = new Set<string>([
  ...DEFAULT_TRAILS.map((t) => t.id),
  ...DEFAULT_LEARNING_MODULES.map((m) => m.id),
  ...DEFAULT_ECOLOGY_ENTRIES.map((e) => e.id),
  ...DEFAULT_ECO_QUIZ_QUESTIONS.map((q) => q.id),
  ...DEFAULT_HANDBOOK_ITEMS.map((h) => h.id),
  'hb-firstaid-1',
  'hb-firstaid-2',
  'hb-firstaid-3',
  ...DEFAULT_GALLERY_PHOTOS.map((g) => g.id),
  ...DEFAULT_FIRST_AID_EQUIPMENT.map((f) => f.id),
  ...DEFAULT_FIRST_AID_TOPICS.map((t) => t.id),
]);

function normalizeCatalogState(raw: Partial<CatalogState> | undefined): CatalogState {
  const initializedCollections = Array.isArray(raw?.initializedCollections)
    ? Array.from(
        new Set(
          raw.initializedCollections
            .filter((s): s is string => typeof s === 'string')
            .map((s) => clampString(s, 60))
            .filter((s) => s.length > 0)
        )
      ).slice(0, 20)
    : [];
  const deletedDefaultIds = Array.isArray(raw?.deletedDefaultIds)
    ? Array.from(
        new Set(
          raw.deletedDefaultIds
            .filter((s): s is string => typeof s === 'string')
            .map((s) => clampString(s, 128))
            .filter((s) => s.length > 0)
        )
      ).slice(0, 200)
    : [];
  return {
    id: 'global',
    initializedCollections,
    deletedDefaultIds,
  };
}

export async function fetchCatalogState(): Promise<CatalogState> {
  const emptyState: CatalogState = {
    id: 'global',
    initializedCollections: [],
    deletedDefaultIds: [],
  };
  return fetchPublicWithCache<CatalogState>(
    'catalogState',
    async () => {
      try {
        const snap = await getDoc(doc(db, 'catalogState', 'global'));
        if (!snap.exists()) return emptyState;
        return normalizeCatalogState(snap.data() as Partial<CatalogState>);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return emptyState;
      }
    },
    emptyState
  );
}

function buildCatalogStateDoc(
  current: CatalogState,
  officerUid: string,
  updates: {
    addInitialized?: string[];
    addDeletedIds?: string[];
    removeDeletedIds?: string[];
    replaceDeletedIds?: string[];
  }
): Record<string, unknown> {
  const initSet = new Set(current.initializedCollections);
  for (const col of updates.addInitialized || []) {
    const clean = clampString(col, 60);
    if (clean) initSet.add(clean);
  }

  const deletedSet = new Set(
    updates.replaceDeletedIds !== undefined
      ? updates.replaceDeletedIds
      : current.deletedDefaultIds
  );
  for (const id of updates.addDeletedIds || []) {
    const clean = clampString(id, 128);
    if (clean) deletedSet.add(clean);
  }
  for (const id of updates.removeDeletedIds || []) {
    deletedSet.delete(id);
  }

  return {
    id: 'global',
    initializedCollections: Array.from(initSet).slice(0, 20),
    deletedDefaultIds: Array.from(deletedSet).slice(0, 200),
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
}

async function recordCatalogChange(
  officerUid: string,
  updates: {
    addInitialized?: string[];
    addDeletedIds?: string[];
    removeDeletedIds?: string[];
  }
): Promise<void> {
  invalidatePublicCatalogCache(['catalogState']);
  const current = await fetchCatalogState();
  const payload = buildCatalogStateDoc(current, officerUid, updates);
  await setDoc(doc(db, 'catalogState', 'global'), payload);
  invalidatePublicCatalogCache(['catalogState']);
}

export async function fetchTrails(): Promise<Trail[]> {
  return fetchPublicWithCache<Trail[]>(
    'trails',
    async () => {
      try {
        const q = query(collection(db, 'trails'), limit(50));
        const [snap, state] = await Promise.all([getDocs(q), fetchCatalogState()]);
        if (snap.empty) {
          if (state.initializedCollections.includes('trails')) return [];
          return DEFAULT_TRAILS.filter((t) => !state.deletedDefaultIds.includes(t.id));
        }
        return snap.docs.map((d) => d.data() as Trail);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        handleFirestoreError(error, OperationType.LIST, 'trails');
      }
    },
    DEFAULT_TRAILS
  );
}

export async function fetchLearningModules(): Promise<LearningModule[]> {
  return fetchPublicWithCache<LearningModule[]>(
    'learningModules',
    async () => {
      try {
        const q = query(collection(db, 'learningModules'), orderBy('order', 'asc'), limit(50));
        const [snap, state] = await Promise.all([getDocs(q), fetchCatalogState()]);
        if (snap.empty) {
          if (state.initializedCollections.includes('learningModules')) return [];
          return DEFAULT_LEARNING_MODULES.filter((m) => !state.deletedDefaultIds.includes(m.id));
        }
        return snap.docs.map((d) => d.data() as LearningModule);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        handleFirestoreError(error, OperationType.LIST, 'learningModules');
      }
    },
    DEFAULT_LEARNING_MODULES
  );
}

export async function fetchEcologyEntries(): Promise<EcologyEntry[]> {
  return fetchPublicWithCache<EcologyEntry[]>(
    'ecologyEntries',
    async () => {
      try {
        const q = query(collection(db, 'ecologyEntries'), orderBy('order', 'asc'), limit(80));
        const [snap, state] = await Promise.all([getDocs(q), fetchCatalogState()]);
        if (snap.empty) {
          if (state.initializedCollections.includes('ecologyEntries')) return [];
          return DEFAULT_ECOLOGY_ENTRIES.filter((e) => !state.deletedDefaultIds.includes(e.id));
        }
        return snap.docs.map((d) => d.data() as EcologyEntry);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return DEFAULT_ECOLOGY_ENTRIES;
      }
    },
    DEFAULT_ECOLOGY_ENTRIES
  );
}

export async function fetchQuizQuestions(): Promise<QuizQuestion[]> {
  return fetchPublicWithCache<QuizQuestion[]>(
    'quizQuestions',
    async () => {
      try {
        const q = query(collection(db, 'quizQuestions'), orderBy('order', 'asc'), limit(50));
        const [snap, state] = await Promise.all([getDocs(q), fetchCatalogState()]);
        if (snap.empty) {
          if (state.initializedCollections.includes('quizQuestions')) return [];
          return DEFAULT_ECO_QUIZ_QUESTIONS.filter((item) => !state.deletedDefaultIds.includes(item.id));
        }
        return snap.docs.map((d) => d.data() as QuizQuestion);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return DEFAULT_ECO_QUIZ_QUESTIONS;
      }
    },
    DEFAULT_ECO_QUIZ_QUESTIONS
  );
}

export async function fetchGalleryPhotos(): Promise<GalleryPhoto[]> {
  return fetchPublicWithCache<GalleryPhoto[]>(
    'galleryPhotos',
    async () => {
      try {
        const q = query(collection(db, 'galleryPhotos'), limit(80));
        const [snap, state] = await Promise.all([getDocs(q), fetchCatalogState()]);
        if (snap.empty) {
          if (state.initializedCollections.includes('galleryPhotos')) return [];
          return DEFAULT_GALLERY_PHOTOS.filter((g) => !state.deletedDefaultIds.includes(g.id));
        }
        return snap.docs.map((d) => d.data() as GalleryPhoto);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        handleFirestoreError(error, OperationType.LIST, 'galleryPhotos');
      }
    },
    DEFAULT_GALLERY_PHOTOS
  );
}

export async function fetchHandbookItems(): Promise<NatureHandbookItem[]> {
  return fetchPublicWithCache<NatureHandbookItem[]>(
    'handbookItems',
    async () => {
      try {
        const q = query(collection(db, 'handbookItems'), orderBy('order', 'asc'), limit(120));
        const [snap, state] = await Promise.all([getDocs(q), fetchCatalogState()]);
        if (snap.empty) {
          if (state.initializedCollections.includes('handbookItems')) return [];
          return DEFAULT_HANDBOOK_ITEMS.filter((h) => !state.deletedDefaultIds.includes(h.id));
        }
        return snap.docs.map((d) => d.data() as NatureHandbookItem);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return DEFAULT_HANDBOOK_ITEMS;
      }
    },
    DEFAULT_HANDBOOK_ITEMS
  );
}

export async function fetchFirstAidBagConfig(): Promise<FirstAidBagConfig> {
  return fetchPublicWithCache<FirstAidBagConfig>(
    'firstAidBag',
    async () => {
      try {
        const snap = await getDoc(doc(db, 'firstAidBag', 'global'));
        if (!snap.exists()) return DEFAULT_FIRST_AID_BAG_CONFIG;
        const raw = snap.data() as Partial<FirstAidBagConfig>;
        return {
          id: 'global',
          title:
            typeof raw.title === 'string' && raw.title.trim()
              ? raw.title
              : DEFAULT_FIRST_AID_BAG_CONFIG.title,
          subtitle:
            typeof raw.subtitle === 'string'
              ? raw.subtitle
              : DEFAULT_FIRST_AID_BAG_CONFIG.subtitle,
          bagImageUrl:
            typeof raw.bagImageUrl === 'string' && raw.bagImageUrl.trim()
              ? raw.bagImageUrl
              : DEFAULT_FIRST_AID_BAG_CONFIG.bagImageUrl,
          updatedAt: raw.updatedAt,
          updatedBy: raw.updatedBy,
        };
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return DEFAULT_FIRST_AID_BAG_CONFIG;
      }
    },
    DEFAULT_FIRST_AID_BAG_CONFIG
  );
}

export async function fetchFirstAidEquipment(): Promise<FirstAidEquipmentItem[]> {
  return fetchPublicWithCache<FirstAidEquipmentItem[]>(
    'firstAidEquipment',
    async () => {
      try {
        const q = query(collection(db, 'firstAidEquipment'), orderBy('order', 'asc'), limit(60));
        const [snap, state] = await Promise.all([getDocs(q), fetchCatalogState()]);
        if (snap.empty) {
          if (state.initializedCollections.includes('firstAidEquipment')) return [];
          return DEFAULT_FIRST_AID_EQUIPMENT.filter(
            (item) => !state.deletedDefaultIds.includes(item.id)
          );
        }
        return snap.docs.map((d) => d.data() as FirstAidEquipmentItem);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return DEFAULT_FIRST_AID_EQUIPMENT;
      }
    },
    DEFAULT_FIRST_AID_EQUIPMENT
  );
}

export async function fetchFirstAidTopics(): Promise<FirstAidTopic[]> {
  return fetchPublicWithCache<FirstAidTopic[]>(
    'firstAidTopics',
    async () => {
      try {
        const q = query(collection(db, 'firstAidTopics'), orderBy('order', 'asc'), limit(40));
        const [snap, state] = await Promise.all([getDocs(q), fetchCatalogState()]);
        if (snap.empty) {
          if (state.initializedCollections.includes('firstAidTopics')) return [];
          return DEFAULT_FIRST_AID_TOPICS.filter(
            (topic) => !state.deletedDefaultIds.includes(topic.id)
          );
        }
        return snap.docs.map((d) => d.data() as FirstAidTopic);
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return DEFAULT_FIRST_AID_TOPICS;
      }
    },
    DEFAULT_FIRST_AID_TOPICS
  );
}

export async function fetchBookingRulesConfig(): Promise<BookingRulesConfig> {
  return fetchPublicWithCache<BookingRulesConfig>(
    'bookingRules',
    async () => {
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
      } catch (error) {
        if (isQuotaExceededError(error)) throw error;
        return DEFAULT_BOOKING_RULES_CONFIG;
      }
    },
    DEFAULT_BOOKING_RULES_CONFIG
  );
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
  const now = Date.now();
  const cached = memoryDailyQuotaCache.get(quotaId);
  if (cached && now - cached.fetchedAt < QUOTA_READ_TTL_MS) {
    return cached.data;
  }
  const existing = inFlightDailyQuotaFetches.get(quotaId);
  if (existing) {
    return existing;
  }

  const run = (async () => {
    try {
      const snap = await getDoc(doc(db, 'dailyQuotas', quotaId));
      const result = !snap.exists()
        ? { bookedCount: 0, slotBookedCounts: {} }
        : {
            bookedCount:
              typeof (snap.data() as DailyQuota).bookedCount === 'number'
                ? (snap.data() as DailyQuota).bookedCount
                : 0,
            slotBookedCounts: sanitizeSlotBookedCountsMap(
              (snap.data() as DailyQuota).slotBookedCounts
            ),
          };
      memoryDailyQuotaCache.set(quotaId, { data: result, fetchedAt: Date.now() });
      return result;
    } catch (error) {
      if (isQuotaExceededError(error)) {
        notifyFirestoreQuotaExceeded();
        return cached?.data || { bookedCount: 0, slotBookedCounts: {} };
      }
      handleFirestoreError(error, OperationType.GET, `dailyQuotas/${quotaId}`);
    } finally {
      inFlightDailyQuotaFetches.delete(quotaId);
    }
  })();

  inFlightDailyQuotaFetches.set(quotaId, run);
  return run;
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
  const cacheKey = `${safeTrailId}_${yearMonth}`;
  const now = Date.now();
  const cached = memoryMonthlyQuotaCache.get(cacheKey);
  if (cached && now - cached.fetchedAt < QUOTA_READ_TTL_MS) {
    return cached.data;
  }
  const existing = inFlightMonthlyQuotaFetches.get(cacheKey);
  if (existing) {
    return existing;
  }

  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-31`;
  const run = (async () => {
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
      memoryMonthlyQuotaCache.set(cacheKey, { data: result, fetchedAt: Date.now() });
      return result;
    } catch (error) {
      if (isQuotaExceededError(error)) {
        notifyFirestoreQuotaExceeded();
        return cached?.data || {};
      }
      handleFirestoreError(error, OperationType.LIST, 'dailyQuotas');
    } finally {
      inFlightMonthlyQuotaFetches.delete(cacheKey);
    }
  })();

  inFlightMonthlyQuotaFetches.set(cacheKey, run);
  return run;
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
    invalidateQuotaCache();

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
      invalidateQuotaCache();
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
    invalidateQuotaCache();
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
    invalidateQuotaCache();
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'trails'), limit(1))),
      fetchCatalogState(),
    ]);
    const shouldSeedOthers =
      existingSnap.empty && !state.initializedCollections.includes('trails');
    const batch = writeBatch(db);
    if (shouldSeedOthers) {
      for (const def of DEFAULT_TRAILS) {
        if (def.id === id || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(doc(db, 'trails', def.id), buildSanitizedTrailDoc(def, officerUid));
      }
    }
    batch.set(doc(db, 'trails', id), payload);
    batch.set(
      doc(db, 'catalogState', 'global'),
      buildCatalogStateDoc(state, officerUid, {
        addInitialized: ['trails'],
        removeDeletedIds: [id],
      })
    );
    await batch.commit();
    invalidatePublicCatalogCache(['trails', 'catalogState']);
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'trails'), limit(1))),
      fetchCatalogState(),
    ]);
    const addDeletedIds = KNOWN_DEFAULT_ID_SET.has(trailId) ? [trailId] : [];
    if (
      existingSnap.empty &&
      !state.initializedCollections.includes('trails') &&
      officerUid
    ) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_TRAILS) {
        if (def.id === trailId || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(doc(db, 'trails', def.id), buildSanitizedTrailDoc(def, officerUid));
      }
      batch.set(
        doc(db, 'catalogState', 'global'),
        buildCatalogStateDoc(state, officerUid, {
          addInitialized: ['trails'],
          addDeletedIds,
        })
      );
      await batch.commit();
      invalidatePublicCatalogCache(['trails', 'catalogState']);
      return;
    }
    await deleteDoc(doc(db, 'trails', trailId));
    invalidatePublicCatalogCache(['trails', 'catalogState']);
    if (officerUid) {
      await recordCatalogChange(officerUid, {
        addInitialized: ['trails'],
        addDeletedIds,
      });
    }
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'learningModules'), limit(1))),
      fetchCatalogState(),
    ]);
    const shouldSeedOthers =
      existingSnap.empty && !state.initializedCollections.includes('learningModules');
    const batch = writeBatch(db);
    if (shouldSeedOthers) {
      for (const def of DEFAULT_LEARNING_MODULES) {
        if (def.id === id || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'learningModules', def.id),
          buildSanitizedModuleDoc(def, officerUid)
        );
      }
    }
    batch.set(doc(db, 'learningModules', id), payload);
    batch.set(
      doc(db, 'catalogState', 'global'),
      buildCatalogStateDoc(state, officerUid, {
        addInitialized: ['learningModules'],
        removeDeletedIds: [id],
      })
    );
    await batch.commit();
    invalidatePublicCatalogCache(['learningModules', 'catalogState']);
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

export async function deleteLearningModuleOfficer(
  moduleId: string,
  officerUid?: string
): Promise<void> {
  try {
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'learningModules'), limit(1))),
      fetchCatalogState(),
    ]);
    const addDeletedIds = KNOWN_DEFAULT_ID_SET.has(moduleId) ? [moduleId] : [];
    if (
      existingSnap.empty &&
      !state.initializedCollections.includes('learningModules') &&
      officerUid
    ) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_LEARNING_MODULES) {
        if (def.id === moduleId || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'learningModules', def.id),
          buildSanitizedModuleDoc(def, officerUid)
        );
      }
      batch.set(
        doc(db, 'catalogState', 'global'),
        buildCatalogStateDoc(state, officerUid, {
          addInitialized: ['learningModules'],
          addDeletedIds,
        })
      );
      await batch.commit();
      invalidatePublicCatalogCache(['learningModules', 'catalogState']);
      return;
    }
    await deleteDoc(doc(db, 'learningModules', moduleId));
    invalidatePublicCatalogCache(['learningModules', 'catalogState']);
    if (officerUid) {
      await recordCatalogChange(officerUid, {
        addInitialized: ['learningModules'],
        addDeletedIds,
      });
    }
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'ecologyEntries'), limit(1))),
      fetchCatalogState(),
    ]);
    const shouldSeedOthers =
      existingSnap.empty && !state.initializedCollections.includes('ecologyEntries');
    const batch = writeBatch(db);
    if (shouldSeedOthers) {
      for (const def of DEFAULT_ECOLOGY_ENTRIES) {
        if (def.id === id || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'ecologyEntries', def.id),
          buildSanitizedEcologyDoc(def, officerUid)
        );
      }
    }
    batch.set(doc(db, 'ecologyEntries', id), payload);
    batch.set(
      doc(db, 'catalogState', 'global'),
      buildCatalogStateDoc(state, officerUid, {
        addInitialized: ['ecologyEntries'],
        removeDeletedIds: [id],
      })
    );
    await batch.commit();
    invalidatePublicCatalogCache(['ecologyEntries', 'catalogState']);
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'ecologyEntries'), limit(1))),
      fetchCatalogState(),
    ]);
    const addDeletedIds = KNOWN_DEFAULT_ID_SET.has(entryId) ? [entryId] : [];
    if (
      existingSnap.empty &&
      !state.initializedCollections.includes('ecologyEntries') &&
      officerUid
    ) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_ECOLOGY_ENTRIES) {
        if (def.id === entryId || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'ecologyEntries', def.id),
          buildSanitizedEcologyDoc(def, officerUid)
        );
      }
      batch.set(
        doc(db, 'catalogState', 'global'),
        buildCatalogStateDoc(state, officerUid, {
          addInitialized: ['ecologyEntries'],
          addDeletedIds,
        })
      );
      await batch.commit();
      invalidatePublicCatalogCache(['ecologyEntries', 'catalogState']);
      return;
    }
    await deleteDoc(doc(db, 'ecologyEntries', entryId));
    invalidatePublicCatalogCache(['ecologyEntries', 'catalogState']);
    if (officerUid) {
      await recordCatalogChange(officerUid, {
        addInitialized: ['ecologyEntries'],
        addDeletedIds,
      });
    }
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'quizQuestions'), limit(1))),
      fetchCatalogState(),
    ]);
    const shouldSeedOthers =
      existingSnap.empty && !state.initializedCollections.includes('quizQuestions');
    const batch = writeBatch(db);
    if (shouldSeedOthers) {
      for (const def of DEFAULT_ECO_QUIZ_QUESTIONS) {
        if (def.id === id || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'quizQuestions', def.id),
          buildSanitizedQuizDoc(def, officerUid)
        );
      }
    }
    batch.set(doc(db, 'quizQuestions', id), payload);
    batch.set(
      doc(db, 'catalogState', 'global'),
      buildCatalogStateDoc(state, officerUid, {
        addInitialized: ['quizQuestions'],
        removeDeletedIds: [id],
      })
    );
    await batch.commit();
    invalidatePublicCatalogCache(['quizQuestions', 'catalogState']);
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'quizQuestions'), limit(1))),
      fetchCatalogState(),
    ]);
    const addDeletedIds = KNOWN_DEFAULT_ID_SET.has(questionId) ? [questionId] : [];
    if (
      existingSnap.empty &&
      !state.initializedCollections.includes('quizQuestions') &&
      officerUid
    ) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_ECO_QUIZ_QUESTIONS) {
        if (def.id === questionId || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'quizQuestions', def.id),
          buildSanitizedQuizDoc(def, officerUid)
        );
      }
      batch.set(
        doc(db, 'catalogState', 'global'),
        buildCatalogStateDoc(state, officerUid, {
          addInitialized: ['quizQuestions'],
          addDeletedIds,
        })
      );
      await batch.commit();
      invalidatePublicCatalogCache(['quizQuestions', 'catalogState']);
      return;
    }
    await deleteDoc(doc(db, 'quizQuestions', questionId));
    invalidatePublicCatalogCache(['quizQuestions', 'catalogState']);
    if (officerUid) {
      await recordCatalogChange(officerUid, {
        addInitialized: ['quizQuestions'],
        addDeletedIds,
      });
    }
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'galleryPhotos'), limit(1))),
      fetchCatalogState(),
    ]);
    const shouldSeedOthers =
      existingSnap.empty && !state.initializedCollections.includes('galleryPhotos');
    const batch = writeBatch(db);
    if (shouldSeedOthers) {
      for (const def of DEFAULT_GALLERY_PHOTOS) {
        if (state.deletedDefaultIds.includes(def.id)) continue;
        const defDoc = buildSanitizedGalleryCreateDoc(def, officerUid);
        if (defDoc) batch.set(doc(db, 'galleryPhotos', def.id), defDoc);
      }
    }
    batch.set(doc(db, 'galleryPhotos', id), payload);
    batch.set(
      doc(db, 'catalogState', 'global'),
      buildCatalogStateDoc(state, officerUid, {
        addInitialized: ['galleryPhotos'],
      })
    );
    await batch.commit();
    invalidatePublicCatalogCache(['galleryPhotos', 'catalogState']);
    return { ...photo, id, createdBy: officerUid };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `galleryPhotos/${id}`);
  }
}

export async function deleteGalleryPhotoOfficer(
  photoId: string,
  officerUid?: string
): Promise<void> {
  try {
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'galleryPhotos'), limit(1))),
      fetchCatalogState(),
    ]);
    const addDeletedIds = KNOWN_DEFAULT_ID_SET.has(photoId) ? [photoId] : [];
    if (
      existingSnap.empty &&
      !state.initializedCollections.includes('galleryPhotos') &&
      officerUid
    ) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_GALLERY_PHOTOS) {
        if (def.id === photoId || state.deletedDefaultIds.includes(def.id)) continue;
        const defDoc = buildSanitizedGalleryCreateDoc(def, officerUid);
        if (defDoc) batch.set(doc(db, 'galleryPhotos', def.id), defDoc);
      }
      batch.set(
        doc(db, 'catalogState', 'global'),
        buildCatalogStateDoc(state, officerUid, {
          addInitialized: ['galleryPhotos'],
          addDeletedIds,
        })
      );
      await batch.commit();
      invalidatePublicCatalogCache(['galleryPhotos', 'catalogState']);
      return;
    }
    await deleteDoc(doc(db, 'galleryPhotos', photoId));
    invalidatePublicCatalogCache(['galleryPhotos', 'catalogState']);
    if (officerUid) {
      await recordCatalogChange(officerUid, {
        addInitialized: ['galleryPhotos'],
        addDeletedIds,
      });
    }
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'handbookItems'), limit(1))),
      fetchCatalogState(),
    ]);
    const shouldSeedOthers =
      existingSnap.empty && !state.initializedCollections.includes('handbookItems');
    const batch = writeBatch(db);
    if (shouldSeedOthers) {
      for (const def of DEFAULT_HANDBOOK_ITEMS) {
        if (def.id === id || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'handbookItems', def.id),
          buildSanitizedHandbookDoc(def, officerUid)
        );
      }
    }
    batch.set(doc(db, 'handbookItems', id), payload);
    batch.set(
      doc(db, 'catalogState', 'global'),
      buildCatalogStateDoc(state, officerUid, {
        addInitialized: ['handbookItems'],
        removeDeletedIds: [id],
      })
    );
    await batch.commit();
    invalidatePublicCatalogCache(['handbookItems', 'catalogState']);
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
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'handbookItems'), limit(1))),
      fetchCatalogState(),
    ]);
    const addDeletedIds = KNOWN_DEFAULT_ID_SET.has(itemId) ? [itemId] : [];
    if (
      existingSnap.empty &&
      !state.initializedCollections.includes('handbookItems') &&
      officerUid
    ) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_HANDBOOK_ITEMS) {
        if (def.id === itemId || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'handbookItems', def.id),
          buildSanitizedHandbookDoc(def, officerUid)
        );
      }
      batch.set(
        doc(db, 'catalogState', 'global'),
        buildCatalogStateDoc(state, officerUid, {
          addInitialized: ['handbookItems'],
          addDeletedIds,
        })
      );
      await batch.commit();
      invalidatePublicCatalogCache(['handbookItems', 'catalogState']);
      return;
    }
    await deleteDoc(doc(db, 'handbookItems', itemId));
    invalidatePublicCatalogCache(['handbookItems', 'catalogState']);
    if (officerUid) {
      await recordCatalogChange(officerUid, {
        addInitialized: ['handbookItems'],
        addDeletedIds,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `handbookItems/${itemId}`);
  }
}

function clampAnchorPercent(val: unknown, fallback = 50): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(100, Math.max(0, num)) * 10) / 10;
}

function buildSanitizedFirstAidBagDoc(
  config: Omit<FirstAidBagConfig, 'id' | 'updatedAt' | 'updatedBy'>,
  officerUid: string
): Record<string, unknown> {
  const cleanTitle =
    clampString(config.title || '', 200) || DEFAULT_FIRST_AID_BAG_CONFIG.title;
  const cleanSubtitle = clampString(config.subtitle || '', 400);
  const cleanBagUrl =
    (config.bagImageUrl || '').trim() || DEFAULT_FIRST_AID_BAG_CONFIG.bagImageUrl;
  if (cleanBagUrl.length > 350000) {
    throw new Error('ขนาดรูปภาพกระเป๋ายาใหญ่เกินกำหนด กรุณาครอปหรือเลือกรูปภาพใหม่');
  }
  return {
    id: 'global',
    title: cleanTitle,
    subtitle: cleanSubtitle,
    bagImageUrl: cleanBagUrl,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
}

function buildSanitizedFirstAidEquipmentDoc(
  item: FirstAidEquipmentItem,
  officerUid: string
): Record<string, unknown> {
  const id = sanitizeId(item.id || `fa-eq-${Date.now()}`);
  const allowedPlacements: FirstAidEquipmentPlacement[] = ['left', 'right', 'bottom'];
  const placement: FirstAidEquipmentPlacement = allowedPlacements.includes(item.placement)
    ? item.placement
    : 'left';
  const cleanName = clampString(item.name || id, 160) || id;
  const cleanDetail = clampString(item.detail || '', 600);
  const safeOrder = Math.min(999, Math.max(0, Math.round(Number(item.order) || 1)));
  const anchorX = clampAnchorPercent(item.anchorX, 50);
  const anchorY = clampAnchorPercent(item.anchorY, 50);

  const payload: Record<string, unknown> = {
    id,
    order: safeOrder,
    name: cleanName,
    detail: cleanDetail,
    placement,
    anchorX,
    anchorY,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (item.imageUrl?.trim()) {
    const cleanedUrl = item.imageUrl.trim();
    if (cleanedUrl.length > 350000) {
      throw new Error('ขนาดรูปภาพอุปกรณ์ใหญ่เกินกำหนด กรุณาครอปหรืออัปโหลดใหม่');
    }
    payload.imageUrl = cleanedUrl;
  }
  return payload;
}

function sanitizeFirstAidStepsList(rawSteps: FirstAidStep[] | undefined): FirstAidStep[] {
  const cleaned: FirstAidStep[] = [];
  const source = Array.isArray(rawSteps) ? rawSteps.slice(0, 10) : [];
  source.forEach((step, idx) => {
    const cleanTitle = clampString(step?.title || '', 200);
    const cleanDesc = clampString(step?.description || '', 1200);
    if (!cleanTitle && !cleanDesc) return;
    const item: FirstAidStep = {
      order: Math.min(99, Math.max(1, Math.round(Number(step?.order) || idx + 1))),
      title: cleanTitle || `ขั้นตอนที่ ${idx + 1}`,
      description: cleanDesc,
    };
    const img = step?.imageUrl?.trim();
    if (img) {
      if (img.length > 350000) {
        throw new Error(
          `ขนาดรูปภาพประกอบขั้นตอนที่ ${idx + 1} ใหญ่เกินกำหนด กรุณาครอปหรือเลือกภาพใหม่`
        );
      }
      item.imageUrl = img;
    }
    cleaned.push(item);
  });
  return cleaned;
}

function buildSanitizedFirstAidTopicDoc(
  topic: FirstAidTopic,
  officerUid: string
): Record<string, unknown> {
  const id = sanitizeId(topic.id || `fa-topic-${Date.now()}`);
  const cleanTitle = clampString(topic.title || id, 200) || id;
  const cleanSummary = clampString(topic.summary || '', 1500);
  const safeOrder = Math.min(999, Math.max(0, Math.round(Number(topic.order) || 1)));
  const cleanCaution = topic.cautionNote?.trim()
    ? clampString(topic.cautionNote, 600)
    : '';
  const cleanSteps = sanitizeFirstAidStepsList(topic.steps);

  const sizeCheck = JSON.stringify({
    id,
    order: safeOrder,
    title: cleanTitle,
    summary: cleanSummary,
    cautionNote: cleanCaution,
    steps: cleanSteps,
  });
  if (sizeCheck.length > 900000) {
    throw new Error(
      'ขนาดข้อมูลรวมของหัวข้อและรูปภาพขั้นตอนเกินขีดจำกัดฐานข้อมูล (900 KB) กรุณาลดขนาดรูปภาพหรือใช้รูปภาพบางขั้นตอนให้น้อยลง'
    );
  }

  const payload: Record<string, unknown> = {
    id,
    order: safeOrder,
    title: cleanTitle,
    summary: cleanSummary,
    steps: cleanSteps,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (cleanCaution) {
    payload.cautionNote = cleanCaution;
  }
  return payload;
}

export async function saveFirstAidBagConfigOfficer(
  config: Omit<FirstAidBagConfig, 'id' | 'updatedAt' | 'updatedBy'>,
  officerUid: string
): Promise<FirstAidBagConfig> {
  const payload = buildSanitizedFirstAidBagDoc(config, officerUid);
  try {
    await setDoc(doc(db, 'firstAidBag', 'global'), payload);
    invalidatePublicCatalogCache(['firstAidBag']);
    return {
      id: 'global',
      title: String(payload.title),
      subtitle: String(payload.subtitle),
      bagImageUrl: String(payload.bagImageUrl),
      updatedBy: officerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'firstAidBag/global');
  }
}

export async function saveFirstAidEquipmentOfficer(
  item: FirstAidEquipmentItem,
  officerUid: string
): Promise<FirstAidEquipmentItem> {
  const payload = buildSanitizedFirstAidEquipmentDoc(item, officerUid);
  const id = String(payload.id);

  try {
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'firstAidEquipment'), limit(1))),
      fetchCatalogState(),
    ]);
    const shouldSeedOthers =
      existingSnap.empty && !state.initializedCollections.includes('firstAidEquipment');
    const batch = writeBatch(db);
    if (shouldSeedOthers) {
      for (const def of DEFAULT_FIRST_AID_EQUIPMENT) {
        if (def.id === id || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'firstAidEquipment', def.id),
          buildSanitizedFirstAidEquipmentDoc(def, officerUid)
        );
      }
    }
    batch.set(doc(db, 'firstAidEquipment', id), payload);
    batch.set(
      doc(db, 'catalogState', 'global'),
      buildCatalogStateDoc(state, officerUid, {
        addInitialized: ['firstAidEquipment'],
        removeDeletedIds: [id],
      })
    );
    await batch.commit();
    invalidatePublicCatalogCache(['firstAidEquipment', 'catalogState']);
    return {
      id,
      order: Number(payload.order),
      name: String(payload.name),
      detail: String(payload.detail),
      imageUrl: typeof payload.imageUrl === 'string' ? payload.imageUrl : undefined,
      placement: payload.placement as FirstAidEquipmentPlacement,
      anchorX: Number(payload.anchorX),
      anchorY: Number(payload.anchorY),
      updatedBy: officerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `firstAidEquipment/${id}`);
  }
}

export async function deleteFirstAidEquipmentOfficer(
  itemId: string,
  officerUid?: string
): Promise<void> {
  try {
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'firstAidEquipment'), limit(1))),
      fetchCatalogState(),
    ]);
    const addDeletedIds = KNOWN_DEFAULT_ID_SET.has(itemId) ? [itemId] : [];
    if (
      existingSnap.empty &&
      !state.initializedCollections.includes('firstAidEquipment') &&
      officerUid
    ) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_FIRST_AID_EQUIPMENT) {
        if (def.id === itemId || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'firstAidEquipment', def.id),
          buildSanitizedFirstAidEquipmentDoc(def, officerUid)
        );
      }
      batch.set(
        doc(db, 'catalogState', 'global'),
        buildCatalogStateDoc(state, officerUid, {
          addInitialized: ['firstAidEquipment'],
          addDeletedIds,
        })
      );
      await batch.commit();
      invalidatePublicCatalogCache(['firstAidEquipment', 'catalogState']);
      return;
    }
    await deleteDoc(doc(db, 'firstAidEquipment', itemId));
    invalidatePublicCatalogCache(['firstAidEquipment', 'catalogState']);
    if (officerUid) {
      await recordCatalogChange(officerUid, {
        addInitialized: ['firstAidEquipment'],
        addDeletedIds,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `firstAidEquipment/${itemId}`);
  }
}

export async function saveFirstAidTopicOfficer(
  topic: FirstAidTopic,
  officerUid: string
): Promise<FirstAidTopic> {
  const payload = buildSanitizedFirstAidTopicDoc(topic, officerUid);
  const id = String(payload.id);

  try {
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'firstAidTopics'), limit(1))),
      fetchCatalogState(),
    ]);
    const shouldSeedOthers =
      existingSnap.empty && !state.initializedCollections.includes('firstAidTopics');
    const batch = writeBatch(db);
    if (shouldSeedOthers) {
      for (const def of DEFAULT_FIRST_AID_TOPICS) {
        if (def.id === id || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'firstAidTopics', def.id),
          buildSanitizedFirstAidTopicDoc(def, officerUid)
        );
      }
    }
    batch.set(doc(db, 'firstAidTopics', id), payload);
    batch.set(
      doc(db, 'catalogState', 'global'),
      buildCatalogStateDoc(state, officerUid, {
        addInitialized: ['firstAidTopics'],
        removeDeletedIds: [id],
      })
    );
    await batch.commit();
    invalidatePublicCatalogCache(['firstAidTopics', 'catalogState']);
    return {
      id,
      order: Number(payload.order),
      title: String(payload.title),
      summary: String(payload.summary),
      cautionNote:
        typeof payload.cautionNote === 'string' ? payload.cautionNote : undefined,
      steps: payload.steps as FirstAidStep[],
      updatedBy: officerUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `firstAidTopics/${id}`);
  }
}

export async function deleteFirstAidTopicOfficer(
  topicId: string,
  officerUid?: string
): Promise<void> {
  try {
    const [existingSnap, state] = await Promise.all([
      getDocs(query(collection(db, 'firstAidTopics'), limit(1))),
      fetchCatalogState(),
    ]);
    const addDeletedIds = KNOWN_DEFAULT_ID_SET.has(topicId) ? [topicId] : [];
    if (
      existingSnap.empty &&
      !state.initializedCollections.includes('firstAidTopics') &&
      officerUid
    ) {
      const batch = writeBatch(db);
      for (const def of DEFAULT_FIRST_AID_TOPICS) {
        if (def.id === topicId || state.deletedDefaultIds.includes(def.id)) continue;
        batch.set(
          doc(db, 'firstAidTopics', def.id),
          buildSanitizedFirstAidTopicDoc(def, officerUid)
        );
      }
      batch.set(
        doc(db, 'catalogState', 'global'),
        buildCatalogStateDoc(state, officerUid, {
          addInitialized: ['firstAidTopics'],
          addDeletedIds,
        })
      );
      await batch.commit();
      invalidatePublicCatalogCache(['firstAidTopics', 'catalogState']);
      return;
    }
    await deleteDoc(doc(db, 'firstAidTopics', topicId));
    invalidatePublicCatalogCache(['firstAidTopics', 'catalogState']);
    if (officerUid) {
      await recordCatalogChange(officerUid, {
        addInitialized: ['firstAidTopics'],
        addDeletedIds,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `firstAidTopics/${topicId}`);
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
    invalidatePublicCatalogCache(['bookingRules']);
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

export function formatFirestoreErrorMessage(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  let parsedError = rawMessage;
  let parsedPath = '';

  try {
    const parsed = JSON.parse(rawMessage) as { error?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      parsedError = parsed.error;
      parsedPath = typeof parsed.path === 'string' ? parsed.path : '';
    }
  } catch {
    // Plain error message
  }

  const lower = parsedError.toLowerCase();
  if (
    lower.includes('resource-exhausted') ||
    lower.includes('quota limit exceeded') ||
    lower.includes('quota exceeded')
  ) {
    return 'โควตาการอ่านข้อมูลฟรีรายวันของฐานข้อมูล Firestore เต็มชั่วคราว ระบบจะรีเซ็ตโควตาอัตโนมัติในวันถัดไป (เวลาเที่ยงคืน Pacific หรือประมาณ 15:00 น. เวลาไทย) หรือสามารถอัปเกรดแผนฐานข้อมูลใน Firebase Console';
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return parsedPath
      ? `ไม่มีสิทธิ์เข้าถึงหรือแก้ไขข้อมูล (${parsedPath}) กรุณาตรวจสอบว่าได้เข้าสู่ระบบด้วยอีเมลเจ้าหน้าที่ที่ได้รับอนุญาตแล้ว`
      : 'ไม่มีสิทธิ์เข้าถึงหรือแก้ไขข้อมูลในฐานข้อมูล กรุณาเข้าสู่ระบบด้วยบัญชีเจ้าหน้าที่ที่ได้รับอนุญาต';
  }
  if (lower.includes('the client is offline') || lower.includes('unavailable')) {
    return 'ไม่สามารถเชื่อมต่อฐานข้อมูล Firestore ได้ชั่วคราว กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง';
  }
  if (lower.includes('invalid-argument') || lower.includes('exceeds the maximum')) {
    return 'ข้อมูลบางรายการมีขนาดใหญ่เกินกำหนดหรือรูปแบบไม่ถูกต้อง กรุณาลดขนาดรูปภาพแล้วลองใหม่';
  }
  return parsedError || 'เกิดข้อผิดพลาดในการติดต่อฐานข้อมูล Firestore';
}

function buildSanitizedTrailDoc(
  trail: Trail,
  officerUid: string
): Record<string, unknown> {
  const id = sanitizeId(trail.id || trail.name || `trail-${Date.now()}`);
  const difficulty: TrailDifficulty =
    trail.difficulty === 'ง่าย' || trail.difficulty === 'ท้าทาย'
      ? trail.difficulty
      : 'ปานกลาง';
  const payload: Record<string, unknown> = {
    id,
    name: clampString(trail.name || id, 180) || id,
    description: clampString(trail.description || '-', 2000) || '-',
    distanceKm: Math.min(200, Math.max(0, Number(trail.distanceKm) || 0)),
    durationText: clampString(trail.durationText || '-', 80) || '-',
    difficulty,
    maxDailyQuota: Math.min(500, Math.max(1, Math.round(Number(trail.maxDailyQuota) || 20))),
    requiresBooking: trail.requiresBooking !== false,
    isActive: trail.isActive !== false,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (trail.englishName?.trim()) payload.englishName = clampString(trail.englishName, 180);
  if (typeof trail.elevationM === 'number' && Number.isFinite(trail.elevationM)) {
    payload.elevationM = Math.min(4000, Math.max(0, trail.elevationM));
  }
  if (Array.isArray(trail.highlights) && trail.highlights.length > 0) {
    const cleanHighlights = trail.highlights
      .map((h) => clampString(String(h || ''), 200))
      .filter((h) => h.length > 0)
      .slice(0, 10);
    if (cleanHighlights.length > 0) payload.highlights = cleanHighlights;
  }
  if (trail.imageUrl?.trim()) {
    const url = trail.imageUrl.trim();
    if (url.length <= 350000) payload.imageUrl = url;
  }
  if (typeof trail.lat === 'number' && typeof trail.lng === 'number' && Number.isFinite(trail.lat) && Number.isFinite(trail.lng)) {
    payload.lat = Math.min(90, Math.max(-90, trail.lat));
    payload.lng = Math.min(180, Math.max(-180, trail.lng));
  }
  if (trail.placeId?.trim()) payload.placeId = clampString(trail.placeId, 200);
  if (trail.placeAddress?.trim()) payload.placeAddress = clampString(trail.placeAddress, 300);
  if (trail.trailCategory?.trim()) payload.trailCategory = clampString(trail.trailCategory, 80);
  if (trail.openPeriodText?.trim()) payload.openPeriodText = clampString(trail.openPeriodText, 300);
  if (trail.startPointLabel?.trim()) payload.startPointLabel = clampString(trail.startPointLabel, 120);
  if (trail.endPointLabel?.trim()) payload.endPointLabel = clampString(trail.endPointLabel, 120);
  if (trail.startUtm?.trim()) payload.startUtm = clampString(trail.startUtm, 80);
  if (trail.endUtm?.trim()) payload.endUtm = clampString(trail.endUtm, 80);
  return payload;
}

function buildSanitizedModuleDoc(
  mod: LearningModule,
  officerUid: string
): Record<string, unknown> {
  const id = sanitizeId(mod.id || `module-${Date.now()}`);
  const payload: Record<string, unknown> = {
    id,
    order: Math.min(999, Math.max(0, Math.round(Number(mod.order) || 1))),
    category: clampString(mod.category || 'ทั่วไป', 100) || 'ทั่วไป',
    title: clampString(mod.title || id, 200) || id,
    content: clampString(mod.content || '-', 4000) || '-',
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (mod.subtitle?.trim()) payload.subtitle = clampString(mod.subtitle, 300);
  if (Array.isArray(mod.keyTakeaways) && mod.keyTakeaways.length > 0) {
    const cleanTakeaways = mod.keyTakeaways
      .map((k) => clampString(String(k || ''), 300))
      .filter((k) => k.length > 0)
      .slice(0, 10);
    if (cleanTakeaways.length > 0) payload.keyTakeaways = cleanTakeaways;
  }
  if (mod.imageUrl?.trim()) {
    const url = mod.imageUrl.trim();
    if (url.length <= 350000) payload.imageUrl = url;
  }
  if (mod.youtubeUrl?.trim()) {
    const normalized = normalizeYouTubeWatchUrl(mod.youtubeUrl.trim());
    if (normalized) payload.youtubeUrl = clampString(normalized, 300);
  }
  return payload;
}

function buildSanitizedEcologyDoc(
  entry: EcologyEntry,
  officerUid: string
): Record<string, unknown> {
  const id = sanitizeId(entry.id || `eco-${Date.now()}`);
  const payload: Record<string, unknown> = {
    id,
    order: Math.min(999, Math.max(0, Math.round(Number(entry.order) || 1))),
    name: clampString(entry.name || id, 180) || id,
    role: clampString(entry.role || '-', 180) || '-',
    description: clampString(entry.description || '-', 2000) || '-',
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (entry.imageUrl?.trim()) {
    const url = entry.imageUrl.trim();
    if (url.length <= 350000) payload.imageUrl = url;
  }
  return payload;
}

function buildSanitizedQuizDoc(
  qItem: QuizQuestion,
  officerUid: string
): Record<string, unknown> {
  const id = sanitizeId(qItem.id || `quiz-${Date.now()}`);
  const cleanOptions = (Array.isArray(qItem.options) ? qItem.options : [])
    .map((o) => clampString(String(o || ''), 300))
    .filter((o) => o.length > 0)
    .slice(0, 6);
  while (cleanOptions.length < 2) {
    cleanOptions.push(`ตัวเลือกที่ ${cleanOptions.length + 1}`);
  }
  const safeCorrectIndex = Math.min(
    cleanOptions.length - 1,
    Math.max(0, Math.round(Number(qItem.correctIndex) || 0))
  );
  return {
    id,
    order: Math.min(999, Math.max(0, Math.round(Number(qItem.order) || 1))),
    question: clampString(qItem.question || 'คำถามแบบทดสอบ', 500) || 'คำถามแบบทดสอบ',
    options: cleanOptions,
    correctIndex: safeCorrectIndex,
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
}

function buildSanitizedHandbookDoc(
  item: NatureHandbookItem,
  officerUid: string
): Record<string, unknown> {
  const id = sanitizeId(item.id || `hb-${Date.now()}`);
  const allowedCategories: NatureHandbookCategory[] = [
    'prep',
    'firstaid',
    'survival',
    'checklist',
  ];
  const category = allowedCategories.includes(item.category) ? item.category : 'prep';
  const payload: Record<string, unknown> = {
    id,
    category,
    order: Math.min(999, Math.max(0, Math.round(Number(item.order) || 1))),
    title: clampString(item.title || id, 200) || id,
    detail: clampString(item.detail || '', 2000),
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
  if (item.imageUrl?.trim()) {
    const url = item.imageUrl.trim();
    if (url.length <= 350000) payload.imageUrl = url;
  }
  return payload;
}

function buildSanitizedBookingRulesDoc(
  rulesConfig: Omit<BookingRulesConfig, 'id' | 'updatedAt' | 'updatedBy'>,
  officerUid: string
): Record<string, unknown> {
  const headerTitle =
    clampString(rulesConfig.headerTitle || '', 200) ||
    DEFAULT_BOOKING_RULES_CONFIG.headerTitle;
  const rules = (Array.isArray(rulesConfig.rules) ? rulesConfig.rules : [])
    .map((r) => ({
      title: clampString(String(r?.title || ''), 200),
      detail: clampString(String(r?.detail || ''), 1000),
    }))
    .filter((r) => r.title.length > 0)
    .slice(0, 30);
  return {
    id: 'global',
    headerTitle,
    rules,
    feeFooterNote: clampString(rulesConfig.feeFooterNote || '', 400),
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
}

function buildSanitizedBookingScheduleDoc(
  schedule: Omit<BookingSchedule, 'id' | 'updatedAt' | 'updatedBy'>,
  officerUid: string
): Record<string, unknown> {
  const cleanOpen = Array.from(
    new Set((Array.isArray(schedule.openDates) ? schedule.openDates : []).filter((d) => DATE_PATTERN.test(d)))
  )
    .sort()
    .slice(0, 400);
  const cleanClosed = Array.from(
    new Set((Array.isArray(schedule.closedDates) ? schedule.closedDates : []).filter((d) => DATE_PATTERN.test(d)))
  )
    .sort()
    .slice(0, 400);
  const cleanTimeSlots = sanitizeTimeSlotsList(schedule.timeSlots);
  const cleanTimeSlotQuotas = sanitizeTimeSlotQuotasMap(
    schedule.timeSlotQuotas,
    cleanTimeSlots,
    true
  );
  return {
    id: 'global',
    mode: schedule.mode === 'only_open_dates' ? 'only_open_dates' : 'open_except_closed',
    openDates: cleanOpen,
    closedDates: cleanClosed,
    minDate: schedule.minDate && DATE_PATTERN.test(schedule.minDate) ? schedule.minDate : '',
    maxDate: schedule.maxDate && DATE_PATTERN.test(schedule.maxDate) ? schedule.maxDate : '',
    note: schedule.note ? clampString(schedule.note, 400) : '',
    timeSlots: cleanTimeSlots,
    timeSlotQuotas: cleanTimeSlotQuotas,
    parkOpenHoursText:
      clampString(schedule.parkOpenHoursText || '', 200) ||
      DEFAULT_BOOKING_SCHEDULE.parkOpenHoursText ||
      'เปิดบริการทุกวัน 08:00 – 16:30 น.',
    annualClosureEnabled: schedule.annualClosureEnabled !== false,
    annualClosureMonths: Array.isArray(schedule.annualClosureMonths)
      ? sanitizeClosureMonthsList(schedule.annualClosureMonths)
      : [3, 4],
    annualClosureNote:
      schedule.annualClosureNote !== undefined
        ? clampString(schedule.annualClosureNote, 300)
        : '',
    updatedAt: serverTimestamp(),
    updatedBy: officerUid,
  };
}

function buildSanitizedGalleryCreateDoc(
  photo: GalleryPhoto,
  officerUid: string
): Record<string, unknown> | null {
  const id = sanitizeId(photo.id || `photo_${Date.now()}`);
  const imageUrl = (photo.imageUrl || '').trim().slice(0, 350000);
  if (!imageUrl) return null;
  const payload: Record<string, unknown> = {
    id,
    title: clampString(photo.title || id, 200) || id,
    category: clampString(photo.category || 'เส้นทางเดินป่า', 80) || 'เส้นทางเดินป่า',
    imageUrl,
    createdAt: serverTimestamp(),
    createdBy: officerUid,
  };
  if (photo.caption?.trim()) payload.caption = clampString(photo.caption, 500);
  if (photo.driveFileId?.trim()) payload.driveFileId = clampString(photo.driveFileId, 200);
  return payload;
}

async function commitWriteOpsInChunks(
  ops: Array<{
    ref: ReturnType<typeof doc>;
    data: Record<string, unknown>;
  }>
): Promise<void> {
  const CHUNK_SIZE = 300;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK_SIZE)) {
      batch.set(op.ref, op.data);
    }
    await batch.commit();
  }
}

export interface FirestoreCollectionStats {
  trails: number;
  learningModules: number;
  handbookItems: number;
  firstAidEquipment: number;
  firstAidTopics: number;
  hasFirstAidBag: boolean;
  ecologyEntries: number;
  quizQuestions: number;
  galleryPhotos: number;
  hasBookingRules: boolean;
  hasBookingSchedule: boolean;
  bookings: number;
}

export async function fetchFirestoreCollectionStats(): Promise<FirestoreCollectionStats> {
  try {
    const [
      trailsSnap,
      modulesSnap,
      handbookSnap,
      firstAidEquipmentSnap,
      firstAidTopicsSnap,
      firstAidBagDoc,
      ecologySnap,
      quizSnap,
      gallerySnap,
      rulesDoc,
      scheduleDoc,
      bookingsSnap,
    ] = await Promise.all([
      getCountFromServer(collection(db, 'trails')),
      getCountFromServer(collection(db, 'learningModules')),
      getCountFromServer(collection(db, 'handbookItems')),
      getCountFromServer(collection(db, 'firstAidEquipment')),
      getCountFromServer(collection(db, 'firstAidTopics')),
      getDoc(doc(db, 'firstAidBag', 'global')),
      getCountFromServer(collection(db, 'ecologyEntries')),
      getCountFromServer(collection(db, 'quizQuestions')),
      getCountFromServer(collection(db, 'galleryPhotos')),
      getDoc(doc(db, 'bookingRules', 'global')),
      getDoc(doc(db, 'bookingSettings', 'global')),
      getCountFromServer(collection(db, 'bookings')),
    ]);

    return {
      trails: trailsSnap.data().count,
      learningModules: modulesSnap.data().count,
      handbookItems: handbookSnap.data().count,
      firstAidEquipment: firstAidEquipmentSnap.data().count,
      firstAidTopics: firstAidTopicsSnap.data().count,
      hasFirstAidBag: firstAidBagDoc.exists(),
      ecologyEntries: ecologySnap.data().count,
      quizQuestions: quizSnap.data().count,
      galleryPhotos: gallerySnap.data().count,
      hasBookingRules: rulesDoc.exists(),
      hasBookingSchedule: scheduleDoc.exists(),
      bookings: bookingsSnap.data().count,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'firestore_stats');
  }
}

export interface SeedResult {
  createdCount: number;
  skippedCount: number;
  collectionsSeeded: string[];
  preservedCollections: string[];
}

export async function seedDefaultParkDataOfficer(
  officerUid: string,
  currentData?: Partial<RestoreBackupPayloadInput>
): Promise<SeedResult> {
  try {
    const [
      trailsSnap,
      modulesSnap,
      ecologySnap,
      quizSnap,
      handbookSnap,
      gallerySnap,
      firstAidEquipSnap,
      firstAidTopicSnap,
      firstAidBagDoc,
      rulesDoc,
      scheduleDoc,
      state,
    ] = await Promise.all([
      getDocs(query(collection(db, 'trails'), limit(100))),
      getDocs(query(collection(db, 'learningModules'), limit(100))),
      getDocs(query(collection(db, 'ecologyEntries'), limit(100))),
      getDocs(query(collection(db, 'quizQuestions'), limit(100))),
      getDocs(query(collection(db, 'handbookItems'), limit(150))),
      getDocs(query(collection(db, 'galleryPhotos'), limit(200))),
      getDocs(query(collection(db, 'firstAidEquipment'), limit(60))),
      getDocs(query(collection(db, 'firstAidTopics'), limit(40))),
      getDoc(doc(db, 'firstAidBag', 'global')),
      getDoc(doc(db, 'bookingRules', 'global')),
      getDoc(doc(db, 'bookingSettings', 'global')),
      fetchCatalogState(),
    ]);

    const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
    const seededSet = new Set<string>();
    const preservedSet = new Set<string>();
    let skippedCount = 0;

    const deletedSet = new Set(state.deletedDefaultIds);

    // Trails
    if (state.initializedCollections.includes('trails') || !trailsSnap.empty) {
      skippedCount += trailsSnap.size;
      preservedSet.add('เส้นทางเดินป่า');
    } else {
      const sourceTrails = (currentData?.trails || DEFAULT_TRAILS).filter(
        (t) => !deletedSet.has(t.id)
      );
      for (const trail of sourceTrails) {
        const payload = buildSanitizedTrailDoc(trail, officerUid);
        ops.push({ ref: doc(db, 'trails', String(payload.id)), data: payload });
        seededSet.add('เส้นทางเดินป่า');
      }
    }

    // Learning Modules (never resurrect deleted modules!)
    if (
      state.initializedCollections.includes('learningModules') ||
      !modulesSnap.empty
    ) {
      skippedCount += modulesSnap.size;
      preservedSet.add('บทเรียนห้องเรียนรู้');
    } else {
      const sourceModules = (
        currentData?.modules || DEFAULT_LEARNING_MODULES
      ).filter((m) => !deletedSet.has(m.id));
      for (const mod of sourceModules) {
        const payload = buildSanitizedModuleDoc(mod, officerUid);
        ops.push({
          ref: doc(db, 'learningModules', String(payload.id)),
          data: payload,
        });
        seededSet.add('บทเรียนห้องเรียนรู้');
      }
    }

    // Ecology Entries
    if (
      state.initializedCollections.includes('ecologyEntries') ||
      !ecologySnap.empty
    ) {
      skippedCount += ecologySnap.size;
      preservedSet.add('สารานุกรมสิ่งมีชีวิต');
    } else {
      const sourceEco = (
        currentData?.ecologyEntries || DEFAULT_ECOLOGY_ENTRIES
      ).filter((e) => !deletedSet.has(e.id));
      for (const eco of sourceEco) {
        const payload = buildSanitizedEcologyDoc(eco, officerUid);
        ops.push({
          ref: doc(db, 'ecologyEntries', String(payload.id)),
          data: payload,
        });
        seededSet.add('สารานุกรมสิ่งมีชีวิต');
      }
    }

    // Quiz Questions
    if (state.initializedCollections.includes('quizQuestions') || !quizSnap.empty) {
      skippedCount += quizSnap.size;
      preservedSet.add('แบบทดสอบ');
    } else {
      const sourceQuiz = (
        currentData?.quizQuestions || DEFAULT_ECO_QUIZ_QUESTIONS
      ).filter((q) => !deletedSet.has(q.id));
      for (const quiz of sourceQuiz) {
        const payload = buildSanitizedQuizDoc(quiz, officerUid);
        ops.push({
          ref: doc(db, 'quizQuestions', String(payload.id)),
          data: payload,
        });
        seededSet.add('แบบทดสอบ');
      }
    }

    // Handbook Items
    if (
      state.initializedCollections.includes('handbookItems') ||
      !handbookSnap.empty
    ) {
      skippedCount += handbookSnap.size;
      preservedSet.add('คู่มือห้องเรียนธรรมชาติ');
    } else {
      const sourceHandbook = (
        currentData?.handbookItems || DEFAULT_HANDBOOK_ITEMS
      ).filter((h) => !deletedSet.has(h.id));
      for (const hb of sourceHandbook) {
        const payload = buildSanitizedHandbookDoc(hb, officerUid);
        ops.push({
          ref: doc(db, 'handbookItems', String(payload.id)),
          data: payload,
        });
        seededSet.add('คู่มือห้องเรียนธรรมชาติ');
      }
    }

    // Booking Rules
    if (!rulesDoc.exists()) {
      ops.push({
        ref: doc(db, 'bookingRules', 'global'),
        data: buildSanitizedBookingRulesDoc(
          currentData?.bookingRules || DEFAULT_BOOKING_RULES_CONFIG,
          officerUid
        ),
      });
      seededSet.add('กฎระเบียบใบจอง');
    } else {
      skippedCount += 1;
      preservedSet.add('กฎระเบียบใบจอง');
    }

    // Booking Schedule
    if (!scheduleDoc.exists()) {
      ops.push({
        ref: doc(db, 'bookingSettings', 'global'),
        data: buildSanitizedBookingScheduleDoc(
          currentData?.bookingSchedule || DEFAULT_BOOKING_SCHEDULE,
          officerUid
        ),
      });
      seededSet.add('ตารางวัน-เวลาจอง');
    } else {
      skippedCount += 1;
      preservedSet.add('ตารางวัน-เวลาจอง');
    }

    // Gallery Photos
    if (state.initializedCollections.includes('galleryPhotos') || !gallerySnap.empty) {
      skippedCount += gallerySnap.size;
      preservedSet.add('คลังภาพกิจกรรม');
    } else {
      const sourceGallery = (
        currentData?.galleryPhotos || DEFAULT_GALLERY_PHOTOS
      ).filter((g) => !deletedSet.has(g.id));
      for (const photo of sourceGallery) {
        const docPayload = buildSanitizedGalleryCreateDoc(photo, officerUid);
        if (docPayload) {
          ops.push({
            ref: doc(db, 'galleryPhotos', String(docPayload.id)),
            data: docPayload,
          });
          seededSet.add('คลังภาพกิจกรรม');
        }
      }
    }

    // First-Aid Bag Config
    if (!firstAidBagDoc.exists()) {
      ops.push({
        ref: doc(db, 'firstAidBag', 'global'),
        data: buildSanitizedFirstAidBagDoc(
          currentData?.firstAidBag || DEFAULT_FIRST_AID_BAG_CONFIG,
          officerUid
        ),
      });
      seededSet.add('กระเป๋ายาปฐมพยาบาล');
    } else {
      skippedCount += 1;
      preservedSet.add('กระเป๋ายาปฐมพยาบาล');
    }

    // First-Aid Equipment Callouts
    if (
      state.initializedCollections.includes('firstAidEquipment') ||
      !firstAidEquipSnap.empty
    ) {
      skippedCount += firstAidEquipSnap.size;
      preservedSet.add('อุปกรณ์ปฐมพยาบาล');
    } else {
      const sourceEq = (
        currentData?.firstAidEquipment || DEFAULT_FIRST_AID_EQUIPMENT
      ).filter((item) => !deletedSet.has(item.id));
      for (const eq of sourceEq) {
        const payload = buildSanitizedFirstAidEquipmentDoc(eq, officerUid);
        ops.push({
          ref: doc(db, 'firstAidEquipment', String(payload.id)),
          data: payload,
        });
        seededSet.add('อุปกรณ์ปฐมพยาบาล');
      }
    }

    // First-Aid Topics & Multi-Step Instructions
    if (
      state.initializedCollections.includes('firstAidTopics') ||
      !firstAidTopicSnap.empty
    ) {
      skippedCount += firstAidTopicSnap.size;
      preservedSet.add('ขั้นตอนปฐมพยาบาล');
    } else {
      const sourceTopics = (
        currentData?.firstAidTopics || DEFAULT_FIRST_AID_TOPICS
      ).filter((t) => !deletedSet.has(t.id));
      for (const topic of sourceTopics) {
        const payload = buildSanitizedFirstAidTopicDoc(topic, officerUid);
        ops.push({
          ref: doc(db, 'firstAidTopics', String(payload.id)),
          data: payload,
        });
        seededSet.add('ขั้นตอนปฐมพยาบาล');
      }
    }

    const createdCount = ops.length;

    // Persist catalogState/global so every managed collection stays locked against default resurrection
    ops.push({
      ref: doc(db, 'catalogState', 'global'),
      data: buildCatalogStateDoc(state, officerUid, {
        addInitialized: [...ALL_MANAGED_CATALOG_COLLECTIONS],
      }),
    });

    await commitWriteOpsInChunks(ops);
    invalidatePublicCatalogCache();

    return {
      createdCount,
      skippedCount,
      collectionsSeeded: Array.from(seededSet),
      preservedCollections: Array.from(preservedSet),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_park_data');
  }
}

export interface RestoreBackupPayloadInput {
  trails: Trail[];
  modules: LearningModule[];
  handbookItems: NatureHandbookItem[];
  firstAidBag?: FirstAidBagConfig;
  firstAidEquipment?: FirstAidEquipmentItem[];
  firstAidTopics?: FirstAidTopic[];
  bookingRules: BookingRulesConfig;
  quizQuestions: QuizQuestion[];
  bookingSchedule: BookingSchedule;
  ecologyEntries: EcologyEntry[];
  galleryPhotos: GalleryPhoto[];
}

export interface RestoreBackupResult {
  trailsCount: number;
  modulesCount: number;
  handbookCount: number;
  firstAidEquipmentCount: number;
  firstAidTopicsCount: number;
  ecologyCount: number;
  quizCount: number;
  galleryCount: number;
}

export async function restoreSettingsFromBackupOfficer(
  backup: RestoreBackupPayloadInput,
  officerUid: string
): Promise<RestoreBackupResult> {
  try {
    const [
      existingTrailsSnap,
      existingModulesSnap,
      existingHandbookSnap,
      existingEcologySnap,
      existingQuizSnap,
      existingGallerySnap,
      existingFirstAidEquipSnap,
      existingFirstAidTopicSnap,
      state,
    ] = await Promise.all([
      getDocs(query(collection(db, 'trails'), limit(100))),
      getDocs(query(collection(db, 'learningModules'), limit(100))),
      getDocs(query(collection(db, 'handbookItems'), limit(150))),
      getDocs(query(collection(db, 'ecologyEntries'), limit(100))),
      getDocs(query(collection(db, 'quizQuestions'), limit(100))),
      getDocs(query(collection(db, 'galleryPhotos'), limit(200))),
      getDocs(query(collection(db, 'firstAidEquipment'), limit(60))),
      getDocs(query(collection(db, 'firstAidTopics'), limit(40))),
      fetchCatalogState(),
    ]);

    const existingGalleryMeta = new Map<string, { createdAt: unknown; createdBy: string }>();
    for (const d of existingGallerySnap.docs) {
      const data = d.data() as { createdAt?: unknown; createdBy?: string };
      if (data.createdAt && typeof data.createdBy === 'string' && data.createdBy) {
        existingGalleryMeta.set(d.id, {
          createdAt: data.createdAt,
          createdBy: data.createdBy,
        });
      }
    }

    const writeOps: Array<{
      type: 'set' | 'delete';
      ref: ReturnType<typeof doc>;
      data?: Record<string, unknown>;
    }> = [];

    const trails = (backup.trails || []).slice(0, 80);
    const restoredTrailIds = new Set<string>();
    for (const trail of trails) {
      const payload = buildSanitizedTrailDoc(trail, officerUid);
      const id = String(payload.id);
      restoredTrailIds.add(id);
      writeOps.push({ type: 'set', ref: doc(db, 'trails', id), data: payload });
    }
    for (const d of existingTrailsSnap.docs) {
      if (!restoredTrailIds.has(d.id)) {
        writeOps.push({ type: 'delete', ref: doc(db, 'trails', d.id) });
      }
    }

    const modules = (backup.modules || []).slice(0, 80);
    const restoredModuleIds = new Set<string>();
    for (const mod of modules) {
      const payload = buildSanitizedModuleDoc(mod, officerUid);
      const id = String(payload.id);
      restoredModuleIds.add(id);
      writeOps.push({ type: 'set', ref: doc(db, 'learningModules', id), data: payload });
    }
    for (const d of existingModulesSnap.docs) {
      if (!restoredModuleIds.has(d.id)) {
        writeOps.push({ type: 'delete', ref: doc(db, 'learningModules', d.id) });
      }
    }

    const handbookItems = (backup.handbookItems || []).slice(0, 120);
    const restoredHandbookIds = new Set<string>();
    for (const hb of handbookItems) {
      const payload = buildSanitizedHandbookDoc(hb, officerUid);
      const id = String(payload.id);
      restoredHandbookIds.add(id);
      writeOps.push({ type: 'set', ref: doc(db, 'handbookItems', id), data: payload });
    }
    for (const d of existingHandbookSnap.docs) {
      if (!restoredHandbookIds.has(d.id)) {
        writeOps.push({ type: 'delete', ref: doc(db, 'handbookItems', d.id) });
      }
    }

    const ecologyEntries = (backup.ecologyEntries || []).slice(0, 80);
    const restoredEcologyIds = new Set<string>();
    for (const eco of ecologyEntries) {
      const payload = buildSanitizedEcologyDoc(eco, officerUid);
      const id = String(payload.id);
      restoredEcologyIds.add(id);
      writeOps.push({ type: 'set', ref: doc(db, 'ecologyEntries', id), data: payload });
    }
    for (const d of existingEcologySnap.docs) {
      if (!restoredEcologyIds.has(d.id)) {
        writeOps.push({ type: 'delete', ref: doc(db, 'ecologyEntries', d.id) });
      }
    }

    const quizQuestions = (backup.quizQuestions || []).slice(0, 80);
    const restoredQuizIds = new Set<string>();
    for (const quiz of quizQuestions) {
      const payload = buildSanitizedQuizDoc(quiz, officerUid);
      const id = String(payload.id);
      restoredQuizIds.add(id);
      writeOps.push({ type: 'set', ref: doc(db, 'quizQuestions', id), data: payload });
    }
    for (const d of existingQuizSnap.docs) {
      if (!restoredQuizIds.has(d.id)) {
        writeOps.push({ type: 'delete', ref: doc(db, 'quizQuestions', d.id) });
      }
    }

    if (backup.bookingRules) {
      writeOps.push({
        type: 'set',
        ref: doc(db, 'bookingRules', 'global'),
        data: buildSanitizedBookingRulesDoc(backup.bookingRules, officerUid),
      });
    }

    if (backup.bookingSchedule) {
      writeOps.push({
        type: 'set',
        ref: doc(db, 'bookingSettings', 'global'),
        data: buildSanitizedBookingScheduleDoc(backup.bookingSchedule, officerUid),
      });
    }

    let galleryCount = 0;
    const galleryPhotos = (backup.galleryPhotos || []).slice(0, 150);
    const restoredGalleryIds = new Set<string>();
    for (const photo of galleryPhotos) {
      const id = sanitizeId(photo.id || `photo_${Date.now()}`);
      const imageUrl = (photo.imageUrl || '').trim().slice(0, 350000);
      if (!imageUrl) continue;
      restoredGalleryIds.add(id);
      const existingMeta = existingGalleryMeta.get(id);
      const payload: Record<string, unknown> = {
        id,
        title: clampString(photo.title || id, 200) || id,
        category: clampString(photo.category || 'เส้นทางเดินป่า', 80) || 'เส้นทางเดินป่า',
        imageUrl,
        createdAt: existingMeta ? existingMeta.createdAt : serverTimestamp(),
        createdBy: existingMeta ? existingMeta.createdBy : officerUid,
      };
      if (photo.caption?.trim()) payload.caption = clampString(photo.caption, 500);
      if (photo.driveFileId?.trim()) payload.driveFileId = clampString(photo.driveFileId, 200);
      writeOps.push({ type: 'set', ref: doc(db, 'galleryPhotos', id), data: payload });
      galleryCount += 1;
    }
    for (const d of existingGallerySnap.docs) {
      if (!restoredGalleryIds.has(d.id)) {
        writeOps.push({ type: 'delete', ref: doc(db, 'galleryPhotos', d.id) });
      }
    }

    if (backup.firstAidBag) {
      writeOps.push({
        type: 'set',
        ref: doc(db, 'firstAidBag', 'global'),
        data: buildSanitizedFirstAidBagDoc(backup.firstAidBag, officerUid),
      });
    }

    const hasFirstAidEquipBackup = Array.isArray(backup.firstAidEquipment);
    const firstAidEquipItems = (backup.firstAidEquipment || []).slice(0, 60);
    const restoredFirstAidEquipIds = new Set<string>();
    if (hasFirstAidEquipBackup) {
      for (const eq of firstAidEquipItems) {
        const payload = buildSanitizedFirstAidEquipmentDoc(eq, officerUid);
        const id = String(payload.id);
        restoredFirstAidEquipIds.add(id);
        writeOps.push({
          type: 'set',
          ref: doc(db, 'firstAidEquipment', id),
          data: payload,
        });
      }
      for (const d of existingFirstAidEquipSnap.docs) {
        if (!restoredFirstAidEquipIds.has(d.id)) {
          writeOps.push({
            type: 'delete',
            ref: doc(db, 'firstAidEquipment', d.id),
          });
        }
      }
    }

    const hasFirstAidTopicsBackup = Array.isArray(backup.firstAidTopics);
    const firstAidTopicsList = (backup.firstAidTopics || []).slice(0, 40);
    const restoredFirstAidTopicIds = new Set<string>();
    if (hasFirstAidTopicsBackup) {
      for (const topic of firstAidTopicsList) {
        const payload = buildSanitizedFirstAidTopicDoc(topic, officerUid);
        const id = String(payload.id);
        restoredFirstAidTopicIds.add(id);
        writeOps.push({
          type: 'set',
          ref: doc(db, 'firstAidTopics', id),
          data: payload,
        });
      }
      for (const d of existingFirstAidTopicSnap.docs) {
        if (!restoredFirstAidTopicIds.has(d.id)) {
          writeOps.push({
            type: 'delete',
            ref: doc(db, 'firstAidTopics', d.id),
          });
        }
      }
    }

    const restoredIdSet = new Set<string>([
      ...restoredTrailIds,
      ...restoredModuleIds,
      ...restoredHandbookIds,
      ...restoredEcologyIds,
      ...restoredQuizIds,
      ...restoredGalleryIds,
      ...(hasFirstAidEquipBackup
        ? Array.from(restoredFirstAidEquipIds)
        : DEFAULT_FIRST_AID_EQUIPMENT.map((f) => f.id)),
      ...(hasFirstAidTopicsBackup
        ? Array.from(restoredFirstAidTopicIds)
        : DEFAULT_FIRST_AID_TOPICS.map((t) => t.id)),
    ]);
    const deletedDefaultsInBackup = Array.from(KNOWN_DEFAULT_ID_SET).filter(
      (defId) => !restoredIdSet.has(defId)
    );
    const initializedCollectionsToMark = ALL_MANAGED_CATALOG_COLLECTIONS.filter(
      (col) => {
        if (col === 'firstAidEquipment' && !hasFirstAidEquipBackup) {
          return state.initializedCollections.includes(col);
        }
        if (col === 'firstAidTopics' && !hasFirstAidTopicsBackup) {
          return state.initializedCollections.includes(col);
        }
        return true;
      }
    );

    writeOps.push({
      type: 'set',
      ref: doc(db, 'catalogState', 'global'),
      data: buildCatalogStateDoc(state, officerUid, {
        addInitialized: initializedCollectionsToMark,
        replaceDeletedIds: deletedDefaultsInBackup,
      }),
    });

    const CHUNK_SIZE = 300;
    for (let i = 0; i < writeOps.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const op of writeOps.slice(i, i + CHUNK_SIZE)) {
        if (op.type === 'delete') {
          batch.delete(op.ref);
        } else if (op.data) {
          batch.set(op.ref, op.data);
        }
      }
      await batch.commit();
    }
    invalidatePublicCatalogCache();

    return {
      trailsCount: trails.length,
      modulesCount: modules.length,
      handbookCount: handbookItems.length,
      firstAidEquipmentCount: firstAidEquipItems.length,
      firstAidTopicsCount: firstAidTopicsList.length,
      ecologyCount: ecologyEntries.length,
      quizCount: quizQuestions.length,
      galleryCount,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'restore_park_backup');
  }
}
