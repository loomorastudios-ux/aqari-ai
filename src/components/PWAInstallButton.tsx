import React, { useState } from 'react';
import { Download, Share2, PlusSquare, X, Check, Smartphone, Monitor } from 'lucide-react';
import { usePWAInstall } from '../utils/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'navbar' | 'navbar-icon' | 'hero' | 'floating' | 'footer';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'footer',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  if (isInstalled && !justInstalled) {
    if (variant !== 'hero') return null;
    return (
      <div className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs font-mono min-h-[48px]">
        <Check className="w-4 h-4 shrink-0" />
        <span>App Installed</span>
      </div>
    );
  }

  const handleInstallClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isInstallable) {
      const success = await install();
      if (success) {
        setJustInstalled(true);
        setTimeout(() => setJustInstalled(false), 4000);
        return;
      }
    }
    setShowInstructionsModal(true);
  };

  if (justInstalled) {
    if (variant === 'navbar-icon') {
      return (
        <div
          className={`w-9 h-9 min-h-[36px] min-w-[36px] rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-400 inline-flex items-center justify-center shrink-0 ${className}`}
          title="App Installed"
          aria-label="App Installed"
        >
          <Check className="w-4 h-4" />
        </div>
      );
    }
    return (
      <div className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-400 text-xs font-mono">
        <Check className="w-4 h-4" />
        <span>App Installed!</span>
      </div>
    );
  }

  if (variant === 'navbar-icon') {
    return (
      <>
        <button
          onClick={handleInstallClick}
          type="button"
          title="Install DARZONIQ AI App"
          aria-label="Install App"
          className={`w-9 h-9 min-h-[36px] min-w-[36px] rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-[#D4AF37]/40 hover:border-[#D4AF37] text-[#D4AF37] inline-flex items-center justify-center transition cursor-pointer active:scale-95 shrink-0 ${className}`}
        >
          <Download className="w-4 h-4 shrink-0" />
        </button>

        {showInstructionsModal && (
          <InstallInstructionsModal
            isIOS={isIOS}
            onClose={() => setShowInstructionsModal(false)}
          />
        )}
      </>
    );
  }

  const isHero = variant === 'hero';

  return (
    <>
      <button
        onClick={handleInstallClick}
        type="button"
        title="Install DARZONIQ Terminal App"
        aria-label="Install App"
        className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 ${
          isHero
            ? 'px-6 py-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-[#D4AF37]/50 hover:border-[#D4AF37] text-white font-semibold text-sm backdrop-blur-xl min-h-[48px]'
            : `px-6 py-3 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#F3E5AB] to-[#C99D28] hover:brightness-110 text-black font-bold text-sm font-mono tracking-wide min-h-[48px] shadow-[0_0_20px_rgba(212,175,55,0.28)] ${
                variant === 'footer' ? 'mx-auto' : ''
              }`
        } transition cursor-pointer active:scale-95 ${className}`}
      >
        <Download className={`w-4 h-4 shrink-0 ${isHero ? 'text-[#D4AF37]' : 'text-black'}`} />
        <span>{isHero ? 'Install App' : 'Install DARZONIQ Terminal App'}</span>
      </button>

      {showInstructionsModal && (
        <InstallInstructionsModal
          isIOS={isIOS}
          onClose={() => setShowInstructionsModal(false)}
        />
      )}
    </>
  );
};

const InstallInstructionsModal: React.FC<{ isIOS: boolean; onClose: () => void }> = ({
  isIOS,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm rounded-3xl bg-zinc-950 border border-[#D4AF37]/40 p-6 shadow-[0_20px_60px_rgba(0,0,0,0.9)] text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          type="button"
          className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-white rounded-full bg-white/5 transition cursor-pointer"
          aria-label="Close install instructions"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#D4AF37] to-[#10b981] p-0.5 shadow-md">
            <div className="w-full h-full bg-black rounded-[14px] flex items-center justify-center">
              {isIOS ? (
                <Smartphone className="w-6 h-6 text-[#D4AF37]" />
              ) : (
                <Monitor className="w-6 h-6 text-[#D4AF37]" />
              )}
            </div>
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Install DARZONIQ App</h3>
            <p className="text-xs text-[#D4AF37] font-mono">
              Add DARZONIQ Terminal to your {isIOS ? 'iPhone / iPad' : 'Desktop or Mobile'}
            </p>
          </div>
        </div>

        {isIOS ? (
          <div className="space-y-3 p-3.5 bg-white/[0.03] rounded-2xl border border-white/[0.08] mb-5">
            <div className="flex items-start gap-3 text-xs">
              <div className="w-6 h-6 rounded-lg bg-[#D4AF37]/20 text-[#D4AF37] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </div>
              <div>
                <div className="text-white font-medium flex items-center gap-1.5">
                  <span>Tap the</span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-emerald-400 font-mono">
                    <Share2 className="w-3 h-3" /> Share
                  </span>
                  <span>button</span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">At the bottom of Safari</p>
              </div>
            </div>

            <div className="flex items-start gap-3 text-xs">
              <div className="w-6 h-6 rounded-lg bg-[#D4AF37]/20 text-[#D4AF37] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </div>
              <div>
                <div className="text-white font-medium flex items-center gap-1.5">
                  <span>Scroll down &amp; tap</span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-[#D4AF37] font-mono">
                    <PlusSquare className="w-3 h-3" /> Add to Home Screen
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 text-xs">
              <div className="w-6 h-6 rounded-lg bg-[#D4AF37]/20 text-[#D4AF37] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </div>
              <div>
                <div className="text-white font-medium">Tap &quot;Add&quot; in top-right corner</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3 p-3.5 bg-white/[0.03] rounded-2xl border border-white/[0.08] mb-5 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-lg bg-[#D4AF37]/20 text-[#D4AF37] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </div>
              <div>
                <div className="text-white font-medium">Chrome / Edge / Brave Desktop</div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Click the install icon in the right side of your address bar, or open browser menu &rarr; &quot;Install DARZONIQ Terminal&quot;.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-lg bg-[#D4AF37]/20 text-[#D4AF37] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </div>
              <div>
                <div className="text-white font-medium">Android Chrome / Safari</div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Open browser menu (&vellip; or Share) &rarr; &quot;Add to Home screen&quot; / &quot;Install app&quot;.
                </p>
              </div>
            </div>
          </div>
        )}

        <button
          onClick={onClose}
          type="button"
          className="w-full py-3 rounded-xl bg-[#D4AF37] hover:bg-amber-400 text-black font-bold text-xs uppercase tracking-wider transition cursor-pointer min-h-[44px]"
        >
          Got it
        </button>
      </div>
    </div>
  );
};
