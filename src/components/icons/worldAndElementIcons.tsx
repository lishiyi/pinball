import type { ReactNode } from 'react';

const INK = '#1b0e24';

export const WORLD_AND_ELEMENT_ICONS = {
  fire: (
    <>
      <path
        d="M16.4 3.4C21.6 8.2 24.4 13.2 24.4 18C24.4 23.2 20.8 27.4 16 27.4C11.2 27.4 7.6 23.2 7.6 18C7.6 14.4 9.6 11.4 11.8 9.2C12 12 13.4 13.2 14.2 13.4C13.4 9.4 14.6 6 16.4 3.4Z"
        fill="#ff5c47"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M16 12.6C18.8 15.6 20.4 18.2 20.4 20.8C20.4 23.6 18.4 25.8 16 25.8C13.6 25.8 11.6 23.6 11.6 20.8C11.6 18.2 13.4 15.6 16 12.6Z"
        fill="#ffb838"
      />
      <path
        d="M16 18.4C17.4 19.8 18 21.2 18 22.4C18 23.8 17.1 24.8 16 24.8C14.9 24.8 14 23.8 14 22.4C14 21.2 14.6 19.8 16 18.4Z"
        fill="#fff8d6"
      />
      <circle cx="9.2" cy="7.4" r="1.2" fill="#ffe078" />
    </>
  ),

  water: (
    <>
      <path
        d="M16 3.8C16 3.8 24.6 13.4 24.6 19.2C24.6 24 20.8 27.6 16 27.6C11.2 27.6 7.4 24 7.4 19.2C7.4 13.4 16 3.8 16 3.8Z"
        fill="#4ec0ff"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M10.4 22.6C12.2 25.2 14.8 26.6 17.8 26.4C21.4 26 23.8 22.8 23.8 19.2C23.8 17.2 23 15 21.8 13C22.2 17.8 19.6 22.4 14.4 23.2C12.8 23.4 11.4 23.2 10.4 22.6Z"
        fill="#2178c4"
        opacity="0.58"
      />
      <path
        d="M11.6 18.8C11.6 21.4 13 23.2 15.2 23.8"
        stroke="#e6f9ff"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <ellipse
        cx="12.6"
        cy="14.2"
        rx="1.4"
        ry="2.2"
        transform="rotate(24 12.6 14.2)"
        fill="#ffffff"
        opacity="0.88"
      />
    </>
  ),

  leaf: (
    <>
      <path
        d="M25.8 5.6C15.4 5.8 8 11.2 6.8 21C6.5 23.4 8.4 25.2 10.8 24.8C20.6 23.6 25.6 16.4 25.8 5.6Z"
        fill="#4cc99a"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Half-leaf deeper emerald shade */}
      <path
        d="M25 6.4C24.4 15.6 20 22.6 10.8 24C9.2 24.2 8 23.6 7.6 22.6L25 6.4Z"
        fill="#248561"
        opacity="0.48"
      />
      {/* Midrib & side leaf veins */}
      <path
        d="M6 25.8L20.8 11M12.4 19.4L11.6 14.6M16.4 15.4L16 11.2M13.6 18.2L18.2 18.8"
        stroke="#184a36"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M10.4 13.8C12.8 10.6 16.6 8.4 21.4 7.6"
        stroke="#c8ffe9"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.82"
      />
    </>
  ),

  star: (
    <>
      <path
        d="M16 3.8L19.6 11.4L28 12.5L21.8 18.3L23.4 26.6L16 22.5L8.6 26.6L10.2 18.3L4 12.5L12.4 11.4Z"
        fill="#ffd24d"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M16 4.8L19.2 11.6L26.8 12.6L16 16.2Z" fill="#fff7cc" opacity="0.8" />
      <path d="M16 16.2L26.8 12.6L21.4 18L22.8 25.6L16 21.8Z" fill="#e0941d" opacity="0.48" />
      <circle cx="13.8" cy="13.4" r="1.3" fill="#ffffff" opacity="0.82" />
    </>
  ),

  prismTri: (
    <>
      <polygon
        points="16,4 27.2,25.2 4.8,25.2"
        fill="#a879f5"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <polygon points="16,4 21.2,25.2 10.8,25.2" fill="#ffe285" opacity="0.72" />
      <polygon points="16,4 27.2,25.2 21.2,25.2" fill="#6b42b8" opacity="0.58" />
      <polygon points="16,4 16,15.6 10.8,25.2 4.8,25.2" fill="#d8bfff" opacity="0.45" />
      <circle cx="16" cy="18.2" r="3.2" fill="#5bd1a4" stroke={INK} strokeWidth="1.3" />
      <circle cx="15.1" cy="17.3" r="1" fill="#e6fff5" />
    </>
  ),

  mushroom: (
    <>
      {/* Stalk with shadow collar */}
      <path
        d="M11.6 17.6H20.4V24.6C20.4 26 19.2 27.2 17.6 27.2H14.4C12.8 27.2 11.6 26 11.6 24.6Z"
        fill="#f7ebd4"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path d="M12.2 18H19.8V20.2H12.2Z" fill="#d4be9a" opacity="0.7" />
      {/* Plump spotted glowing mushroom cap */}
      <path
        d="M4.6 17.8C4.6 10.2 9.6 5 16 5C22.4 5 27.4 10.2 27.4 17.8C24.4 19 7.6 19 4.6 17.8Z"
        fill="#4cc99a"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M16 5.6C21.8 5.8 26.6 10.6 26.6 17.4C24.2 18 21.4 18.2 18.8 18.2C20.8 14.4 20.6 9 16 5.6Z"
        fill="#23825e"
        opacity="0.48"
      />
      <circle cx="11.8" cy="11.8" r="2.2" fill="#e0fff2" stroke="#298a65" strokeWidth="0.8" />
      <circle cx="20.4" cy="10.8" r="1.8" fill="#e0fff2" stroke="#298a65" strokeWidth="0.8" />
      <circle cx="16.8" cy="14.8" r="1.5" fill="#e0fff2" />
      <circle cx="8.2" cy="15.2" r="1.1" fill="#e0fff2" />
    </>
  ),

  crystal: (
    <>
      {/* Side crystal shards */}
      <polygon
        points="8.6,12.4 12.6,15.6 11.2,26.6 6.4,24.4"
        fill="#4aa4e8"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <polygon
        points="23.4,12.4 25.6,24.4 20.8,26.6 19.4,15.6"
        fill="#3a88cc"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Central tall multifaceted spire */}
      <polygon
        points="16,3.4 22.8,10.6 20.4,27.2 11.6,27.2 9.2,10.6"
        fill="#6ec8ff"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <polygon points="16,3.4 19.8,11.2 16,26.6 12.2,11.2" fill="#d4f4ff" opacity="0.78" />
      <polygon points="16,3.4 22.8,10.6 19.8,11.2 16,26.6" fill="#2c7ec4" opacity="0.45" />
      <path
        d="M16 3.4V27.2M9.2 10.6L16 13.4L22.8 10.6"
        stroke="#ffffff"
        strokeWidth="0.95"
        opacity="0.7"
      />
      <circle cx="24.8" cy="7.2" r="1.2" fill="#fff3c4" />
    </>
  ),

  starCastle: (
    <>
      {/* Battlement castle towers */}
      <path
        d="M5.4 27V13.4H8.8V9.2H12.8V13.4H19.2V9.2H23.2V13.4H26.6V27Z"
        fill="#a879f5"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M16 13.4H26V26.6H16Z" fill="#6d43ba" opacity="0.45" />
      {/* Central spire roof */}
      <path
        d="M12.4 13.4L16 7.8L19.6 13.4Z"
        fill="#ffd257"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Arched gatehouse & windows */}
      <path d="M13 27V20.8A3 3 0 0 1 19 20.8V27Z" fill="#241336" stroke={INK} strokeWidth="1.3" />
      <rect x="7.8" y="16.4" width="2.4" height="3.2" rx="1.2" fill="#ffe694" />
      <rect x="21.8" y="16.4" width="2.4" height="3.2" rx="1.2" fill="#ffe694" />
      {/* Floating star emblem above */}
      <path
        d="M16 2.2L17 4.4L19.2 5.2L17 6L16 8.2L15 6L12.8 5.2L15 4.4Z"
        fill="#ffe588"
        stroke={INK}
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </>
  ),

  forge: (
    <>
      {/* Anvil base & pedestal */}
      <path
        d="M10.8 18.6H21.2L23.8 26.6H8.2Z"
        fill="#6d6278"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M16 18.6H21.2L23.4 26.2H16Z" fill="#473e52" opacity="0.58" />
      {/* Glowing hot anvil horn & face */}
      <path
        d="M3.8 12.2H26.4C26.4 16.4 23 19 19.4 19H11.4C7.8 19 5.4 16.2 3.8 12.2Z"
        fill="#ff8738"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M7.6 13.8H23.2"
        stroke="#ffe08a"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.88"
      />
      {/* Forge sparks */}
      <path
        d="M14.2 5L16.4 8.2M20.6 5.8L18.8 8.6"
        stroke="#ffd866"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="11.4" cy="7.2" r="1.3" fill="#ff9e4a" />
      <circle cx="23.4" cy="7.6" r="1.1" fill="#ffe680" />
    </>
  ),

  clocktower: (
    <>
      {/* Ornate antique brass & violet clock bezel */}
      <circle cx="16" cy="16" r="12" fill="#a06ee8" stroke={INK} strokeWidth="1.7" />
      <circle cx="16" cy="16" r="9.4" fill="#1d1330" stroke="#e6bc6a" strokeWidth="1.6" />
      {/* 12/3/6/9 brass roman ticks */}
      <path
        d="M16 8.2V9.8M16 22.2V23.8M8.2 16H9.8M22.2 16H23.8"
        stroke="#ffe294"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* Clock hands */}
      <path
        d="M16 10.6V16L20.4 18.6"
        stroke="#ffe188"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="1.8" fill="#ffbe44" stroke={INK} strokeWidth="1" />
      {/* Top clock crown finial */}
      <circle cx="16" cy="3.2" r="1.6" fill="#ffd878" stroke={INK} strokeWidth="1.1" />
    </>
  ),

  wax: (
    <>
      <ellipse cx="16" cy="26.4" rx="8.8" ry="2.4" fill="#c68328" stroke={INK} strokeWidth="1.4" />
      <rect
        x="11"
        y="13.6"
        width="10"
        height="12.2"
        rx="2.2"
        fill="#ffcf78"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path
        d="M11 15.2C12.8 14 14.4 16.8 15.6 16.8C16.8 16.8 17.8 14.2 21 15.2V17.4C19.6 17.4 19.2 19.4 18 19.4C16.8 19.4 16.4 17 15 17C13.6 17 13.4 19 12.4 19C11.4 19 11.4 17.2 11 16.6Z"
        fill="#fff2c8"
        stroke={INK}
        strokeWidth="1.1"
      />
      <path
        d="M16 3.8C19 7 19.6 9 19.2 10.8C18.8 12.4 17.6 13.4 16 13.4C14.4 13.4 13.2 12.4 12.8 10.8C12.4 9 13 7 16 3.8Z"
        fill="#ff6e48"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <ellipse cx="16" cy="10.6" rx="1.4" ry="2.2" fill="#ffe57a" />
    </>
  ),

  cookie: (
    <>
      {/* Scalloped baked chocolate-chip cookie with bite notch */}
      <path
        d="M16 4.2C22.5 4.2 27.8 9.5 27.8 16C27.8 22.5 22.5 27.8 16 27.8C9.5 27.8 4.2 22.5 4.2 16C4.2 9.5 9.5 4.2 16 4.2Z"
        fill="#e8a454"
        stroke={INK}
        strokeWidth="1.7"
      />
      <path
        d="M7.6 22.2A10.8 10.8 0 0 0 25.4 11.4A11.6 11.6 0 0 1 7.6 22.2Z"
        fill="#bd7328"
        opacity="0.52"
      />
      <path
        d="M8.8 10.8A8.6 8.6 0 0 1 19.6 7.4"
        stroke="#ffe0a8"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.75"
      />
      {/* Chocolate chips with tiny specular dots */}
      <circle cx="11.6" cy="12" r="2" fill="#542812" />
      <circle cx="20.4" cy="12.8" r="1.8" fill="#542812" />
      <circle cx="14.2" cy="19.6" r="2.1" fill="#542812" />
      <circle cx="20.6" cy="20.2" r="1.6" fill="#542812" />
      <circle cx="16.4" cy="9.2" r="1.3" fill="#542812" />
      <circle cx="11" cy="11.4" r="0.55" fill="#9c5b38" />
      <circle cx="13.6" cy="19" r="0.6" fill="#9c5b38" />
    </>
  ),

  pocket: (
    <>
      {/* Adventurer's enchanted belt pouch */}
      <path
        d="M8 11.8C8 8.4 11.2 6.2 16 6.2C20.8 6.2 24 8.4 24 11.8V24.6C24 26.2 22.6 27.4 21 27.4H11C9.4 27.4 8 26.2 8 24.6Z"
        fill="#9570e6"
        stroke={INK}
        strokeWidth="1.7"
      />
      <path
        d="M8 12.6C11.4 15.8 20.6 15.8 24 12.6V10.6C24 7.8 20.6 6.2 16 6.2C11.4 6.2 8 7.8 8 10.6Z"
        fill="#b494fa"
        stroke={INK}
        strokeWidth="1.5"
      />
      <path
        d="M10.4 24.6H21.6"
        stroke="#d8c4ff"
        strokeWidth="1.2"
        strokeDasharray="2 2"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Gold buckle clasp */}
      <circle cx="16" cy="15.8" r="2.8" fill="#ffd257" stroke={INK} strokeWidth="1.4" />
      <circle cx="16" cy="15.8" r="1.1" fill="#fff7d4" />
    </>
  ),

  box: (
    <>
      {/* Isometric treasure parcel / gift crate */}
      <path
        d="M5 10.8L16 5L27 10.8V21.6L16 27.4L5 21.6Z"
        fill="#e0a254"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M5 10.8L16 16.2L27 10.8L16 5Z" fill="#ffd688" />
      <path d="M16 16.2L27 10.8V21.6L16 27.4Z" fill="#b5742c" opacity="0.65" />
      <path
        d="M5 10.8L16 16.2L27 10.8M16 16.2V27.4"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Ribbon cross strap */}
      <path
        d="M10.5 7.9L21.5 13.5V24.4"
        stroke="#ff6e85"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),

  flag: (
    <>
      <path d="M8 4.8V27.6" stroke={INK} strokeWidth="4.2" strokeLinecap="round" />
      <path d="M8 4.8V27.6" stroke="#ffe099" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="8" cy="4.4" r="2" fill="#ffd257" stroke={INK} strokeWidth="1.2" />
      {/* Waving swallowtail pennant */}
      <path
        d="M9.4 6.4H25.4L21.6 12.2L25.4 18H9.4Z"
        fill="#ff6868"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M10 14.4H22.8L25 17.6H10Z" fill="#c93642" opacity="0.55" />
      <path
        d="M14.4 9.2L15.2 11L17.2 11.2L15.7 12.4L16.1 14.2L14.4 13.2L12.7 14.2L13.1 12.4L11.6 11.2L13.6 11Z"
        fill="#ffe688"
      />
    </>
  ),

  rocket: (
    <>
      {/* Side booster fins */}
      <path
        d="M10.4 18.8L6.2 23.4H11.6Z"
        fill="#ff665c"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M21.6 18.8L25.8 23.4H20.4Z"
        fill="#ff665c"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Thruster flame */}
      <path
        d="M13 21.8H19L16 28.6Z"
        fill="#ff8438"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M14.4 22H17.6L16 26.2Z" fill="#ffe87a" />
      {/* Rocket hull */}
      <path
        d="M16 3.6C20.8 7.8 22.4 13.6 21.4 21.4H10.6C9.6 13.6 11.2 7.8 16 3.6Z"
        fill="#ffcf5c"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M16 4.4C20.2 8.2 21.6 13.6 20.8 20.8H16Z" fill="#e09424" opacity="0.45" />
      {/* Nose cone tip */}
      <path
        d="M16 3.6C17.8 5.2 19.2 7 20 8.8H12C12.8 7 14.2 5.2 16 3.6Z"
        fill="#ff665c"
        stroke={INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      {/* Porthole window */}
      <circle cx="16" cy="13.8" r="2.8" fill="#70d4ff" stroke={INK} strokeWidth="1.4" />
      <circle cx="15.1" cy="12.9" r="0.9" fill="#ffffff" />
    </>
  ),

  joystick: (
    <>
      {/* Beveled arcade base */}
      <path
        d="M5.4 21.2H26.6L25.2 26.6H6.8Z"
        fill="#4cc99a"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M7.6 23H24.4"
        stroke="#b8ffe2"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.72"
      />
      {/* Shaft */}
      <path d="M16 21.2V13.2" stroke={INK} strokeWidth="4.4" strokeLinecap="round" />
      <path d="M16 21.2V13.2" stroke="#e6bc6a" strokeWidth="2.4" strokeLinecap="round" />
      {/* Glossy red arcade ball-top */}
      <circle cx="16" cy="9.8" r="4.8" fill="#ff5468" stroke={INK} strokeWidth="1.6" />
      <path
        d="M12.6 12.6A4.5 4.5 0 0 0 20.4 8.2A4.8 4.8 0 0 1 12.6 12.6Z"
        fill="#b81f38"
        opacity="0.52"
      />
      <ellipse
        cx="14.2"
        cy="8.2"
        rx="1.6"
        ry="1"
        transform="rotate(-30 14.2 8.2)"
        fill="#ffffff"
        opacity="0.88"
      />
    </>
  ),

  map: (
    <>
      {/* Tri-fold parchment treasure map */}
      <path
        d="M4.6 8.2L12 5.4L20 8.2L27.4 5.4V23.8L20 26.6L12 23.8L4.6 26.6Z"
        fill="#f0d6a4"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 5.4L20 8.2V26.6L12 23.8Z" fill="#d9b478" opacity="0.6" />
      <path d="M12 5.4V23.8M20 8.2V26.6" stroke="#8f5d28" strokeWidth="1.4" />
      {/* Dotted route + red X mark */}
      <path
        d="M8 20.6C11.2 17.6 14 17.2 17.4 15.2"
        stroke="#9c6128"
        strokeWidth="1.4"
        strokeDasharray="2 2"
        strokeLinecap="round"
      />
      <path
        d="M21.4 11.4L24.8 14.8M24.8 11.4L21.4 14.8"
        stroke="#e8465a"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </>
  ),
} satisfies Record<string, ReactNode>;
