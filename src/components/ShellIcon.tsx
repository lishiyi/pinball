import type { ReactNode } from 'react';

export type ShellIconName =
  | 'heart'
  | 'starCoin'
  | 'settings'
  | 'volumeOn'
  | 'volumeOff'
  | 'warn'
  | 'close'
  | 'chevronUp'
  | 'chevronDown'
  | 'crossbow'
  | 'sparkle';

const INK = '#1b0e24';

const SHELL_SHAPES: Record<ShellIconName, ReactNode> = {
  heart: (
    <>
      <path
        d="M16 27.4C15.3 26.8 4.4 19.2 4.4 11.4C4.4 7.4 7.4 4.6 11 4.6C13.2 4.6 15 5.8 16 7.4C17 5.8 18.8 4.6 21 4.6C24.6 4.6 27.6 7.4 27.6 11.4C27.6 19.2 16.7 26.8 16 27.4Z"
        fill="#ff5475"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M7.8 17.8C11 22.4 15.4 25.8 16 26.4C16.6 25.8 24.4 20.6 26.2 13.8C23.8 19.6 16.8 23.6 13.8 23C10.8 22.4 8.8 19.8 7.8 17.8Z"
        fill="#c22548"
        opacity="0.56"
      />
      <ellipse
        cx="9.8"
        cy="9.6"
        rx="2.4"
        ry="1.4"
        transform="rotate(-30 9.8 9.6)"
        fill="#ffffff"
        opacity="0.84"
      />
    </>
  ),
  starCoin: (
    <>
      <circle cx="16" cy="16" r="12" fill="#f5a828" stroke={INK} strokeWidth="1.7" />
      <circle cx="16" cy="16" r="9.4" fill="#ffe072" stroke="#b56c12" strokeWidth="1.3" />
      <path
        d="M9.8 21.6L21.6 9.8"
        stroke="#fff9de"
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.46"
      />
      <path
        d="M16 9L17.9 13.2L22.6 13.7L19 16.8L20.1 21.4L16 18.9L11.9 21.4L13 16.8L9.4 13.7L14.1 13.2Z"
        fill="#fff7d4"
        stroke="#9e5a0b"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </>
  ),
  settings: (
    <>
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
      <circle cx="16" cy="16" r="1.5" fill="#d9a14a" />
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
  close: (
    <path
      d="M8.6 8.6L23.4 23.4M23.4 8.6L8.6 23.4"
      stroke="currentColor"
      strokeWidth="3.1"
      strokeLinecap="round"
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
  crossbow: (
    <>
      <path
        d="M6.4 21.6C8.4 12.4 14.6 7.8 24.4 7.6"
        stroke="#e8b252"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M7.2 21.2L23.8 8.2M9.6 9.6L23.4 23.4"
        stroke="#fff3d6"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M21 6.4L26.8 5.2L25.6 11Z"
        fill="#ffbe44"
        stroke={INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </>
  ),
  sparkle: (
    <>
      <path
        d="M15.2 3.2L18.4 12L27.2 15.2L18.4 18.4L15.2 27.2L12 18.4L3.2 15.2L12 12Z"
        fill="#ffe078"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M15.2 4.6L18 12.2L25.6 15.2H15.2Z" fill="#fff9db" />
      <circle cx="25.2" cy="7.6" r="1.5" fill="#fff3bf" />
    </>
  ),
};

export function ShellIcon({
  name,
  size = 16,
  className = '',
}: {
  name: ShellIconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 align-middle ${className}`}
    >
      {SHELL_SHAPES[name]}
    </svg>
  );
}
