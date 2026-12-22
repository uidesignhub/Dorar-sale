import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { BrandLogo } from './BrandLogo';
import {
  CheckCircle2,
  ExternalLink,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Store,
  Warehouse,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { LanguageSwitcher, useI18n } from '../lib/i18n';

interface SignInScreenProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  errorMsg: string | null;
}

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
    <path
      fill="#0A0C0A"
      d="M21.805 10.023H12.2v3.955h5.52c-.238 1.273-.96 2.352-2.047 3.074v2.55h3.309c1.936-1.783 3.054-4.41 3.054-7.535 0-.68-.061-1.334-.231-2.044z"
    />
    <path
      fill="#0A0C0A"
      d="M12.2 22c2.77 0 5.095-.918 6.793-2.487l-3.309-2.55c-.918.615-2.092.98-3.484.98-2.679 0-4.948-1.808-5.759-4.238H3.02v2.633C4.71 19.696 8.18 22 12.2 22z"
      opacity="0.82"
    />
    <path
      fill="#0A0C0A"
      d="M6.441 13.705A6.017 6.017 0 0 1 6.13 12c0-.59.104-1.163.311-1.705V7.662H3.02A9.996 9.996 0 0 0 2.2 12c0 1.613.386 3.14 1.07 4.49l3.171-2.785z"
      opacity="0.9"
    />
    <path
      fill="#0A0C0A"
      d="M12.2 6.057c1.506 0 2.858.518 3.923 1.534l2.942-2.942C17.29 2.988 14.965 2 12.2 2 8.18 2 4.71 4.304 3.02 7.662l3.421 2.633C7.252 7.865 9.521 6.057 12.2 6.057z"
    />
  </svg>
);

export const SignInScreen: React.FC<SignInScreenProps> = ({
  onSignIn,
  signingIn,
  errorMsg,
}) => {
  const { t } = useI18n();
  const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
  const currentUrl = typeof window !== 'undefined' ? window.location.href : '#';

  return (
    <div className="min-h-screen bg-[#0a0c0a] text-white relative overflow-hidden flex flex-col">
      {/* Ambient Aqua Glow + Acid Lime aura over Carbon canvas */}
      <div
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(45,226,196,0.20),rgba(28,36,32,0.34)_38%,transparent_72%),radial-gradient(ellipse_at_80%_65%,rgba(200,255,77,0.10),transparent_55%)]"
        aria-hidden="true"
      />

      <div className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 lg:px-12 py-8 sm:py-12 flex flex-col lg:grid lg:grid-cols-12 lg:items-center gap-10 lg:gap-12">
        {/* Left Editorial Column */}
        <div className="lg:col-span-6 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandLogo
                variant="badge"
                className="w-10 h-10 shrink-0 shadow-md"
                alt="Dorar Warehouse logo"
              />
              <span className="text-lg font-bold tracking-tight text-white">Dorar</span>
            </div>
            <div className="lg:hidden">
              <LanguageSwitcher variant="compact" />
            </div>
          </div>

          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c8ff4d]">
              {t('field_app_subtitle')}
            </p>
            <h1
              className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-[-0.03em] leading-[1.06] text-white"
              style={{ textWrap: 'balance' }}
            >
              {t('login_hero_title')}
            </h1>
            <p className="text-sm sm:text-base text-slate-300/90 leading-relaxed max-w-md">
              {t('login_hero_desc')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-slate-300">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#c8ff4d] shrink-0" />
              {t('role_scoped_access')}
            </span>
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#c8ff4d] shrink-0" />
              {t('works_offline')}
            </span>
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#c8ff4d] shrink-0" />
              {t('live_ledgers_5')}
            </span>
          </div>
        </div>

        {/* Right Crisp Sign-In Card */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto lg:ms-auto lg:me-0">
          <div className="bg-white text-[#141A17] rounded-[28px] p-6 sm:p-8 shadow-2xl shadow-black/40 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-500">{t('dorar_wh_shop')}</p>
                <h2 className="text-2xl font-bold tracking-tight text-[#141A17]">
                  {t('sign_in_workspace')}
                </h2>
              </div>
              <div className="hidden lg:block shrink-0">
                <LanguageSwitcher variant="compact" />
              </div>
            </div>

            {/* Role cards inside dark obsidian panel */}
            <div className="bg-[#141A17] text-white rounded-2xl p-4 space-y-3">
              <div className="text-xs font-medium text-[#c8ff4d]">
                {t('choose_google_account')}
              </div>
              <div className="grid grid-cols-3 gap-2 pt-0.5">
                <div className="rounded-xl bg-[#222c27] p-2.5 space-y-1">
                  <ShieldCheck className="w-4 h-4 text-[#c8ff4d]" />
                  <div className="text-[11px] font-semibold leading-tight">{t('admin_short')}</div>
                  <div className="text-[10px] text-slate-400 leading-tight">{t('full_access')}</div>
                </div>
                <div className="rounded-xl bg-[#222c27] p-2.5 space-y-1">
                  <Store className="w-4 h-4 text-[#c8ff4d]" />
                  <div className="text-[11px] font-semibold leading-tight">{t('shop')}</div>
                  <div className="text-[10px] text-slate-400 leading-tight">{t('shop_tab')}</div>
                </div>
                <div className="rounded-xl bg-[#222c27] p-2.5 space-y-1">
                  <Warehouse className="w-4 h-4 text-[#c8ff4d]" />
                  <div className="text-[11px] font-semibold leading-tight">{t('wh')}</div>
                  <div className="text-[10px] text-slate-400 leading-tight">{t('wh_tab')}</div>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#c8ff4d] hover:bg-[#b6f035] active:scale-[0.99] disabled:opacity-60 text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-3 transition-all"
              >
                {signingIn ? (
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <GoogleMark />
                )}
                <span>{signingIn ? t('signing_in') : t('continue_google')}</span>
              </button>

              {isEmbedded && (
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#141A17] hover:bg-[#26332d] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>{t('open_new_tab_signin')}</span>
                </a>
              )}
            </div>

            <div className="pt-2 border-t border-[#e2ece7]">
              <PWAInstallButton variant="card" />
            </div>
          </div>
        </div>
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

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0c0a] flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(45,226,196,0.18),rgba(28,36,32,0.25)_42%,transparent_70%)]"
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-sm bg-white text-[#141A17] rounded-[28px] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo
              variant="badge"
              className="w-11 h-11 shrink-0"
              alt="Dorar Warehouse logo"
            />
            <div className="w-11 h-11 rounded-2xl bg-[#141A17] text-[#c8ff4d] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
          </div>
          <LanguageSwitcher variant="compact" />
        </div>

        <div>
          <h1 className="text-xl font-bold text-[#141A17]">{t('access_not_granted')}</h1>
          <p className="mt-1 text-xs text-slate-500 break-all">
            {t('signed_in_as')} <strong className="text-slate-800">{user.email}</strong>
          </p>
          <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
            {t('access_pending_desc')}
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={checking}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#c8ff4d] hover:bg-[#b6f035] text-[#0a0c0a] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? t('checking') : t('refresh_access')}</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#141A17] hover:bg-[#26332d] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('switch_account')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
