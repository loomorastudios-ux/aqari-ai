import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../utils/usePWAInstall';

interface IOSInstallBannerProps {
  lang?: 'en' | 'ar';
}

const DISMISS_KEY = 'aqari_install_banner_dismissed_v2';

export const IOSInstallBanner: React.FC<IOSInstallBannerProps> = ({ lang = 'ar' }) => {
  const { isIOS, isInstalled, isInstallable, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (isInstalled || dismissed) return null;
  if (!isIOS && !isInstallable) return null;

  const isAr = lang === 'ar';

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  if (isIOS) {
    return (
      <div
        role="region"
        aria-label={isAr ? 'تثبيت التطبيق على iPhone' : 'Install DARZONIQ on iPhone'}
        dir={isAr ? 'rtl' : 'ltr'}
        className="fixed bottom-3 left-3 right-3 z-[9990] mx-auto max-w-md rounded-2xl border border-[#D4AF37]/45 bg-[#09090d]/95 p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.85)] backdrop-blur-xl"
      >
        <div className="flex items-start gap-3">
          <img
            src="/darzoniq-icon-v3-192.png"
            alt="DARZONIQ"
            className="h-11 w-11 shrink-0 rounded-xl border border-[#D4AF37]/40 bg-[#00020f] object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#D4AF37]">
              <Share className="h-3.5 w-3.5 shrink-0" />
              <span>{isAr ? 'DARZONIQ - دارزونيك' : 'DARZONIQ App'}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-zinc-100">
              {isAr
                ? 'ثبّت التطبيق: مشاركة ← إضافة إلى الشاشة الرئيسية لتفعيل الإشعارات'
                : 'Install app: Share → Add to Home Screen to enable notifications.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label={isAr ? 'تثبيت تطبيق دارزونيك' : 'Install DARZONIQ app'}
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed bottom-3 left-3 right-3 z-[9990] mx-auto max-w-md rounded-2xl border border-[#D4AF37]/45 bg-[#09090d]/95 p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.85)] backdrop-blur-xl"
    >
      <div className="flex items-center gap-3">
        <img
          src="/darzoniq-icon-v3-192.png"
          alt="DARZONIQ"
          className="h-10 w-10 shrink-0 rounded-xl border border-[#D4AF37]/40 bg-[#00020f] object-cover"
        />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-white">
            {isAr ? 'تثبيت تطبيق دارزونيك' : 'Install DARZONIQ App'}
          </div>
          <div className="text-[11px] text-zinc-400">
            {isAr ? 'وصول سريع وإشعارات فورية' : 'Fast access & instant push alerts'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            install().catch(() => {});
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3 py-2 text-xs font-bold text-black hover:brightness-110 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{isAr ? 'تثبيت' : 'Install'}</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
