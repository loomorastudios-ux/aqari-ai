import React, { useState, useEffect, useRef } from 'react';
import { User } from '../types';
import {
  loginOrCreateUser,
  getRememberedAccounts,
  removeRememberedAccount,
  RememberedAccount,
} from '../utils/userStorage';
import {
  getGoogleClientId,
  isValidGoogleClientId,
  formatOAuthErrorMessage,
  verifyGoogleAccessToken,
  verifyGoogleIdToken,
  buildGoogleOAuthUrl,
} from '../utils/oauthConfig';
import {
  X,
  ShieldCheck,
  AlertCircle,
  UserPlus,
  ArrowRight,
  Loader2,
  Trash2,
  Mail,
  KeyRound,
  CheckCircle2,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSignIn: (
    user: User,
    authTokens?: {
      accessToken?: string;
      idToken?: string;
      serverVerifiedSession?: boolean;
      sessionPayload?: any;
    }
  ) => void;
  initialEmail?: string;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSignIn,
  initialEmail,
}) => {
  const [rememberedList, setRememberedList] = useState<RememberedAccount[]>([]);
  const [showAccountChooser, setShowAccountChooser] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Verifying with Google...');
  const [fallbackMode, setFallbackMode] = useState<'link' | 'code'>('link');
  const [showEmailFallbacks, setShowEmailFallbacks] = useState(false);
  const [emailInput, setEmailInput] = useState(initialEmail || '');
  const [adminCodeInput, setAdminCodeInput] = useState('');
  const [devMagicUrl, setDevMagicUrl] = useState<string | null>(null);
  const activeHintRef = useRef<string | null>(null);

  const googleClientId = getGoogleClientId();
  const isGoogleConfigured = isValidGoogleClientId(googleClientId);

  useEffect(() => {
    if (isOpen) {
      const list = getRememberedAccounts();
      setRememberedList(list);
      setErrorMsg(null);
      setInfoMsg(null);
      setIsLoading(false);
      setDevMagicUrl(null);
      setAdminCodeInput('');
      if (initialEmail) setEmailInput(initialEmail);

      if (!isGoogleConfigured) {
        setShowEmailFallbacks(true);
      }

      if (list.length > 0 && !initialEmail) {
        setShowAccountChooser(false);
      } else {
        setShowAccountChooser(true);
      }
    }
  }, [isOpen, initialEmail, isGoogleConfigured]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  useEffect(() => {
    const handleOAuthMessage = async (event: MessageEvent) => {
      if (event.data && typeof event.data === 'object' && event.data.type === 'AQARI_GOOGLE_AUTH_CALLBACK') {
        const { accessToken, idToken, error } = event.data;
        if (error) {
          setErrorMsg(formatOAuthErrorMessage(error));
          setShowEmailFallbacks(true);
          setIsLoading(false);
          return;
        }

        try {
          setIsLoading(true);
          setLoadingText('Verifying token with Google endpoint...');
          if (accessToken) {
            const verified = await verifyGoogleAccessToken(accessToken);
            handleSuccessfulGoogleAuth(verified, { accessToken });
          } else if (idToken) {
            const verified = await verifyGoogleIdToken(idToken);
            handleSuccessfulGoogleAuth(verified, { idToken });
          }
        } catch (err) {
          setErrorMsg(formatOAuthErrorMessage(err));
          setShowEmailFallbacks(true);
          setIsLoading(false);
        }
      }
    };

    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, []);

  const handleSuccessfulGoogleAuth = (
    verified: {
      googleId: string;
      email: string;
      name: string;
      avatar: string;
      picture?: string;
    },
    authTokens?: { accessToken?: string; idToken?: string }
  ) => {
    const cleanEmail = verified.email.toLowerCase().trim();
    const { user } = loginOrCreateUser(
      cleanEmail,
      'google',
      verified.name,
      verified.picture || verified.avatar,
      verified.googleId
    );

    setIsLoading(false);
    onSignIn(user, authTokens);
    onClose();
  };

  const triggerRealGoogleAuth = async (loginHint?: string) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsLoading(true);
    setLoadingText(loginHint ? `Connecting to Google (${loginHint})...` : 'Opening Google Sign-In...');
    activeHintRef.current = loginHint || null;

    const clientId = getGoogleClientId();

    if (!clientId || !isValidGoogleClientId(clientId)) {
      setIsLoading(false);
      setErrorMsg('Google login unavailable, please use Email login.');
      setShowEmailFallbacks(true);
      return;
    }

    const win = window as unknown as {
      google?: {
        accounts?: {
          oauth2?: {
            initTokenClient: (config: {
              client_id: string;
              scope: string;
              prompt?: string;
              hint?: string;
              callback: (response: { access_token?: string; error?: string; error_description?: string }) => void;
              error_callback?: (err: unknown) => void;
            }) => {
              requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
            };
          };
        };
      };
    };

    if (win.google?.accounts?.oauth2?.initTokenClient) {
      try {
        const tokenClient = win.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: 'openid email profile',
          prompt: 'select_account',
          hint: loginHint || undefined,
          callback: async (tokenResponse) => {
            if (tokenResponse.error) {
              setErrorMsg(formatOAuthErrorMessage(tokenResponse.error_description || tokenResponse.error));
              setShowEmailFallbacks(true);
              setIsLoading(false);
              return;
            }

            if (!tokenResponse.access_token) {
              setErrorMsg('Google login unavailable, please use Email login.');
              setShowEmailFallbacks(true);
              setIsLoading(false);
              return;
            }

            try {
              setLoadingText('Verifying token with Google Userinfo API...');
              const verified = await verifyGoogleAccessToken(tokenResponse.access_token);
              handleSuccessfulGoogleAuth(verified, { accessToken: tokenResponse.access_token });
            } catch {
              setErrorMsg('Google login unavailable, please use Email login.');
              setShowEmailFallbacks(true);
              setIsLoading(false);
            }
          },
          error_callback: () => {
            setErrorMsg('Google login unavailable, please use Email login.');
            setShowEmailFallbacks(true);
            setIsLoading(false);
          },
        });

        tokenClient.requestAccessToken({
          prompt: 'select_account',
          hint: loginHint || undefined,
        });
        return;
      } catch {
        // Fallback to OAuth redirect/popup flow below
      }
    }

    try {
      const authUrl = buildGoogleOAuthUrl({ loginHint });
      const width = 500;
      const height = 650;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;

      const popup = window.open(
        authUrl,
        'google_oauth_popup',
        `width=${width},height=${height},left=${left},top=${top},status=no,menubar=no,toolbar=no`
      );

      if (!popup || popup.closed || typeof popup.closed === 'undefined') {
        window.location.href = authUrl;
        return;
      }

      const pollTimer = setInterval(async () => {
        try {
          if (popup.closed) {
            clearInterval(pollTimer);
            setIsLoading(false);
            return;
          }

          const currentHref = popup.location.href;
          if (currentHref && (currentHref.includes('access_token=') || currentHref.includes('id_token='))) {
            clearInterval(pollTimer);
            const hash = popup.location.hash.substring(1);
            const params = new URLSearchParams(hash);
            const accessToken = params.get('access_token');
            const idToken = params.get('id_token');
            popup.close();

            if (accessToken) {
              const verified = await verifyGoogleAccessToken(accessToken);
              handleSuccessfulGoogleAuth(verified, { accessToken });
            } else if (idToken) {
              const verified = await verifyGoogleIdToken(idToken);
              handleSuccessfulGoogleAuth(verified, { idToken });
            }
          }
        } catch {
          // Cross-origin popup transition before redirect
        }
      }, 500);
    } catch (popupErr) {
      setErrorMsg(formatOAuthErrorMessage(popupErr));
      setShowEmailFallbacks(true);
      setIsLoading(false);
    }
  };

  const handleRequestEmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setDevMagicUrl(null);
    setIsLoading(true);
    setLoadingText('Sending Email Sign-In Link...');
    try {
      const res = await fetch('/api/app?action=request-email-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Unable to send email sign-in link right now.');
      } else {
        setInfoMsg(data.message || `Sign-in link sent to ${cleanEmail}. Check your inbox.`);
        if (data.devVerifyUrl && typeof data.devVerifyUrl === 'string') {
          setDevMagicUrl(data.devVerifyUrl);
        }
      }
    } catch {
      setErrorMsg('Network error sending email login link.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleEmailWithAdminCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanCode = adminCodeInput.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!cleanCode) {
      setErrorMsg('Please enter the Admin Code.');
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setIsLoading(true);
    setLoadingText('Verifying Email + Admin Code...');
    try {
      const res = await fetch('/api/app?action=session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: cleanEmail,
          adminCode: cleanCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.authenticated || !data?.user) {
        setErrorMsg(data?.error || 'Invalid Admin Code.');
        setIsLoading(false);
        return;
      }

      const { user } = loginOrCreateUser(
        cleanEmail,
        'email',
        data.user.name || cleanEmail.split('@')[0]
      );
      setIsLoading(false);
      onSignIn(user, { serverVerifiedSession: true, sessionPayload: data });
      onClose();
    } catch {
      setErrorMsg('Network error verifying Email + Admin Code.');
      setIsLoading(false);
    }
  };

  const handleSelectRememberedAccount = (account: RememberedAccount) => {
    triggerRealGoogleAuth(account.email);
  };

  const handleRemoveAccount = (e: React.MouseEvent, email: string) => {
    e.stopPropagation();
    removeRememberedAccount(email);
    const updated = getRememberedAccounts();
    setRememberedList(updated);
    if (updated.length === 0) {
      setShowAccountChooser(true);
    }
  };

  if (!isOpen) return null;

  const hasRemembered = rememberedList.length > 0;
  const isViewingRemembered = hasRemembered && !showAccountChooser;

  return (
    <div
      id="loginModal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A0A0A] overflow-y-auto"
    >
      <div className="relative w-full max-w-md rounded-[32px] glass-dropdown p-7 sm:p-9 border border-white/10 shadow-[0_25px_80px_rgba(0,0,0,0.85)] overflow-hidden my-auto">
        <div className="absolute -top-16 -right-16 w-44 h-44 bg-[#D4AF37]/20 rounded-full blur-2xl pointer-events-none" />

        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#D4AF37] to-[#B8860B] p-0.5 mx-auto mb-3 shadow-[0_0_20px_rgba(212,175,55,0.4)]">
            <div className="w-full h-full bg-black rounded-[14px] flex items-center justify-center">
              <span className="font-mono font-black text-sm text-[#D4AF37]">AQ</span>
            </div>
          </div>
          <h3 className="text-2xl font-bold tracking-tight text-white">
            {isViewingRemembered ? 'Choose an Account' : 'Sign in to AQARI'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto">
            {isViewingRemembered
              ? 'Select your saved account or use Email sign-in below.'
              : 'Continue with Google or verified Email login. 3 free analyses included.'}
          </p>
        </div>

        {isLoading && (
          <div className="mb-4 p-3.5 rounded-2xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-amber-200 text-xs flex items-center justify-center gap-2.5 animate-in fade-in duration-200">
            <Loader2 className="w-4 h-4 text-[#D4AF37] animate-spin shrink-0" />
            <span className="font-mono font-medium">{loadingText}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5 animate-in fade-in duration-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className="font-medium leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs space-y-2 animate-in fade-in duration-200">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{infoMsg}</span>
            </div>
            {devMagicUrl && (
              <a
                href={devMagicUrl}
                className="block text-[11px] font-mono underline text-[#D4AF37] break-all pl-6"
              >
                Open Dev Sign-In Link
              </a>
            )}
          </div>
        )}

        {isViewingRemembered ? (
          <div className="space-y-4">
            <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider flex items-center justify-between">
              <span>Saved Accounts</span>
              <span>{rememberedList.length} Remembered</span>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {rememberedList.map((account) => (
                <div
                  key={account.email}
                  onClick={() => !isLoading && handleSelectRememberedAccount(account)}
                  className={`group relative flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] active:bg-white/[0.12] border border-white/10 hover:border-[#D4AF37]/50 transition-all cursor-pointer shadow-sm ${
                    isLoading ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 pr-2">
                    {account.picture || (account.avatar && account.avatar.startsWith('http')) ? (
                      <img
                        src={account.picture || account.avatar}
                        alt={account.name}
                        loading="lazy"
                        className="w-10 h-10 rounded-xl object-cover border border-[#D4AF37]/40 shadow-sm shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#D4AF37] to-[#8B5CF6] flex items-center justify-center text-black font-black font-mono text-sm uppercase shadow-sm shrink-0">
                        {account.avatar || account.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 truncate">
                      <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                        <span>{account.name}</span>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      </div>
                      <div className="text-xs text-zinc-400 font-mono truncate">{account.email}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectRememberedAccount(account);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D4AF37]/20 hover:bg-[#D4AF37] text-[#D4AF37] hover:text-black font-mono text-[11px] font-bold transition cursor-pointer"
                    >
                      <span>Sign In</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={(e) => handleRemoveAccount(e, account.email)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                      title="Remove from remembered accounts"
                      aria-label="Remove account"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-white/[0.08] space-y-2">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setErrorMsg(null);
                  triggerRealGoogleAuth();
                }}
                className="w-full py-3 px-4 rounded-xl bg-transparent hover:bg-white/[0.05] border border-white/10 hover:border-white/20 text-white font-mono text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer min-h-[44px]"
              >
                <UserPlus className="w-4 h-4 text-[#D4AF37]" />
                <span>Use another account</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAccountChooser(true);
                  setShowEmailFallbacks(true);
                }}
                className="w-full py-2 text-center text-xs font-mono text-zinc-400 hover:text-[#D4AF37] transition cursor-pointer"
              >
                Or continue with Email Link / Admin Code
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => triggerRealGoogleAuth()}
              disabled={isLoading}
              className="w-full py-3.5 px-4 rounded-xl bg-white hover:bg-zinc-100 text-black font-semibold text-xs tracking-wide transition-all shadow-[0_4px_20px_rgba(255,255,255,0.15)] flex items-center justify-center gap-3 cursor-pointer min-h-[48px] active:scale-98 disabled:opacity-50"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span className="text-zinc-900 font-bold">
                {isLoading ? 'Connecting...' : 'Continue with Google'}
              </span>
            </button>

            {hasRemembered && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setShowAccountChooser(false);
                  }}
                  className="w-full py-1.5 text-center text-xs font-mono text-zinc-400 hover:text-[#D4AF37] transition cursor-pointer"
                >
                  ← Back to remembered accounts ({rememberedList.length})
                </button>
              </div>
            )}

            {/* Email Fallbacks (Email Link + Email + Admin Code) */}
            <div className="pt-3 border-t border-white/[0.08] space-y-3">
              <button
                type="button"
                onClick={() => setShowEmailFallbacks((prev) => !prev)}
                className="w-full text-left text-xs font-mono text-zinc-300 hover:text-[#D4AF37] transition flex items-center justify-between cursor-pointer py-1"
              >
                <span className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Continue with Email Link / Admin Code</span>
                </span>
                <span className="text-[10px] text-zinc-500">{showEmailFallbacks ? '▲ Hide' : '▼ Open'}</span>
              </button>

              {showEmailFallbacks && (
                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/50 border border-white/10 text-[11px] font-mono">
                    <button
                      type="button"
                      onClick={() => {
                        setFallbackMode('link');
                        setErrorMsg(null);
                      }}
                      className={`py-2 px-2 rounded-lg font-bold transition cursor-pointer ${
                        fallbackMode === 'link'
                          ? 'bg-[#D4AF37] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Email Link
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFallbackMode('code');
                        setErrorMsg(null);
                      }}
                      className={`py-2 px-2 rounded-lg font-bold transition cursor-pointer ${
                        fallbackMode === 'code'
                          ? 'bg-[#D4AF37] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Email + Admin Code
                    </button>
                  </div>

                  {fallbackMode === 'link' ? (
                    <form onSubmit={handleRequestEmailLink} className="space-y-2.5">
                      <input
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 focus:border-[#D4AF37] text-white text-xs font-mono outline-none min-h-[44px]"
                      />
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-mono text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer min-h-[44px] disabled:opacity-60"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Continue with Email Link</span>
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleEmailWithAdminCode} className="space-y-2.5">
                      <input
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 focus:border-[#D4AF37] text-white text-xs font-mono outline-none min-h-[44px]"
                      />
                      <input
                        type="password"
                        required
                        value={adminCodeInput}
                        onChange={(e) => setAdminCodeInput(e.target.value)}
                        placeholder="Admin Code"
                        className="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 focus:border-[#D4AF37] text-white text-xs font-mono outline-none min-h-[44px]"
                      />
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#D4AF37] hover:brightness-110 text-black font-mono text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer min-h-[44px] disabled:opacity-60"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Continue with Email + Admin Code</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mt-6 text-center text-[10px] text-zinc-400 font-mono flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Encrypted Session Cookie • Google OAuth 2.0 &amp; Email Link</span>
        </div>
      </div>
    </div>
  );
};
