import { getCreature } from '../data/creatures';

interface CreatureBadgeProps {
  creatureId: string;
  size?: number;
}

/**
 * Lightweight storybook vector sticker avatar for M2 creatures (zero external image requests).
 */
export function CreatureBadge({ creatureId, size = 40 }: CreatureBadgeProps) {
  const c = getCreature(creatureId);
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className="shrink-0" aria-hidden="true">
      <circle cx="24" cy="26" r="18" fill="rgba(20, 10, 28, 0.35)" />
      <circle cx="24" cy="24" r="19" fill="#fff8ec" />
      <circle cx="24" cy="24" r="16.5" fill={c.color} stroke="#462c49" strokeWidth="2.4" />

      {(c.shape === 'fox' || c.shape === 'dragon') && (
        <path
          d="M13 15 L18 5 L23 13 L25 13 L30 5 L35 15 Z"
          fill={c.accentColor}
          stroke="#462c49"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
      {(c.shape === 'shroom' || c.shape === 'boss_shroom' || c.shape === 'sporeling') && (
        <>
          <path
            d="M9 21 A15 13 0 0 1 39 21 Z"
            fill={c.shape === 'boss_shroom' ? '#ff7b6b' : c.accentColor}
            stroke="#462c49"
            strokeWidth="2"
          />
          <circle cx="18" cy="14" r="2.4" fill="#fff8ec" />
          <circle cx="29" cy="15" r="2" fill="#fff8ec" />
        </>
      )}
      {(c.shape === 'cat' || c.shape === 'hamster' || c.shape === 'otter') && (
        <>
          <circle cx="13" cy="12" r="4.5" fill={c.accentColor} stroke="#462c49" strokeWidth="2" />
          <circle cx="35" cy="12" r="4.5" fill={c.accentColor} stroke="#462c49" strokeWidth="2" />
        </>
      )}
      {c.shape === 'hedgehog' && (
        <path
          d="M11 18 L15 8 L20 13 L24 6 L28 13 L33 8 L37 18 Z"
          fill={c.accentColor}
          stroke="#462c49"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
      {c.shape === 'slime' && (
        <circle cx="18" cy="17" r="3.4" fill={c.accentColor} opacity="0.85" />
      )}

      {/* Expressive eyes & blush */}
      <circle cx="18.5" cy="25" r="2.3" fill="#462c49" />
      <circle cx="29.5" cy="25" r="2.3" fill="#462c49" />
      <circle cx="14" cy="29" r="2.4" fill="rgba(255,123,107,0.45)" />
      <circle cx="34" cy="29" r="2.4" fill="rgba(255,123,107,0.45)" />
      <path
        d="M21 29 Q24 32 27 29"
        fill="none"
        stroke="#462c49"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
