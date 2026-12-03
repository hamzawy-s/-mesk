import React from 'react';

export interface MeskCrystalGlassLineProps {
  className?: string;
  compact?: boolean;
}

/**
 * MESK CRYSTAL GLASS LINE
 * Ultra-thin translucent icy-blue crystal-glass filament divider with soft specular highlight.
 */
export const MeskCrystalGlassLine: React.FC<MeskCrystalGlassLineProps> = ({
  className = '',
  compact = false,
}) => (
  <span
    aria-hidden="true"
    data-mesk-divider="crystal-glass-line"
    className={`mesk-crystal-glass-line ${compact ? 'max-w-[260px] mx-auto' : ''} ${className}`}
  />
);
