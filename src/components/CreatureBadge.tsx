import { useEffect, useId, useState } from 'react';
import { updateManager } from '../game/updateManager';
import { resolveCreaturePortrait } from './creaturePortraitTraits';

interface CreatureBadgeProps {
  creatureId: string;
  size?: number;
  silhouette?: boolean;
}

const INK = '#21132b';

/**
 * Storybook Sticker WebP portrait framed in a beveled elemental metallic medallion
 * (with gilded double-ring & crest gem for evolved forms and bosses).
 * Falls back to a compact parameterized SVG emblem only if the WebP asset is unavailable.
 */
export function CreatureBadge({ creatureId, size = 40, silhouette = false }: CreatureBadgeProps) {
  const uid = useId().replace(/:/g, '');
  const { creature: c, trait, palette, isEvolved, isBoss } = resolveCreaturePortrait(creatureId);
  const [manifestReadyId, setManifestReadyId] = useState<string | null>(
    () => updateManager.getState().currentBuildId,
  );
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    return updateManager.subscribe((st) => {
      setManifestReadyId((prev) => (prev === st.currentBuildId ? prev : st.currentBuildId));
    });
  }, []);

  const spriteUrl =
    manifestReadyId !== undefined ? updateManager.resolveMediaUrl(c.spritePath) : '';
  const imgFailed = failedUrl === spriteUrl;
  const showSprite = !imgFailed && Boolean(spriteUrl);
  const gilded = isEvolved || isBoss;

  const rimGradId = `er-${uid}`;
  const dishGradId = `ed-${uid}`;
  const bodyGradId = `eb-${uid}`;

  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center select-none"
      style={{ width: size, height: size }}
    >
      {/* Beveled metallic / gilded medallion frame & recessed enamel dish */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block h-full w-full"
      >
        <defs>
          <linearGradient id={rimGradId} x1="12%" y1="8%" x2="88%" y2="92%">
            <stop offset="0%" stopColor={gilded ? '#fff5c2' : palette.rimLight} />
            <stop offset="48%" stopColor={gilded ? '#f0b643' : palette.rimMid} />
            <stop offset="100%" stopColor={gilded ? '#7a4b14' : palette.rimDark} />
          </linearGradient>
          <radialGradient id={dishGradId} cx="32%" cy="28%" r="72%">
            <stop offset="0%" stopColor={palette.dishTop} />
            <stop offset="100%" stopColor={palette.dishBottom} />
          </radialGradient>
        </defs>

        <circle cx="33.5" cy="35" r="28" fill="rgba(8, 5, 14, 0.46)" />
        <circle
          cx="32"
          cy="32"
          r="28.5"
          fill={`url(#${rimGradId})`}
          stroke={INK}
          strokeWidth="2.2"
        />
        {gilded && (
          <circle
            cx="32"
            cy="32"
            r="25.6"
            fill="none"
            stroke="#fff3bc"
            strokeWidth="1.25"
            strokeOpacity="0.92"
          />
        )}
        <circle
          cx="32"
          cy="32"
          r="24.2"
          fill={`url(#${dishGradId})`}
          stroke={INK}
          strokeWidth="1.4"
        />
      </svg>

      {showSprite ? (
        <img
          src={spriteUrl}
          alt={silhouette ? '未收录萌宠' : c.name}
          width={size}
          height={size}
          loading="eager"
          decoding="async"
          draggable={false}
          onError={() => setFailedUrl(spriteUrl)}
          className={`relative z-10 h-[84%] w-[84%] object-contain select-none ${
            silhouette ? 'brightness-0 opacity-45' : ''
          }`}
        />
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          role="img"
          aria-label={silhouette ? '未收录萌宠' : c.name}
          className={`relative z-10 block h-full w-full ${
            silhouette ? 'brightness-0 opacity-45' : ''
          }`}
        >
          <defs>
            <radialGradient id={bodyGradId} cx="32%" cy="28%" r="70%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
              <stop offset="40%" stopColor={c.color} stopOpacity="1" />
              <stop offset="100%" stopColor="#140c1f" stopOpacity="0.55" />
            </radialGradient>
          </defs>
          {trait.body === 'box' ? (
            <rect
              x="17"
              y="22"
              width="30"
              height="22"
              rx="4"
              fill={c.color}
              stroke={INK}
              strokeWidth="2"
            />
          ) : trait.body === 'gem' ? (
            <polygon
              points="32,18 46,27 43,43 32,48 21,43 18,27"
              fill={`url(#${bodyGradId})`}
              stroke={INK}
              strokeWidth="2"
              strokeLinejoin="round"
            />
          ) : (
            <circle
              cx="32"
              cy="34"
              r="14.5"
              fill={`url(#${bodyGradId})`}
              stroke={INK}
              strokeWidth="2"
            />
          )}
          {trait.eyes === 'sleepy' ? (
            <g stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none">
              <path d="M23 34 Q26 36.8 29 34" />
              <path d="M35 34 Q38 36.8 41 34" />
            </g>
          ) : (
            <g>
              <circle cx="26" cy="33.5" r="3" fill={INK} />
              <circle cx="38" cy="33.5" r="3" fill={INK} />
              <circle cx="25" cy="32.4" r="1.2" fill="#ffffff" />
              <circle cx="37" cy="32.4" r="1.2" fill="#ffffff" />
            </g>
          )}
          {trait.body !== 'box' && (
            <path
              d="M29.5 38.5 Q32 41 34.5 38.5"
              fill="none"
              stroke={INK}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          )}
        </svg>
      )}

      {/* Subtle top-left bezel specular catch-light & gilded crest accents */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 block h-full w-full"
      >
        <path
          d="M12 22 A25 25 0 0 1 36 7.5"
          fill="none"
          stroke="rgba(255, 253, 242, 0.65)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M15 22 A21 21 0 0 1 33 11.5"
          fill="none"
          stroke="rgba(255, 255, 255, 0.28)"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {gilded && (
          <g>
            <polygon
              points="32,1 35.5,5 32,9 28.5,5"
              fill="#fff6c2"
              stroke={INK}
              strokeWidth="1.2"
            />
            <path
              d="M54 12 L55.2 15 L58 16.2 L55.2 17.4 L54 20.4 L52.8 17.4 L50 16.2 L52.8 15 Z"
              fill="#fff6c2"
            />
          </g>
        )}
      </svg>
    </span>
  );
}
