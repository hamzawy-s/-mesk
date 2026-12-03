import React from 'react';
import { MeskCrystalGlassLine } from './MeskCrystalGlassLine';

export const IznikDivider: React.FC<{ className?: string; tone?: 'blue' | 'gold' | 'burgundy' }> = ({
  className = '',
}) => (
  <div className={`py-2.5 ${className}`} aria-hidden="true">
    <MeskCrystalGlassLine compact />
  </div>
);

export const IznikCornerMosaic: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 120 120"
    fill="none"
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
  >
    <path
      d="M0 0 H120 M0 0 V120"
      stroke="#D9AD7C"
      strokeWidth="1"
      strokeOpacity="0.45"
    />
    <path
      d="M14 14 L34 14 L24 24 L14 34 Z"
      stroke="#234A78"
      strokeWidth="1.2"
      strokeOpacity="0.35"
      fill="#397F83"
      fillOpacity="0.08"
    />
    <circle cx="48" cy="18" r="3" stroke="#234A78" strokeOpacity="0.3" strokeWidth="1" />
    <circle cx="18" cy="48" r="3" stroke="#234A78" strokeOpacity="0.3" strokeWidth="1" />
  </svg>
);
