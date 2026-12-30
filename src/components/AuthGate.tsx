import React, { useEffect, useRef, useState } from 'react';
import {
  ConfirmationResult,
  RecaptchaVerifier,
  User,
  signInWithPhoneNumber,
} from 'firebase/auth';
import {
  ArrowLeft,
  Lock,
  LogOut,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { BrandLogo } from './BrandLogo';
import { SplitLogoSplash } from './SplitLogoSplash';
import { PWAInstallButton } from './PWAInstallButton';
import { LanguageSwitcher, useI18n } from '../lib/i18n';

interface SignInScreenProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  errorMsg: string | null;
}

type AuthStep = 'intro' | 'method' | 'phone';

const COUNTRY_CODES = [
  { code: '+966', label: 'SA +966' },
  { code: '+91', label: 'IN +91' },
  { code: '+971', label: 'AE +971' },
  { code: '+974', label: 'QA +974' },
  { code: '+965', label: 'KW +965' },
  { code: '+968', label: 'OM +968' },
  { code: '+973', label: 'BH +973' },
  { code: '+20', label: 'EG +20' },
  { code: '+92', label: 'PK +92' },
  { code: '+880', label: 'BD +880' },
];

/** Unified Dorar primary button style — single color across ALL auth & onboarding screens in both light and dark modes. */
const PRIMARY_BTN_CLASS =
  'w-full h-[50px] px-6 rounded-full bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-[0.99] disabled:opacity-60 text-[#0a0c0a] text-[15px] font-bold flex items-center justify-center gap-2 shadow-lg shadow-[#c8ff4d]/25 dark:shadow-[#c8ff4d]/10 transition-all';

const GoogleMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M21.805 10.023H12.2v3.955h5.52c-.238 1.273-.96 2.352-2.047 3.074v2.55h3.309c1.936-1.783 3.054-4.41 3.054-7.535 0-.68-.061-1.334-.231-2.044z"
    />
    <path
      fill="#34A853"
      d="M12.2 22c2.77 0 5.095-.918 6.793-2.487l-3.309-2.55c-.918.615-2.092.98-3.484.98-2.679 0-4.948-1.808-5.759-4.238H3.02v2.633C4.71 19.696 8.18 22 12.2 22z"
    />
    <path
      fill="#FBBC05"
      d="M6.441 13.705A6.017 6.017 0 0 1 6.13 12c0-.59.104-1.163.311-1.705V7.662H3.02A9.996 9.996 0 0 0 2.2 12c0 1.613.386 3.14 1.07 4.49l3.171-2.785z"
    />
    <path
      fill="#EA4335"
      d="M12.2 6.057c1.506 0 2.858.518 3.923 1.534l2.942-2.942C17.29 2.988 14.965 2 12.2 2 8.18 2 4.71 4.304 3.02 7.662l3.421 2.633C7.252 7.865 9.521 6.057 12.2 6.057z"
    />
  </svg>
);

function mapPhoneAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const message = err instanceof Error ? err.message : 'Phone sign-in failed';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Phone OTP is not enabled yet in Firebase Console. Enable Authentication → Sign-in method → Phone, then try again.';
    case 'auth/billing-not-enabled':
      return 'Live SMS OTP requires Firebase Blaze (SMS) billing or a Test Phone Number added under Firebase Console → Authentication → Sign-in method → Phone.';
    case 'auth/invalid-app-credential':
    case 'auth/app-not-authorized':
      return 'Phone verification credential failed for this domain. Verify Authorized Domains in Firebase Console → Authentication → Settings.';
    case 'auth/invalid-phone-number':
      return 'Please enter a valid mobile number with the right country code.';
    case 'auth/missing-phone-number':
      return 'Please enter your mobile number.';
    case 'auth/invalid-verification-code':
      return 'Incorrect 6-digit OTP code. Check the SMS and try again.';
    case 'auth/code-expired':
      return 'This OTP code has expired. Tap Resend code to get a new one.';
    case 'auth/too-many-requests':
      return 'Too many OTP attempts from this device. Please wait a few minutes and try again.';
    case 'auth/captcha-check-failed':
      return 'Security verification failed. Refresh the page and try again.';
    case 'auth/unauthorized-domain':
      return `This domain (${window.location.hostname}) is not authorized in Firebase Auth. Add it in Firebase Console → Authentication → Authorized Domains.`;
    case 'auth/quota-exceeded':
      return 'SMS quota exceeded for today. Please use Google Sign-In or try again tomorrow.';
    case 'auth/network-request-failed':
      return 'Network error while verifying phone number. Check your connection and try again.';
    default:
      return message;
  }
}

/**
 * Calm assembled Dorar emblem with gentle float and breathing rings.
 * (The cinematic DORAR | DAMMAM split morph plays once on initial app loading.)
 */
const AnimatedSplashLogo: React.FC<{ size?: 'mobile' | 'desktop' }> = ({ size = 'mobile' }) => (
  <SplitLogoSplash mode="emblem" size={size} />
);

export const SignInScreen: React.FC<SignInScreenProps> = ({
  onSignIn,
  signingIn,
  errorMsg,
}) => {
  const { t } = useI18n();

  const [step, setStep] = useState<AuthStep>('method');

  // Phone OTP states
  const [dialCode, setDialCode] = useState('+966');
  const [localPhone, setLocalPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [resendLeft, setResendLeft] = useState(0);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  const clearRecaptcha = () => {
    try {
      recaptchaRef.current?.clear();
    } catch {
      // Ignore cleanup errors
    }
    recaptchaRef.current = null;
    if (typeof document !== 'undefined') {
      const container = document.getElementById('dorar-recaptcha-container');
      if (container) {
        container.innerHTML = '';
      }
    }
  };

  useEffect(() => {
    return () => {
      clearRecaptcha();
    };
  }, []);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const timer = window.setTimeout(() => setResendLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendLeft]);

  const normalizedE164 = () => {
    const trimmed = localPhone.trim();
    if (trimmed.startsWith('+')) {
      const full = `+${trimmed.replace(/\D/g, '')}`;
      return full.length > 1 ? full : '';
    }
    let digits = trimmed.replace(/\D/g, '');
    if (digits.startsWith('00')) {
      return `+${digits.slice(2)}`;
    }
    const dialDigits = dialCode.replace(/\D/g, '');
    if (digits.startsWith(dialDigits) && digits.length > dialDigits.length + 6) {
      digits = digits.slice(dialDigits.length);
    }
    digits = digits.replace(/^0+/, '');
    return digits ? `${dialCode}${digits}` : '';
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setPhoneError(null);
    const fullNumber = normalizedE164();
    const numericCount = fullNumber.replace(/\D/g, '').length;
    if (!fullNumber || numericCount < 9 || numericCount > 15) {
      setPhoneError('Please enter a valid mobile number.');
      return;
    }

    setPhoneBusy(true);
    try {
      clearRecaptcha();
      const container = document.getElementById('dorar-recaptcha-container');
      if (!container) {
        throw new Error('Verification container is unavailable. Please refresh and try again.');
      }
      const verifier = new RecaptchaVerifier(auth, container, {
        size: 'invisible',
        callback: () => {
          // reCAPTCHA solved automatically
        },
        'expired-callback': () => {
          clearRecaptcha();
          setPhoneError('Verification expired. Please tap Send OTP Code again.');
        },
      });
      recaptchaRef.current = verifier;
      await verifier.render();
      const result = await signInWithPhoneNumber(auth, fullNumber, verifier);
      setConfirmation(result);
      setOtpCode('');
      setResendLeft(30);
    } catch (err) {
      clearRecaptcha();
      setPhoneError(mapPhoneAuthError(err));
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!confirmation) return;
    setPhoneError(null);
    const cleanOtp = otpCode.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setPhoneError('Enter the 6-digit code sent to your phone.');
      return;
    }
    setPhoneBusy(true);
    try {
      await confirmation.confirm(cleanOtp);
    } catch (err) {
      setPhoneError(mapPhoneAuthError(err));
    } finally {
      setPhoneBusy(false);
    }
  };

  const openPhoneSignIn = () => {
    setPhoneError(null);
    setConfirmation(null);
    setOtpCode('');
    setStep('phone');
  };

  const renderMethodContent = () => (
    <div key="method-panel" className="flex-1 flex flex-col justify-between gap-6 animate-slide-in-up">
      <div className="flex-1 flex flex-col justify-center gap-7">
        <div className="text-center space-y-2.5">
          <div className="w-12 h-12 mx-auto flex items-center justify-center lg:hidden">
            <BrandLogo variant="mark" className="w-11 h-11" alt="Dorar logo" />
          </div>
          <h1 className="text-[26px] sm:text-[28px] font-bold tracking-tight text-[#0a0c0a] dark:text-white leading-tight pt-1">
            Sign in to Dorar
          </h1>
          <p className="text-sm text-[#4f6359] dark:text-slate-400 max-w-[290px] mx-auto leading-relaxed">
            Your role and workspace load automatically after sign in.
          </p>
        </div>

        {/* Clean 2-Option Stack: White Google Sign-In + Lime Phone OTP */}
        <div className="space-y-3.5">
          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={signingIn}
            className="w-full h-[50px] px-6 rounded-full border border-[#cfddd6] dark:border-white/20 bg-white hover:bg-[#eef4f1] dark:bg-white dark:hover:bg-[#eef4f1] active:scale-[0.99] disabled:opacity-60 text-[#0a0c0a] text-[15px] font-semibold flex items-center justify-center gap-2.5 shadow-[0_1px_3px_rgba(10,12,10,0.08)] transition-all"
          >
            {signingIn ? (
              <RefreshCw className="w-4 h-4 animate-spin shrink-0 text-[#0a0c0a]" />
            ) : (
              <GoogleMark className="w-5 h-5" />
            )}
            <span>{signingIn ? t('signing_in') : t('continue_google')}</span>
          </button>

          <div className="flex items-center gap-3 py-0.5" aria-hidden="true">
            <span className="h-px flex-1 bg-[#cfddd6] dark:bg-[#26322c]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#4f6359] dark:text-slate-500">
              or
            </span>
            <span className="h-px flex-1 bg-[#cfddd6] dark:bg-[#26322c]" />
          </div>

          <button
            type="button"
            onClick={openPhoneSignIn}
            className={PRIMARY_BTN_CLASS}
          >
            <Phone className="w-[18px] h-[18px] shrink-0" />
            <span>Sign in with Phone (OTP)</span>
          </button>

          {errorMsg && (
            <div
              role="alert"
              className="px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200 leading-relaxed"
            >
              {errorMsg}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3 pt-2">
        <p className="text-center text-[11px] text-[#4f6359] dark:text-slate-400 flex items-center justify-center gap-1.5">
          <Lock className="w-3.5 h-3.5 shrink-0 text-[#0a0c0a]/60 dark:text-[#2de2c4]" />
          <span>Approved Dorar accounts only · Stay signed in securely</span>
        </p>
        <div className="hidden lg:block">
          <PWAInstallButton variant="card" />
        </div>
      </div>
    </div>
  );

  const renderPhoneContent = () => (
    <div
      key={confirmation ? 'otp-panel' : 'phone-panel'}
      className="flex-1 flex flex-col justify-between gap-6 animate-slide-in-up"
    >
      <div className="space-y-6">
        <div className="text-center space-y-2">
          <div className="w-11 h-11 mx-auto flex items-center justify-center lg:hidden">
            <BrandLogo variant="mark" className="w-10 h-10" alt="Dorar logo" />
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0a0c0a] dark:text-white leading-tight pt-1">
            {confirmation ? 'Enter verification code' : 'Enter your phone number'}
          </h1>
          <p className="text-xs sm:text-sm text-[#4f6359] dark:text-slate-400 max-w-[300px] mx-auto leading-relaxed">
            {confirmation
              ? `We sent a 6-digit SMS code to ${normalizedE164()}`
              : 'We will send a 6-digit OTP code by SMS to sign you in'}
          </p>
        </div>

        {!confirmation ? (
          <form id="phone-send-form" onSubmit={handleSendOtp} className="space-y-3">
            <div className="bg-white dark:bg-[#1c2420]/70 border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-2 flex items-center gap-2 shadow-[0_1px_2px_rgba(10,12,10,0.04)] focus-within:border-[#0a0c0a] dark:focus-within:border-[#c8ff4d] transition-colors">
              <select
                value={dialCode}
                onChange={(e) => setDialCode(e.target.value)}
                aria-label="Country dial code"
                className="min-h-[46px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#141a17] text-xs font-num font-bold text-[#0a0c0a] dark:text-white focus:outline-none shrink-0"
              >
                {COUNTRY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                autoFocus
                value={localPhone}
                onChange={(e) => {
                  setLocalPhone(e.target.value);
                  if (phoneError) setPhoneError(null);
                }}
                placeholder="5X XXX XXXX"
                aria-label="Mobile number"
                className="flex-1 min-w-0 min-h-[46px] px-2 bg-transparent text-base font-num font-semibold text-[#0a0c0a] dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </form>
        ) : (
          <form id="phone-verify-form" onSubmit={handleVerifyOtp} className="space-y-3">
            <div className="bg-white dark:bg-[#1c2420]/70 border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-3 shadow-[0_1px_2px_rgba(10,12,10,0.04)] focus-within:border-[#0a0c0a] dark:focus-within:border-[#c8ff4d] transition-colors">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                value={otpCode}
                onChange={(e) => {
                  setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (phoneError) setPhoneError(null);
                }}
                placeholder="000000"
                aria-label="6-digit OTP code"
                className="w-full min-h-[50px] bg-transparent text-center text-2xl font-num font-bold tracking-[0.42em] text-[#0a0c0a] dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-between text-xs px-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmation(null);
                  setOtpCode('');
                  setPhoneError(null);
                }}
                className="text-[#4f6359] dark:text-slate-400 hover:underline font-medium"
              >
                Change number
              </button>
              {resendLeft > 0 ? (
                <span className="font-num text-slate-400 dark:text-slate-500">
                  Resend in {resendLeft}s
                </span>
              ) : (
                <button
                  type="button"
                  disabled={phoneBusy}
                  onClick={() => void handleSendOtp()}
                  className="font-bold text-[#0a0c0a] dark:text-[#c8ff4d] hover:underline disabled:opacity-50"
                >
                  Resend code
                </button>
              )}
            </div>
          </form>
        )}

        {phoneError && (
          <div
            role="alert"
            className="px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200 leading-relaxed"
          >
            {phoneError}
          </div>
        )}
      </div>

      <div className="space-y-3 pt-2">
        <button
          type="submit"
          form={confirmation ? 'phone-verify-form' : 'phone-send-form'}
          disabled={
            phoneBusy ||
            (confirmation ? otpCode.replace(/\D/g, '').length !== 6 : localPhone.replace(/\D/g, '').length < 6)
          }
          className={PRIMARY_BTN_CLASS}
        >
          {phoneBusy && <RefreshCw className="w-4 h-4 animate-spin shrink-0" />}
          <span>
            {phoneBusy
              ? confirmation
                ? 'Verifying...'
                : 'Sending code...'
              : confirmation
              ? 'Verify & Sign In'
              : 'Send OTP Code'}
          </span>
        </button>

        <p className="text-center text-xs text-[#4f6359] dark:text-slate-400">
          Prefer Gmail?{' '}
          <button
            type="button"
            onClick={() => {
              setPhoneError(null);
              setConfirmation(null);
              setStep('method');
            }}
            className="font-bold text-[#0a0c0a] dark:text-[#c8ff4d] hover:underline"
          >
            Use Google Sign-In
          </button>
        </p>
      </div>
    </div>
  );

  const isMobileSplash = false;

  return (
    <div
      className={`min-h-dvh relative overflow-x-hidden flex flex-col lg:justify-center lg:bg-[#0a0c0a] ${
        isMobileSplash ? 'bg-[#0a0c0a]' : 'bg-[#eef4f1] dark:bg-[#0a0c0a]'
      } text-[#0a0c0a] dark:text-white`}
    >
      {/* Mounted container for Firebase invisible reCAPTCHA (must NOT use display:none / hidden) */}
      <div id="dorar-recaptcha-container" />

      {/* Previous web intro splash ambient radial glow (Carbon + Aqua + Lime) */}
      <div
        className={`pointer-events-none fixed inset-0 ${
          isMobileSplash ? 'block' : 'hidden lg:block'
        } bg-[radial-gradient(ellipse_75%_60%_at_28%_18%,rgba(45,226,196,0.22),transparent_65%),radial-gradient(ellipse_65%_55%_at_82%_88%,rgba(200,255,77,0.18),transparent_60%)]`}
        aria-hidden="true"
      />
      {/* Mobile login form subtle canvas aura when past intro */}
      {!isMobileSplash && (
        <div
          className="pointer-events-none fixed inset-0 lg:hidden bg-[radial-gradient(ellipse_75%_55%_at_25%_15%,rgba(45,226,196,0.20),transparent_65%),radial-gradient(ellipse_65%_55%_at_85%_85%,rgba(200,255,77,0.18),transparent_60%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_25%_15%,rgba(45,226,196,0.16),transparent_65%),radial-gradient(ellipse_60%_50%_at_85%_85%,rgba(200,255,77,0.10),transparent_60%)]"
          aria-hidden="true"
        />
      )}

      {/* Centered unified layout: desktop shows dark splash canvas on left + clean form card moved right */}
      <div className="relative z-10 w-full flex-1 lg:flex-none lg:max-w-5xl lg:mx-auto lg:grid lg:grid-cols-[1fr_430px] lg:gap-12 xl:gap-16 lg:items-center lg:px-10 lg:py-10">
        {/* DESKTOP LEFT: Clean centered Dorar Dammam emblem showcase (no top logo, no sliding text) */}
        <section className="dark hidden lg:flex flex-col items-center justify-center select-none pr-4 text-white">
          <AnimatedSplashLogo size="desktop" />
        </section>

        {/* RIGHT SIDE (desktop card moved right, preserves user light/dark theme) / FULL MOBILE APP FLOW */}
        <main className="w-full min-h-dvh lg:min-h-[620px] flex flex-col px-6 pt-[calc(max(env(safe-area-inset-top,0px),12px)+6px)] pb-[calc(max(env(safe-area-inset-bottom,0px),12px)+14px)] lg:p-8 lg:rounded-[36px] lg:bg-white/95 lg:dark:bg-[#141a17]/95 lg:backdrop-blur-md lg:border lg:border-[#cfddd6] lg:dark:border-[#26322c] lg:shadow-2xl lg:shadow-black/40">
          {/* Top Bar: Hidden on mobile splash so no Dorar logo or Language switcher appears there */}
          <div
            className={`${
              isMobileSplash ? 'hidden lg:flex' : 'flex'
            } items-center justify-between gap-3 h-11 shrink-0 mb-2 lg:mb-3`}
          >
            {/* Mobile back button (only when inside Phone OTP step) */}
            <div className="lg:hidden flex items-center min-w-0">
              {step === 'phone' ? (
                <button
                  type="button"
                  onClick={() => {
                    setPhoneError(null);
                    if (confirmation) {
                      setConfirmation(null);
                      setOtpCode('');
                    } else {
                      setStep('method');
                    }
                  }}
                  aria-label="Go back"
                  className="w-10 h-10 -ms-2 rounded-full flex items-center justify-center text-[#0a0c0a] dark:text-white hover:bg-[#dfe9e4] dark:hover:bg-[#1c2420] transition-colors"
                >
                  <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                </button>
              ) : (
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#4f6359] dark:text-[#2de2c4]">
                  Member Access
                </span>
              )}
            </div>

            {/* Desktop back button (only when inside Phone OTP step) */}
            <div className="hidden lg:flex items-center min-w-0">
              {step === 'phone' ? (
                <button
                  type="button"
                  onClick={() => {
                    setPhoneError(null);
                    if (confirmation) {
                      setConfirmation(null);
                      setOtpCode('');
                    } else {
                      setStep('method');
                    }
                  }}
                  aria-label="Back to sign-in methods"
                  className="h-9 px-3 -ms-2 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-[#0a0c0a] dark:text-white hover:bg-[#eef4f1] dark:hover:bg-[#1c2420] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                  <span>Back</span>
                </button>
              ) : (
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#4f6359] dark:text-[#2de2c4]">
                  Member Access
                </span>
              )}
            </div>

            <LanguageSwitcher variant="compact" />
          </div>



          {/* MOBILE ONLY: Clean Splash Screen — bare emblem + fixed DORAR DAMMAM + static CTA (no header, no slider) */}
          {step === 'intro' && (
            <div className="dark lg:hidden flex-1 flex flex-col justify-between pt-4 pb-1 select-none text-white relative">
              <div className="flex-1 flex flex-col items-center justify-center text-center">
                <AnimatedSplashLogo size="mobile" />
              </div>

              <div className="space-y-4 pt-5">
                <button
                  type="button"
                  onClick={() => setStep('method')}
                  className={PRIMARY_BTN_CLASS}
                >
                  Get Started
                </button>

                <p className="text-center text-xs text-slate-400">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setStep('method')}
                    className="font-bold text-[#c8ff4d] hover:underline"
                  >
                    Log In
                  </button>
                </p>
              </div>
            </div>
          )}

          {/* DESKTOP ALWAYS shows method card when step === 'intro' or 'method'; MOBILE shows method when step === 'method' */}
          {step === 'intro' && (
            <div className="hidden lg:flex flex-1 flex-col pt-1">{renderMethodContent()}</div>
          )}
          {step === 'method' && (
            <div className="flex-1 flex flex-col pt-2 pb-1 lg:pt-1">{renderMethodContent()}</div>
          )}
          {step === 'phone' && (
            <div className="flex-1 flex flex-col pt-2 pb-1 lg:pt-1">{renderPhoneContent()}</div>
          )}
        </main>
      </div>
    </div>
  );
};

interface AccessPendingScreenProps {
  user: User;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const AccessPendingScreen: React.FC<AccessPendingScreenProps> = ({
  user,
  onRefresh,
  onSignOut,
}) => {
  const { t } = useI18n();
  const [checking, setChecking] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);

  const handleRefresh = async () => {
    setChecking(true);
    setRefreshMsg(null);
    try {
      await onRefresh();
      setRefreshMsg('Still no access found for this account. Confirm your email with Main Admin or tap Switch Account.');
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message.toLowerCase().includes('offline') || message.toLowerCase().includes('unavailable')) {
        setRefreshMsg('Could not reach the server. Check your internet connection and try again.');
      } else {
        setRefreshMsg('Could not check access right now. Check your connection and try again.');
      }
    } finally {
      setChecking(false);
    }
  };

  const identityLabel = user.email || user.phoneNumber || 'Phone account';
  const isPhoneOnly = !user.email && Boolean(user.phoneNumber);

  return (
    <div className="min-h-dvh bg-[#eef4f1] dark:bg-[#0a0c0a] flex flex-col items-center justify-center px-5 pt-[calc(max(env(safe-area-inset-top,0px),12px)+12px)] pb-[calc(max(env(safe-area-inset-bottom,0px),12px)+16px)] relative overflow-x-hidden">
      <div
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(45,226,196,0.20),transparent_65%),radial-gradient(ellipse_55%_45%_at_85%_95%,rgba(200,255,77,0.14),transparent_60%)]"
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white dark:bg-[#141a17] border border-[#cfddd6] dark:border-[#26322c] text-[#0a0c0a] dark:text-white rounded-[32px] p-6 sm:p-8 shadow-xl shadow-[#0a0c0a]/10 dark:shadow-black/50 space-y-5 animate-slide-in-up">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BrandLogo
              variant="mark"
              className="w-10 h-10 shrink-0"
              alt="Dorar Warehouse logo"
            />
            <div className="w-10 h-10 rounded-2xl bg-[#eef4f1] dark:bg-[#1c2420] text-[#0a0c0a] dark:text-[#c8ff4d] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
          </div>
          <LanguageSwitcher variant="compact" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-[#0a0c0a] dark:text-white">
            {t('access_not_granted')}
          </h1>
          <p className="text-xs text-[#4f6359] dark:text-slate-400 break-all">
            {t('signed_in_as')}{' '}
            <strong className="text-[#0a0c0a] dark:text-white font-num">{identityLabel}</strong>
          </p>
          <p className="pt-1 text-sm text-[#4f6359] dark:text-slate-300 leading-relaxed">
            {isPhoneOnly
              ? 'Your phone number is verified, but it is not linked to any staff profile yet. Ask Main Admin to add this phone number to your profile in Staff Access, or sign in with your approved Gmail account.'
              : t('access_pending_desc')}
          </p>
        </div>

        {refreshMsg && (
          <div className="rounded-2xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300 leading-relaxed">
            {refreshMsg}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={checking}
            className={PRIMARY_BTN_CLASS}
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? t('checking') : t('refresh_access')}</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full h-[48px] px-5 rounded-full border border-[#cfddd6] dark:border-[#26322c] bg-[#eef4f1] dark:bg-[#1c2420] hover:bg-[#dfe9e4] dark:hover:bg-[#222c27] text-[#0a0c0a] dark:text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('switch_account')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
