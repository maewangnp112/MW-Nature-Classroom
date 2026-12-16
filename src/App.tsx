import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  Calendar,
  Footprints,
  HeartPulse,
  Home,
  Lock,
  LogOut,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { BookingSection } from './components/BookingSection';
import { ClassroomLearningPage } from './components/ClassroomLearningPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirstAidPage } from './components/FirstAidPage';
import { NatureClassroomSection } from './components/NatureClassroomSection';
import { OfficerGmailComposeModal } from './components/OfficerGmailComposeModal';
import { ParkFeesPage } from './components/ParkFeesPage';
import { PrintableDailyRosterModal } from './components/PrintableDailyRosterModal';
import { PrintablePassModal } from './components/PrintablePassModal';
import { StaffLoginModal } from './components/StaffLoginModal';
import { StaffPortalSection } from './components/StaffPortalSection';
import { TrailsAndMapSection } from './components/TrailsAndMapSection';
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
  DEFAULT_TRAILS,
  PARK_OFFICIAL_INFO,
} from './data/defaultParkData';
import {
  FIRESTORE_QUOTA_EVENT,
  formatFirebaseAuthError,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuth,
  testFirestoreConnection,
} from './services/firebase';
import {
  checkIsAdminOfficer,
  clearLegacyGuestBookingStorage,
  fetchBackupSheetConfig,
  fetchBookingRulesConfig,
  fetchBookingSchedule,
  fetchDailyQuota,
  fetchEcologyEntries,
  fetchFirstAidBagConfig,
  fetchFirstAidEquipment,
  fetchFirstAidTopics,
  fetchGalleryPhotos,
  fetchHandbookItems,
  fetchLearningModules,
  fetchQuizQuestions,
  fetchTrails,
  markBookingEmailSentOfficer,
} from './services/parkFirestore';
import {
  formatLocalDateIso,
  isTrailWalkInNoBooking,
  type BackupSheetConfig,
  type Booking,
  type BookingRulesConfig,
  type BookingSchedule,
  type EcologyEntry,
  type FirstAidBagConfig,
  type FirstAidEquipmentItem,
  type FirstAidTopic,
  type GalleryPhoto,
  type LearningModule,
  type NatureHandbookItem,
  type QuizQuestion,
  type Trail,
} from './types/park';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const PAGE_BACKGROUND_IMAGE = '/assets/aistudio/Screenshot_20261211_122835_7024f899.jpg';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<
    'home' | 'fees' | 'classroom' | 'firstaid' | 'booking' | 'staff'
  >('home');

  const [trails, setTrails] = useState<Trail[]>(DEFAULT_TRAILS);
  const [modules, setModules] = useState<LearningModule[]>(
    DEFAULT_LEARNING_MODULES
  );
  const [handbookItems, setHandbookItems] = useState<NatureHandbookItem[]>(
    DEFAULT_HANDBOOK_ITEMS
  );
  const [ecologyEntries, setEcologyEntries] = useState<EcologyEntry[]>(
    DEFAULT_ECOLOGY_ENTRIES
  );
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>(
    DEFAULT_ECO_QUIZ_QUESTIONS
  );
  const [bookingRules, setBookingRules] = useState<BookingRulesConfig>(
    DEFAULT_BOOKING_RULES_CONFIG
  );
  const [backupConfig, setBackupConfig] = useState<BackupSheetConfig | null>(
    null
  );
  const [gallery, setGallery] = useState<GalleryPhoto[]>(DEFAULT_GALLERY_PHOTOS);
  const [bookingSchedule, setBookingSchedule] = useState<BookingSchedule>(
    DEFAULT_BOOKING_SCHEDULE
  );
  const [firstAidBag, setFirstAidBag] = useState<FirstAidBagConfig>(
    DEFAULT_FIRST_AID_BAG_CONFIG
  );
  const [firstAidEquipment, setFirstAidEquipment] = useState<
    FirstAidEquipmentItem[]
  >(DEFAULT_FIRST_AID_EQUIPMENT);
  const [firstAidTopics, setFirstAidTopics] = useState<FirstAidTopic[]>(
    DEFAULT_FIRST_AID_TOPICS
  );
  const [quotaMap, setQuotaMap] = useState<Record<string, number>>({});

  const [selectedTrailId, setSelectedTrailId] = useState<string>(
    DEFAULT_TRAILS[0].id
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return formatLocalDateIso(d);
  });

  const [staffLoginOpen, setStaffLoginOpen] = useState(false);
  const [gmailComposeBooking, setGmailComposeBooking] = useState<Booking | null>(
    null
  );
  const [rosterRefreshKey, setRosterRefreshKey] = useState(0);

  const [printablePass, setPrintablePass] = useState<{
    booking: Booking;
    justBooked: boolean;
  } | null>(null);
  const [printableDailyRoster, setPrintableDailyRoster] = useState<{
    dateLabel: string;
    trailFilterLabel: string;
    bookings: Booking[];
  } | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] = useState(false);
  const catalogLoadedRef = useRef(false);

  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    const firestoreHandler = () => setFirestoreQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    window.addEventListener(FIRESTORE_QUOTA_EVENT, firestoreHandler);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handler);
      window.removeEventListener(FIRESTORE_QUOTA_EVENT, firestoreHandler);
    };
  }, []);

  const refreshQuotasForDate = useCallback(
    async (trailList: Trail[], dateStr: string) => {
      const bookableTrails = trailList.filter(
        (t) => t.isActive && !isTrailWalkInNoBooking(t)
      );
      if (bookableTrails.length === 0) {
        setQuotaMap({});
        return;
      }
      const entries = await Promise.all(
        bookableTrails.map(async (t) => {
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
      const [
        tList,
        mList,
        hList,
        eList,
        qList,
        rulesCfg,
        gList,
        sched,
        faBag,
        faEquipment,
        faTopics,
      ] = await Promise.all([
        fetchTrails(),
        fetchLearningModules(),
        fetchHandbookItems(),
        fetchEcologyEntries(),
        fetchQuizQuestions(),
        fetchBookingRulesConfig(),
        fetchGalleryPhotos(),
        fetchBookingSchedule(),
        fetchFirstAidBagConfig(),
        fetchFirstAidEquipment(),
        fetchFirstAidTopics(),
      ]);
      catalogLoadedRef.current = true;
      setTrails(tList);
      setModules(mList);
      setHandbookItems(hList);
      setEcologyEntries(eList);
      setQuizQuestions(qList);
      setBookingRules(rulesCfg);
      setGallery(gList);
      setBookingSchedule(sched);
      setFirstAidBag(faBag);
      setFirstAidEquipment(faEquipment);
      setFirstAidTopics(faTopics);
    } catch (err) {
      console.error('Failed to refresh park catalog:', err);
    }
  }, []);

  useEffect(() => {
    clearLegacyGuestBookingStorage();
    void testFirestoreConnection();
    void refreshPublicData();
  }, [refreshPublicData]);

  useEffect(() => {
    if (!catalogLoadedRef.current) return;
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
        ).then((adminOk) => {
          setIsAdmin(adminOk);
          if (adminOk) {
            void fetchBackupSheetConfig()
              .then(setBackupConfig)
              .catch(() => setBackupConfig(null));
          } else {
            setBackupConfig(null);
          }
        });
      } else {
        setIsAdmin(false);
        setBackupConfig(null);
        setPrintablePass(null);
        setPrintableDailyRoster(null);
        setGmailComposeBooking(null);
        setActiveView((prev) => (prev === 'staff' ? 'home' : prev));
      }
    });
    return unsubscribe;
  }, []);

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
      if (adminOk) {
        void fetchBackupSheetConfig()
          .then(setBackupConfig)
          .catch(() => setBackupConfig(null));
        setStaffLoginOpen(false);
        setActiveView('staff');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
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
      setPrintablePass(null);
      setPrintableDailyRoster(null);
      setGmailComposeBooking(null);
      setActiveView((prev) => (prev === 'staff' ? 'home' : prev));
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

  const handleOpenFirstAidPage = () => {
    setActiveView('firstaid');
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

  const handleOpenPrintablePass = (booking: Booking, justBooked = false) => {
    setPrintablePass({ booking, justBooked });
  };

  const handleMarkEmailSent = async (
    booking: Booking,
    sentTo: string,
    clear = false
  ) => {
    const officerEmail = user?.email || '';
    const updatedFields = await markBookingEmailSentOfficer(
      booking.id,
      officerEmail,
      sentTo,
      clear
    );
    const updatedBooking: Booking = {
      ...booking,
      ...updatedFields,
    };
    setGmailComposeBooking((prev) =>
      prev && prev.id === booking.id ? updatedBooking : prev
    );
    setPrintablePass((prev) =>
      prev && prev.booking.id === booking.id
        ? { ...prev, booking: updatedBooking }
        : prev
    );
    setRosterRefreshKey((k) => k + 1);
  };

  const handleOpenStaffCorner = () => {
    if (user && isAdmin) {
      setActiveView((prev) => (prev === 'staff' ? 'home' : 'staff'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setStaffLoginOpen(true);
    }
  };

  return (
    <ErrorBoundary>
      <APIProvider apiKey={MAPS_API_KEY} language="th" region="TH">
        <div className="relative min-h-screen flex flex-col text-[#20372F] print:block print:min-h-0">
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

          {/* Google Maps Platform Demo Quota Banner (Staff Only) */}
          {mapsQuotaExceeded && user && isAdmin && activeView === 'staff' && (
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

          {/* Deep Pine 3-Zone App Shell Header (Clean Public Visitor Navigation) */}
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

              {/* Zone 2: Clean Single-Line Public Navigation */}
              <nav
                aria-label="เมนูหลัก"
                className="hidden lg:flex items-center gap-7 text-sm font-medium"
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
                  onClick={handleOpenFirstAidPage}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    activeView === 'firstaid'
                      ? 'text-[#F1CA30] border-b-2 border-[#F1CA30]'
                      : 'text-[#F9F6EB] hover:text-[#F1CA30]'
                  }`}
                >
                  การปฐมพยาบาล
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
          <main
            id="top"
            className={`flex-1 space-y-14 pb-20 ${
              printablePass || printableDailyRoster
                ? 'print:hidden'
                : 'print:pb-0 print:space-y-0'
            }`}
          >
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
            ) : activeView === 'firstaid' ? (
              <div className="no-print">
                <FirstAidPage
                  firstAidBag={firstAidBag}
                  firstAidEquipment={firstAidEquipment}
                  firstAidTopics={firstAidTopics}
                  handbookFirstAidItems={handbookItems.filter(
                    (item) => item.category === 'firstaid'
                  )}
                  onBackHome={() => navigateHomeToSection('top')}
                  onOpenClassroomPage={handleOpenClassroomPage}
                  onGoToBooking={() => handleOpenBookingPage()}
                />
              </div>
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
                  bookingRulesConfig={bookingRules}
                  onRefreshQuota={async (tId, dStr) => {
                    const count = await fetchDailyQuota(tId, dStr).catch(() => 0);
                    setQuotaMap((prev) => ({ ...prev, [tId]: count }));
                  }}
                  onPrintPass={handleOpenPrintablePass}
                  onOpenFeesPage={handleOpenFeesPage}
                  onBackHome={() => navigateHomeToSection('top')}
                />
              </div>
            ) : activeView === 'staff' && user && isAdmin ? (
              <StaffPortalSection
                user={user}
                isAdmin={isAdmin}
                workspaceToken={workspaceToken}
                signingIn={signingIn}
                authError={authError}
                onClearAuthError={() => setAuthError(null)}
                firestoreQuotaExceeded={firestoreQuotaExceeded}
                onDismissFirestoreQuota={() => setFirestoreQuotaExceeded(false)}
                trails={trails}
                modules={modules}
                handbookItems={handbookItems}
                firstAidBag={firstAidBag}
                firstAidEquipment={firstAidEquipment}
                firstAidTopics={firstAidTopics}
                ecologyEntries={ecologyEntries}
                quizQuestions={quizQuestions}
                bookingRules={bookingRules}
                backupConfig={backupConfig}
                gallery={gallery}
                bookingSchedule={bookingSchedule}
                rosterRefreshKey={rosterRefreshKey}
                onScheduleUpdated={setBookingSchedule}
                onBackupCompleted={setBackupConfig}
                onBookingDeleted={(deletedId) => {
                  setPrintablePass((prev) =>
                    prev && prev.booking.id === deletedId ? null : prev
                  );
                  setGmailComposeBooking((prev) =>
                    prev && prev.id === deletedId ? null : prev
                  );
                }}
                onRefreshAll={refreshPublicData}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
                onPrintPass={(bk) => handleOpenPrintablePass(bk, false)}
                onOpenGmailCompose={(bk) => setGmailComposeBooking(bk)}
                onPrintDailyRoster={(payload) => setPrintableDailyRoster(payload)}
                onBackHome={() => navigateHomeToSection('top')}
              />
            ) : (
              <div className="no-print space-y-14">
                <NatureClassroomSection
                  modules={modules}
                  handbookItems={handbookItems}
                  ecologyEntries={ecologyEntries}
                  gallery={gallery}
                  trails={trails}
                  bookingSchedule={bookingSchedule}
                  onStartBooking={() => handleOpenBookingPage()}
                  onExploreClassroom={handleOpenClassroomPage}
                  onOpenClassroomPage={handleOpenClassroomPage}
                  onOpenFirstAidPage={handleOpenFirstAidPage}
                  onOpenFeesPage={handleOpenFeesPage}
                />

                <TrailsAndMapSection
                  trails={trails}
                  selectedTrailId={selectedTrailId}
                  onSelectTrailForBooking={handleSelectTrailAndBook}
                  quotaMap={quotaMap}
                  selectedDate={selectedDate}
                  bookingSchedule={bookingSchedule}
                />
              </div>
            )}
          </main>

          {/* Deep Pine Official Footer */}
          <footer className="no-print bg-[#20372F]/95 backdrop-blur-md text-[#F9F6EB] border-t border-[#518E45]/40 py-8 pb-24 lg:pb-8">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5">
                <img
                  src="/assets/aistudio/_____________________logo-01_594843d7.png"
                  alt="ตราสัญลักษณ์อุทยานแห่งชาติแม่วาง กรมอุทยานแห่งชาติ สัตว์ป่า และพันธุ์พืช"
                  className="h-14 w-14 object-contain shrink-0 drop-shadow-xs"
                />
                <div className="space-y-0.5">
                  <p className="font-display text-sm sm:text-base font-bold text-white leading-snug">
                    การท่องเที่ยวเชิงนิเวศ “ฅนเดินป่า” อุทยานแห่งชาติแม่วาง
                  </p>
                  <p className="text-xs text-[#F1CA30] font-medium leading-snug">
                    กรมอุทยานแห่งชาติ สัตว์ป่า และพันธุ์พืช
                  </p>
                  <p className="text-xs text-[#F9F6EB]/85 leading-snug">
                    กระทรวงทรัพยากรธรรมชาติและสิ่งแวดล้อม
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#F9F6EB] pr-10">
                <span>{PARK_OFFICIAL_INFO.locationTh}</span>
                <span className="text-[#F1CA30] font-medium tabular-nums">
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
                    onClick={() => void handleSignOut()}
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
            className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#20372F]/95 backdrop-blur-md text-[#F9F6EB] border-t border-[#518E45]/40 h-16 px-2 grid grid-cols-5 items-center"
          >
            <button
              type="button"
              onClick={() => navigateHomeToSection('top')}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'home' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[10px] sm:text-[11px] font-medium whitespace-nowrap">หน้าหลัก</span>
            </button>
            <button
              type="button"
              onClick={handleOpenClassroomPage}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'classroom' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <BookOpen className="w-5 h-5" />
              <span className="text-[10px] sm:text-[11px] font-medium whitespace-nowrap">บทเรียน</span>
            </button>
            <button
              type="button"
              onClick={handleOpenFirstAidPage}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'firstaid' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <HeartPulse className="w-5 h-5" />
              <span className="text-[10px] sm:text-[11px] font-medium whitespace-nowrap">ปฐมพยาบาล</span>
            </button>
            <button
              type="button"
              onClick={handleOpenFeesPage}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'fees' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <Ticket className="w-5 h-5" />
              <span className="text-[10px] sm:text-[11px] font-medium whitespace-nowrap">ค่าบริการ</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenBookingPage()}
              className={`flex flex-col items-center justify-center gap-0.5 ${
                activeView === 'booking' ? 'text-[#F1CA30]' : 'text-[#F9F6EB]'
              }`}
            >
              <Calendar className="w-5 h-5" />
              <span className="text-[10px] sm:text-[11px] font-medium whitespace-nowrap">จองเส้นทาง</span>
            </button>
          </nav>

          {/* Discreet Bottom-Right Corner Staff Login Dot / Admin Toggle */}
          <button
            type="button"
            onClick={handleOpenStaffCorner}
            title={
              user && isAdmin
                ? activeView === 'staff'
                  ? 'กลับหน้าหลักเว็บไซต์'
                  : 'เปิดระบบหลังบ้านเจ้าหน้าที่'
                : 'เข้าสู่ระบบเจ้าหน้าที่'
            }
            aria-label={
              user && isAdmin
                ? 'ระบบหลังบ้านเจ้าหน้าที่'
                : 'เข้าสู่ระบบเจ้าหน้าที่'
            }
            className={`no-print fixed bottom-20 lg:bottom-4 right-4 z-40 flex items-center justify-center transition-all shadow-sm border ${
              user && isAdmin
                ? 'h-8 px-2.5 gap-1.5 rounded-full bg-[#20372F]/90 border-[#F1CA30]/60 text-[#F1CA30] text-[11px] font-semibold hover:bg-[#518E45] hover:text-white'
                : 'w-7 h-7 rounded-full bg-[#20372F]/55 border-[#518E45]/40 text-[#F9F6EB]/65 opacity-60 hover:opacity-100 hover:bg-[#20372F] hover:text-[#F1CA30]'
            }`}
          >
            {user && isAdmin ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{activeView === 'staff' ? 'หน้าหลัก' : 'เจ้าหน้าที่'}</span>
              </>
            ) : (
              <Lock className="w-3 h-3" />
            )}
          </button>

          {/* Discreet Staff Login Modal */}
          <StaffLoginModal
            open={staffLoginOpen}
            user={user}
            isAdmin={isAdmin}
            signingIn={signingIn}
            authError={authError}
            onClearAuthError={() => setAuthError(null)}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onClose={() => setStaffLoginOpen(false)}
          />

          {/* Officer Gmail Inspection & Send Modal */}
          <OfficerGmailComposeModal
            booking={gmailComposeBooking}
            bookingRulesConfig={bookingRules}
            officerEmail={user?.email || ''}
            onClose={() => setGmailComposeBooking(null)}
            onMarkEmailSent={handleMarkEmailSent}
          />

          {/* Printable Tourist Pass Modal */}
          <PrintablePassModal
            booking={printablePass?.booking || null}
            isJustBooked={printablePass?.justBooked || false}
            canSendEmail={Boolean(user && isAdmin)}
            bookingRulesConfig={bookingRules}
            onOpenGmailCompose={(bk) => setGmailComposeBooking(bk)}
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
