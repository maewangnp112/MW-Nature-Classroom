import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import type { User } from 'firebase/auth';
import { BookOpen, Calendar, Footprints, Home, LogOut, Ticket } from 'lucide-react';
import { BookingSection } from './components/BookingSection';
import { ClassroomLearningPage } from './components/ClassroomLearningPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NatureClassroomSection } from './components/NatureClassroomSection';
import { ParkFeesPage } from './components/ParkFeesPage';
import { PrintableDailyRosterModal } from './components/PrintableDailyRosterModal';
import { PrintablePassModal } from './components/PrintablePassModal';
import { StaffPortalSection } from './components/StaffPortalSection';
import { TrailsAndMapSection } from './components/TrailsAndMapSection';
import {
  DEFAULT_BOOKING_SCHEDULE,
  DEFAULT_ECO_QUIZ_QUESTIONS,
  DEFAULT_ECOLOGY_ENTRIES,
  DEFAULT_GALLERY_PHOTOS,
  DEFAULT_LEARNING_MODULES,
  DEFAULT_TRAILS,
  PARK_OFFICIAL_INFO,
} from './data/defaultParkData';
import {
  formatFirebaseAuthError,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuth,
  testFirestoreConnection,
} from './services/firebase';
import {
  checkIsAdminOfficer,
  fetchBookingSchedule,
  fetchDailyQuota,
  fetchEcologyEntries,
  fetchGalleryPhotos,
  fetchLearningModules,
  fetchMyBookings,
  fetchQuizQuestions,
  fetchTrails,
} from './services/parkFirestore';
import type { AutoEmailResult } from './utils/bookingPdf';
import type {
  Booking,
  BookingSchedule,
  EcologyEntry,
  GalleryPhoto,
  LearningModule,
  QuizQuestion,
  Trail,
} from './types/park';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const PAGE_BACKGROUND_IMAGE = '/assets/aistudio/Screenshot_20261211_122835_7024f899.jpg';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'home' | 'fees' | 'classroom' | 'booking'>('home');

  const [trails, setTrails] = useState<Trail[]>(DEFAULT_TRAILS);
  const [modules, setModules] = useState<LearningModule[]>(
    DEFAULT_LEARNING_MODULES
  );
  const [ecologyEntries, setEcologyEntries] = useState<EcologyEntry[]>(
    DEFAULT_ECOLOGY_ENTRIES
  );
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>(
    DEFAULT_ECO_QUIZ_QUESTIONS
  );
  const [gallery, setGallery] = useState<GalleryPhoto[]>(DEFAULT_GALLERY_PHOTOS);
  const [bookingSchedule, setBookingSchedule] = useState<BookingSchedule>(
    DEFAULT_BOOKING_SCHEDULE
  );
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [quotaMap, setQuotaMap] = useState<Record<string, number>>({});

  const [selectedTrailId, setSelectedTrailId] = useState<string>(
    DEFAULT_TRAILS[0].id
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });

  const [printablePass, setPrintablePass] = useState<{
    booking: Booking;
    justBooked: boolean;
    emailResult?: AutoEmailResult | null;
  } | null>(null);
  const [printableDailyRoster, setPrintableDailyRoster] = useState<{
    dateLabel: string;
    trailFilterLabel: string;
    bookings: Booking[];
  } | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const refreshQuotasForDate = useCallback(
    async (trailList: Trail[], dateStr: string) => {
      const entries = await Promise.all(
        trailList.map(async (t) => {
          const count = await fetchDailyQuota(t.id, dateStr).catch(() => 0);
          return [t.id, count] as const;
        })
      );
      const next: Record<string, number> = {};
      for (const [k, v] of entries) next[k] = v;
      setQuotaMap(next);
    },
    []
  );

  const refreshPublicData = useCallback(async () => {
    try {
      const [tList, mList, eList, qList, gList, sched] = await Promise.all([
        fetchTrails(),
        fetchLearningModules(),
        fetchEcologyEntries(),
        fetchQuizQuestions(),
        fetchGalleryPhotos(),
        fetchBookingSchedule(),
      ]);
      setTrails(tList);
      setModules(mList);
      setEcologyEntries(eList);
      setQuizQuestions(qList);
      setGallery(gList);
      setBookingSchedule(sched);
      await refreshQuotasForDate(tList, selectedDate);
    } catch (err) {
      console.error('Failed to refresh park catalog:', err);
    }
  }, [refreshQuotasForDate, selectedDate]);

  const refreshUserBookings = useCallback(async (uid: string) => {
    try {
      const list = await fetchMyBookings(uid);
      setMyBookings(list);
    } catch (err) {
      console.error('Failed to load user bookings:', err);
    }
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
    void refreshPublicData();
  }, []);

  useEffect(() => {
    void refreshQuotasForDate(trails, selectedDate);
  }, [selectedDate, trails, refreshQuotasForDate]);

  useEffect(() => {
    const unsubscribe = subscribeAuth((authUser, token) => {
      setUser(authUser);
      setWorkspaceToken(token);
      if (authUser) {
        void checkIsAdminOfficer(
          authUser.uid,
          authUser.email,
          authUser.emailVerified
        ).then(setIsAdmin);
        void refreshUserBookings(authUser.uid);
      } else {
        setIsAdmin(false);
        setMyBookings([]);
      }
    });
    return unsubscribe;
  }, [refreshUserBookings]);

  const handleSignIn = async (requestConsent = false) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const res = await signInWithGoogle(requestConsent);
      setUser(res.user);
      setWorkspaceToken(res.accessToken);
      const adminOk = await checkIsAdminOfficer(
        res.user.uid,
        res.user.email,
        res.user.emailVerified
      );
      setIsAdmin(adminOk);
      await refreshUserBookings(res.user.uid);
    } catch (err) {
      console.error('Sign in failed:', err);
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutGoogle();
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const navigateHomeToSection = (sectionId?: string) => {
    setActiveView('home');
    if (!sectionId || sectionId === 'top') {
      setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 30);
      return;
    }
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  const handleOpenFeesPage = () => {
    setActiveView('fees');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenClassroomPage = () => {
    setActiveView('classroom');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenBookingPage = (trailId?: string) => {
    if (trailId) setSelectedTrailId(trailId);
    setActiveView('booking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTrailAndBook = (trailId: string) => {
    handleOpenBookingPage(trailId);
  };

  const handleOpenPrintablePass = (
    booking: Booking,
    justBooked = false,
    emailResult: AutoEmailResult | null = null
  ) => {
    setPrintablePass({ booking, justBooked, emailResult });
  };

  return (
    <ErrorBoundary>
      <APIProvider apiKey={MAPS_API_KEY} language="th" region="TH">
        <div className="relative min-h-screen flex flex-col text-[#20372F]">
          {/* Fixed Lush Botanical Foliage Page Background */}
          <div
            aria-hidden="true"
            className="no-print fixed inset-0 -z-10 pointer-events-none bg-[#20372F]"
          >
            <img
              src={PAGE_BACKGROUND_IMAGE}
              alt=""
              className="w-full h-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#20372F]/55 via-[#20372F]/35 to-[#20372F]/65" />
          </div>

          {/* Google Maps Platform Demo Quota Banner */}
          {mapsQuotaExceeded && (
            <div className="no-print bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-950 hover:text-amber-800"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}

          {/* Deep Pine 3-Zone App Shell Header with Official Park Logo */}
          <header className="no-print sticky top-0 z-40 bg-[#20372F]/95 backdrop-blur-md text-[#F9F6EB] border-b border-[#518E45]/40">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-6">
              {/* Zone 1: Brand with Official Mae Wang National Park Logo */}
              <button
                type="button"
                onClick={() => navigateHomeToSection('top')}
                className="flex items-center gap-3 shrink-0 group text-left"
              >
                <img
                  src="/assets/maewang-school-logo-cutout.png"
                  alt="ตราสัญลักษณ์โรงเรียนฅนเดินป่า อุทยานแห่งชาติแม่วาง"
                  className="h-16 sm:h-[70px] w-auto object-contain shrink-0 drop-shadow-xs"
                />
                <div className="flex flex-col leading-tight">
                  <span className="font-display text-lg font-bold text-white whitespace-nowrap">
                    {PARK_OFFICIAL_INFO.shortNameTh}
                  </span>
                  <span className="text-xs text-[#F1CA30] whitespace-nowrap">
                    {PARK_OFFICIAL_INFO.parkNameTh}
                  </span>
                </div>
              </button>

              {/* Zone 2: Clean Single-Line Typography Navigation (5 Concise Items) */}
              <nav
                aria-label="เมนูหลัก"
                className="hidden lg:flex items-center gap-6 text-sm font-medium"
              >
                <button
                  type="button"
                  onClick={() => navigateHomeToSection('top')}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    activeView === 'home'
                      ? 'text-[#F1CA30] border-b-2 border-[#F1CA30]'
                      : 'text-[#F9F6EB] hover:text-[#F1CA30]'
                  }`}
                >
                  หน้าหลัก
                </button>
                <button
                  type="button"
                  onClick={handleOpenClassroomPage}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    activeView === 'classroom'
                      ? 'text-[#F1CA30] border-b-2 border-[#F1CA30]'
                      : 'text-[#F9F6EB] hover:text-[#F1CA30]'
                  }`}
                >
                  ห้องเรียนรู้ &amp; Certificate
                </button>
                <button
                  type="button"
                  onClick={() => navigateHomeToSection('trails')}
                  className="text-[#F9F6EB] hover:text-[#F1CA30] py-1 transition-colors whitespace-nowrap shrink-0"
                >
                  เส้นทางและแผนที่
                </button>
                <button
                  type="button"
                  onClick={handleOpenFeesPage}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    activeView === 'fees'
                      ? 'text-[#F1CA30] border-b-2 border-[#F1CA30]'
                      : 'text-[#F9F6EB] hover:text-[#F1CA30]'
                  }`}
                >
                  อัตราค่าบริการ
                </button>
                <button
                  type="button"
                  onClick={() => navigateHomeToSection('staff-portal')}
                  className="text-[#F9F6EB] hover:text-[#F1CA30] py-1 transition-colors whitespace-nowrap shrink-0"
                >
                  สำหรับเจ้าหน้าที่
                </button>
              </nav>

              {/* Zone 3: 1 Primary CTA */}
              <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenBookingPage()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#F1CA30] text-[#20372F] text-sm font-bold hover:bg-[#F9F6EB] transition-colors whitespace-nowrap shrink-0 shadow-xs"
                >
                  <Footprints className="w-4 h-4" />
                  <span>จองเส้นทางเดินป่า</span>
                </button>
              </div>
            </div>
          </header>

          {/* Main Content */}
          <main id="top" className="flex-1 space-y-14 pb-20">
            {activeView === 'fees' ? (
              <div className="no-print">
                <ParkFeesPage
                  onBackHome={() => navigateHomeToSection('top')}
                  onGoToBooking={() => handleOpenBookingPage()}
                />
              </div>
            ) : activeView === 'classroom' ? (
              <ClassroomLearningPage
                modules={modules}
                quizQuestions={quizQuestions}
                onBackHome={() => navigateHomeToSection('top')}
                onGoToBooking={() => handleOpenBookingPage()}
              />
            ) : activeView === 'booking' ? (
              <div className="no-print">
                <BookingSection
                  user={user}
                  trails={trails}
                  selectedTrailId={selectedTrailId}
                  onChangeTrailId={setSelectedTrailId}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  bookingSchedule={bookingSchedule}
                  myBookings={myBookings}
                  onRefreshBookings={async () => {
                    if (user) await refreshUserBookings(user.uid);
                  }}
                  onRefreshQuota={async (tId, dStr) => {
                    const count = await fetchDailyQuota(tId, dStr).catch(() => 0);
                    setQuotaMap((prev) => ({ ...prev, [tId]: count }));
                  }}
                  onPrintPass={handleOpenPrintablePass}
                  onOpenFeesPage={handleOpenFeesPage}
                  onBackHome={() => navigateHomeToSection('top')}
                />
              </div>
            ) : (
              <>
                <div className="no-print space-y-14">
                  <NatureClassroomSection
                    modules={modules}
                    ecologyEntries={ecologyEntries}
                    gallery={gallery}
                    onStartBooking={() => handleOpenBookingPage()}
                    onExploreClassroom={handleOpenClassroomPage}
                    onOpenClassroomPage={handleOpenClassroomPage}
                    onOpenFeesPage={handleOpenFeesPage}
                  />

                  <TrailsAndMapSection
                    trails={trails}
                    selectedTrailId={selectedTrailId}
                    onSelectTrailForBooking={handleSelectTrailAndBook}
                    quotaMap={quotaMap}
                    selectedDate={selectedDate}
                  />
                </div>

                <StaffPortalSection
                  user={user}
                  isAdmin={isAdmin}
                  workspaceToken={workspaceToken}
                  signingIn={signingIn}
                  authError={authError}
                  onClearAuthError={() => setAuthError(null)}
                  trails={trails}
                  modules={modules}
                  ecologyEntries={ecologyEntries}
                  quizQuestions={quizQuestions}
                  gallery={gallery}
                  bookingSchedule={bookingSchedule}
                  onScheduleUpdated={setBookingSchedule}
                  onRefreshAll={refreshPublicData}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onPrintPass={(bk) => handleOpenPrintablePass(bk, false)}
                  onPrintDailyRoster={(payload) => setPrintableDailyRoster(payload)}
                />
              </>
            )}
          </main>

          {/* Deep Pine Official Footer */}
          <footer className="no-print bg-[#20372F]/95 backdrop-blur-md text-[#F9F6EB] border-t border-[#518E45]/40 py-8 pb-24 lg:pb-8">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/_____________________logo-01_594843d7.png"
                  alt="ตราสัญลักษณ์อุทยานแห่งชาติแม่วาง กรมอุทยานแห่งชาติ สัตว์ป่า และพันธุ์พืช"
                  className="h-12 w-12 object-contain shrink-0 drop-shadow-xs"
                />
                <span className="text-sm text-white">
                  {PARK_OFFICIAL_INFO.nameTh} {PARK_OFFICIAL_INFO.parkNameTh}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#F9F6EB]">
                <span>{PARK_OFFICIAL_INFO.locationTh}</span>
                <span className="font-mono text-[#F1CA30] tabular-nums">
                  โทร. {PARK_OFFICIAL_INFO.phone}
                </span>
                <button
                  type="button"
                  onClick={handleOpenFeesPage}
                  className="text-[#F1CA30] hover:underline font-medium"
                >
                  อัตราค่าบริการอุทยานฯ
                </button>
                {user && (
                  <button
                    type="button"
                    onClick={() => void signOutGoogle()}
                    className="inline-flex items-center gap-1.5 text-white hover:text-[#F1CA30] transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>ออกจากระบบ ({user.email})</span>
                  </button>
                )}
              </div>
            </div>
          </footer>

          {/* Mobile Quick Bottom Navigation */}
          <nav
            aria-label="เมนูหลักมือถือ"
            className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#20372F]/95 backdrop-blur-md text-[#F9F6EB] border-t border-[#518E45]/40 h-16 px-4 grid grid-cols-4 items-center"
          >
            <button
              type="button"
              onClick={() => navigateHomeToSection('top')}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'home' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[11px] font-medium">หน้าหลัก</span>
            </button>
            <button
              type="button"
              onClick={handleOpenClassroomPage}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'classroom' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <BookOpen className="w-5 h-5" />
              <span className="text-[11px] font-medium">บทเรียน</span>
            </button>
            <button
              type="button"
              onClick={handleOpenFeesPage}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'fees' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <Ticket className="w-5 h-5" />
              <span className="text-[11px] font-medium">ค่าบริการ</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenBookingPage()}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'booking' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <Calendar className="w-5 h-5" />
              <span className="text-[11px] font-medium">จองเส้นทาง</span>
            </button>
          </nav>

          {/* Printable Tourist Pass Modal */}
          <PrintablePassModal
            booking={printablePass?.booking || null}
            isJustBooked={printablePass?.justBooked || false}
            canSendEmail={Boolean(
              user &&
                isAdmin &&
                (printablePass?.booking.status === 'approved' ||
                  printablePass?.booking.status === 'checked_in')
            )}
            initialEmailStatus={printablePass?.emailResult || null}
            onClose={() => setPrintablePass(null)}
          />

          {/* Printable Daily Officer Roster Modal */}
          <PrintableDailyRosterModal
            open={Boolean(printableDailyRoster)}
            dateLabel={printableDailyRoster?.dateLabel || ''}
            trailFilterLabel={printableDailyRoster?.trailFilterLabel || ''}
            bookings={printableDailyRoster?.bookings || []}
            onClose={() => setPrintableDailyRoster(null)}
          />
        </div>
      </APIProvider>
    </ErrorBoundary>
  );
}
