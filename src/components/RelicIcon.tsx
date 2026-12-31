import type { ReactNode } from 'react';

export interface RelicIconProps {
  iconKey: string;
  size?: number;
  className?: string;
}

const INK = '#1d1026';

const RELIC_SHAPES: Record<string, ReactNode> = {
  amber_wax: (
    <>
      <rect
        x="8.5"
        y="9.5"
        width="7"
        height="10.2"
        rx="1.6"
        fill="#ffcf7d"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path
        d="M12 3.5C13.8 5.6 14.4 7.1 14.4 8.2C14.4 9.4 13.3 10.2 12 10.2C10.7 10.2 9.6 9.4 9.6 8.2C9.6 7.1 10.2 5.6 12 3.5Z"
        fill="#ff7b54"
        stroke={INK}
        strokeWidth="1.4"
      />
    </>
  ),
  bubble_charm: (
    <>
      <circle
        cx="11"
        cy="12.8"
        r="6.8"
        fill="#6ec8ff"
        fillOpacity="0.65"
        stroke={INK}
        strokeWidth="1.6"
      />
      <circle cx="17.2" cy="7.2" r="2.6" fill="#bfe8ff" stroke={INK} strokeWidth="1.3" />
      <path
        d="M8 10.8C8.6 9.2 10.2 8.4 11.8 8.6"
        stroke="#ffffff"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  heart_ribbon: (
    <>
      <path
        d="M4.5 9.5L12 12.2L4.5 15V9.5ZM19.5 9.5L12 12.2L19.5 15V9.5Z"
        fill="#ff7eb6"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12.2" r="2.4" fill="#ffd2e8" stroke={INK} strokeWidth="1.4" />
      <path
        d="M10.5 14.5L8.2 19.2M13.5 14.5L15.8 19.2"
        stroke="#ff7eb6"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </>
  ),
  combo_bell: (
    <>
      <path
        d="M12 4.5C8.8 4.5 6.8 7 6.8 10.4V14.2L5 16.8H19L17.2 14.2V10.4C17.2 7 15.2 4.5 12 4.5Z"
        fill="#ffcf5c"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="18.6" r="1.7" fill="#d9972b" stroke={INK} strokeWidth="1.3" />
    </>
  ),
  break_hammer: (
    <>
      <path d="M6.5 18.8L13.5 11.8" stroke="#c89a52" strokeWidth="2.6" strokeLinecap="round" />
      <rect
        x="10.2"
        y="4.8"
        width="9.2"
        height="5.6"
        rx="1.6"
        transform="rotate(35 14.8 7.6)"
        fill="#ff8c42"
        stroke={INK}
        strokeWidth="1.6"
      />
    </>
  ),
  star_clover: (
    <>
      <circle cx="9.2" cy="9.2" r="3.4" fill="#5bd1a4" stroke={INK} strokeWidth="1.5" />
      <circle cx="14.8" cy="9.2" r="3.4" fill="#5bd1a4" stroke={INK} strokeWidth="1.5" />
      <circle cx="9.2" cy="14.5" r="3.4" fill="#5bd1a4" stroke={INK} strokeWidth="1.5" />
      <circle cx="14.8" cy="14.5" r="3.4" fill="#5bd1a4" stroke={INK} strokeWidth="1.5" />
      <path d="M12 15.5V20.5" stroke="#2f8f68" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  crystal_prism: (
    <>
      <polygon
        points="12,3.2 20,12 12,20.8 4,12"
        fill="#6ec8ff"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <polygon points="12,6.5 16.5,12 12,17.5 7.5,12" fill="#d9f4ff" opacity="0.7" />
    </>
  ),
  moss_cushion: (
    <>
      <rect
        x="4"
        y="8.5"
        width="16"
        height="9.5"
        rx="4.2"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path
        d="M8.5 8.5C9.2 6.2 11 5.4 12 7.5C13 5.4 14.8 6.2 15.5 8.5"
        stroke="#9ef0cd"
        strokeWidth="1.7"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  spark_feather: (
    <>
      <path
        d="M18.8 4.8C13 5.2 8.2 9.4 6.2 16.2L10 15.2C14.8 14 18.2 10 18.8 4.8Z"
        fill="#ff7b54"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M5.2 19.2L15.4 8.6" stroke="#ffe078" strokeWidth="1.7" strokeLinecap="round" />
    </>
  ),
  honey_jar: (
    <>
      <rect
        x="6.5"
        y="8.2"
        width="11"
        height="11.5"
        rx="3.4"
        fill="#ffbe44"
        stroke={INK}
        strokeWidth="1.6"
      />
      <rect
        x="8"
        y="5"
        width="8"
        height="3.2"
        rx="1.2"
        fill="#d98932"
        stroke={INK}
        strokeWidth="1.4"
      />
      <path d="M7.5 12.2H16.5" stroke="#fff3c4" strokeWidth="1.8" opacity="0.7" />
    </>
  ),
  rubber_ring: (
    <>
      <circle cx="12" cy="12" r="8.2" fill="#ff8e6b" stroke={INK} strokeWidth="1.7" />
      <circle cx="12" cy="12" r="3.6" fill="#231433" stroke={INK} strokeWidth="1.5" />
    </>
  ),
  lucky_coin: (
    <>
      <circle cx="12" cy="12" r="8.6" fill="#ffbe44" stroke={INK} strokeWidth="1.7" />
      <circle cx="12" cy="12" r="5.8" fill="#ffe184" stroke="#b87416" strokeWidth="1.2" />
      <path d="M12 8.2V15.8M9.5 12H14.5" stroke="#9a5c0d" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  ruby_fang: (
    <path
      d="M7 4.8H17L12 20.2Z"
      fill="#ff5468"
      stroke={INK}
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
  ),
  frost_mirror: (
    <>
      <ellipse
        cx="12"
        cy="10.2"
        rx="6.4"
        ry="7.2"
        fill="#bfe8ff"
        stroke="#d9b06a"
        strokeWidth="2.1"
      />
      <path
        d="M9.2 7.8L12.8 11.4M10.8 12.8L13.5 15.2"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path d="M12 17.5V21" stroke="#d9b06a" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  nebula_crown: (
    <>
      <path
        d="M4 17L5.5 7.5L9.8 11.2L12 5.2L14.2 11.2L18.5 7.5L20 17Z"
        fill="#b58cff"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="13" r="1.6" fill="#ffe082" />
    </>
  ),
  magnet_heart: (
    <>
      <path
        d="M6.5 6.5V13.2A5.5 5.5 0 0 0 17.5 13.2V6.5"
        stroke="#ff5c77"
        strokeWidth="3.6"
        strokeLinecap="round"
        fill="none"
      />
      <rect
        x="4.8"
        y="4.5"
        width="3.4"
        height="3.2"
        rx="0.8"
        fill="#e6ecf5"
        stroke={INK}
        strokeWidth="1.2"
      />
      <rect
        x="15.8"
        y="4.5"
        width="3.4"
        height="3.2"
        rx="0.8"
        fill="#e6ecf5"
        stroke={INK}
        strokeWidth="1.2"
      />
    </>
  ),
  meteor_tail: (
    <>
      <path
        d="M4.5 19.5L13 11M7.5 20L15 12.5"
        stroke="#ffbe55"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="16.2" cy="7.8" r="4.2" fill="#ff7b54" stroke={INK} strokeWidth="1.6" />
      <circle cx="15.4" cy="7" r="1.4" fill="#ffe899" />
    </>
  ),
  sun_emblem: (
    <>
      <circle cx="12" cy="12" r="5" fill="#ffd257" stroke={INK} strokeWidth="1.6" />
      <path
        d="M12 3V5.4M12 18.6V21M3 12H5.4M18.6 12H21M5.6 5.6L7.4 7.4M16.6 16.6L18.4 18.4M18.4 5.6L16.6 7.4M7.4 16.6L5.6 18.4"
        stroke="#ffbe55"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
};

export function RelicIcon({ iconKey, size = 18, className = '' }: RelicIconProps) {
  const shape = RELIC_SHAPES[iconKey] ?? RELIC_SHAPES.crystal_prism;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 align-middle ${className}`}
    >
      {shape}
    </svg>
  );
}
