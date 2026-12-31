import type { ReactNode } from 'react';

export type GameIconName =
  | 'camp'
  | 'pokedex'
  | 'squad'
  | 'settings'
  | 'play'
  | 'pause'
  | 'stop'
  | 'arrowRight'
  | 'chevronUp'
  | 'chevronDown'
  | 'refresh'
  | 'check'
  | 'close'
  | 'info'
  | 'warn'
  | 'lock'
  | 'trash'
  | 'clipboard'
  | 'phone'
  | 'search'
  | 'wrench'
  | 'sword'
  | 'crown'
  | 'sparkle'
  | 'bolt'
  | 'heart'
  | 'captureHeart'
  | 'starCoin'
  | 'candy'
  | 'trophy'
  | 'target'
  | 'shield'
  | 'egg'
  | 'campfire'
  | 'marshmallow'
  | 'paw'
  | 'crossbow'
  | 'hourglass'
  | 'fire'
  | 'water'
  | 'leaf'
  | 'star'
  | 'prismTri'
  | 'mushroom'
  | 'crystal'
  | 'starCastle'
  | 'forge'
  | 'clocktower'
  | 'tent'
  | 'wax'
  | 'cookie'
  | 'pocket'
  | 'nest'
  | 'volumeOn'
  | 'volumeOff'
  | 'music'
  | 'bell'
  | 'oneHand'
  | 'twoHands'
  | 'camera'
  | 'chart'
  | 'box'
  | 'flag'
  | 'rocket'
  | 'joystick'
  | 'map';

export interface GameIconProps {
  name: GameIconName;
  size?: number;
  className?: string;
}

const INK = '#1d1026';

const ICON_SHAPES: Record<GameIconName, ReactNode> = {
  camp: (
    <>
      <path
        d="M3 19L12 4.5L21 19Z"
        fill="#e89a48"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9 19L12 12.5L15 19Z"
        fill="#3a1f36"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M12 4.5L14 2.5M12 4.5L10 2.5"
        stroke="#ffd87a"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M2 19.5H22" stroke="#c89a52" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  tent: (
    <>
      <path
        d="M3 19L12 5L21 19Z"
        fill="#ff9e68"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M12 5L16 19H8Z" fill="#ffd17a" opacity="0.45" />
      <path
        d="M9.5 19L12 13L14.5 19Z"
        fill="#2b1736"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M2 19.5H22" stroke="#d9b06a" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  pokedex: (
    <>
      <rect
        x="4"
        y="3.5"
        width="16"
        height="17"
        rx="2.5"
        fill="#7c56b8"
        stroke={INK}
        strokeWidth="1.8"
      />
      <path d="M8 3.5V20.5" stroke="#ffd87a" strokeWidth="1.6" />
      <circle cx="14" cy="11" r="3" fill="#ffbe55" stroke={INK} strokeWidth="1.4" />
      <path d="M11 16.2H17" stroke="#fff3d6" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  squad: (
    <>
      <path
        d="M12 3L19.5 6.2V12.2C19.5 16.6 16.3 19.8 12 21.2C7.7 19.8 4.5 16.6 4.5 12.2V6.2Z"
        fill="#58b9e8"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M12 5.4L17.3 7.6V12C17.3 15.2 15 17.6 12 18.8V5.4Z" fill="#2f7cb3" opacity="0.55" />
      <path
        d="M12 7.8L13.3 10.6L16.2 11L14 13L14.6 16L12 14.5L9.4 16L10 13L7.8 11L10.7 10.6Z"
        fill="#ffe082"
        stroke={INK}
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </>
  ),
  shield: (
    <>
      <path
        d="M12 3L19 6V12.2C19 16.4 16 19.6 12 21C8 19.6 5 16.4 5 12.2V6Z"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M12 5.8V18.4"
        stroke="#d8fff0"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M8.5 11.2L11 13.7L15.8 8.9"
        stroke={INK}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </>
  ),
  settings: (
    <>
      <path
        d="M10.4 2.8H13.6L14.2 5.3C14.8 5.5 15.4 5.9 15.9 6.3L18.3 5.5L19.9 8.3L18 10C18.1 10.6 18.1 11.4 18 12L19.9 13.7L18.3 16.5L15.9 15.7C15.4 16.1 14.8 16.5 14.2 16.7L13.6 19.2H10.4L9.8 16.7C9.2 16.5 8.6 16.1 8.1 15.7L5.7 16.5L4.1 13.7L6 12C5.9 11.4 5.9 10.6 6 10L4.1 8.3L5.7 5.5L8.1 6.3C8.6 5.9 9.2 5.5 9.8 5.3Z"
        fill="#d9b06a"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="11" r="2.8" fill="#2b1936" stroke={INK} strokeWidth="1.4" />
    </>
  ),
  play: (
    <path
      d="M7 5L19 12L7 19Z"
      fill="currentColor"
      stroke={INK}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  ),
  pause: (
    <>
      <rect
        x="6"
        y="4.5"
        width="4.2"
        height="15"
        rx="1.4"
        fill="currentColor"
        stroke={INK}
        strokeWidth="1.4"
      />
      <rect
        x="13.8"
        y="4.5"
        width="4.2"
        height="15"
        rx="1.4"
        fill="currentColor"
        stroke={INK}
        strokeWidth="1.4"
      />
    </>
  ),
  stop: (
    <rect
      x="6"
      y="6"
      width="12"
      height="12"
      rx="2"
      fill="currentColor"
      stroke={INK}
      strokeWidth="1.4"
    />
  ),
  arrowRight: (
    <path
      d="M5 12H18.5M13.5 7L18.8 12L13.5 17"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  chevronUp: (
    <path
      d="M6.5 14.5L12 8.5L17.5 14.5"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  chevronDown: (
    <path
      d="M6.5 9.5L12 15.5L17.5 9.5"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  refresh: (
    <path
      d="M18.5 9A6.8 6.8 0 0 0 6.2 7.5M5.5 15A6.8 6.8 0 0 0 17.8 16.5M18.5 5V9.2H14.3M5.5 19V14.8H9.7"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  check: (
    <path
      d="M5.5 12.5L10 17L18.8 7.5"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  ),
  close: (
    <path
      d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      fill="none"
    />
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" fill="#ffbe55" stroke={INK} strokeWidth="1.6" />
      <circle cx="12" cy="8" r="1.2" fill={INK} />
      <path d="M12 11.2V16.4" stroke={INK} strokeWidth="2.1" strokeLinecap="round" />
    </>
  ),
  warn: (
    <>
      <path
        d="M12 3.5L21 19.5H3Z"
        fill="#ff8f5c"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M12 9.5V13.8" stroke={INK} strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="12" cy="16.7" r="1.15" fill={INK} />
    </>
  ),
  lock: (
    <>
      <path
        d="M8 10.5V7.8A4 4 0 0 1 16 7.8V10.5"
        stroke="#d9b06a"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <rect
        x="5.5"
        y="10.2"
        width="13"
        height="10"
        rx="2.4"
        fill="#c89a52"
        stroke={INK}
        strokeWidth="1.7"
      />
      <circle cx="12" cy="14.7" r="1.5" fill={INK} />
    </>
  ),
  trash: (
    <>
      <path
        d="M5 7H19M9 7V4.8C9 4.2 9.5 3.8 10 3.8H14C14.5 3.8 15 4.2 15 4.8V7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M6.8 7L7.8 19.5H16.2L17.2 7"
        fill="#ff7b6b"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </>
  ),
  clipboard: (
    <>
      <rect
        x="5.5"
        y="4.5"
        width="13"
        height="16"
        rx="2"
        fill="#e8cfa0"
        stroke={INK}
        strokeWidth="1.7"
      />
      <rect
        x="9"
        y="2.8"
        width="6"
        height="3.2"
        rx="1"
        fill="#c89a52"
        stroke={INK}
        strokeWidth="1.4"
      />
      <path d="M8.8 10.5H15.2M8.8 14.2H13.6" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  phone: (
    <>
      <rect
        x="6.5"
        y="2.8"
        width="11"
        height="18.4"
        rx="2.4"
        fill="#d9b06a"
        stroke={INK}
        strokeWidth="1.7"
      />
      <rect x="8.3" y="5.2" width="7.4" height="11.4" rx="1" fill="#281936" />
      <circle cx="12" cy="18.8" r="1" fill={INK} />
    </>
  ),
  search: (
    <>
      <circle
        cx="10.8"
        cy="10.8"
        r="5.8"
        fill="#6ec8ff"
        fillOpacity="0.35"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <path
        d="M15.3 15.3L19.6 19.6"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </>
  ),
  wrench: (
    <path
      d="M14.8 4.4A4.5 4.5 0 0 0 9.6 10.2L4.6 15.2A1.8 1.8 0 0 0 7.2 17.8L12.2 12.8A4.5 4.5 0 0 0 18 7.6L15.4 10.2L13.4 8.2L16 5.6Z"
      fill="#d9b06a"
      stroke={INK}
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  ),
  sword: (
    <>
      <path
        d="M19.5 4.5L13.2 13.6L10.4 10.8L19.5 4.5Z"
        fill="#eef4ff"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 4.5L10.8 13.6L13.6 10.8L4.5 4.5Z"
        fill="#cfe0f5"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M7.5 14.5L10.5 17.5M16.5 14.5L13.5 17.5"
        stroke="#ffbe55"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M6.2 18.8L8.8 16.2M17.8 18.8L15.2 16.2"
        stroke="#9e6728"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </>
  ),
  crown: (
    <>
      <path
        d="M3.5 17.5L5 7.5L9.5 11.5L12 5.5L14.5 11.5L19 7.5L20.5 17.5Z"
        fill="#ffcf5c"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <rect
        x="4.5"
        y="17.2"
        width="15"
        height="2.6"
        rx="1"
        fill="#e09c32"
        stroke={INK}
        strokeWidth="1.4"
      />
      <circle cx="12" cy="13.5" r="1.4" fill="#ff5c77" />
    </>
  ),
  sparkle: (
    <>
      <path
        d="M12 3L14.2 9.4L20.8 11.5L14.2 13.6L12 20L9.8 13.6L3.2 11.5L9.8 9.4Z"
        fill="#ffe082"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="18.2" cy="5.5" r="1.3" fill="#fff3c4" />
    </>
  ),
  bolt: (
    <path
      d="M13.6 2.8L5.5 13H11.5L10.2 21.2L18.5 10.8H12.5Z"
      fill="#ffd859"
      stroke={INK}
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  ),
  heart: (
    <>
      <path
        d="M12 20.4C11.5 20 3.2 14.3 3.2 8.4C3.2 5.4 5.5 3.3 8.2 3.3C9.9 3.3 11.2 4.1 12 5.4C12.8 4.1 14.1 3.3 15.8 3.3C18.5 3.3 20.8 5.4 20.8 8.4C20.8 14.3 12.5 20 12 20.4Z"
        fill="#ff5c77"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <ellipse
        cx="7.4"
        cy="7.4"
        rx="1.7"
        ry="1.05"
        transform="rotate(-28 7.4 7.4)"
        fill="#ffffff"
        opacity="0.72"
      />
    </>
  ),
  captureHeart: (
    <>
      <circle
        cx="12"
        cy="12"
        r="9.2"
        fill="none"
        stroke="#ff82bc"
        strokeWidth="1.8"
        strokeDasharray="4 2.5"
      />
      <path
        d="M12 17.5C11.6 17.2 6.5 13.6 6.5 9.9C6.5 8 7.9 6.7 9.6 6.7C10.7 6.7 11.5 7.2 12 8C12.5 7.2 13.3 6.7 14.4 6.7C16.1 6.7 17.5 8 17.5 9.9C17.5 13.6 12.4 17.2 12 17.5Z"
        fill="#ff7eb6"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </>
  ),
  starCoin: (
    <>
      <circle cx="12" cy="12" r="9.2" fill="#ffbe44" stroke={INK} strokeWidth="1.7" />
      <circle cx="12" cy="12" r="6.8" fill="#ffe184" stroke="#b87416" strokeWidth="1.2" />
      <path
        d="M12 7.2L13.3 10.1L16.4 10.4L14 12.4L14.7 15.5L12 13.9L9.3 15.5L10 12.4L7.6 10.4L10.7 10.1Z"
        fill="#fff7d4"
        stroke="#9a5c0d"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </>
  ),
  candy: (
    <>
      <path
        d="M4.2 6.5L8.2 9.2L6.5 12L3.5 9.5Z"
        fill="#ff8ec4"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M19.8 17.5L15.8 14.8L17.5 12L20.5 14.5Z"
        fill="#ff8ec4"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="5.3" fill="#ff6aa8" stroke={INK} strokeWidth="1.6" />
      <path
        d="M9.5 10.2C10.8 9 13.3 9.2 14.5 10.8M9.5 13.6C10.8 14.8 13.2 14.6 14.4 13.1"
        stroke="#fff3f9"
        strokeWidth="1.4"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  trophy: (
    <>
      <path
        d="M7 4.5H17V10.2C17 13.2 14.8 15.2 12 15.2C9.2 15.2 7 13.2 7 10.2Z"
        fill="#ffcf5c"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M7 6.5H4.4C4.4 9.5 5.4 11.4 7.3 11.8M17 6.5H19.6C19.6 9.5 18.6 11.4 16.7 11.8"
        stroke="#f0b643"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M12 15.2V18.2M8.5 19.8H15.5L14.6 18H9.4Z"
        fill="#d9972b"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.8" fill="#ff7b6b" stroke={INK} strokeWidth="1.6" />
      <circle cx="12" cy="12" r="5.4" fill="#fff5e4" stroke={INK} strokeWidth="1.3" />
      <circle cx="12" cy="12" r="2.3" fill="#ff5454" />
    </>
  ),
  egg: (
    <>
      <path
        d="M12 3.2C8.3 3.2 5.8 9.2 5.8 14C5.8 17.8 8.5 20.5 12 20.5C15.5 20.5 18.2 17.8 18.2 14C18.2 9.2 15.7 3.2 12 3.2Z"
        fill="#fff1d0"
        stroke={INK}
        strokeWidth="1.7"
      />
      <circle cx="9.6" cy="12.2" r="1.4" fill="#5bd1a4" />
      <circle cx="14.5" cy="14.6" r="1.7" fill="#ffbe55" />
      <circle cx="13.2" cy="9.2" r="1.1" fill="#ff7eb6" />
    </>
  ),
  campfire: (
    <>
      <path
        d="M12 3.2C15 6.8 17 9.6 17 12.6C17 15.4 14.8 17.4 12 17.4C9.2 17.4 7 15.4 7 12.6C7 9.6 9.3 7.1 12 3.2Z"
        fill="#ff844b"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M12 9C13.6 10.9 14.4 12.4 14.4 13.9C14.4 15.4 13.3 16.5 12 16.5C10.7 16.5 9.6 15.4 9.6 13.9C9.6 12.4 10.5 10.9 12 9Z"
        fill="#ffe07d"
      />
      <path
        d="M5.5 19.8L18.5 17.4M18.5 19.8L5.5 17.4"
        stroke="#b97b42"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </>
  ),
  marshmallow: (
    <>
      <path d="M4 19.5L11.5 12.5" stroke="#c89a52" strokeWidth="2.1" strokeLinecap="round" />
      <rect
        x="9.5"
        y="5.5"
        width="9"
        height="8"
        rx="3"
        transform="rotate(-35 14 9.5)"
        fill="#fff5e4"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path d="M12.2 6.8L15.4 4.8" stroke="#f09d51" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M6.5 8.5C7 6.8 8.3 6.2 8.3 4.8"
        stroke="#ff9666"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  paw: (
    <>
      <circle cx="7" cy="9.5" r="2.1" fill="#ffcf7d" stroke={INK} strokeWidth="1.4" />
      <circle cx="12" cy="7.2" r="2.1" fill="#ffcf7d" stroke={INK} strokeWidth="1.4" />
      <circle cx="17" cy="9.5" r="2.1" fill="#ffcf7d" stroke={INK} strokeWidth="1.4" />
      <path
        d="M7.6 16.2C7.6 13.6 9.6 11.8 12 11.8C14.4 11.8 16.4 13.6 16.4 16.2C16.4 18 14.8 19 12 19C9.2 19 7.6 18 7.6 16.2Z"
        fill="#ffbe55"
        stroke={INK}
        strokeWidth="1.5"
      />
    </>
  ),
  crossbow: (
    <>
      <path
        d="M6 16C7.5 9.8 12 6.8 18 6.8"
        stroke="#d9b06a"
        strokeWidth="2.1"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M6 16L18 6.8M8 8L17.5 17.5"
        stroke="#fff3d6"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path d="M15.2 6.2L19.2 5.4L17.4 9.2Z" fill="#ffbe55" stroke={INK} strokeWidth="1.1" />
    </>
  ),
  hourglass: (
    <>
      <path d="M6.5 4H17.5M6.5 20H17.5" stroke="#d9b06a" strokeWidth="2.1" strokeLinecap="round" />
      <path
        d="M7.8 4.5C7.8 8.8 11 10.6 12 12C11 13.4 7.8 15.2 7.8 19.5H16.2C16.2 15.2 13 13.4 12 12C13 10.6 16.2 8.8 16.2 4.5Z"
        fill="#ffe184"
        fillOpacity="0.45"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </>
  ),
  fire: (
    <>
      <path
        d="M12.3 3C16.2 6.6 18.2 10.2 18.2 13.6C18.2 17.3 15.5 20.4 12 20.4C8.5 20.4 5.8 17.3 5.8 13.6C5.8 11 7.2 8.8 8.8 7.2C8.9 9.2 9.9 10 10.4 10.2C9.8 7.2 10.9 4.8 12.3 3Z"
        fill="#ff6d59"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M12 11.4C13.7 13.2 14.6 14.7 14.6 16.2C14.6 17.8 13.4 19 12 19C10.6 19 9.4 17.8 9.4 16.2C9.4 14.7 10.4 13.2 12 11.4Z"
        fill="#ffe078"
      />
    </>
  ),
  water: (
    <>
      <path
        d="M12 3.2C12 3.2 18.2 10.2 18.2 14.4C18.2 17.8 15.4 20.5 12 20.5C8.6 20.5 5.8 17.8 5.8 14.4C5.8 10.2 12 3.2 12 3.2Z"
        fill="#5ec4ff"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M9.4 14.6C9.4 16.1 10.4 17.4 11.8 17.7"
        stroke="#e6f7ff"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  leaf: (
    <>
      <path
        d="M19 4.8C11.5 5 6.2 8.8 5.4 15.8C5.2 17.4 6.5 18.7 8.1 18.5C15.1 17.7 18.9 12.4 19 4.8Z"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M6.2 17.8L15.2 8.8" stroke="#1d4d3a" strokeWidth="1.7" strokeLinecap="round" />
    </>
  ),
  star: (
    <path
      d="M12 3.2L14.6 8.8L20.6 9.6L16.2 13.8L17.3 19.8L12 16.8L6.7 19.8L7.8 13.8L3.4 9.6L9.4 8.8Z"
      fill="#ffd257"
      stroke={INK}
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  ),
  prismTri: (
    <>
      <path
        d="M12 3.5L20 18.5H4Z"
        fill="#b58cff"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 3.5L15.5 18.5H8.5Z" fill="#ffe082" opacity="0.7" />
      <circle cx="12" cy="13.5" r="2.1" fill="#5bd1a4" stroke={INK} strokeWidth="1.1" />
    </>
  ),
  mushroom: (
    <>
      <path
        d="M4 13.2C4 7.8 7.6 4.2 12 4.2C16.4 4.2 20 7.8 20 13.2Z"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M9 13.2H15V18.2C15 19.2 14.1 20 13 20H11C9.9 20 9 19.2 9 18.2Z"
        fill="#f7ebd4"
        stroke={INK}
        strokeWidth="1.6"
      />
      <circle cx="9.2" cy="9" r="1.4" fill="#d8fff0" />
      <circle cx="14.8" cy="8.2" r="1.2" fill="#d8fff0" />
      <circle cx="12.6" cy="10.8" r="1" fill="#d8fff0" />
    </>
  ),
  crystal: (
    <>
      <polygon
        points="12,2.8 18.8,8.5 16.5,20.2 7.5,20.2 5.2,8.5"
        fill="#6ec8ff"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <polygon points="12,2.8 15.2,9 12,19.6 8.8,9" fill="#c7ecff" opacity="0.65" />
    </>
  ),
  starCastle: (
    <>
      <path
        d="M5 20V10H7.5V7H10.5V10H13.5V7H16.5V10H19V20Z"
        fill="#b58cff"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M10.2 20V15.5A1.8 1.8 0 0 1 13.8 15.5V20Z" fill="#231433" />
      <path d="M12 2.4L12.8 4.4L14.8 5L12.8 5.6L12 7.6L11.2 5.6L9.2 5L11.2 4.4Z" fill="#ffe184" />
    </>
  ),
  forge: (
    <>
      <path
        d="M3.5 9H19.5C19.5 12.2 17 14 14.5 14H8.5C6 14 4.5 12 3.5 9Z"
        fill="#ff8c2e"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 14H15.5L17.2 19.5H6.8Z"
        fill="#7d6d7e"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M11 4.2L13.5 6.8" stroke="#ffd166" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  clocktower: (
    <>
      <circle cx="12" cy="12" r="8.8" fill="#a879e6" stroke={INK} strokeWidth="1.7" />
      <circle cx="12" cy="12" r="6.4" fill="#1d1430" stroke="#d6b26e" strokeWidth="1.2" />
      <path
        d="M12 7.8V12L15 13.8"
        stroke="#ffe194"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="12" cy="12" r="1.1" fill="#d6b26e" />
    </>
  ),
  wax: (
    <>
      <rect
        x="8.5"
        y="9.5"
        width="7"
        height="10.5"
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
  cookie: (
    <>
      <circle cx="12" cy="12" r="8.6" fill="#e5a75e" stroke={INK} strokeWidth="1.7" />
      <circle cx="9" cy="9.5" r="1.2" fill="#5e321a" />
      <circle cx="15" cy="10" r="1.1" fill="#5e321a" />
      <circle cx="10.5" cy="14.8" r="1.3" fill="#5e321a" />
      <circle cx="14.8" cy="14.4" r="1" fill="#5e321a" />
    </>
  ),
  pocket: (
    <>
      <path
        d="M6.5 9C6.5 6.5 8.8 4.8 12 4.8C15.2 4.8 17.5 6.5 17.5 9V18.5C17.5 19.6 16.6 20.4 15.5 20.4H8.5C7.4 20.4 6.5 19.6 6.5 18.5Z"
        fill="#9b78e8"
        stroke={INK}
        strokeWidth="1.7"
      />
      <path d="M6.8 10.5H17.2" stroke="#ffd87a" strokeWidth="1.8" />
      <circle cx="12" cy="14.8" r="1.8" fill="#ffe082" />
    </>
  ),
  nest: (
    <>
      <ellipse
        cx="10.2"
        cy="11.2"
        rx="2.6"
        ry="3.4"
        fill="#fff1d0"
        stroke={INK}
        strokeWidth="1.4"
      />
      <ellipse
        cx="14.2"
        cy="11.6"
        rx="2.5"
        ry="3.2"
        fill="#bfe8ff"
        stroke={INK}
        strokeWidth="1.4"
      />
      <path
        d="M4.2 13.5C5.2 17.8 8.3 19.8 12 19.8C15.7 19.8 18.8 17.8 19.8 13.5Z"
        fill="#b97b42"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </>
  ),
  volumeOn: (
    <>
      <path
        d="M4.5 9.5H8.5L13.5 5.5V18.5L8.5 14.5H4.5Z"
        fill="currentColor"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16.2 9.2C17.4 10.4 17.4 13.6 16.2 14.8M18.6 7C20.8 9.4 20.8 14.6 18.6 17"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  volumeOff: (
    <>
      <path
        d="M4.5 9.5H8.5L13.5 5.5V18.5L8.5 14.5H4.5Z"
        fill="currentColor"
        opacity="0.7"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16 9.2L20.5 14.8M20.5 9.2L16 14.8"
        stroke="#ff7b6b"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </>
  ),
  music: (
    <>
      <path
        d="M9.5 17.5V6.5L18.5 4.8V15.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="7.4" cy="17.8" r="2.5" fill="#ffbe55" stroke={INK} strokeWidth="1.4" />
      <circle cx="16.4" cy="15.8" r="2.5" fill="#5bd1a4" stroke={INK} strokeWidth="1.4" />
    </>
  ),
  bell: (
    <>
      <path
        d="M12 4.2C8.8 4.2 6.8 6.8 6.8 10.2V14.2L5 16.8H19L17.2 14.2V10.2C17.2 6.8 15.2 4.2 12 4.2Z"
        fill="#ffcf5c"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="18.6" r="1.7" fill="#d9972b" stroke={INK} strokeWidth="1.3" />
    </>
  ),
  oneHand: (
    <>
      <rect
        x="7"
        y="3.5"
        width="10"
        height="17"
        rx="2.4"
        fill="#6ec8ff"
        fillOpacity="0.35"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="12" r="2.6" fill="#6ec8ff" stroke={INK} strokeWidth="1.2" />
    </>
  ),
  twoHands: (
    <>
      <rect
        x="3.8"
        y="5.5"
        width="7"
        height="13"
        rx="2"
        fill="#ffbe55"
        fillOpacity="0.45"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <rect
        x="13.2"
        y="5.5"
        width="7"
        height="13"
        rx="2"
        fill="#ffbe55"
        fillOpacity="0.45"
        stroke="currentColor"
        strokeWidth="1.7"
      />
    </>
  ),
  camera: (
    <>
      <rect
        x="3.5"
        y="6.8"
        width="13"
        height="10.4"
        rx="2.2"
        fill="#b58cff"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path
        d="M16.5 10.2L20.8 7.8V16.2L16.5 13.8Z"
        fill="#d9b06a"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </>
  ),
  chart: (
    <>
      <rect
        x="4.5"
        y="13"
        width="3.5"
        height="6.8"
        rx="1"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.3"
      />
      <rect
        x="10.2"
        y="8.5"
        width="3.5"
        height="11.3"
        rx="1"
        fill="#ffbe55"
        stroke={INK}
        strokeWidth="1.3"
      />
      <rect
        x="16"
        y="4.5"
        width="3.5"
        height="15.3"
        rx="1"
        fill="#6ec8ff"
        stroke={INK}
        strokeWidth="1.3"
      />
    </>
  ),
  box: (
    <>
      <path
        d="M4.2 8.2L12 4.2L19.8 8.2V16.2L12 20.2L4.2 16.2Z"
        fill="#d9a15b"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M4.2 8.2L12 12L19.8 8.2M12 12V20.2" stroke={INK} strokeWidth="1.5" fill="none" />
    </>
  ),
  flag: (
    <>
      <path d="M6.5 4V20.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path
        d="M7.5 5H18.5L15.8 9.2L18.5 13.5H7.5Z"
        fill="#ff7b6b"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </>
  ),
  rocket: (
    <>
      <path
        d="M12 3.2C15.4 6.2 16.5 10 15.8 14.5H8.2C7.5 10 8.6 6.2 12 3.2Z"
        fill="#ffbe55"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="9.8" r="1.8" fill="#6ec8ff" stroke={INK} strokeWidth="1.2" />
      <path
        d="M8.5 14.5L6 17.5H9.5M15.5 14.5L18 17.5H14.5M12 16V20.2"
        stroke="#ff7b6b"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </>
  ),
  joystick: (
    <>
      <path
        d="M4.5 16.5H19.5V19.5H4.5Z"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 16.5V10.5" stroke="#d9b06a" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="7.5" r="3.2" fill="#ff7b6b" stroke={INK} strokeWidth="1.6" />
    </>
  ),
  map: (
    <>
      <path
        d="M3.8 6.2L9.2 4.2L14.8 6.2L20.2 4.2V17.8L14.8 19.8L9.2 17.8L3.8 19.8Z"
        fill="#e8cfa0"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M9.2 4.2V17.8M14.8 6.2V19.8" stroke="#9e6d36" strokeWidth="1.4" />
    </>
  ),
};

export function GameIcon({ name, size = 16, className = '' }: GameIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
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
