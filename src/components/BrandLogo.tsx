import React, { useId } from 'react';

interface BrandLogoProps {
  /** 'badge' = rounded Carbon & Moss Shade icon tile with Aqua Glow; 'mark' = bare transparent monogram */
  variant?: 'badge' | 'mark';
  className?: string;
  alt?: string;
}

/**
 * Vector monogram styled in the Carbon (#0A0C0A), Moss Shade (#1C2420),
 * Acid Lime (#C8FF4D), and Aqua Glow (#2DE2C4) palette.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'badge',
  className = 'w-10 h-10',
  alt = 'Dorar logo',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `dorar-bg-${uid}`;
  const glowId = `dorar-glow-${uid}`;
  const limeId = `dorar-lime-${uid}`;

  if (variant === 'mark') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 512 512"
        fill="none"
        role="img"
        aria-label={alt}
        className={className}
      >
        <defs>
          <linearGradient id={limeId} x1="274" y1="17" x2="340" y2="450" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C8FF4D" />
            <stop offset="100%" stopColor="#2DE2C4" />
          </linearGradient>
        </defs>
        <g transform="translate(256 254) scale(0.94) translate(-254 -258)">
          <path
            className="fill-[#1C2420] dark:fill-[#EEF4F1]"
            d="M 232 17 A 242 217 0 0 0 160 439 C 141 453 132 475 132 505 L 188 505 C 226 493 244 468 244 434 L 244 415 A 205 180 0 0 1 232 54 Z"
          />
          <path
            className="fill-[#1C2420] dark:fill-[#EEF4F1]"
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
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      fill="none"
      role="img"
      aria-label={alt}
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1C2420" />
          <stop offset="52%" stopColor="#101A15" />
          <stop offset="100%" stopColor="#0A0C0A" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="28%" r="65%">
          <stop offset="0%" stopColor="#2DE2C4" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#0A0C0A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={limeId} x1="278" y1="16" x2="496" y2="452" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C8FF4D" />
          <stop offset="100%" stopColor="#2DE2C4" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="512" height="512" rx="112" fill={`url(#${bgId})`} />
      <rect x="0" y="0" width="512" height="512" rx="112" fill={`url(#${glowId})`} />
      <rect
        x="10"
        y="10"
        width="492"
        height="492"
        rx="102"
        stroke="#2DE2C4"
        strokeOpacity="0.24"
        strokeWidth="6"
      />

      <g transform="translate(256 252) scale(0.72) translate(-254 -258)">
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
  );
};
