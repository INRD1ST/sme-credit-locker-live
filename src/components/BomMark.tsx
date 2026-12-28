import { useId } from 'react';
import { cn } from './ui';

/**
 * Geometric BOM Protocol × SME Credit Locker institutional emblem.
 * Unites the BOM crosshair axis motif with a sovereign credit vault shield.
 */
export function BomMark({
  className,
  size = 40,
}: {
  className?: string;
  size?: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const bgId = `bom-bg-${uid}`;
  const strokeId = `bom-stroke-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label="SME Credit Locker by BOM Protocol"
      className={cn('shrink-0', className)}
    >
      <defs>
        <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#090D18" />
          <stop offset="55%" stopColor="#12172B" />
          <stop offset="100%" stopColor="#1E143B" />
        </linearGradient>
        <linearGradient id={strokeId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="52%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>

      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill={`url(#${bgId})`}
        stroke="rgba(167,139,250,0.34)"
        strokeWidth="1.5"
      />

      {/* Subtle BOM crosshair axes */}
      <line x1="32" y1="7" x2="32" y2="14.5" stroke="#A78BFA" strokeOpacity="0.72" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="32" y1="49.5" x2="32" y2="57" stroke="#A78BFA" strokeOpacity="0.45" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="7" y1="32" x2="14" y2="32" stroke="#34D399" strokeOpacity="0.6" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="50" y1="32" x2="57" y2="32" stroke="#34D399" strokeOpacity="0.6" strokeWidth="1.7" strokeLinecap="round" />

      {/* Sovereign vault shield */}
      <path
        d="M32 14 L47 19.5 V31.5 C47 41.2 40.6 48.2 32 51.5 C23.4 48.2 17 41.2 17 31.5 V19.5 Z"
        fill="rgba(11, 15, 25, 0.78)"
        stroke={`url(#${strokeId})`}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />

      {/* Verification checkmark */}
      <path
        d="M25.5 32.5 L30.2 37.2 L39.2 26.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
