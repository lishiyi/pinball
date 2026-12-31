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

const INK = '#1d1026';

const SHELL_SHAPES: Record<ShellIconName, ReactNode> = {
  heart: (
    <path
      d="M12 20.4C11.5 20 3.2 14.3 3.2 8.4C3.2 5.4 5.5 3.3 8.2 3.3C9.9 3.3 11.2 4.1 12 5.4C12.8 4.1 14.1 3.3 15.8 3.3C18.5 3.3 20.8 5.4 20.8 8.4C20.8 14.3 12.5 20 12 20.4Z"
      fill="#ff5c77"
      stroke={INK}
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
  ),
  starCoin: (
    <>
      <circle cx="12" cy="12" r="9.2" fill="#ffbe44" stroke={INK} strokeWidth="1.7" />
      <circle cx="12" cy="12" r="6.6" fill="#ffe184" stroke="#b87416" strokeWidth="1.2" />
      <path
        d="M12 7.2L13.3 10.1L16.4 10.4L14 12.4L14.7 15.5L12 13.9L9.3 15.5L10 12.4L7.6 10.4L10.7 10.1Z"
        fill="#fff7d4"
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
  close: (
    <path
      d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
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
    </>
  ),
  sparkle: (
    <path
      d="M12 3L14.2 9.4L20.8 11.5L14.2 13.6L12 20L9.8 13.6L3.2 11.5L9.8 9.4Z"
      fill="#ffe082"
      stroke={INK}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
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
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 align-middle ${className}`}
    >
      {SHELL_SHAPES[name]}
    </svg>
  );
}
