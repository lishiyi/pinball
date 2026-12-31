import { formatHeartsValue, HP_PER_HALF_HEART, HP_PER_HEART } from '../data/biomes';

export interface HeartBarProps {
  hp: number;
  maxHp: number;
  compact?: boolean;
  shaking?: boolean;
  showNumericFallback?: boolean;
  className?: string;
}

const FULL_HEART_PATH =
  'M8 14.2C7.7 13.95 1.6 9.85 1.6 5.45C1.6 3.25 3.3 1.75 5.3 1.75C6.55 1.75 7.48 2.38 8 3.28C8.52 2.38 9.45 1.75 10.7 1.75C12.7 1.75 14.4 3.25 14.4 5.45C14.4 9.85 8.3 13.95 8 14.2Z';

const LEFT_HALF_HEART_PATH =
  'M8 14.2C7.7 13.95 1.6 9.85 1.6 5.45C1.6 3.25 3.3 1.75 5.3 1.75C6.55 1.75 7.48 2.38 8 3.28L8 14.2Z';

/**
 * Discrete SVG heart bar (10 HP = 1 full heart, 5 HP = 0.5 half heart).
 * In compact mode (>5 hearts), folds into a tight 2-row grid so 10–15 hearts
 * never overflow the 375px iPhone SE battle top bar.
 */
export function HeartBar({
  hp,
  maxHp,
  compact = false,
  shaking = false,
  showNumericFallback = false,
  className = '',
}: HeartBarProps) {
  const totalHearts = Math.max(1, Math.round(maxHp / HP_PER_HEART));
  const halfUnits = Math.max(0, Math.min(totalHearts * 2, Math.round(hp / HP_PER_HALF_HEART)));
  const heartsText = formatHeartsValue(halfUnits * HP_PER_HALF_HEART);
  const maxHeartsText = String(totalHearts);

  const iconSize = compact ? (totalHearts > 12 ? 9.5 : 10.5) : 14;
  const cols = compact && totalHearts > 5 ? Math.ceil(totalHearts / 2) : totalHearts;

  const hearts = Array.from({ length: totalHearts }, (_, idx) => {
    const fill = Math.max(0, Math.min(2, halfUnits - idx * 2));
    return { idx, fill };
  });

  return (
    <div
      role="img"
      aria-label={`生命值 ${heartsText}/${maxHeartsText} 颗心`}
      data-hearts={heartsText}
      data-max-hearts={maxHeartsText}
      className={`inline-flex items-center ${shaking ? 'animate-hp-shake' : ''} ${className}`}
    >
      <div
        className={
          compact ? 'grid items-center justify-items-center' : 'flex flex-wrap items-center'
        }
        style={
          compact
            ? {
                gridTemplateColumns: `repeat(${cols}, ${iconSize}px)`,
                gap: '1px',
              }
            : { gap: '2px' }
        }
      >
        {hearts.map(({ idx, fill }) => (
          <svg
            key={idx}
            width={iconSize}
            height={iconSize}
            viewBox="0 0 16 16"
            aria-hidden="true"
            data-heart-state={fill === 2 ? 'full' : fill === 1 ? 'half' : 'empty'}
            className="block shrink-0"
          >
            {fill === 2 ? (
              <>
                <path
                  d={FULL_HEART_PATH}
                  fill="#ff5475"
                  stroke="#2a1122"
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
                <path
                  d="M3.8 9.2C5.4 11.6 7.6 13.4 8 13.7C8.4 13.4 12.4 10.6 13.4 7C12 10 8.5 12 6.8 11.7C5.4 11.4 4.4 10.2 3.8 9.2Z"
                  fill="#c22346"
                  opacity="0.58"
                />
                <ellipse
                  cx="4.7"
                  cy="4.7"
                  rx="1.45"
                  ry="0.88"
                  transform="rotate(-28 4.7 4.7)"
                  fill="rgba(255, 255, 255, 0.84)"
                />
                <circle cx="3.5" cy="6.6" r="0.55" fill="rgba(255, 224, 234, 0.8)" />
              </>
            ) : fill === 1 ? (
              <>
                <path
                  d={FULL_HEART_PATH}
                  fill="rgba(26, 14, 36, 0.76)"
                  stroke="rgba(255, 244, 224, 0.34)"
                  strokeWidth="1.1"
                  strokeLinejoin="round"
                />
                <path d={LEFT_HALF_HEART_PATH} fill="#ff5475" />
                <path
                  d="M3.8 9.2C5.4 11.6 7.4 13.2 8 13.6V11.8C6.4 11.8 4.8 10.6 3.8 9.2Z"
                  fill="#c22346"
                  opacity="0.55"
                />
                <ellipse
                  cx="4.7"
                  cy="4.7"
                  rx="1.35"
                  ry="0.82"
                  transform="rotate(-28 4.7 4.7)"
                  fill="rgba(255, 255, 255, 0.78)"
                />
                <path
                  d={FULL_HEART_PATH}
                  fill="none"
                  stroke="#2a1122"
                  strokeWidth="1.15"
                  strokeLinejoin="round"
                />
              </>
            ) : (
              <>
                <path
                  d={FULL_HEART_PATH}
                  fill="rgba(24, 13, 34, 0.64)"
                  stroke="rgba(255, 244, 224, 0.32)"
                  strokeWidth="1.1"
                  strokeLinejoin="round"
                />
                <path
                  d="M3.8 4.6C4.4 3.8 5.2 3.4 6 3.5"
                  stroke="rgba(255, 244, 224, 0.22)"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                  fill="none"
                />
              </>
            )}
          </svg>
        ))}
      </div>
      {showNumericFallback && (
        <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] font-extrabold tabular-nums">
          <svg width="10" height="10" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
            <path
              d={FULL_HEART_PATH}
              fill="#ff5475"
              stroke="#2a1122"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <ellipse
              cx="4.7"
              cy="4.7"
              rx="1.35"
              ry="0.8"
              transform="rotate(-28 4.7 4.7)"
              fill="rgba(255, 255, 255, 0.8)"
            />
          </svg>
          <span>
            {heartsText}/{maxHeartsText}
          </span>
        </span>
      )}
    </div>
  );
}
