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
 * Physical Enamel Miniature Medallion portrait shared across Home, Starter Picker, Pokedex,
 * Squad, RewardModal, and Battle Bottom Bar. Uses compact parameterized species traits +
 * top-left 35° spherical volume + glass specular dome + gilded double-rim for evolved forms,
 * while preserving versioned (?v=<hash>) WebP preload integrity.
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
  const gilded = isEvolved || isBoss;

  const rimGradId = `er-${uid}`;
  const dishGradId = `ed-${uid}`;
  const bodyGradId = `eb-${uid}`;
  const glassClipId = `ec-${uid}`;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${
        silhouette ? 'brightness-0 opacity-45' : ''
      }`}
      style={{ width: size, height: size }}
    >
      {/* Keep versioned (?v=hash) sprite asset warm for PWA manifest & E2E checks */}
      {!imgFailed && spriteUrl && (
        <img
          src={spriteUrl}
          alt=""
          aria-hidden="true"
          width={1}
          height={1}
          loading="eager"
          decoding="async"
          draggable={false}
          onError={() => setFailedUrl(spriteUrl)}
          className="pointer-events-none absolute h-px w-px opacity-0"
        />
      )}

      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        role="img"
        aria-label={silhouette ? '未收录萌宠' : c.name}
        className="block h-full w-full"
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
          <radialGradient id={bodyGradId} cx="32%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.48" />
            <stop offset="38%" stopColor={c.color} stopOpacity="1" />
            <stop offset="100%" stopColor="#140c1f" stopOpacity="0.58" />
          </radialGradient>
          <clipPath id={glassClipId}>
            <circle cx="32" cy="32" r="24.5" />
          </clipPath>
        </defs>

        {/* Grounded medallion drop shadow */}
        <circle cx="33.5" cy="35" r="28" fill="rgba(8, 5, 14, 0.48)" />

        {/* Beveled metallic / gilded medallion frame */}
        <circle
          cx="32"
          cy="32"
          r="28.5"
          fill={`url(#${rimGradId})`}
          stroke={INK}
          strokeWidth="2.2"
        />

        {/* Evolved & Boss automatic gilded double-ring trim */}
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

        {/* Recessed enamel dish */}
        <circle
          cx="32"
          cy="32"
          r="24.2"
          fill={`url(#${dishGradId})`}
          stroke={INK}
          strokeWidth="1.4"
        />

        {/* Clipped miniature figurine layers inside enamel dish */}
        <g clipPath={`url(#${glassClipId})`}>
          {/* Back accessories: quills / wings / shell / tail / halo */}
          {trait.acc === 'quills' && (
            <path
              d="M15 34 L10 24 L20 23 L19 14 L29 19 L35 13 L39 20 L49 16 L47 26 L54 31 L46 39 Z"
              fill={c.accentColor}
              stroke={INK}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          )}
          {trait.acc === 'wings' && (
            <g fill={c.accentColor} stroke={INK} strokeWidth="1.7" strokeLinejoin="round">
              <path d="M20 34 L9 24 L13 38 Z" />
              <path d="M44 34 L55 24 L51 38 Z" />
            </g>
          )}
          {trait.acc === 'shell' && (
            <polygon
              points="32,16 48,25 48,43 32,51 16,43 16,25"
              fill={c.accentColor}
              stroke={INK}
              strokeWidth="1.9"
            />
          )}
          {trait.acc === 'tail' && (
            <path
              d="M42 42 Q55 37 52 24 Q47 28 43 33 Z"
              fill={c.accentColor}
              stroke={INK}
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
          )}
          {trait.acc === 'halo' && (
            <ellipse
              cx="32"
              cy="19"
              rx="14"
              ry="4.2"
              fill="none"
              stroke="#ffe58f"
              strokeWidth="2.1"
            />
          )}

          {/* Species Ears / Horns */}
          {trait.ears === 'fox' && (
            <g fill={c.color} stroke={INK} strokeWidth="1.8" strokeLinejoin="round">
              <path d="M18 28 L14 13 L27 21 Z" />
              <path d="M46 28 L50 13 L37 21 Z" />
              <path d="M18 24 L17 17 L24 21 Z" fill={c.accentColor} stroke="none" />
              <path d="M46 24 L47 17 L40 21 Z" fill={c.accentColor} stroke="none" />
            </g>
          )}
          {trait.ears === 'cat' && (
            <g fill={c.color} stroke={INK} strokeWidth="1.8" strokeLinejoin="round">
              <path d="M19 27 L17 15 L28 21 Z" />
              <path d="M45 27 L47 15 L36 21 Z" />
            </g>
          )}
          {trait.ears === 'hamster' && (
            <g fill={c.color} stroke={INK} strokeWidth="1.8">
              <circle cx="19" cy="22" r="5.5" />
              <circle cx="45" cy="22" r="5.5" />
              <circle cx="19" cy="22" r="2.6" fill={c.accentColor} stroke="none" />
              <circle cx="45" cy="22" r="2.6" fill={c.accentColor} stroke="none" />
            </g>
          )}
          {trait.ears === 'otter' && (
            <g fill={c.color} stroke={INK} strokeWidth="1.8">
              <circle cx="17" cy="27" r="4.5" />
              <circle cx="47" cy="27" r="4.5" />
            </g>
          )}
          {trait.ears === 'sheep' && (
            <g fill={c.accentColor} stroke={INK} strokeWidth="1.7">
              <ellipse cx="16" cy="31" rx="5.5" ry="3.8" transform="rotate(-24 16 31)" />
              <ellipse cx="48" cy="31" rx="5.5" ry="3.8" transform="rotate(24 48 31)" />
            </g>
          )}
          {trait.ears === 'horn' && (
            <g fill={c.accentColor} stroke={INK} strokeWidth="1.7" strokeLinejoin="round">
              <path d="M22 23 L16 12 L28 19 Z" />
              <path d="M42 23 L48 12 L36 19 Z" />
            </g>
          )}
          {trait.ears === 'fin' && (
            <g fill={c.accentColor} stroke={INK} strokeWidth="1.7" strokeLinejoin="round">
              <ellipse cx="15" cy="30" rx="6" ry="4.5" transform="rotate(-18 15 30)" />
              <ellipse cx="49" cy="30" rx="6" ry="4.5" transform="rotate(18 49 30)" />
            </g>
          )}

          {/* Sculpted 35° spherical / faceted / armored body */}
          {trait.body === 'box' ? (
            <g>
              <rect
                x="15"
                y="21"
                width="34"
                height="26"
                rx="4.5"
                fill={c.color}
                stroke={INK}
                strokeWidth="2"
              />
              <rect x="16" y="30" width="32" height="8" fill="#17081a" />
              <path
                d="M19 30 L23 34 L27 30 L31 34 L35 30 L39 34 L43 30"
                fill="#ffe58f"
                stroke={INK}
                strokeWidth="1"
              />
              <rect x="16" y="22" width="4.5" height="24" fill={c.accentColor} />
              <rect x="43.5" y="22" width="4.5" height="24" fill={c.accentColor} />
            </g>
          ) : trait.body === 'gem' ? (
            <g>
              <polygon
                points="32,17 47,26 44,44 32,50 20,44 17,26"
                fill={c.color}
                stroke={INK}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <polygon points="32,17 47,26 44,44 32,50 20,44 17,26" fill={`url(#${bodyGradId})`} />
              <path
                d="M32 18 L24 30 L32 37 L40 30 Z"
                fill="none"
                stroke="rgba(255,255,255,0.55)"
                strokeWidth="1.2"
              />
            </g>
          ) : trait.body === 'armor' ? (
            <g>
              <polygon
                points="23,19 41,19 48,27 48,41 41,49 23,49 16,41 16,27"
                fill={c.color}
                stroke={INK}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <polygon
                points="23,19 41,19 48,27 48,41 41,49 23,49 16,41 16,27"
                fill={`url(#${bodyGradId})`}
              />
              <rect
                x="21"
                y="39"
                width="22"
                height="6"
                rx="2.5"
                fill="#ff962e"
                stroke={INK}
                strokeWidth="1.3"
              />
            </g>
          ) : trait.body === 'blob' ? (
            <g>
              <path
                d="M16 39 Q16 21 32 19 Q48 21 48 39 Q48 49 32 49 Q16 49 16 39 Z"
                fill={c.color}
                stroke={INK}
                strokeWidth="2"
              />
              <path
                d="M16 39 Q16 21 32 19 Q48 21 48 39 Q48 49 32 49 Q16 49 16 39 Z"
                fill={`url(#${bodyGradId})`}
              />
            </g>
          ) : (
            <g>
              <circle cx="32" cy="35" r="15.2" fill={c.color} stroke={INK} strokeWidth="2" />
              <circle cx="32" cy="35" r="15.2" fill={`url(#${bodyGradId})`} />
            </g>
          )}

          {/* Bottom-right table/element ambient rim bounce */}
          {trait.body !== 'box' && (
            <path
              d="M35 48 A14 14 0 0 0 46 36"
              fill="none"
              stroke={palette.ambientRim}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeOpacity="0.62"
            />
          )}

          {/* Front accessories: scarf */}
          {trait.acc === 'scarf' && (
            <path
              d="M21 43 Q32 47 43 43 L41 48 Q32 51 23 48 Z"
              fill={c.accentColor}
              stroke={INK}
              strokeWidth="1.4"
            />
          )}

          {/* Parameterized Headgear / Species Crest */}
          {trait.headgear === 'shroom' && (
            <g>
              <path
                d="M14 29 C14 16, 50 16, 50 29 Q32 33 14 29 Z"
                fill={c.accentColor === '#fff8ec' ? '#ff7b6b' : c.accentColor}
                stroke={INK}
                strokeWidth="1.9"
              />
              <circle cx="24" cy="23" r="3" fill="#fff8ec" />
              <circle cx="38" cy="22" r="2.6" fill="#fff8ec" />
              <circle cx="32" cy="19" r="2" fill="#fff8ec" />
            </g>
          )}
          {trait.headgear === 'crystal' && (
            <path
              d="M22 22 L27 12 L32 19 L37 12 L42 22 Z"
              fill="#d8f7ff"
              stroke={INK}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          )}
          {(trait.headgear === 'crown' || trait.acc === 'crown') && (
            <path
              d="M23 20 L25 12 L30 16 L32 10 L34 16 L39 12 L41 20 Z"
              fill="#ffd460"
              stroke={INK}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          )}
          {trait.headgear === 'leaf' && (
            <path
              d="M32 21 Q25 13 33 11 Q39 15 32 21 Z"
              fill={c.accentColor}
              stroke={INK}
              strokeWidth="1.5"
            />
          )}
          {trait.headgear === 'flower' && (
            <g stroke={INK} strokeWidth="1.3">
              <circle cx="27" cy="18" r="3.6" fill="#ffcfdf" />
              <circle cx="37" cy="18" r="3.6" fill="#ffcfdf" />
              <circle cx="32" cy="15" r="3.8" fill="#ff9bc0" />
              <circle cx="32" cy="18" r="2.4" fill="#ffe58f" />
            </g>
          )}
          {trait.headgear === 'flame' && (
            <path
              d="M28 21 Q32 10 37 16 Q39 20 34 22 Z"
              fill={c.accentColor}
              stroke={INK}
              strokeWidth="1.4"
            />
          )}
          {trait.headgear === 'goggles' && (
            <g stroke={INK} strokeWidth="1.6">
              <line x1="18" y1="25" x2="46" y2="25" strokeWidth="2.4" />
              <circle cx="25" cy="25" r="4.5" fill="#ffd166" />
              <circle cx="39" cy="25" r="4.5" fill="#ffd166" />
              <circle cx="24" cy="24" r="1.4" fill="#fffdf5" stroke="none" />
              <circle cx="38" cy="24" r="1.4" fill="#fffdf5" stroke="none" />
            </g>
          )}
          {trait.headgear === 'anvil' && (
            <path
              d="M20 22 L44 22 L41 15 L23 15 Z"
              fill="#d97736"
              stroke={INK}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          )}
          {trait.headgear === 'lantern' && (
            <g>
              <rect x="25" y="13" width="14" height="5" rx="2" fill="#462c49" />
              <circle cx="32" cy="12" r="2.2" fill="none" stroke="#ffbe55" strokeWidth="1.6" />
            </g>
          )}
          {trait.headgear === 'bubble' && (
            <g>
              <circle
                cx="43"
                cy="20"
                r="4.5"
                fill="rgba(224,249,255,0.6)"
                stroke="#dff7ff"
                strokeWidth="1.3"
              />
              <circle cx="41.6" cy="18.6" r="1.3" fill="#ffffff" />
            </g>
          )}
          {trait.headgear === 'pearl' && (
            <circle cx="32" cy="18" r="4.5" fill="#fff5fb" stroke={INK} strokeWidth="1.4" />
          )}
          {trait.headgear === 'star' && (
            <polygon
              points="32,10 34,15 39,16 35,19 36,24 32,21 28,24 29,19 25,16 30,15"
              fill="#ffe58f"
              stroke={INK}
              strokeWidth="1.3"
            />
          )}
          {trait.headgear === 'halo' && (
            <ellipse
              cx="32"
              cy="16"
              rx="11"
              ry="3.2"
              fill="none"
              stroke="#ffe58f"
              strokeWidth="2.1"
            />
          )}

          {/* Expressive glossy dual-highlight eyes + cheeks + mouth */}
          {trait.eyes === 'sleepy' ? (
            <g stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none">
              <path d="M22 35 Q25.5 38 29 35" />
              <path d="M35 35 Q38.5 38 42 35" />
            </g>
          ) : (
            <g>
              <circle cx="25.5" cy="34.5" r="3.4" fill={INK} />
              <circle cx="38.5" cy="34.5" r="3.4" fill={INK} />
              <circle cx="24.4" cy="33.3" r="1.35" fill="#ffffff" />
              <circle cx="37.4" cy="33.3" r="1.35" fill="#ffffff" />
              <circle cx="26.7" cy="35.7" r="0.7" fill="#fff4d6" />
              <circle cx="39.7" cy="35.7" r="0.7" fill="#fff4d6" />
              {trait.eyes === 'fierce' && (
                <g stroke={INK} strokeWidth="1.8" strokeLinecap="round">
                  <line x1="22" y1="30.5" x2="28.5" y2="32.2" />
                  <line x1="42" y1="30.5" x2="35.5" y2="32.2" />
                </g>
              )}
            </g>
          )}

          {/* Penguin beak or cute blush & smile */}
          {trait.headgear === 'beak' ? (
            <polygon points="29,37 35,37 32,41.5" fill="#ffbe55" stroke={INK} strokeWidth="1.2" />
          ) : trait.body !== 'box' ? (
            <g>
              <circle cx="20.5" cy="38.5" r="2.3" fill="rgba(255, 126, 150, 0.45)" />
              <circle cx="43.5" cy="38.5" r="2.3" fill="rgba(255, 126, 150, 0.45)" />
              <path
                d="M29.5 39.2 Q32 41.8 34.5 39.2"
                fill="none"
                stroke={INK}
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </g>
          ) : null}

          {/* Top-left curved translucent enamel glass dome reflection */}
          <path
            d="M11 26 C13 13, 28 8, 43 13 C33 14, 19 20, 14 31 Z"
            fill="rgba(255, 253, 245, 0.28)"
          />
          <ellipse
            cx="21"
            cy="17"
            rx="5.2"
            ry="2.3"
            transform="rotate(-32 21 17)"
            fill="rgba(255, 255, 255, 0.45)"
          />
        </g>

        {/* Top-left 35° metallic bezel highlight catch-light */}
        <path
          d="M12 22 A25 25 0 0 1 36 7.5"
          fill="none"
          stroke="rgba(255, 253, 242, 0.65)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Evolved / Boss crest gem & 4-point sparkle stars on rim */}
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
            <path
              d="M10 46 L10.9 48.2 L13 49.1 L10.9 50 L10 52.2 L9.1 50 L7 49.1 L9.1 48.2 Z"
              fill="#ffe58f"
            />
          </g>
        )}
      </svg>
    </span>
  );
}
