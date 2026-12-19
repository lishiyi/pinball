import { useEffect, useState } from 'react';
import { getCreature } from '../data/creatures';
import { updateManager } from '../game/updateManager';

interface CreatureBadgeProps {
  creatureId: string;
  size?: number;
  silhouette?: boolean;
}

/**
 * Storybook sticker creature badge backed by ?v=<hash> WebP sprites with instant SVG fallback.
 */
export function CreatureBadge({ creatureId, size = 40, silhouette = false }: CreatureBadgeProps) {
  const c = getCreature(creatureId);
  const [manifestReadyId, setManifestReadyId] = useState<string | null>(
    () => updateManager.getState().currentBuildId,
  );
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    return updateManager.subscribe((st) => {
      setManifestReadyId((prev) => (prev === st.currentBuildId ? prev : st.currentBuildId));
    });
  }, []);

  // Re-resolve whenever updateManager loads version.json so ?v=<8-char-hash> is always appended
  const spriteUrl =
    manifestReadyId !== undefined ? updateManager.resolveMediaUrl(c.spritePath) : '';
  const imgFailed = failedUrl === spriteUrl;

  if (!imgFailed && spriteUrl) {
    return (
      <img
        src={spriteUrl}
        alt={silhouette ? '未收录萌宠' : c.name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailedUrl(spriteUrl)}
        style={{ width: size, height: size }}
        className={`shrink-0 object-contain select-none ${
          silhouette ? 'brightness-0 opacity-45' : ''
        }`}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={`shrink-0 ${silhouette ? 'brightness-0 opacity-45' : ''}`}
      aria-hidden="true"
    >
      <circle cx="24" cy="26" r="18" fill="rgba(20, 10, 28, 0.35)" />
      <circle cx="24" cy="24" r="19" fill="#fff8ec" />
      <circle cx="24" cy="24" r="16.5" fill={c.color} stroke="#462c49" strokeWidth="2.4" />
      <circle cx="18.5" cy="25" r="2.3" fill="#462c49" />
      <circle cx="29.5" cy="25" r="2.3" fill="#462c49" />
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
