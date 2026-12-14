import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)');
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {});

export const FIREBASE_PROJECT_INFO = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  databaseId: (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)',
};

export const FIRESTORE_QUOTA_EVENT = 'firestore-quota-exceeded';

export const FIRESTORE_UPGRADE_CONSOLE_URL = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_INFO.projectId}/firestore/databases/${FIREBASE_PROJECT_INFO.databaseId}/data?openUpgradeDialog=true`;

export function isQuotaExceededError(error: unknown): boolean {
  const errObj = error as { code?: string; message?: string } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code.toLowerCase() : '';
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof errObj?.message === 'string'
      ? errObj.message.toLowerCase()
      : String(error || '').toLowerCase();
  return (
    code === 'resource-exhausted' ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded')
  );
}

let quotaWarningLogged = false;

export function notifyFirestoreQuotaExceeded(): void {
  if (!quotaWarningLogged) {
    quotaWarningLogged = true;
    console.warn(
      `Firestore daily free-tier read/write quota exceeded. Resets at midnight Pacific Time. Upgrade/manage database: ${FIRESTORE_UPGRADE_CONSOLE_URL}`
    );
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FIRESTORE_QUOTA_EVENT));
  }
}

export const HEAD_OFFICER_EMAIL = 'maewang.np112@gmail.com';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/calendar.events',
];

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

const workspaceGoogleProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => workspaceGoogleProvider.addScope(scope));
workspaceGoogleProvider.setCustomParameters({ prompt: 'consent select_account' });

// Store Google Workspace OAuth access token strictly in memory (never in localStorage/sessionStorage)
let cachedWorkspaceToken: string | null = null;
let isSigningIn = false;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isQuotaExceededError(error)) {
    notifyFirestoreQuotaExceeded();
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'bookingSettings', 'global'));
    return true;
  } catch (error) {
    if (isQuotaExceededError(error)) {
      notifyFirestoreQuotaExceeded();
      return false;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase connection failed: client is offline. Check firebase-applet-config.json.');
    }
    return false;
  }
}

export function subscribeAuth(
  onUpdate: (user: User | null, workspaceToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedWorkspaceToken = null;
      onUpdate(null, null);
      return;
    }
    if (!isSigningIn && !cachedWorkspaceToken) {
      onUpdate(user, null);
    } else {
      onUpdate(user, cachedWorkspaceToken);
    }
  });
}

export async function signInWithGoogle(requestWorkspaceConsent = false): Promise<{
  user: User;
  accessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const provider = requestWorkspaceConsent
      ? workspaceGoogleProvider
      : basicGoogleProvider;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken && requestWorkspaceConsent) {
      cachedWorkspaceToken = credential.accessToken;
    }
    return {
      user: result.user,
      accessToken: cachedWorkspaceToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function formatFirebaseAuthError(error: unknown): string {
  const errObj = error as { code?: string; message?: string } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code : '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;

  switch (code) {
    case 'auth/popup-blocked':
      return 'เบราว์เซอร์บล็อกหน้าต่างเข้าสู่ระบบ Google (Popup) กรุณาอนุญาต Pop-up หรือกดปุ่ม "เปิดเว็บในแท็บใหม่เพื่อล็อกอิน" ด้านล่าง';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return inIframe
        ? `หน้าต่างเข้าสู่ระบบถูกปิดหรือเบราว์เซอร์บล็อกการสื่อสารในกรอบ Preview (iframe) แนะนำให้กดปุ่ม "เปิดเว็บในแท็บใหม่เพื่อล็อกอิน" ด้านล่างแล้วล็อกอินอีกครั้ง`
        : 'หน้าต่างเข้าสู่ระบบถูกปิดก่อนดำเนินการเสร็จสิ้น กรุณากดปุ่มเข้าสู่ระบบใหม่อีกครั้ง';
    case 'auth/unauthorized-domain':
      return `โดเมนปัจจุบัน (${host || 'unknown'}) ยังไม่ได้รับอนุญาตใน Firebase โปรเจกต์ "${FIREBASE_PROJECT_INFO.projectId}" (กรุณาตรวจสอบว่าได้เพิ่มโดเมนในโปรเจกต์ ${FIREBASE_PROJECT_INFO.projectId} > Authentication > Settings > Authorized domains ครบถ้วนแล้ว)`;
    case 'auth/operation-not-allowed':
      return `ยังไม่ได้เปิดใช้งาน Google Sign-In ใน Firebase โปรเจกต์ "${FIREBASE_PROJECT_INFO.projectId}" (Authentication > Sign-in method > Google > Enable)`;
    case 'auth/web-storage-unsupported':
    case 'auth/internal-error':
      return inIframe
        ? `เบราว์เซอร์จำกัดการเข้าถึง Storage/Popup ภายในกรอบ Preview กรุณากดปุ่ม "เปิดเว็บในแท็บใหม่เพื่อล็อกอิน" เพื่อเข้าสู่ระบบจากหน้าต่างหลักโดยตรง`
        : `เกิดข้อผิดพลาดภายในระบบยืนยันตัวตน (${code}) กรุณารีเฟรชหน้าเว็บหรืออนุญาตคุกกี้ของบุคคลที่สาม (Cookies) แล้วลองใหม่`;
    case 'auth/network-request-failed':
      return 'ไม่สามารถเชื่อมต่อเครือข่ายกับระบบยืนยันตัวตนของ Google ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
    case 'auth/account-exists-with-different-credential':
      return 'อีเมลนี้ถูกเชื่อมไว้กับวิธีเข้าสู่ระบบอื่นอยู่แล้ว';
    default: {
      const msg =
        error instanceof Error
          ? error.message
          : typeof errObj?.message === 'string'
            ? errObj.message
            : 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้';
      return code ? `เข้าสู่ระบบไม่สำเร็จ (${code}): ${msg}` : msg;
    }
  }
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceToken;
}

export async function signOutGoogle(): Promise<void> {
  cachedWorkspaceToken = null;
  await signOut(auth);
}

export function isHeadOfficerUser(user: User | null): boolean {
  return Boolean(
    user?.emailVerified &&
      user.email &&
      user.email.toLowerCase() === HEAD_OFFICER_EMAIL
  );
}
