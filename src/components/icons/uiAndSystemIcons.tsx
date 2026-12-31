import type { ReactNode } from 'react';

const INK = '#1b0e24';

export const UI_AND_SYSTEM_ICONS = {
  settings: (
    <>
      {/* Sculpted brass cogwheel */}
      <path
        d="M13.6 3.6H18.4L19.2 7.2C20.2 7.6 21 8.1 21.8 8.8L25.2 7.6L27.6 11.6L24.8 14.2C25 15.2 25 16.8 24.8 17.8L27.6 20.4L25.2 24.4L21.8 23.2C21 23.9 20.2 24.4 19.2 24.8L18.4 28.4H13.6L12.8 24.8C11.8 24.4 11 23.9 10.2 23.2L6.8 24.4L4.4 20.4L7.2 17.8C7 16.8 7 15.2 7.2 14.2L4.4 11.6L6.8 7.6L10.2 8.8C11 8.1 11.8 7.6 12.8 7.2Z"
        fill="#f0be66"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle
        cx="16"
        cy="16"
        r="6.8"
        fill="none"
        stroke="#fff4cc"
        strokeWidth="1.2"
        opacity="0.65"
      />
      <circle cx="16" cy="16" r="4.2" fill="#2b1938" stroke={INK} strokeWidth="1.5" />
      <circle cx="16" cy="16" r="1.6" fill="#d9a14a" />
    </>
  ),

  play: (
    <>
      <path
        d="M9 6.2L25.4 16L9 25.8Z"
        fill="currentColor"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M11.4 9.6L20.8 15.2L11.4 16.2Z" fill="#ffffff" opacity="0.32" />
    </>
  ),

  pause: (
    <>
      <rect
        x="7.4"
        y="5.6"
        width="6.2"
        height="20.8"
        rx="2.2"
        fill="currentColor"
        stroke={INK}
        strokeWidth="1.6"
      />
      <rect
        x="18.4"
        y="5.6"
        width="6.2"
        height="20.8"
        rx="2.2"
        fill="currentColor"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path
        d="M9.6 8.6V17.4M20.6 8.6V17.4"
        stroke="#ffffff"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.4"
      />
    </>
  ),

  stop: (
    <>
      <rect
        x="7.4"
        y="7.4"
        width="17.2"
        height="17.2"
        rx="3.2"
        fill="currentColor"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path
        d="M10.4 10.4H19.4"
        stroke="#ffffff"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.35"
      />
    </>
  ),

  arrowRight: (
    <path
      d="M6 16H24.6M17.8 9.2L25 16L17.8 22.8"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),

  chevronUp: (
    <path
      d="M8.2 19.6L16 11.4L23.8 19.6"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),

  chevronDown: (
    <path
      d="M8.2 12.4L16 20.6L23.8 12.4"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),

  refresh: (
    <>
      <path
        d="M24.8 12A9.4 9.4 0 0 0 8.2 9.8M7.2 20A9.4 9.4 0 0 0 23.8 22.2"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M25.4 6.6V12.6H19.4M6.6 25.4V19.4H12.6"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),

  check: (
    <path
      d="M6.8 16.8L13.2 23L25.4 9.6"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),

  close: (
    <path
      d="M8.6 8.6L23.4 23.4M23.4 8.6L8.6 23.4"
      stroke="currentColor"
      strokeWidth="3.1"
      strokeLinecap="round"
    />
  ),

  info: (
    <>
      <circle cx="16" cy="16" r="11.8" fill="#ffbe44" stroke={INK} strokeWidth="1.7" />
      <circle cx="16" cy="16" r="9.2" fill="#ffe285" />
      <path
        d="M9.6 11.2A7.8 7.8 0 0 1 19.6 8.6"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.72"
      />
      <circle cx="16" cy="10.8" r="1.7" fill={INK} />
      <path d="M16 14.8V21.8" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
    </>
  ),

  warn: (
    <>
      <path
        d="M16 4.4L28.2 26H3.8Z"
        fill="#ff874d"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M16 8.2L24.8 23.8H7.2Z" fill="#ffd27a" opacity="0.65" />
      <path d="M16 12.6V18.4" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="16" cy="22.2" r="1.6" fill={INK} />
    </>
  ),

  lock: (
    <>
      <path
        d="M10.6 14V10.4A5.4 5.4 0 0 1 21.4 10.4V14"
        stroke={INK}
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      <path
        d="M10.6 14V10.4A5.4 5.4 0 0 1 21.4 10.4V14"
        stroke="#e8c070"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <rect
        x="7.2"
        y="13.6"
        width="17.6"
        height="13.4"
        rx="3.2"
        fill="#d99f42"
        stroke={INK}
        strokeWidth="1.7"
      />
      <path
        d="M9.6 16H22.4"
        stroke="#fff0b8"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.7"
      />
      <circle cx="16" cy="19.4" r="2.1" fill={INK} />
      <path d="M16 20.6V23.8" stroke={INK} strokeWidth="2" strokeLinecap="round" />
    </>
  ),

  trash: (
    <>
      <path
        d="M6.4 9.2H25.6M12 9.2V6.4C12 5.4 12.8 4.8 13.8 4.8H18.2C19.2 4.8 20 5.4 20 6.4V9.2"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M8.8 9.2L10.4 26.2H21.6L23.2 9.2Z"
        fill="#ff786b"
        fillOpacity="0.32"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M13.2 13.6V22.2M18.8 13.6V22.2"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.85"
      />
    </>
  ),

  clipboard: (
    <>
      <rect
        x="7.2"
        y="6"
        width="17.6"
        height="21.6"
        rx="2.8"
        fill="#ebd2a0"
        stroke={INK}
        strokeWidth="1.7"
      />
      <rect x="9.6" y="8.8" width="12.8" height="16.2" rx="1.4" fill="#fff7e6" />
      <rect
        x="11.8"
        y="3.8"
        width="8.4"
        height="4.4"
        rx="1.4"
        fill="#d99f42"
        stroke={INK}
        strokeWidth="1.5"
      />
      <path
        d="M12 13.8H20M12 17.6H18.4M12 21.4H16.8"
        stroke="#6b4528"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </>
  ),

  phone: (
    <>
      <rect
        x="8.6"
        y="3.8"
        width="14.8"
        height="24.4"
        rx="3.4"
        fill="#e8ba66"
        stroke={INK}
        strokeWidth="1.7"
      />
      <rect
        x="10.8"
        y="6.8"
        width="10.4"
        height="15.4"
        rx="1.5"
        fill="#241536"
        stroke={INK}
        strokeWidth="1.1"
      />
      <path
        d="M12.4 9.6L16.2 8.2M12.4 13.4L19.4 10.6"
        stroke="#6ec8ff"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.7"
      />
      <circle cx="16" cy="25" r="1.4" fill={INK} />
    </>
  ),

  search: (
    <>
      <path d="M20.2 20.2L26.6 26.6" stroke={INK} strokeWidth="5.4" strokeLinecap="round" />
      <path d="M20.2 20.2L26.6 26.6" stroke="#e8ba66" strokeWidth="3" strokeLinecap="round" />
      <circle
        cx="14.2"
        cy="14.2"
        r="8"
        fill="#78d4ff"
        fillOpacity="0.45"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      <path
        d="M10.4 11.4A4.8 4.8 0 0 1 15.8 9.6"
        stroke="#ffffff"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </>
  ),

  wrench: (
    <>
      <path
        d="M19.8 5.6A6.2 6.2 0 0 0 12.6 13.6L5.8 20.4A2.5 2.5 0 0 0 9.4 24L16.2 17.2A6.2 6.2 0 0 0 24.2 10L20.6 13.6L17.8 10.8L21.4 7.2Z"
        fill="#e6ba6c"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M8.6 21.4L14.8 15.2"
        stroke="#fff4cc"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.75"
      />
    </>
  ),

  volumeOn: (
    <>
      <path
        d="M5.4 12.4H11L17.8 6.8V25.2L11 19.6H5.4Z"
        fill="currentColor"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M8 14.6V17.4"
        stroke="#ffffff"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.4"
      />
      <path
        d="M21.4 12.2C23.2 14 23.2 18 21.4 19.8M24.6 9.2C27.6 12.4 27.6 19.6 24.6 22.8"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </>
  ),

  volumeOff: (
    <>
      <path
        d="M5.4 12.4H11L17.8 6.8V25.2L11 19.6H5.4Z"
        fill="currentColor"
        opacity="0.72"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M21.2 12.4L27.2 19.6M27.2 12.4L21.2 19.6"
        stroke="#ff6e68"
        strokeWidth="2.7"
        strokeLinecap="round"
      />
    </>
  ),

  music: (
    <>
      <path
        d="M12.4 23V8.6L24.8 6.2V20.4"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M12.4 12.2L24.8 9.8" stroke="currentColor" strokeWidth="2" />
      <ellipse
        cx="9.6"
        cy="23.4"
        rx="3.4"
        ry="2.8"
        transform="rotate(-18 9.6 23.4)"
        fill="#ffbe44"
        stroke={INK}
        strokeWidth="1.5"
      />
      <ellipse
        cx="22"
        cy="20.8"
        rx="3.4"
        ry="2.8"
        transform="rotate(-18 22 20.8)"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.5"
      />
      <circle cx="8.8" cy="22.6" r="0.8" fill="#fff7d4" />
      <circle cx="21.2" cy="20" r="0.8" fill="#e6fff5" />
    </>
  ),

  bell: (
    <>
      <circle cx="16" cy="5.4" r="1.8" fill="#ffd878" stroke={INK} strokeWidth="1.2" />
      <path
        d="M16 6.8C11.4 6.8 8.8 10.2 8.8 14.8V19.6L6.2 22.8H25.8L23.2 19.6V14.8C23.2 10.2 20.6 6.8 16 6.8Z"
        fill="#ffd254"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M11.6 10.8C11 12.4 10.8 14.4 10.8 16.8"
        stroke="#fff7d6"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="16" cy="25.2" r="2.4" fill="#d98b24" stroke={INK} strokeWidth="1.4" />
    </>
  ),

  oneHand: (
    <>
      <rect
        x="9.2"
        y="4.6"
        width="13.6"
        height="22.8"
        rx="3.4"
        fill="#6ec8ff"
        fillOpacity="0.35"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <circle cx="16" cy="16" r="3.6" fill="#6ec8ff" stroke={INK} strokeWidth="1.4" />
      <path
        d="M12.6 8.4H19.4"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.65"
      />
    </>
  ),

  twoHands: (
    <>
      <rect
        x="4.8"
        y="7"
        width="9.6"
        height="18"
        rx="2.8"
        fill="#ffbe55"
        fillOpacity="0.45"
        stroke="currentColor"
        strokeWidth="2"
      />
      <rect
        x="17.6"
        y="7"
        width="9.6"
        height="18"
        rx="2.8"
        fill="#ffbe55"
        fillOpacity="0.45"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="9.6" cy="16" r="2" fill="#ffe599" />
      <circle cx="22.4" cy="16" r="2" fill="#ffe599" />
    </>
  ),

  camera: (
    <>
      <rect
        x="4.4"
        y="8.8"
        width="17.6"
        height="14.4"
        rx="3"
        fill="#a879f5"
        stroke={INK}
        strokeWidth="1.7"
      />
      <path
        d="M22 13.4L28 10V22L22 18.6Z"
        fill="#e8ba66"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12.6" cy="16" r="3.6" fill="#241536" stroke="#ffe599" strokeWidth="1.3" />
      <circle cx="11.6" cy="15" r="1.1" fill="#8ce0ff" />
    </>
  ),

  chart: (
    <>
      <rect
        x="5.4"
        y="17.4"
        width="5.2"
        height="9.4"
        rx="1.4"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.5"
      />
      <rect
        x="13.4"
        y="11.4"
        width="5.2"
        height="15.4"
        rx="1.4"
        fill="#ffbe44"
        stroke={INK}
        strokeWidth="1.5"
      />
      <rect
        x="21.4"
        y="5.8"
        width="5.2"
        height="21"
        rx="1.4"
        fill="#6ec8ff"
        stroke={INK}
        strokeWidth="1.5"
      />
      <path
        d="M7.2 19.6V24.6M15.2 13.6V24.6M23.2 8V24.6"
        stroke="#ffffff"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.55"
      />
    </>
  ),
} satisfies Record<string, ReactNode>;
