import React, { useId } from 'react';

interface SplitLogoSplashProps {
  /** 'cinematic' plays the once-on-load DORAR | DAMMAM -> icon morph; 'emblem' shows the calm assembled icon */
  mode?: 'cinematic' | 'emblem';
  /** Responsive sizing preset */
  size?: 'loading' | 'mobile' | 'desktop';
}

/**
 * Brand emblem splash centerpiece.
 * - mode="cinematic": Non-interactive first-load sequence where ALL-CAPS "DORAR" (left, white)
 *   and "DAMMAM" (right, lime→aqua) fade in optically matched to the icon scale, converge smoothly
 *   into a glowing center seam, and lock together as the unified Dorar monogram.
 * - mode="emblem": Calm living assembled monogram with frosted orb, breathing glow, and ripple rings.
 */
export const SplitLogoSplash: React.FC<SplitLogoSplashProps> = ({
  mode = 'emblem',
  size = 'mobile',
}) => {
  const uid = useId().replace(/:/g, '');
  const limeId = `dorar-split-lime-${uid}`;

  if (mode === 'emblem') {
    const outerSize = size === 'desktop' ? 'w-60 h-60' : 'w-52 h-52';
    const glowSize = size === 'desktop' ? 'w-44 h-44' : 'w-36 h-36';
    const ringCircle = size === 'desktop' ? 'w-40 h-40' : 'w-36 h-36';
    const markSize = size === 'desktop' ? 'w-24 h-24' : 'w-20 h-20';

    return (
      <div
        dir="ltr"
        className="relative flex flex-col items-center justify-center shrink-0 select-none"
      >
        <div
          className={`relative flex items-center justify-center shrink-0 ${outerSize} animate-splash-pop`}
        >
          <span
            aria-hidden="true"
            className={`absolute ${glowSize} rounded-full bg-gradient-to-br from-[#2de2c4]/30 to-[#c8ff4d]/30 blur-2xl animate-splash-glow`}
          />
          <span
            aria-hidden="true"
            className="absolute inset-2 rounded-full border border-[#2de2c4]/45 animate-splash-ring"
          />
          <span
            aria-hidden="true"
            className="absolute inset-2 rounded-full border border-[#c8ff4d]/45 animate-splash-ring-delay-1"
          />
          <span
            aria-hidden="true"
            className="absolute inset-2 rounded-full border border-[#2de2c4]/30 animate-splash-ring-delay-2"
          />
          <div
            className={`relative ${ringCircle} flex items-center justify-center animate-splash-float`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 512 512"
              fill="none"
              role="img"
              aria-label="Dorar Dammam logo"
              className={markSize}
            >
              <defs>
                <linearGradient
                  id={limeId}
                  x1="274"
                  y1="17"
                  x2="340"
                  y2="450"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#C8FF4D" />
                  <stop offset="100%" stopColor="#2DE2C4" />
                </linearGradient>
              </defs>
              <g transform="translate(256 254) scale(0.94) translate(-254 -258)">
                <path
                  fill="#EEF4F1"
                  d="M 232 17 A 242 217 0 0 0 160 439 C 141 453 132 475 132 505 L 188 505 C 226 493 244 468 244 434 L 244 415 A 205 180 0 0 1 232 54 Z"
                />
                <path
                  fill="#EEF4F1"
                  d="M 195 72 A 191 167 0 0 1 232 65 L 232 396 A 191 167 0 0 1 195 389 Z"
                />
                <path
                  fill={`url(#${limeId})`}
                  d="M 274 17 A 242 217 0 0 1 296 450 L 296 413 A 205 180 0 0 0 274 54 Z"
                />
                <path
                  fill={`url(#${limeId})`}
                  d="M 274 65 A 191 167 0 0 1 311 72 L 311 389 A 191 167 0 0 1 274 396 Z"
                />
              </g>
            </svg>
          </div>
        </div>

        <div className="mt-1 flex flex-col items-center gap-2 text-center">
          <div
            className={`${
              size === 'desktop'
                ? 'text-[28px] xl:text-[31px]'
                : 'text-[22px] sm:text-[24px]'
            } font-extrabold uppercase tracking-[0.14em] leading-none text-[#eef4f1]`}
          >
            DORAR <span className="text-[#c8ff4d]">DAMMAM</span>
          </div>
          <div className="text-[12px] sm:text-[13.5px] font-medium tracking-[0.04em] text-slate-300">
            Leading Egg Supplier in Dammam
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="ltr"
      className="relative flex flex-col items-center justify-center shrink-0 select-none w-full max-w-[680px]"
    >
      {/* Center Stage — font-size and emblem scale are optically synchronized */}
      <div className="relative flex items-center justify-center w-64 h-64 sm:w-72 sm:h-72">
        {/* Ambient breathing glow */}
        <span
          aria-hidden="true"
          className="absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full bg-gradient-to-br from-[#2de2c4]/28 to-[#c8ff4d]/28 blur-3xl animate-splash-glow"
        />

        {/* Post-lock soft concentric ripples */}
        <span
          aria-hidden="true"
          className="absolute inset-3 sm:inset-2 rounded-full border border-[#2de2c4]/40 animate-split-ring-delay-0"
        />
        <span
          aria-hidden="true"
          className="absolute inset-3 sm:inset-2 rounded-full border border-[#c8ff4d]/40 animate-split-ring-delay-1"
        />
        <span
          aria-hidden="true"
          className="absolute inset-3 sm:inset-2 rounded-full border border-[#2de2c4]/28 animate-split-ring-delay-2"
        />

        {/* Crisp shockwave halo right when halves lock */}
        <span
          aria-hidden="true"
          className="absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full border-[1.5px] border-[#c8ff4d]/75 animate-split-lock-flash pointer-events-none"
        />

        {/* Split ALL-CAPS Wordmark Stage — balanced & synced to icon visual weight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-[min(92vw,620px)] grid grid-cols-[1fr_auto_1fr] items-center"
        >
          <div className="flex justify-end pr-3.5 sm:pr-5">
            <span
              className="uppercase font-extrabold leading-none text-[#eef4f1] whitespace-nowrap drop-shadow-[0_0_24px_rgba(238,244,241,0.32)] animate-split-text-left"
              style={{
                fontSize: 'clamp(1.42rem, 5.4vw, 2.55rem)',
                letterSpacing: '0.2em',
              }}
            >
              DORAR
            </span>
          </div>

          <span
            className="w-[2px] rounded-full bg-gradient-to-b from-[#2de2c4] via-[#c8ff4d] to-[#2de2c4] shadow-[0_0_18px_rgba(200,255,77,0.75)] animate-split-seam"
            style={{ height: 'clamp(1.9rem, 6.2vw, 3.1rem)' }}
          />

          <div className="flex justify-start pl-3.5 sm:pl-5">
            <span
              className="uppercase font-extrabold leading-none whitespace-nowrap bg-gradient-to-r from-[#c8ff4d] via-[#7ef597] to-[#2de2c4] bg-clip-text text-transparent drop-shadow-[0_0_24px_rgba(45,226,196,0.32)] animate-split-text-right"
              style={{
                fontSize: 'clamp(1.42rem, 5.4vw, 2.55rem)',
                letterSpacing: '0.2em',
              }}
            >
              DAMMAM
            </span>
          </div>
        </div>

        {/* Split Vector Monogram synced to wordmark height (bare transparent emblem) */}
        <div className="relative w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center animate-splash-float">

          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 512 512"
            fill="none"
            role="img"
            aria-label="Dorar Dammam icon"
            className="relative z-10 w-[84px] h-[84px] sm:w-[104px] sm:h-[104px] overflow-visible"
          >
            <defs>
              <linearGradient
                id={limeId}
                x1="274"
                y1="17"
                x2="340"
                y2="450"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#C8FF4D" />
                <stop offset="100%" stopColor="#2DE2C4" />
              </linearGradient>
            </defs>

            <g transform="translate(256 254) scale(0.94) translate(-254 -258)">
              {/* Left Half — morphs in from DORAR */}
              <g className="animate-split-half-left">
                <path
                  fill="#EEF4F1"
                  d="M 232 17 A 242 217 0 0 0 160 439 C 141 453 132 475 132 505 L 188 505 C 226 493 244 468 244 434 L 244 415 A 205 180 0 0 1 232 54 Z"
                />
                <path
                  fill="#EEF4F1"
                  d="M 195 72 A 191 167 0 0 1 232 65 L 232 396 A 191 167 0 0 1 195 389 Z"
                />
              </g>

              {/* Right Half — morphs in from DAMMAM */}
              <g className="animate-split-half-right">
                <path
                  fill={`url(#${limeId})`}
                  d="M 274 17 A 242 217 0 0 1 296 450 L 296 413 A 205 180 0 0 0 274 54 Z"
                />
                <path
                  fill={`url(#${limeId})`}
                  d="M 274 65 A 191 167 0 0 1 311 72 L 311 389 A 191 167 0 0 1 274 396 Z"
                />
              </g>
            </g>
          </svg>
        </div>
      </div>

      {/* Synced brand subtitle that emerges gently once the emblem locks together */}
      <div className="mt-1 flex flex-col items-center gap-2 text-center animate-split-caption">
        <div className="text-[22px] sm:text-[28px] font-extrabold uppercase tracking-[0.14em] leading-none text-[#eef4f1]">
          DORAR <span className="text-[#c8ff4d]">DAMMAM</span>
        </div>
        <div className="text-[12px] sm:text-[13.5px] font-medium tracking-[0.04em] text-slate-300">
          Leading Egg Supplier in Dammam
        </div>
      </div>
    </div>
  );
};
