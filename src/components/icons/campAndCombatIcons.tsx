import type { ReactNode } from 'react';

const INK = '#1b0e24';

export const CAMP_AND_COMBAT_ICONS = {
  camp: (
    <>
      {/* Ground line */}
      <path d="M3 26.5H29" stroke="#c89a52" strokeWidth="2.2" strokeLinecap="round" />
      {/* Tent poles crossed at apex */}
      <path
        d="M13.2 4L18.8 9.2M18.8 4L13.2 9.2"
        stroke="#ffd87a"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Tent canvas body */}
      <path
        d="M4.6 26L16 7L27.4 26Z"
        fill="#f09b48"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Striped sunlit panel & shaded right slope */}
      <path d="M16 7L20.8 26H11.2Z" fill="#ffd47a" opacity="0.55" />
      <path d="M16 7L27.4 26H21.2Z" fill="#c76926" opacity="0.5" />
      {/* Rolled tent doorway flaps */}
      <path
        d="M12.2 26L16 17L19.8 26Z"
        fill="#2b1736"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M12 26C10.8 23.6 11.4 20.6 13.6 18.8M20 26C21.2 23.6 20.6 20.6 18.4 18.8"
        stroke="#ffe7ad"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* Little campfire glow inside */}
      <circle cx="16" cy="24" r="1.4" fill="#ff9e4a" />
      <circle cx="25.5" cy="8.5" r="1.2" fill="#ffe694" />
    </>
  ),

  tent: (
    <>
      <path d="M3 26.5H29" stroke="#d9b06a" strokeWidth="2.2" strokeLinecap="round" />
      {/* Pennant flag on apex */}
      <path d="M16 3.5V7.5" stroke="#ffd87a" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M16 3.8L21.5 5.4L16 7Z"
        fill="#ff6e85"
        stroke={INK}
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {/* Striped storybook pavilion tent */}
      <path
        d="M4.8 26L16 7.5L27.2 26Z"
        fill="#ff9666"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M16 7.5L21 26H11Z" fill="#ffe28a" opacity="0.6" />
      <path d="M16 7.5L27.2 26H21.6Z" fill="#d45e38" opacity="0.45" />
      {/* Doorway */}
      <path
        d="M12.6 26L16 17.6L19.4 26Z"
        fill="#2b1736"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M10.4 16.5H21.6"
        stroke="#fff0c2"
        strokeWidth="1.2"
        strokeDasharray="2 2"
        opacity="0.7"
      />
    </>
  ),

  pokedex: (
    <>
      {/* Leather-bound storybook grimoire */}
      <rect
        x="5.5"
        y="4.2"
        width="21"
        height="23.6"
        rx="3.4"
        fill="#7c52bd"
        stroke={INK}
        strokeWidth="1.7"
      />
      <path
        d="M22.5 4.6H24.6C25.6 4.6 26.2 5.4 26.2 6.4V25.6C26.2 26.6 25.6 27.4 24.6 27.4H22.5Z"
        fill="#52318c"
        opacity="0.65"
      />
      {/* Spine band & brass corner clasps */}
      <rect
        x="5.5"
        y="4.2"
        width="5.2"
        height="23.6"
        rx="2"
        fill="#5d3999"
        stroke={INK}
        strokeWidth="1.5"
      />
      <path d="M10.7 4.2V27.8" stroke="#ffd87a" strokeWidth="1.6" />
      <path
        d="M22.4 4.8H25.8V8.2M22.4 27.2H25.8V23.8"
        stroke="#ffd87a"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Gilded paw/creature emblem medallion */}
      <circle cx="18.6" cy="14" r="4.8" fill="#ffbe44" stroke={INK} strokeWidth="1.5" />
      <circle cx="18.6" cy="14" r="3.2" fill="#ffe899" />
      <path
        d="M18.6 11.4L19.4 13.1L21.2 13.4L19.9 14.6L20.2 16.4L18.6 15.5L17 16.4L17.3 14.6L16 13.4L17.8 13.1Z"
        fill="#ff7452"
      />
      {/* Embossed title lines */}
      <path
        d="M14.4 22H22.8M15.8 24.6H21.4"
        stroke="#fff3d6"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.88"
      />
    </>
  ),

  squad: (
    <>
      {/* Heraldic kite shield */}
      <path
        d="M16 3.5L26 7.8V16C26 22 21.8 26.4 16 28.5C10.2 26.4 6 22 6 16V7.8Z"
        fill="#4eb5e8"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Beveled gold border & right shade */}
      <path
        d="M16 5.8L23.8 9.2V15.8C23.8 20.6 20.5 24.2 16 26V5.8Z"
        fill="#246ea8"
        opacity="0.58"
      />
      <path
        d="M16 5.6L24 9V15.8C24 20.8 20.6 24.4 16 26.2C11.4 24.4 8 20.8 8 15.8V9Z"
        stroke="#ffe596"
        strokeWidth="1.3"
        fill="none"
      />
      {/* Embossed gold crest star */}
      <path
        d="M16 9.8L17.8 13.6L22 14.1L18.9 16.9L19.7 21L16 19L12.3 21L13.1 16.9L10 14.1L14.2 13.6Z"
        fill="#ffe078"
        stroke={INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="15.3" cy="14.6" r="1" fill="#ffffff" opacity="0.85" />
    </>
  ),

  shield: (
    <>
      <path
        d="M16 3.5L25.6 7.6V16C25.6 21.8 21.5 26.2 16 28.4C10.5 26.2 6.4 21.8 6.4 16V7.6Z"
        fill="#4cc99a"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M16 5.6L23.6 8.8V15.8C23.6 20.6 20.4 24.2 16 26V5.6Z"
        fill="#228561"
        opacity="0.52"
      />
      <path
        d="M9.6 10.6C11.4 9 13.8 8 16 7.6"
        stroke="#c8ffe9"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M11.4 15.6L14.6 19L21.2 12"
        stroke={INK}
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.4 15.6L14.6 19L21.2 12"
        stroke="#fff8db"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),

  sword: (
    <>
      {/* Left crossed blade */}
      <path
        d="M5.6 5.6L11.2 8.2L20.4 17.4L17.4 20.4L8.2 11.2Z"
        fill="#c9dcf5"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M7.6 7.6L18.4 18.4" stroke="#7c98bf" strokeWidth="1.1" strokeLinecap="round" />
      {/* Right crossed blade (foreground) */}
      <path
        d="M26.4 5.6L23.8 11.2L14.6 20.4L11.6 17.4L20.8 8.2Z"
        fill="#edf5ff"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M24.4 7.6L13.6 18.4" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" />
      {/* Brass crossguards */}
      <path
        d="M9.6 18.4L14.4 23.2M22.4 18.4L17.6 23.2"
        stroke={INK}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M9.6 18.4L14.4 23.2M22.4 18.4L17.6 23.2"
        stroke="#ffbe44"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Leather grips & pommels */}
      <path
        d="M7.4 24.6L11.4 20.6M24.6 24.6L20.6 20.6"
        stroke="#8c5024"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="6.8" cy="25.2" r="2" fill="#ffd978" stroke={INK} strokeWidth="1.2" />
      <circle cx="25.2" cy="25.2" r="2" fill="#ffd978" stroke={INK} strokeWidth="1.2" />
    </>
  ),

  crown: (
    <>
      {/* Velvet dome behind peaks */}
      <path
        d="M7.5 21.6C8.8 15 12 13 16 13C20 13 23.2 15 24.5 21.6Z"
        fill="#a82d4c"
        stroke={INK}
        strokeWidth="1.3"
      />
      {/* Sculpted gold crown body */}
      <path
        d="M4.6 22.8L6.4 10.2L11.8 15.4L16 7.4L20.2 15.4L25.6 10.2L27.4 22.8Z"
        fill="#ffd257"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M16 8L20.2 15.4L25.4 10.6L27 22.4H16Z" fill="#e09a26" opacity="0.55" />
      {/* Base band */}
      <rect
        x="5.4"
        y="21.8"
        width="21.2"
        height="4"
        rx="1.6"
        fill="#e89e2c"
        stroke={INK}
        strokeWidth="1.5"
      />
      <path
        d="M8.2 23.6H23.8"
        stroke="#fff4c4"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.75"
      />
      {/* Finial pearls & center ruby */}
      <circle cx="6.4" cy="9.4" r="1.6" fill="#fff0b8" stroke={INK} strokeWidth="1.1" />
      <circle cx="16" cy="6.4" r="1.9" fill="#fff0b8" stroke={INK} strokeWidth="1.1" />
      <circle cx="25.6" cy="9.4" r="1.6" fill="#fff0b8" stroke={INK} strokeWidth="1.1" />
      <polygon
        points="16,14 18.4,17.2 16,20.2 13.6,17.2"
        fill="#ff4d72"
        stroke={INK}
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <circle cx="15.4" cy="16.4" r="0.7" fill="#ffffff" />
      <circle cx="10.2" cy="18.8" r="1.1" fill="#6ec8ff" />
      <circle cx="21.8" cy="18.8" r="1.1" fill="#6ec8ff" />
    </>
  ),

  sparkle: (
    <>
      {/* Primary faceted 4-point star */}
      <path
        d="M15.2 3.2L18.4 12L27.2 15.2L18.4 18.4L15.2 27.2L12 18.4L3.2 15.2L12 12Z"
        fill="#ffe078"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M15.2 4.6L18 12.2L25.6 15.2H15.2Z" fill="#fff9db" />
      <path d="M15.2 15.2H25.6L18 18.2L15.2 25.8Z" fill="#f0a832" opacity="0.55" />
      {/* Secondary twinkle */}
      <path
        d="M25.4 4.2L26.3 6.7L28.8 7.6L26.3 8.5L25.4 11L24.5 8.5L22 7.6L24.5 6.7Z"
        fill="#fff3bf"
        stroke={INK}
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <circle cx="7" cy="24.2" r="1.4" fill="#ffe899" />
    </>
  ),

  /* Camp Choice #3: 强化技能 +1 — Rich beveled arcane power bolt with sparkles */
  bolt: (
    <>
      {/* Ambient arcane energy glow ring */}
      <circle cx="16" cy="16" r="10.5" fill="#6ec8ff" fillOpacity="0.18" />
      {/* Dynamic sculpted lightning bolt */}
      <path
        d="M18.6 3L7.2 16.6H14.8L12.6 29L24.8 14.4H17.2Z"
        fill="#ffd648"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Lower amber bevel facet */}
      <path d="M17.2 14.4H24.2L13.2 27.6L15.4 16.6H17.2Z" fill="#f29422" opacity="0.65" />
      {/* White-hot inner core highlight */}
      <path d="M17.6 5.6L10.4 15.2H15.6L14.4 22.8L21.4 15.4H16.2Z" fill="#fffbe0" opacity="0.88" />
      {/* Electric crackle arcs & skill-up stars */}
      <path
        d="M5.4 10.4L7.8 9.2L6.8 6.8M26.6 21.4L24.2 22.6L25.2 25"
        stroke="#8ce0ff"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M25.6 5L26.3 6.8L28.1 7.5L26.3 8.2L25.6 10L24.9 8.2L23.1 7.5L24.9 6.8Z"
        fill="#fff3bd"
      />
      <circle cx="7.4" cy="24.2" r="1.3" fill="#ffe680" />
    </>
  ),

  heart: (
    <>
      <path
        d="M16 27.4C15.3 26.8 4.4 19.2 4.4 11.4C4.4 7.4 7.4 4.6 11 4.6C13.2 4.6 15 5.8 16 7.4C17 5.8 18.8 4.6 21 4.6C24.6 4.6 27.6 7.4 27.6 11.4C27.6 19.2 16.7 26.8 16 27.4Z"
        fill="#ff5475"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Deep ruby bottom crescent shade */}
      <path
        d="M7.6 17.6C10.8 22.4 15.4 26 16 26.4C16.6 26 24.4 20.6 26.4 13.6C24 19.6 16.8 23.6 13.8 23C10.8 22.4 8.8 19.8 7.6 17.6Z"
        fill="#c22548"
        opacity="0.58"
      />
      {/* Glossy double specular highlights */}
      <ellipse
        cx="9.8"
        cy="9.6"
        rx="2.5"
        ry="1.45"
        transform="rotate(-30 9.8 9.6)"
        fill="#ffffff"
        opacity="0.82"
      />
      <circle cx="7.6" cy="13.2" r="1.05" fill="#ffd4df" opacity="0.85" />
    </>
  ),

  captureHeart: (
    <>
      {/* Outer dashed magic capture ring with 4 cardinal pips */}
      <circle cx="16" cy="16" r="12.2" stroke="#ff85c0" strokeWidth="1.8" strokeDasharray="5 3" />
      <circle cx="16" cy="3.8" r="1.5" fill="#ffe694" stroke={INK} strokeWidth="0.9" />
      <circle cx="16" cy="28.2" r="1.5" fill="#ffe694" stroke={INK} strokeWidth="0.9" />
      <circle cx="3.8" cy="16" r="1.5" fill="#ffe694" stroke={INK} strokeWidth="0.9" />
      <circle cx="28.2" cy="16" r="1.5" fill="#ffe694" stroke={INK} strokeWidth="0.9" />
      {/* Inner faceted pink heart */}
      <path
        d="M16 23.4C15.5 23 8.8 18.2 8.8 13.4C8.8 10.8 10.7 9 13 9C14.4 9 15.4 9.7 16 10.8C16.6 9.7 17.6 9 19 9C21.3 9 23.2 10.8 23.2 13.4C23.2 18.2 16.5 23 16 23.4Z"
        fill="#ff6eb2"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M11.6 17.8C13.6 20.6 15.6 22.4 16 22.7C16.4 22.4 21.2 19 22.4 14.8C20.4 18.4 16 20.6 11.6 17.8Z"
        fill="#cc327c"
        opacity="0.5"
      />
      <ellipse
        cx="12.2"
        cy="12.2"
        rx="1.6"
        ry="0.95"
        transform="rotate(-28 12.2 12.2)"
        fill="#ffffff"
        opacity="0.88"
      />
    </>
  ),

  starCoin: (
    <>
      <circle cx="16" cy="16" r="12" fill="#f5a828" stroke={INK} strokeWidth="1.7" />
      <circle cx="16" cy="16" r="9.4" fill="#ffe072" stroke="#b56c12" strokeWidth="1.3" />
      {/* Metallic diagonal sheen */}
      <path
        d="M9.8 21.6L21.6 9.8"
        stroke="#fff9de"
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.48"
      />
      {/* Embossed 5-point star */}
      <path
        d="M16 9L17.9 13.2L22.6 13.7L19 16.8L20.1 21.4L16 18.9L11.9 21.4L13 16.8L9.4 13.7L14.1 13.2Z"
        fill="#fff7d4"
        stroke="#9e5a0b"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path d="M16 9.8V18.4L19.6 20.6L18.6 16.6L21.8 14L17.6 13.5Z" fill="#f5ae32" opacity="0.42" />
    </>
  ),

  candy: (
    <>
      {/* Crimped pastel candy wrapper tails */}
      <path
        d="M4.2 8.4L10.6 11.8L8.4 15.6L3.6 12.2L6.2 10.6Z"
        fill="#ff8ec8"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M27.8 23.6L21.4 20.2L23.6 16.4L28.4 19.8L25.8 21.4Z"
        fill="#ff8ec8"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Swirled bonbon body */}
      <circle cx="16" cy="16" r="7.4" fill="#ff5ca4" stroke={INK} strokeWidth="1.6" />
      <path
        d="M10.8 20.4A7 7 0 0 0 22.6 12.6A7.4 7.4 0 0 1 10.8 20.4Z"
        fill="#c72b72"
        opacity="0.52"
      />
      {/* Cream & mint candy stripes */}
      <path
        d="M11.6 12.4C13.8 10.6 17.6 11.2 19.6 13.4M12.4 18.6C14.6 20.4 18.2 19.8 20.2 17.6"
        stroke="#fff3f9"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M11 15.6C13.8 14.2 18.2 14.2 21 15.6"
        stroke="#ffe58f"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.88"
      />
      <ellipse
        cx="13.2"
        cy="11.8"
        rx="1.6"
        ry="0.9"
        transform="rotate(-25 13.2 11.8)"
        fill="#ffffff"
        opacity="0.85"
      />
    </>
  ),

  trophy: (
    <>
      {/* Curved ornate handles */}
      <path
        d="M9.4 8.2H5.6C5.6 13.2 7.2 16.2 10.2 16.8M22.6 8.2H26.4C26.4 13.2 24.8 16.2 21.8 16.8"
        stroke={INK}
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M9.4 8.2H5.6C5.6 13.2 7.2 16.2 10.2 16.8M22.6 8.2H26.4C26.4 13.2 24.8 16.2 21.8 16.8"
        stroke="#f5b841"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* Stepped pedestal base */}
      <path d="M16 19.4V23.4" stroke={INK} strokeWidth="4.2" strokeLinecap="round" />
      <path d="M16 19.4V23.4" stroke="#e09a26" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M10.4 24.6H21.6L22.8 27.6H9.2Z"
        fill="#d98b24"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <rect
        x="11.8"
        y="23"
        width="8.4"
        height="2"
        rx="0.8"
        fill="#ffd978"
        stroke={INK}
        strokeWidth="1.2"
      />
      {/* Chalice cup */}
      <path
        d="M8.8 5.4H23.2V13C23.2 17.2 20 20.2 16 20.2C12 20.2 8.8 17.2 8.8 13Z"
        fill="#ffd254"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M16 5.8H22.6V13C22.6 16.8 19.8 19.6 16 19.8Z" fill="#df9322" opacity="0.52" />
      <path
        d="M11.4 8.4V13.4C11.4 15.2 12.2 16.6 13.4 17.4"
        stroke="#fff7d6"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      {/* Center emblem star */}
      <path
        d="M16 8.8L17 11L19.4 11.3L17.6 12.8L18.1 15.2L16 14L13.9 15.2L14.4 12.8L12.6 11.3L15 11Z"
        fill="#fff7d4"
        stroke="#9e5a0b"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </>
  ),

  target: (
    <>
      <circle cx="16" cy="16" r="11.6" fill="#ff685c" stroke={INK} strokeWidth="1.7" />
      <circle cx="16" cy="16" r="8.2" fill="#fff5e4" stroke={INK} strokeWidth="1.3" />
      <circle cx="16" cy="16" r="4.8" fill="#ff5454" stroke={INK} strokeWidth="1.2" />
      <circle cx="16" cy="16" r="1.9" fill="#ffe078" />
      {/* Dart arrow stuck in bullseye */}
      <path d="M17.2 14.8L26.2 5.8" stroke={INK} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M17.2 14.8L26.2 5.8" stroke="#ffe599" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M24 5.2L27.4 4.6L26.8 8L24.8 7.2Z"
        fill="#5bd1a4"
        stroke={INK}
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </>
  ),

  /* Camp Choice #2: 营地孵蛋 — Warm spotted monster egg nestled in golden straw nest with sparkle */
  egg: (
    <>
      {/* Cozy woven straw nest base */}
      <path
        d="M5.4 21.8C6.6 26.2 10.6 28.4 16 28.4C21.4 28.4 25.4 26.2 26.6 21.8C23.8 23.6 8.2 23.6 5.4 21.8Z"
        fill="#c9853b"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M8.6 24.4L13.2 26.2M18.6 26.2L23.4 24.4M12.6 27.2H19.4"
        stroke="#ffe09e"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.75"
      />
      {/* Plump 3D egg shell */}
      <path
        d="M16 4C10.8 4 7.6 11.4 7.6 17.6C7.6 22.4 11.2 25.4 16 25.4C20.8 25.4 24.4 22.4 24.4 17.6C24.4 11.4 21.2 4 16 4Z"
        fill="#fff2d6"
        stroke={INK}
        strokeWidth="1.7"
      />
      {/* Warm peach shading along right-bottom curve */}
      <path
        d="M18.2 5.4C21.2 8.2 23.4 13 23.4 17.6C23.4 21.8 20.4 24.6 16 24.6C14 24.6 12.2 24 10.8 23C16.2 23.2 20.8 19.8 21 13.8C21.1 10.4 20 7.4 18.2 5.4Z"
        fill="#f0c892"
        opacity="0.65"
      />
      {/* Organic pastel creature spots */}
      <ellipse
        cx="12.2"
        cy="14.8"
        rx="2.4"
        ry="2"
        transform="rotate(-18 12.2 14.8)"
        fill="#5bd1a4"
        stroke="#2c8c66"
        strokeWidth="0.9"
      />
      <ellipse
        cx="19.6"
        cy="18.6"
        rx="2.6"
        ry="2.2"
        transform="rotate(20 19.6 18.6)"
        fill="#ffbe55"
        stroke="#bd7b1e"
        strokeWidth="0.9"
      />
      <circle cx="17.8" cy="10.8" r="1.7" fill="#ff7eb6" stroke="#b83b72" strokeWidth="0.9" />
      <circle cx="13.4" cy="20.4" r="1.3" fill="#6ec8ff" />
      {/* Glossy shell specular highlight */}
      <ellipse
        cx="12.2"
        cy="9.4"
        rx="1.5"
        ry="2.8"
        transform="rotate(22 12.2 9.4)"
        fill="#ffffff"
        opacity="0.88"
      />
      {/* Hatch sparkle */}
      <path
        d="M26.2 5.4L26.9 7.2L28.7 7.9L26.9 8.6L26.2 10.4L25.5 8.6L23.7 7.9L25.5 7.2Z"
        fill="#ffe680"
      />
    </>
  ),

  campfire: (
    <>
      {/* Stone firepit pebbles */}
      <ellipse cx="7.4" cy="25.6" rx="2.6" ry="1.8" fill="#8b7d94" stroke={INK} strokeWidth="1.3" />
      <ellipse
        cx="24.6"
        cy="25.6"
        rx="2.6"
        ry="1.8"
        fill="#8b7d94"
        stroke={INK}
        strokeWidth="1.3"
      />
      {/* Crossed timber logs with end-grain rings */}
      <path d="M6.4 26.8L25.6 22.2" stroke={INK} strokeWidth="5.4" strokeLinecap="round" />
      <path d="M6.4 26.8L25.6 22.2" stroke="#a66432" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M25.6 26.8L6.4 22.2" stroke={INK} strokeWidth="5.4" strokeLinecap="round" />
      <path d="M25.6 26.8L6.4 22.2" stroke="#c97e42" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="25.2" cy="26.6" r="1.2" fill="#f0c892" />
      {/* 3-tone dancing campfire flames */}
      <path
        d="M16 3.4C20.6 8.2 23.4 12.4 23.4 16.8C23.4 20.8 20.2 23.4 16 23.4C11.8 23.4 8.6 20.8 8.6 16.8C8.6 13.6 10.4 11 12.2 9C12.4 11.4 13.6 12.4 14.2 12.6C13.4 8.8 14.4 5.8 16 3.4Z"
        fill="#ff683b"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 10.2C18.8 13.2 20.2 15.6 20.2 18C20.2 20.6 18.4 22.4 16 22.4C13.6 22.4 11.8 20.6 11.8 18C11.8 15.6 13.4 13.2 16 10.2Z"
        fill="#ffbe42"
      />
      <path
        d="M16 15.2C17.4 16.8 18 18.2 18 19.4C18 20.8 17.1 21.8 16 21.8C14.9 21.8 14 20.8 14 19.4C14 18.2 14.6 16.8 16 15.2Z"
        fill="#fff8d6"
      />
      {/* Rising glowing embers */}
      <circle cx="9.2" cy="7.6" r="1.3" fill="#ffe078" />
      <circle cx="23.4" cy="8.8" r="1.1" fill="#ff9e52" />
    </>
  ),

  /* Camp Choice #1: 烤棉花糖 — Wooden skewer with chubby toasted marshmallow cylinder + caramel crust + cozy steam */
  marshmallow: (
    <>
      {/* Wooden roasting skewer stick */}
      <path d="M4.2 27.6L16.2 15.6" stroke={INK} strokeWidth="4.4" strokeLinecap="round" />
      <path d="M4.2 27.6L16.2 15.6" stroke="#c98d48" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M23.4 8.4L26.8 5" stroke={INK} strokeWidth="3.8" strokeLinecap="round" />
      <path d="M23.4 8.4L26.8 5" stroke="#d9a15b" strokeWidth="1.9" strokeLinecap="round" />
      {/* Chubby 3D cylindrical marshmallow rotated on skewer */}
      <g transform="rotate(-42 18.4 13.4)">
        {/* Marshmallow body */}
        <rect
          x="11.4"
          y="7.6"
          width="14"
          height="11.6"
          rx="4.2"
          fill="#fff7ea"
          stroke={INK}
          strokeWidth="1.6"
        />
        {/* Warm toasted caramel top/bottom crust */}
        <path
          d="M12.2 15.4C14.6 16.8 22.2 16.8 24.6 15.4V16.2C24.6 17.8 23.2 19 21.4 19H15.4C13.6 19 12.2 17.8 12.2 16.2Z"
          fill="#e69e54"
          opacity="0.72"
        />
        {/* Golden toasted grill spots */}
        <ellipse cx="16.4" cy="11.8" rx="2.6" ry="1.3" fill="#f0a856" opacity="0.78" />
        <ellipse cx="21.4" cy="14.2" rx="2" ry="1.1" fill="#d98236" opacity="0.7" />
        {/* Fluffy cream end-face oval */}
        <ellipse
          cx="13.4"
          cy="13.4"
          rx="2.2"
          ry="4.4"
          fill="#ffe8cc"
          stroke={INK}
          strokeWidth="1.2"
        />
        {/* Specular puffy sheen */}
        <path d="M16.4 9.6H22.2" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      {/* Cozy curling warm aroma wisps */}
      <path
        d="M7.6 12.6C6.8 10.6 8.8 9.2 8.2 7.2"
        stroke="#ffb380"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M11.6 8.4C11 6.8 12.8 5.6 12.2 4"
        stroke="#ffe099"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Tiny campfire glow ember below */}
      <circle cx="24.2" cy="23.4" r="1.6" fill="#ff844b" />
      <circle cx="20.4" cy="26.2" r="1.1" fill="#ffe078" />
    </>
  ),

  paw: (
    <>
      {/* 4 plump toe beans */}
      <ellipse
        cx="7.4"
        cy="14.2"
        rx="3"
        ry="3.6"
        transform="rotate(-18 7.4 14.2)"
        fill="#ffcf78"
        stroke={INK}
        strokeWidth="1.5"
      />
      <ellipse
        cx="13"
        cy="8.8"
        rx="3"
        ry="3.8"
        transform="rotate(-6 13 8.8)"
        fill="#ffd885"
        stroke={INK}
        strokeWidth="1.5"
      />
      <ellipse
        cx="19"
        cy="8.8"
        rx="3"
        ry="3.8"
        transform="rotate(6 19 8.8)"
        fill="#ffd885"
        stroke={INK}
        strokeWidth="1.5"
      />
      <ellipse
        cx="24.6"
        cy="14.2"
        rx="3"
        ry="3.6"
        transform="rotate(18 24.6 14.2)"
        fill="#ffcf78"
        stroke={INK}
        strokeWidth="1.5"
      />
      {/* Main cushioned palm pad */}
      <path
        d="M9.4 21.8C9.4 17.8 12.4 15.2 16 15.2C19.6 15.2 22.6 17.8 22.6 21.8C22.6 24.8 20.2 26.6 16 26.6C11.8 26.6 9.4 24.8 9.4 21.8Z"
        fill="#ffba42"
        stroke={INK}
        strokeWidth="1.6"
      />
      {/* Pink inner toe-bean highlights */}
      <ellipse cx="16" cy="21.4" rx="4.2" ry="3" fill="#ff8fb8" opacity="0.72" />
      <circle cx="13" cy="8.4" r="1.1" fill="#fff5d6" />
      <circle cx="19" cy="8.4" r="1.1" fill="#fff5d6" />
      <ellipse
        cx="14.2"
        cy="19.6"
        rx="1.6"
        ry="0.9"
        transform="rotate(-15 14.2 19.6)"
        fill="#ffffff"
        opacity="0.75"
      />
    </>
  ),

  crossbow: (
    <>
      {/* Curved brass bow prod */}
      <path
        d="M6.4 21.6C8.4 12.4 14.6 7.8 24.4 7.6"
        stroke={INK}
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      <path
        d="M6.4 21.6C8.4 12.4 14.6 7.8 24.4 7.6"
        stroke="#e8b252"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Bowstring */}
      <path d="M7.2 21.2L23.8 8.2" stroke="#fff3d6" strokeWidth="1.4" strokeLinecap="round" />
      {/* Wooden stock & bolt shaft */}
      <path d="M9.6 9.6L23.4 23.4" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      <path d="M9.6 9.6L23.4 23.4" stroke="#b5743c" strokeWidth="2.1" strokeLinecap="round" />
      {/* Loaded steel arrow bolt */}
      <path d="M12.4 19.6L24.8 7.2" stroke="#fff6de" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M21 6.4L26.8 5.2L25.6 11Z"
        fill="#ffbe44"
        stroke={INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </>
  ),

  hourglass: (
    <>
      {/* Top & bottom brass frames with corner finials */}
      <rect
        x="7"
        y="4"
        width="18"
        height="3.2"
        rx="1.4"
        fill="#f0b643"
        stroke={INK}
        strokeWidth="1.5"
      />
      <rect
        x="7"
        y="24.8"
        width="18"
        height="3.2"
        rx="1.4"
        fill="#f0b643"
        stroke={INK}
        strokeWidth="1.5"
      />
      <path
        d="M9.2 5.6H22.8M9.2 26.4H22.8"
        stroke="#fff4cc"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Glass bulbs */}
      <path
        d="M9.6 7.2C9.6 12.6 14.4 14.6 16 16C14.4 17.4 9.6 19.4 9.6 24.8H22.4C22.4 19.4 17.6 17.4 16 16C17.6 14.6 22.4 12.6 22.4 7.2Z"
        fill="#a3e0ff"
        fillOpacity="0.4"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Golden sand in upper & lower bulbs + falling stream */}
      <path
        d="M11.6 10.6H20.4C19.6 12.8 17.4 14.2 16 15C14.6 14.2 12.4 12.8 11.6 10.6Z"
        fill="#ffd257"
      />
      <path d="M11.2 24.2C12 21.8 14 20.6 16 20.6C18 20.6 20 21.8 20.8 24.2Z" fill="#ffbe42" />
      <path
        d="M16 16V20.6"
        stroke="#ffe58f"
        strokeWidth="1.3"
        strokeDasharray="1.5 1.5"
        strokeLinecap="round"
      />
      {/* Glass sheen */}
      <path
        d="M11.4 8.6C11.4 10.4 12 11.6 12.8 12.4"
        stroke="#ffffff"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.82"
      />
    </>
  ),

  nest: (
    <>
      {/* Twin pastel speckled eggs */}
      <ellipse
        cx="12.6"
        cy="14.2"
        rx="3.8"
        ry="5"
        transform="rotate(-10 12.6 14.2)"
        fill="#fff2d6"
        stroke={INK}
        strokeWidth="1.5"
      />
      <circle cx="11.6" cy="13.4" r="1" fill="#5bd1a4" />
      <circle cx="13.8" cy="15.4" r="0.9" fill="#ffbe55" />
      <ellipse
        cx="19.6"
        cy="14.8"
        rx="3.6"
        ry="4.8"
        transform="rotate(12 19.6 14.8)"
        fill="#bfeaff"
        stroke={INK}
        strokeWidth="1.5"
      />
      <circle cx="19.2" cy="13.4" r="1" fill="#ff7eb6" />
      <circle cx="20.6" cy="16" r="0.85" fill="#ffe078" />
      {/* Woven twig nest bowl */}
      <path
        d="M4.6 17.6C5.8 23.8 10 26.8 16 26.8C22 26.8 26.2 23.8 27.4 17.6C23.8 19.6 8.2 19.6 4.6 17.6Z"
        fill="#bd7a38"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M7.6 20.6L13.6 23.2M18.4 23.2L24.4 20.6M10.4 24.6H21.6"
        stroke="#f0c888"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </>
  ),
} satisfies Record<string, ReactNode>;
