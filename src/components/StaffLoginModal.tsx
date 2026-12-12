import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import { FIREBASE_PROJECT_INFO } from '../services/firebase';
import { GoogleSignInButton } from './GoogleSignInButton';

interface Props {
  open: boolean;
  user: User | null;
  isAdmin: boolean;
  signingIn: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onSignIn: (requestConsent?: boolean) => Promise<void>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export const StaffLoginModal: React.FC<Props> = ({
  open,
  user,
  isAdmin,
  signingIn,
  authError,
  onClearAuthError,
  onSignIn,
  onSignOut,
  onClose,
}) => {
  const [inIframe, setInIframe] = useState(false);
  const [hostname, setHostname] = useState('');
  const [pageHref, setPageHref] = useState('');
  const [copiedHost, setCopiedHost] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setInIframe(window.self !== window.top);
      setHostname(window.location.hostname);
      setPageHref(window.location.href);
    }
  }, [open]);

  if (!open) return null;

  const handleCopyHostname = async () => {
    if (!hostname) return;
    try {
      await navigator.clipboard.writeText(hostname);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-[#20372F]/80 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-login-modal-title"
    >
      <div className="bg-[#F9F6EB] border border-[#518E45]/50 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 bg-[#20372F] text-[#F9F6EB]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#F1CA30] shrink-0" />
            <div>
              <p className="text-[11px] text-[#F1CA30]">สำหรับเจ้าหน้าที่อุทยานฯ เท่านั้น</p>
              <h2
                id="staff-login-modal-title"
                className="font-display font-bold text-base text-white"
              >
                เข้าสู่ระบบเจ้าหน้าที่ (Staff Back-Office)
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างเข้าสู่ระบบเจ้าหน้าที่"
            className="p-1.5 text-[#F9F6EB] hover:text-[#F1CA30] rounded-lg hover:bg-[#518E45]/30 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs sm:text-sm text-[#20372F]/85 leading-relaxed">
            กรุณาลงชื่อเข้าใช้ด้วยบัญชี Google ของเจ้าหน้าที่ (เช่น{' '}
            <span className="font-mono font-semibold text-[#20372F]">
              Maewang.np112@gmail.com
            </span>
            ) เพื่อจัดการรายชื่อจองเดินป่า ส่งอีเมลยืนยัน แก้ไขกฎระเบียบ และสำรองข้อมูล
          </p>

          {user && !isAdmin && (
            <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl p-4 text-xs space-y-2.5">
              <p className="leading-relaxed">
                บัญชี <span className="font-mono font-semibold">{user.email}</span>{' '}
                {user.emailVerified
                  ? 'ไม่มีสิทธิ์เจ้าหน้าที่ในระบบ กรุณาเปลี่ยนไปใช้บัญชีเจ้าหน้าที่ที่ได้รับอนุญาต'
                  : 'ยังไม่ได้รับการยืนยันอีเมลสำหรับสิทธิ์เจ้าหน้าที่'}
              </p>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-400 text-amber-900 font-semibold hover:bg-amber-100 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกจากระบบเพื่อสลับบัญชี Google</span>
              </button>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-300 text-red-900 rounded-xl p-4 text-xs flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{authError}</p>
              </div>
              <button
                type="button"
                onClick={onClearAuthError}
                aria-label="ปิดข้อความแจ้งเตือน"
                className="text-red-500 hover:text-red-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex flex-col items-center gap-3 pt-1">
            <GoogleSignInButton
              onClick={() => void onSignIn(false)}
              disabled={signingIn}
              label={
                signingIn
                  ? 'กำลังเปิดหน้าต่าง Google Sign-In...'
                  : 'Sign in with Google (เจ้าหน้าที่)'
              }
            />

            {inIframe && pageHref && (
              <a
                href={pageHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#518E45]/50 text-[#20372F] text-xs font-semibold hover:bg-[#F1CA30]/25 transition-colors"
              >
                <ExternalLink className="w-4 h-4 text-[#518E45]" />
                <span>
                  ล็อกอินไม่ได้ในหน้า Preview? เปิดเว็บในแท็บใหม่เพื่อล็อกอิน Google
                </span>
              </a>
            )}
          </div>

          <div className="rounded-xl bg-white border border-[#518E45]/30 p-4 space-y-2 text-[11px] text-[#20372F]/80 leading-relaxed">
            <p className="font-semibold text-[#20372F]">
              การตรวจสอบกรณีเพิ่มโดเมนแล้วยังเข้าสู่ระบบไม่ได้:
            </p>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                แอปนี้เชื่อมต่อกับ Firebase Project ID:{' '}
                <span className="font-mono font-bold text-[#20372F]">
                  {FIREBASE_PROJECT_INFO.projectId}
                </span>{' '}
                (ตรวจสอบว่าเพิ่มโดเมนในโปรเจกต์นี้ ไม่ใช่โปรเจกต์อื่น)
              </li>
              <li>
                โดเมนปัจจุบันที่ใช้งาน:{' '}
                <span className="font-mono font-semibold text-[#20372F] break-all">
                  {hostname || '—'}
                </span>{' '}
                {hostname && (
                  <button
                    type="button"
                    onClick={() => void handleCopyHostname()}
                    className="inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded bg-[#F9F6EB] border border-[#518E45]/35 text-[10px] font-semibold text-[#518E45] hover:bg-[#518E45] hover:text-white"
                  >
                    {copiedHost ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>คัดลอกแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>คัดลอกโดเมน</span>
                      </>
                    )}
                  </button>
                )}
              </li>
              <li>
                หากเปิดผ่านหน้าต่างแสดงผลของ AI Studio (iframe) เบราว์เซอร์มักบล็อก Pop-up หรือคุกกี้ของ Google Sign-In ให้กด{' '}
                <strong>“เปิดเว็บในแท็บใหม่เพื่อล็อกอิน Google”</strong> ด้านบน
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
