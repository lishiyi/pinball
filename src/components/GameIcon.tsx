import type { ReactNode } from 'react';
import { CAMP_AND_COMBAT_ICONS } from './icons/campAndCombatIcons';
import { UI_AND_SYSTEM_ICONS } from './icons/uiAndSystemIcons';
import { WORLD_AND_ELEMENT_ICONS } from './icons/worldAndElementIcons';

const ICON_SHAPES = {
  ...CAMP_AND_COMBAT_ICONS,
  ...WORLD_AND_ELEMENT_ICONS,
  ...UI_AND_SYSTEM_ICONS,
} satisfies Record<string, ReactNode>;

export type GameIconName = keyof typeof ICON_SHAPES;

export interface GameIconProps {
  name: GameIconName;
  size?: number;
  className?: string;
}

export function GameIcon({ name, size = 16, className = '' }: GameIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 align-middle ${className}`}
    >
      {ICON_SHAPES[name]}
    </svg>
  );
}

/** Safely resolves dynamic icon keys from data tables to a valid GameIconName. */
export function resolveGameIconName(key: string, fallback: GameIconName = 'sparkle'): GameIconName {
  return key in ICON_SHAPES ? (key as GameIconName) : fallback;
}
