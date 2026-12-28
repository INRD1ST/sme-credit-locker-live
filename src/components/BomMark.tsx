import { useId } from 'react';
import { cn } from './ui';

/**
 * BOM Protocol × SME Credit Locker cryptographic shield emblem.
 * Sharp Web3 frame, multi-faceted #00FF9D / #00F0FF shield, node constellation,
 * BOM crosshair axes and an angular B/M monogram.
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
  const frameId = `bom-frame-${uid}`;
  const shieldId = `bom-shield-${uid}`;
  const facetAId = `bom-fa-${uid}`;
  const facetBId = `bom-fb-${uid}`;
  const haloId = `bom-halo-${uid}`;
  const glowId = `bom-glow-${uid}`;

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
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#060913" />
          <stop offset="55%" stopColor="#0B1220" />
          <stop offset="100%" stopColor="#111030" />
        </linearGradient>
        <linearGradient id={frameId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#00FF9D" />
          <stop offset="48%" stopColor="#00F0FF" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id={shieldId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#00FF9D" />
          <stop offset="52%" stopColor="#00F0FF" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id={facetAId} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#00FF9D" stopOpacity="0.36" />
          <stop offset="100%" stopColor="#00F0FF" stopOpacity="0.05" />
        </linearGradient>
        <linearGradient id={facetBId} x1="1" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#4338CA" stopOpacity="0.12" />
        </linearGradient>
        <radialGradient id={haloId} cx="50%" cy="48%" r="50%">
          <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#00F0FF" stopOpacity="0" />
        </radialGradient>
        <filter id={glowId} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="0.85" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Sharp outer crypto frame */}
      <rect
        x="1.25"
        y="1.25"
        width="61.5"
        height="61.5"
        fill={`url(#${bgId})`}
        stroke={`url(#${frameId})`}
        strokeWidth="1.5"
      />

      {/* Holographic micro grid */}
      <g stroke="#00F0FF" strokeOpacity="0.11" strokeWidth="0.45" aria-hidden="true">
        <path d="M1.5 16H62.5M1.5 24H62.5M1.5 40H62.5M1.5 48H62.5M16 1.5V62.5M24 1.5V62.5M40 1.5V62.5M48 1.5V62.5" />
      </g>

      {/* Neon corner brackets + registration squares */}
      <g fill="none" strokeWidth="2" strokeLinecap="square">
        <path d="M1.75 8.5V1.75H8.5" stroke="#00FF9D" />
        <path d="M55.5 62.25H62.25V55.5" stroke="#00F0FF" />
      </g>
      <rect x="1.85" y="1.85" width="1.7" height="1.7" fill="#00FF9D" />
      <rect x="60.45" y="60.45" width="1.7" height="1.7" fill="#00F0FF" />

      {/* BOM crosshair axes */}
      <g stroke={`url(#${frameId})`} strokeWidth="1.35" strokeLinecap="square" strokeOpacity="0.88">
        <path d="M32 3.4V7.4M32 55.6V60.6M3.4 32H8M56 32H60.6" />
      </g>
      <circle cx="32" cy="3.1" r="0.75" fill="#00F0FF" />
      <circle cx="32" cy="60.9" r="0.75" fill="#00FF9D" />
      <circle cx="3.1" cy="32" r="0.75" fill="#00FF9D" />
      <circle cx="60.9" cy="32" r="0.75" fill="#00F0FF" />

      {/* Ambient halo */}
      <circle cx="32" cy="32" r="21" fill={`url(#${haloId})`} />

      {/* Cryptographic shield shell */}
      <path
        d="M32 8.2 L53 15 V30.4 C53 41.6 44.6 49.7 32 54.8 C19.4 49.7 11 41.6 11 30.4 V15 Z"
        fill="#071019"
        stroke={`url(#${shieldId})`}
        strokeWidth="1.7"
        strokeLinejoin="miter"
      />

      {/* Neon facet planes */}
      <path
        d="M32 11.2 L50 16.8 V30.2 C50 39.9 43 47.1 32 51.6 Z"
        fill={`url(#${facetBId})`}
        stroke="#00F0FF"
        strokeOpacity="0.45"
        strokeWidth="0.65"
      />
      <path
        d="M32 11.2 L14 16.8 V30.2 C14 39.9 21 47.1 32 51.6 Z"
        fill={`url(#${facetAId})`}
        stroke="#00FF9D"
        strokeOpacity="0.5"
        strokeWidth="0.65"
      />
      <path
        d="M32 11.2V51.6M14 16.8L32 24.5L50 16.8M14 30.2H50M21.5 44.4L32 38.5L42.5 44.4"
        fill="none"
        stroke="#00F0FF"
        strokeOpacity="0.34"
        strokeWidth="0.6"
      />
      <path d="M32 8.2V11.2M11 30.4H14M53 30.4H50" stroke="#00FF9D" strokeOpacity="0.55" strokeWidth="0.6" />

      {/* Internal B/M facet monogram */}
      <g filter={`url(#${glowId})`}>
        {/* Chevron M */}
        <path
          d="M22.5 28.4 L32 21.4 L41.5 28.4"
          fill="none"
          stroke="#E6FFFA"
          strokeWidth="2.1"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path
          d="M26.5 28.4 L32 24.4 L37.5 28.4"
          fill="none"
          stroke="#00F0FF"
          strokeWidth="1.15"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        {/* Angular B stem + dual lobes */}
        <path d="M25 30.8V43.2" stroke="#00FF9D" strokeWidth="2.2" strokeLinecap="square" />
        <path
          d="M25 31.2 H34.2 L38 34.4 L34.2 37.6 H25 Z"
          fill="#00FF9D"
          fillOpacity="0.16"
          stroke="#00FF9D"
          strokeWidth="1.45"
          strokeLinejoin="miter"
        />
        <path
          d="M25 37.6 H35.6 L40 40.5 L35.6 43.2 H25 Z"
          fill="#00F0FF"
          fillOpacity="0.14"
          stroke="#00F0FF"
          strokeWidth="1.45"
          strokeLinejoin="miter"
        />
        <path d="M28 33.2 H33.2 L34.8 34.4 L33.2 35.6 H28 Z" fill="#071019" />
        <path d="M28 39.2 H34.2 L35.8 40.5 L34.2 41.6 H28 Z" fill="#071019" />
      </g>

      {/* Node constellation */}
      <g stroke="#060913" strokeWidth="0.55">
        <circle cx="32" cy="8.2" r="1.25" fill="#00FF9D" />
        <circle cx="53" cy="15" r="1.2" fill="#00F0FF" />
        <circle cx="11" cy="15" r="1.2" fill="#00FF9D" />
        <circle cx="11" cy="30.4" r="1.15" fill="#00F0FF" />
        <circle cx="53" cy="30.4" r="1.15" fill="#00FF9D" />
        <circle cx="32" cy="54.8" r="1.25" fill="#00F0FF" />
      </g>
      <circle cx="22.5" cy="28.4" r="0.95" fill="#00F0FF" />
      <circle cx="41.5" cy="28.4" r="0.95" fill="#00FF9D" />

      {/* Circuit traces */}
      <g fill="none" strokeWidth="0.7" strokeLinecap="square" strokeOpacity="0.65">
        <path d="M53 36 H57.6 V39.2" stroke="#00F0FF" />
        <path d="M11 36 H6.4 V39.2" stroke="#00FF9D" />
      </g>
      <circle cx="57.6" cy="39.6" r="0.85" fill="#00F0FF" />
      <circle cx="6.4" cy="39.6" r="0.85" fill="#00FF9D" />
    </svg>
  );
}
