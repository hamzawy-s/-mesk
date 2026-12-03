import React, { useState } from 'react';
import type { ArchVariant } from '../shared/types';

interface MeskArchProps {
  variant?: ArchVariant;
  src?: string | null;
  alt: string;
  aspectRatio?: '3/4' | '4/5' | '1/1' | '16/9';
  objectFit?: 'cover' | 'contain';
  frameColor?: string;
  accentColor?: string;
  showOrnament?: boolean;
  className?: string;
  children?: React.ReactNode;
  badgeText?: string;
  onClick?: () => void;
}

const CLIP_PATHS: Record<ArchVariant, string> = {
  // Moorish horseshoe arch: subtle inward pinch at 38% height curving gracefully overhead
  horseshoe:
    'polygon(6% 100%, 6% 40%, 4% 33%, 6% 24%, 13% 14%, 25% 6%, 40% 2%, 50% 1%, 60% 2%, 75% 6%, 87% 14%, 94% 24%, 96% 33%, 94% 40%, 94% 100%)',
  // Andalusian polylobed arch: sculpted scalloped crown
  lobed:
    'polygon(5% 100%, 5% 42%, 8% 36%, 6% 29%, 13% 23%, 12% 16%, 21% 13%, 24% 6%, 35% 7%, 42% 2%, 50% 4%, 58% 2%, 65% 7%, 76% 6%, 79% 13%, 88% 16%, 87% 23%, 94% 29%, 92% 36%, 95% 42%, 95% 100%)',
  // Pointed ogee arch: symmetrical sweeping S-curve meeting at a refined apex
  ogee:
    'polygon(5% 100%, 5% 42%, 7% 31%, 14% 20%, 27% 11%, 41% 5%, 50% 1%, 59% 5%, 73% 11%, 86% 20%, 93% 31%, 95% 42%, 95% 100%)',
  // Ornamental niche: architectural crown above rectangular framing
  niche:
    'polygon(4% 100%, 4% 22%, 12% 15%, 24% 9%, 38% 5%, 50% 2%, 62% 5%, 76% 9%, 88% 15%, 96% 22%, 96% 100%)',
};

function ArchFrameSvg({
  variant,
  frameColor,
  accentColor,
  showOrnament,
}: {
  variant: ArchVariant;
  frameColor: string;
  accentColor: string;
  showOrnament: boolean;
}) {
  return (
    <svg
      viewBox="0 0 300 400"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full z-20"
    >
      {/* Outer Sandstone Architectural Border */}
      {variant === 'horseshoe' && (
        <>
          <path
            d="M 18 398 L 18 160 C 12 115, 28 58, 72 28 C 108 4, 192 4, 228 28 C 272 58, 288 115, 282 160 L 282 398 Z"
            fill="none"
            stroke={frameColor}
            strokeWidth="4"
          />
          <path
            d="M 24 394 L 24 162 C 19 120, 34 66, 76 36 C 110 12, 190 12, 224 36 C 266 66, 281 120, 276 162 L 276 394"
            fill="none"
            stroke={accentColor}
            strokeWidth="1.2"
            strokeOpacity="0.85"
          />
          {showOrnament && (
            <g fill="none" stroke="#581526" strokeWidth="1.1" strokeOpacity="0.55">
              <circle cx="30" cy="28" r="7" />
              <circle cx="270" cy="28" r="7" />
              <path d="M 142 10 L 150 2 L 158 10 L 150 18 Z" fill="#581526" fillOpacity="0.18" />
            </g>
          )}
        </>
      )}

      {variant === 'lobed' && (
        <>
          <path
            d="M 15 398 L 15 168 Q 22 146 18 124 Q 36 106 34 84 Q 58 70 62 48 Q 92 42 104 22 Q 128 28 150 12 Q 172 28 196 22 Q 208 42 238 48 Q 242 70 266 84 Q 264 106 282 124 Q 278 146 285 168 L 285 398 Z"
            fill="none"
            stroke={frameColor}
            strokeWidth="3.5"
          />
          <path
            d="M 21 394 L 21 170 Q 28 149 24 127 Q 42 110 40 88 Q 62 75 66 54 Q 95 48 107 29 Q 129 34 150 19 Q 171 34 193 29 Q 205 48 234 54 Q 238 75 260 88 Q 258 110 276 127 Q 272 149 279 170 L 279 394"
            fill="none"
            stroke="#234A78"
            strokeWidth="1.3"
            strokeOpacity="0.65"
          />
          {showOrnament && (
            <g stroke="#397F83" strokeWidth="1" fill="none" strokeOpacity="0.55">
              <path d="M 22 22 L 34 22 L 28 32 Z" />
              <path d="M 278 22 L 266 22 L 272 32 Z" />
              <circle cx="150" cy="8" r="3" fill="#234A78" fillOpacity="0.35" />
            </g>
          )}
        </>
      )}

      {variant === 'ogee' && (
        <>
          <path
            d="M 15 398 L 15 168 C 15 110, 56 64, 108 36 C 128 24, 142 14, 150 5 C 158 14, 172 24, 192 36 C 244 64, 285 110, 285 168 L 285 398 Z"
            fill="none"
            stroke={frameColor}
            strokeWidth="3.5"
          />
          <path
            d="M 21 394 L 21 170 C 21 116, 60 72, 110 44 C 130 32, 143 22, 150 13 C 157 22, 170 32, 190 44 C 240 72, 279 116, 279 170 L 279 394"
            fill="none"
            stroke={accentColor}
            strokeWidth="1.1"
            strokeOpacity="0.9"
          />
          {showOrnament && (
            <g fill="none" stroke={accentColor} strokeWidth="1" strokeOpacity="0.7">
              <path d="M 150 1 L 154 6 L 150 11 L 146 6 Z" fill={accentColor} fillOpacity="0.35" />
            </g>
          )}
        </>
      )}

      {variant === 'niche' && (
        <>
          <path
            d="M 12 398 L 12 88 C 36 56, 86 24, 150 10 C 214 24, 264 56, 288 88 L 288 398 Z"
            fill="none"
            stroke={frameColor}
            strokeWidth="4"
          />
          <rect
            x="18"
            y="88"
            width="264"
            height="304"
            fill="none"
            stroke={accentColor}
            strokeWidth="1"
            strokeOpacity="0.65"
          />
          {showOrnament && (
            <g stroke="#234A78" strokeWidth="1" fill="none" strokeOpacity="0.5">
              <path d="M 12 200 H 22 M 278 200 H 288" />
              <path d="M 12 290 H 22 M 278 290 H 288" />
              <path d="M 142 18 L 150 10 L 158 18 L 150 26 Z" fill="#234A78" fillOpacity="0.2" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}

export const MeskArch: React.FC<MeskArchProps> = ({
  variant = 'horseshoe',
  src,
  alt,
  aspectRatio = '3/4',
  objectFit = 'cover',
  frameColor = '#D9AD7C',
  accentColor = '#B68B56',
  showOrnament = true,
  className = '',
  children,
  badgeText,
  onClick,
}) => {
  const [imgError, setImgError] = useState(false);

  const aspectClass =
    aspectRatio === '16/9'
      ? 'aspect-video'
      : aspectRatio === '1/1'
        ? 'aspect-square'
        : aspectRatio === '4/5'
          ? 'aspect-[4/5]'
          : 'aspect-[3/4]';

  return (
    <div
      onClick={onClick}
      className={`group relative overflow-hidden bg-[#FFF9F1] ${aspectClass} ${className}`}
      style={{
        boxShadow: 'inset 0 8px 22px rgba(62, 16, 32, 0.08)',
      }}
    >
      {/* Subtle Sandstone Spandrel Backdrop outside the arch */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 20%, rgba(217,173,124,0.16), rgba(246,235,221,0.55) 65%)',
        }}
      />

      {/* Clipped Independent Product / Category Media */}
      <div
        className="relative z-10 h-full w-full overflow-hidden transition-transform duration-300 ease-out"
        style={{ clipPath: CLIP_PATHS[variant] }}
      >
        {src && !imgError ? (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={`h-full w-full transition-transform duration-500 ease-out group-hover:scale-105 ${
              objectFit === 'contain' ? 'object-contain p-4 bg-[#FFF9F1]' : 'object-cover'
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#F6EBDD] to-[#E9C9BD]/40 p-6 text-center">
            <svg viewBox="0 0 48 48" className="mb-3 h-10 w-10 text-[#581526]/45" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path d="M24 4 L29 15 L40 15 L31 22 L35 34 L24 27 L13 34 L17 22 L8 15 L19 15 Z" />
            </svg>
            <span className="font-display text-sm font-medium text-[#581526]/80">{alt}</span>
          </div>
        )}

        {/* Inner Architectural Shadow */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: 'inset 0 10px 24px rgba(42, 13, 22, 0.14)',
          }}
        />
        {children}
      </div>

      {/* SVG Architectural Frame & Ornament Layer */}
      <ArchFrameSvg
        variant={variant}
        frameColor={frameColor}
        accentColor={accentColor}
        showOrnament={showOrnament}
      />

      {/* Optional Minimal Corner Tag (Text-based, never pill-spammed) */}
      {badgeText && (
        <span className="pointer-events-none absolute bottom-3 right-4 z-30 bg-[#FFF9F1]/95 px-2.5 py-0.5 text-[11px] font-medium text-[#581526] border border-[#D9AD7C]/50 shadow-xs">
          {badgeText}
        </span>
      )}
    </div>
  );
};
