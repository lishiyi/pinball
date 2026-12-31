import type { ReactNode } from 'react';

export interface RelicIconProps {
  iconKey: string;
  size?: number;
  className?: string;
}

const INK = '#1b0e24';

const RELIC_SHAPES: Record<string, ReactNode> = {
  amber_wax: (
    <>
      {/* Brass candle saucer */}
      <ellipse cx="16" cy="26.2" rx="10.2" ry="2.8" fill="#c68328" stroke={INK} strokeWidth="1.6" />
      <ellipse cx="16" cy="25.4" rx="7.6" ry="1.6" fill="#ffd97d" />
      {/* Candle body with warm shadow & highlight */}
      <rect
        x="10.8"
        y="13.4"
        width="10.4"
        height="12.2"
        rx="2.4"
        fill="#ffcf78"
        stroke={INK}
        strokeWidth="1.6"
      />
      <path d="M16.8 14H19.4C20 14 20.4 14.5 20.4 15.1V24.6H16.8Z" fill="#e69e42" opacity="0.6" />
      <rect x="12.4" y="15.2" width="1.9" height="8.4" rx="0.95" fill="#fff5d6" opacity="0.82" />
      {/* Melting wax drips */}
      <path
        d="M10.8 14.6C12 13.4 13.6 13.6 14.4 15.2C15 16.5 16.4 16.4 16.9 14.8C17.4 13.5 19.3 13.5 21.2 14.5V16.6C20.2 16.6 19.8 18.8 18.8 18.8C17.8 18.8 17.7 16.5 16.3 16.5C14.8 16.5 14.5 19.6 13.4 19.6C12.3 19.6 12.2 16.8 10.8 16.5Z"
        fill="#fff1c4"
        stroke={INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Wick & 3-layer flame */}
      <path d="M16 13.4V11.2" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
      <path
        d="M16 3.2C19.2 6.6 20 8.8 19.6 10.6C19.2 12.2 17.8 13.2 16 13.2C14.2 13.2 12.8 12.2 12.4 10.6C12 8.8 12.8 6.6 16 3.2Z"
        fill="#ff6e48"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16 6.2C17.8 8.2 18.1 9.8 17.8 11C17.5 12 16.8 12.6 16 12.6C15.2 12.6 14.5 12 14.2 11C13.9 9.8 14.2 8.2 16 6.2Z"
        fill="#ffd95c"
      />
      <ellipse cx="16" cy="10.8" rx="1.1" ry="1.6" fill="#fffbe6" />
      <circle cx="8.2" cy="8.4" r="1.1" fill="#ffe07d" />
      <circle cx="24" cy="7.2" r="0.95" fill="#ffad66" />
    </>
  ),

  bubble_charm: (
    <>
      {/* Gold charm bail */}
      <path
        d="M13 6.2C13 4.2 17 4.2 17 6.2"
        stroke="#ffd878"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <rect
        x="13"
        y="5.8"
        width="4"
        height="2.4"
        rx="1"
        fill="#f0b643"
        stroke={INK}
        strokeWidth="1.3"
      />
      {/* Main iridescent bubble */}
      <circle
        cx="15"
        cy="17.8"
        r="9.8"
        fill="#5ec4ff"
        fillOpacity="0.45"
        stroke={INK}
        strokeWidth="1.7"
      />
      <path d="M8 22.8A9 9 0 0 0 23.4 14.2A9.8 9.8 0 0 1 8 22.8Z" fill="#2c7dc4" opacity="0.52" />
      {/* Iridescent pink & mint rim arcs */}
      <path
        d="M9.6 11.8A7.6 7.6 0 0 1 18.5 10.6"
        stroke="#b9f5e6"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M21.2 21.6A7.6 7.6 0 0 1 12.2 24.4"
        stroke="#ff9ed4"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Specular gloss drops */}
      <ellipse
        cx="11.2"
        cy="13.8"
        rx="2.4"
        ry="1.35"
        transform="rotate(-35 11.2 13.8)"
        fill="#ffffff"
        opacity="0.92"
      />
      <circle cx="9.2" cy="17" r="1.05" fill="#ffffff" opacity="0.82" />
      {/* Satellite bubbles */}
      <circle
        cx="25.2"
        cy="9.4"
        r="3.4"
        fill="#9ee0ff"
        fillOpacity="0.72"
        stroke={INK}
        strokeWidth="1.4"
      />
      <circle cx="24.2" cy="8.4" r="1" fill="#ffffff" />
      <circle
        cx="6.2"
        cy="10.4"
        r="2.1"
        fill="#c7f0ff"
        fillOpacity="0.78"
        stroke={INK}
        strokeWidth="1.2"
      />
    </>
  ),

  heart_ribbon: (
    <>
      {/* Flowing notched tails */}
      <path
        d="M13.2 17.6L7.4 27.6L10.6 25.4L12.6 28.4L15.4 19Z"
        fill="#d94887"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M18.8 17.6L24.6 27.6L21.4 25.4L19.4 28.4L16.6 19Z"
        fill="#e85796"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Plump pleated satin bow wings */}
      <path
        d="M15.2 14.2C11.4 9.2 5.4 7.6 4.2 11.6C3.2 15.2 5.4 19.6 9.8 19.4C12.2 19.2 14 17.4 15.2 15.8Z"
        fill="#ff7ab8"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M16.8 14.2C20.6 9.2 26.6 7.6 27.8 11.6C28.8 15.2 26.6 19.6 22.2 19.4C19.8 19.2 18 17.4 16.8 15.8Z"
        fill="#ff7ab8"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Inner ribbon pleats & highlights */}
      <path
        d="M6.8 12.2C8.8 11.6 11.4 12.6 13.4 14.4"
        stroke="#ffcce5"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M25.2 12.2C23.2 11.6 20.6 12.6 18.6 14.4"
        stroke="#ffcce5"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M6.6 16.2L12.8 15.5M25.4 16.2L19.2 15.5"
        stroke="#c23674"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      {/* Faceted heart clasp */}
      <path
        d="M16 20C15.6 19.7 11.4 16.8 11.4 13.8C11.4 12.1 12.7 10.9 14.1 10.9C15 10.9 15.6 11.4 16 12.1C16.4 11.4 17 10.9 17.9 10.9C19.3 10.9 20.6 12.1 20.6 13.8C20.6 16.8 16.4 19.7 16 20Z"
        fill="#ff4268"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <ellipse
        cx="14"
        cy="13.2"
        rx="1.15"
        ry="0.7"
        transform="rotate(-25 14 13.2)"
        fill="#fff0f6"
      />
    </>
  ),

  combo_bell: (
    <>
      {/* Hanging loop */}
      <circle cx="16" cy="4.6" r="2.1" fill="none" stroke="#ffd978" strokeWidth="1.6" />
      {/* Fluttering chime slip (tanzaku) */}
      <path
        d="M14.2 21.8L18.6 21.8L20.4 29L15.6 28.4Z"
        fill="#ff87a6"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M16.6 24.4L17.4 25.4L18.4 24.8L17.8 26L18.5 26.8L17.2 26.6L16.4 27.3L16.5 26.1L15.5 25.5L16.6 25.3Z"
        fill="#ffe694"
      />
      {/* Bell body */}
      <path
        d="M16 6.4C11.2 6.4 8.6 9.8 8.6 14.4V17.4L6 20.6C6 21.6 10.5 22.6 16 22.6C21.5 22.6 26 21.6 26 20.6L23.4 17.4V14.4C23.4 9.8 20.8 6.4 16 6.4Z"
        fill="#ffcf54"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Shadow & gold band */}
      <path
        d="M18.4 7.4C21.2 8.8 22.4 11.4 22.4 15.2L24.8 19.8C23.2 20.8 20.6 21.4 18.2 21.6C19.8 18 20 12.6 18.4 7.4Z"
        fill="#d98b24"
        opacity="0.58"
      />
      <path
        d="M8.8 17.2C11.8 18.2 20.2 18.2 23.2 17.2"
        stroke="#b56c14"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M11.6 10.2C10.8 11.8 10.5 14 10.5 16"
        stroke="#fff7d6"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* Clapper bead */}
      <circle cx="16" cy="22.4" r="2.2" fill="#e69a28" stroke={INK} strokeWidth="1.4" />
      <circle cx="15.3" cy="21.7" r="0.7" fill="#fff3c4" />
      {/* Sound shimmer arcs */}
      <path
        d="M4.2 12.4C3.3 14.2 3.3 16.4 4.2 18.2M27.8 12.4C28.7 14.2 28.7 16.4 27.8 18.2"
        stroke="#ffe58f"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </>
  ),

  break_hammer: (
    <>
      {/* Wooden handle with leather wrap */}
      <path d="M5.6 26.4L17.4 14.6" stroke={INK} strokeWidth="5.4" strokeLinecap="round" />
      <path d="M5.6 26.4L17.4 14.6" stroke="#c98d48" strokeWidth="3.2" strokeLinecap="round" />
      <path
        d="M7.6 22.8L9.6 24.8M10.4 20L12.4 22"
        stroke="#6e3c1b"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="5.4" cy="26.6" r="2.1" fill="#ffd266" stroke={INK} strokeWidth="1.3" />
      {/* Banded mallet head */}
      <g transform="rotate(42 19.6 12.4)">
        <rect
          x="11.6"
          y="7.6"
          width="16"
          height="9.6"
          rx="2.8"
          fill="#ff8a42"
          stroke={INK}
          strokeWidth="1.6"
        />
        <rect x="11.6" y="13.2" width="16" height="3.8" rx="1.5" fill="#cc531c" opacity="0.58" />
        {/* Iron reinforcement bands */}
        <rect
          x="14.2"
          y="7.6"
          width="2.4"
          height="9.6"
          fill="#706980"
          stroke={INK}
          strokeWidth="1.2"
        />
        <rect
          x="22.6"
          y="7.6"
          width="2.4"
          height="9.6"
          fill="#706980"
          stroke={INK}
          strokeWidth="1.2"
        />
        <path d="M17.4 9.6H21.8" stroke="#ffd8a8" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="15.4" cy="10.4" r="0.65" fill="#ffe694" />
        <circle cx="23.8" cy="10.4" r="0.65" fill="#ffe694" />
      </g>
      {/* Impact star spark */}
      <path
        d="M26.5 4.2L27.4 6.6L29.8 7.5L27.4 8.4L26.5 10.8L25.6 8.4L23.2 7.5L25.6 6.6Z"
        fill="#ffe57a"
        stroke={INK}
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </>
  ),

  star_clover: (
    <>
      {/* Curved stem & tiny sprout */}
      <path
        d="M16 17.5C16 21.8 14.6 25.4 11.4 28.4"
        stroke={INK}
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M16 17.5C16 21.8 14.6 25.4 11.4 28.4"
        stroke="#36a678"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* 4 plump heart-shaped clover petals */}
      <path
        d="M16 15.2C14.8 11.4 10.2 6.2 7.2 8.2C4.2 10.2 7.2 15.6 15.2 15.8Z"
        fill="#59d4a2"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16 15.2C17.2 11.4 21.8 6.2 24.8 8.2C27.8 10.2 24.8 15.6 16.8 15.8Z"
        fill="#6ee6b5"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16 16.4C14.8 20.2 10.2 25.2 7.2 23.2C4.2 21.2 7.2 15.8 15.2 15.8Z"
        fill="#39b383"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16 16.4C17.2 20.2 21.8 25.2 24.8 23.2C27.8 21.2 24.8 15.8 16.8 15.8Z"
        fill="#4ac494"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Leaf highlight veins */}
      <path
        d="M9.6 10.4L13.2 13.4M22.4 10.4L18.8 13.4M9.6 21.2L13.2 18.2M22.4 21.2L18.8 18.2"
        stroke="#c2ffe6"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.82"
      />
      {/* Glowing star dewdrop center */}
      <path
        d="M16 10.8L17.3 14.3L20.8 15.6L17.3 16.9L16 20.4L14.7 16.9L11.2 15.6L14.7 14.3Z"
        fill="#ffe885"
        stroke={INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="15.6" r="1.1" fill="#ffffff" />
      <circle cx="25.2" cy="5.2" r="1.2" fill="#ffe885" />
    </>
  ),

  crystal_prism: (
    <>
      {/* Outer faceted hexagonal crystal silhouette */}
      <polygon
        points="16,3.2 25.8,11.6 23.6,23.2 16,28.8 8.4,23.2 6.2,11.6"
        fill="#58c0ff"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Multi-tone prismatic facets */}
      <polygon points="16,3.2 21.6,12.2 16,15.6 10.4,12.2" fill="#d9f6ff" />
      <polygon points="16,3.2 25.8,11.6 21.6,12.2" fill="#b39eff" opacity="0.8" />
      <polygon points="16,3.2 6.2,11.6 10.4,12.2" fill="#99e2ff" />
      <polygon points="21.6,12.2 25.8,11.6 23.6,23.2 18.8,21.2" fill="#ff96d1" opacity="0.72" />
      <polygon points="10.4,12.2 6.2,11.6 8.4,23.2 13.2,21.2" fill="#3288d4" opacity="0.65" />
      <polygon
        points="16,15.6 21.6,12.2 18.8,21.2 16,28.8 13.2,21.2 10.4,12.2"
        fill="#78d8ff"
        opacity="0.8"
      />
      <polygon points="16,28.8 23.6,23.2 18.8,21.2" fill="#4f64d4" opacity="0.65" />
      {/* Facet ridge lines */}
      <path
        d="M16 3.2V28.8M6.2 11.6L16 15.6L25.8 11.6"
        stroke="#ffffff"
        strokeWidth="1"
        opacity="0.7"
      />
      {/* Sparkle glints */}
      <path
        d="M25.6 4.8L26.3 6.5L28 7.2L26.3 7.9L25.6 9.6L24.9 7.9L23.2 7.2L24.9 6.5Z"
        fill="#fff7cc"
      />
      <circle cx="6.2" cy="7.2" r="1.1" fill="#ffd4f0" />
    </>
  ),

  moss_cushion: (
    <>
      {/* Plump tufted cushion base */}
      <rect
        x="3.8"
        y="12.2"
        width="24.4"
        height="14.2"
        rx="6.8"
        fill="#4bc493"
        stroke={INK}
        strokeWidth="1.7"
      />
      {/* Shadow belly */}
      <path
        d="M6.4 22.2C9.6 24.4 22.4 24.4 25.6 22.2C24.2 25.2 21 26.2 16 26.2C11 26.2 7.8 25.2 6.4 22.2Z"
        fill="#237d5a"
        opacity="0.7"
      />
      {/* Upper moss velvet highlight */}
      <path
        d="M7.6 15.2C10.5 13.8 21.5 13.8 24.4 15.2"
        stroke="#b0ffe0"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.82"
      />
      {/* Quilted tuft dimples */}
      <circle cx="11.2" cy="19.2" r="1.5" fill="#267a58" stroke="#8ff0c8" strokeWidth="0.9" />
      <circle cx="20.8" cy="19.2" r="1.5" fill="#267a58" stroke="#8ff0c8" strokeWidth="0.9" />
      <path d="M12.7 19.2H19.3" stroke="#2c8c66" strokeWidth="1.2" strokeLinecap="round" />
      {/* Sprouting twin clover leaves + pink flower */}
      <path d="M16 12.2V8.2" stroke="#267a58" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M15.8 9.2C13.8 6.4 10.6 6.8 10.8 9.2C11 11 14 11.4 15.8 9.2Z"
        fill="#82f2c1"
        stroke={INK}
        strokeWidth="1.3"
      />
      <path
        d="M16.2 9.2C18.2 6.4 21.4 6.8 21.2 9.2C21 11 18 11.4 16.2 9.2Z"
        fill="#6ae0ad"
        stroke={INK}
        strokeWidth="1.3"
      />
      <circle cx="16" cy="6.6" r="2.1" fill="#ff9cc8" stroke={INK} strokeWidth="1.2" />
      <circle cx="16" cy="6.6" r="0.8" fill="#ffe680" />
    </>
  ),

  spark_feather: (
    <>
      {/* Phoenix plume silhouette with notched barbs */}
      <path
        d="M26.6 5C19 5.2 12.8 9.4 9.2 16.6L11.8 16.4L9.2 21.4C15.6 20.6 21.2 17.6 24.4 12.2L22.2 12.2C24.8 9.8 26.2 7.6 26.6 5Z"
        fill="#ff6842"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Layered golden-tangerine inner vane */}
      <path
        d="M24.2 7.2C18.6 8.2 14.2 11.8 11.6 18.6C16.8 17.8 20.6 14.8 22.8 10.4Z"
        fill="#ffad42"
      />
      <path
        d="M22.2 9.2C18.6 10.4 15.4 13.2 13.6 17.2C17.2 16.2 20 13.8 21.6 10.8Z"
        fill="#ffe67d"
      />
      {/* Curved golden quill shaft */}
      <path
        d="M5.2 26.8C10.4 20.4 16.2 14.2 23.6 8.2"
        stroke={INK}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M5.2 26.8C10.4 20.4 16.2 14.2 23.6 8.2"
        stroke="#fff3c4"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Floating embers */}
      <circle cx="8.8" cy="10.2" r="1.4" fill="#ffe078" />
      <circle cx="24.8" cy="21.4" r="1.2" fill="#ff9452" />
      <circle cx="13.2" cy="6.8" r="1" fill="#ff7354" />
    </>
  ),

  honey_jar: (
    <>
      {/* Round glass jar filled with golden honey */}
      <path
        d="M9.6 11.6H22.4C24.8 13.2 25.8 16.2 25.4 20.4C25 24.4 22.4 27 16 27C9.6 27 7 24.4 6.6 20.4C6.2 16.2 7.2 13.2 9.6 11.6Z"
        fill="#ffba38"
        stroke={INK}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Lower amber depth & upper specular gloss */}
      <path
        d="M7.6 21.6C9.4 25 12.6 26.2 16 26.2C19.4 26.2 22.6 25 24.4 21.6C21.6 23.4 10.4 23.4 7.6 21.6Z"
        fill="#d47b17"
        opacity="0.65"
      />
      <path
        d="M9.6 15.6C9 17.8 9.2 20.4 10.2 22.2"
        stroke="#fff5cc"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.88"
      />
      {/* Honeycomb hex emblem on belly */}
      <polygon
        points="16,16.4 19,18.1 19,21.5 16,23.2 13,21.5 13,18.1"
        fill="#ffe588"
        stroke="#a85c0c"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Honey drip over shoulder */}
      <path
        d="M9.4 11.8H22.6V14.2C21.4 14.2 21 16.4 20 16.4C19 16.4 18.8 13.8 17.2 13.8C15.6 13.8 15.4 15.8 14.2 15.8C13 15.8 12.8 13.8 11.4 13.8C10.4 13.8 10 15.2 9.4 14.6Z"
        fill="#ffe066"
        stroke={INK}
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      {/* Cloth cap & twine tie */}
      <path
        d="M9.4 7.4C9.4 5.6 12.4 4.8 16 4.8C19.6 4.8 22.6 5.6 22.6 7.4L23.8 11.2H8.2Z"
        fill="#ff8a73"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M12.2 5.8L11.6 11M16 5.2V11M19.8 5.8L20.4 11"
        stroke="#ffd8cc"
        strokeWidth="1.2"
        opacity="0.7"
      />
      <path d="M8.6 11.2H23.4" stroke="#96511c" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="11.2" r="1.4" fill="#ffe082" stroke={INK} strokeWidth="1" />
    </>
  ),

  rubber_ring: (
    <>
      {/* 3D bouncy spotted mushroom bumper torus */}
      <circle cx="16" cy="16" r="11" fill="#ff7654" stroke={INK} strokeWidth="1.7" />
      {/* Bottom bevel shadow */}
      <path
        d="M7.6 22.2A10.4 10.4 0 0 0 25.4 11.6A11 11 0 0 1 7.6 22.2Z"
        fill="#c73d24"
        opacity="0.58"
      />
      {/* Upper glossy torus highlight */}
      <path
        d="M9.4 10.4A8.2 8.2 0 0 1 20.6 8.8"
        stroke="#ffd2b8"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Cute mushroom cap spots around ring */}
      <circle cx="11.2" cy="9.4" r="1.7" fill="#fff5e0" />
      <circle cx="22.2" cy="11.6" r="1.6" fill="#fff5e0" />
      <circle cx="21.4" cy="22" r="1.7" fill="#fff5e0" />
      <circle cx="9.8" cy="20.4" r="1.5" fill="#fff5e0" />
      {/* Inner beveled hole */}
      <circle cx="16" cy="16" r="4.8" fill="#1e112b" stroke={INK} strokeWidth="1.6" />
      <circle
        cx="16"
        cy="16"
        r="5.6"
        fill="none"
        stroke="#ffbe9e"
        strokeWidth="0.9"
        opacity="0.65"
      />
      {/* Bouncy kinetic arcs */}
      <path
        d="M3.2 10.4C2.4 12.2 2.4 14.2 3.2 16M28.8 16C29.6 17.8 29.6 19.8 28.8 21.6"
        stroke="#ffe58f"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </>
  ),

  lucky_coin: (
    <>
      {/* Thick antique gold coin rim */}
      <circle cx="16" cy="16" r="11.4" fill="#f5a828" stroke={INK} strokeWidth="1.7" />
      <circle cx="16" cy="16" r="9.4" fill="#ffd866" stroke="#b56c12" strokeWidth="1.3" />
      {/* Milled edge ticks */}
      <path
        d="M16 5.2V6.6M16 25.4V26.8M5.2 16H6.6M25.4 16H26.8M8.4 8.4L9.4 9.4M22.6 22.6L23.6 23.6M23.6 8.4L22.6 9.4M9.4 22.6L8.4 23.6"
        stroke="#fff3c4"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.8"
      />
      {/* Diagonal metallic sheen */}
      <path
        d="M9.6 21.4L20.4 9.6"
        stroke="#fff8db"
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.45"
      />
      {/* Embossed 5-point lucky star */}
      <path
        d="M16 8.8L17.9 13.1L22.6 13.6L19 16.7L20.1 21.3L16 18.8L11.9 21.3L13 16.7L9.4 13.6L14.1 13.1Z"
        fill="#fff6cc"
        stroke="#a8620c"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M16 9.8V18.2L19.6 20.4L18.6 16.4L21.8 13.8L17.6 13.4Z"
        fill="#ffbe3b"
        opacity="0.45"
      />
    </>
  ),

  ruby_fang: (
    <>
      {/* Hanging loop & engraved gold collar mount */}
      <circle cx="15" cy="4.4" r="1.8" fill="none" stroke="#ffd878" strokeWidth="1.5" />
      <path
        d="M9.2 6.8H21.2L20.2 11.4H10.2Z"
        fill="#f5b841"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M11.6 9.1H18.8" stroke="#fff2bd" strokeWidth="1.3" strokeLinecap="round" />
      {/* Curved faceted ruby beast fang */}
      <path
        d="M10.4 11.4H20C20.2 17.8 17.8 23.6 12.6 28.4C11.4 23.6 10.2 17.8 10.4 11.4Z"
        fill="#ff3d64"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Crystal facets (bright rose + deep garnet) */}
      <path
        d="M10.8 11.8H15.4C15.2 17.6 14.4 22.6 12.6 27.6C11.6 22.8 10.6 17.6 10.8 11.8Z"
        fill="#ff8aa4"
        opacity="0.72"
      />
      <path
        d="M15.4 11.8H19.6C19.6 17.6 17.4 23 12.6 27.6C14.4 22.6 15.2 17.6 15.4 11.8Z"
        fill="#b81b3d"
        opacity="0.58"
      />
      <path
        d="M15.2 12.2C15 17.2 14.2 21.8 12.8 26.2"
        stroke="#ffe0e8"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
      {/* Gleam */}
      <path
        d="M23 13.8L23.7 15.5L25.4 16.2L23.7 16.9L23 18.6L22.3 16.9L20.6 16.2L22.3 15.5Z"
        fill="#fff0c4"
      />
    </>
  ),

  frost_mirror: (
    <>
      {/* Ornate engraved mirror handle */}
      <path
        d="M14 21.6H18L17.4 27.4C17.3 28.4 14.7 28.4 14.6 27.4Z"
        fill="#e8b252"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="27.4" r="1.8" fill="#ffe08a" stroke={INK} strokeWidth="1.3" />
      {/* Scalloped gilded frame + top gem crest */}
      <ellipse cx="16" cy="13.4" rx="9.2" ry="9.8" fill="#f0ba56" stroke={INK} strokeWidth="1.6" />
      <polygon
        points="16,2 18.2,4.4 16,6.4 13.8,4.4"
        fill="#8ce0ff"
        stroke={INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Frost-blue mirror glass */}
      <ellipse cx="16" cy="13.4" rx="6.6" ry="7.4" fill="#9de0ff" stroke={INK} strokeWidth="1.3" />
      <path
        d="M11 17.4A6.4 7.2 0 0 0 21.8 11.4A6.6 7.4 0 0 1 11 17.4Z"
        fill="#4aa4e0"
        opacity="0.52"
      />
      {/* Diagonal glass sheen */}
      <path
        d="M11.6 11.2L15.4 7.4M12.2 15.4L18.4 9.2"
        stroke="#ffffff"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.88"
      />
      {/* Crisp 6-point snowflake inside mirror */}
      <path
        d="M16 10.6V16.6M13.4 12.1L18.6 15.1M18.6 12.1L13.4 15.1"
        stroke="#ffffff"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <circle cx="16" cy="13.6" r="1" fill="#e6f9ff" />
    </>
  ),

  nebula_crown: (
    <>
      {/* Velvet inner dome */}
      <path
        d="M7.6 21C8.8 13.8 11.8 11.6 16 11.6C20.2 11.6 23.2 13.8 24.4 21Z"
        fill="#5e329e"
        stroke={INK}
        strokeWidth="1.4"
      />
      {/* Royal 5-point amethyst & gold diadem */}
      <path
        d="M5.2 22.8L6.8 10.4L12 15.2L16 7.2L20 15.2L25.2 10.4L26.8 22.8Z"
        fill="#b884ff"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Shadow right side */}
      <path d="M16 7.6L20 15.2L25 10.8L26.4 22.4H16Z" fill="#7d4ad4" opacity="0.52" />
      {/* Gilded base band */}
      <rect
        x="5.4"
        y="21.4"
        width="21.2"
        height="4"
        rx="1.6"
        fill="#ffcf5c"
        stroke={INK}
        strokeWidth="1.5"
      />
      <path
        d="M8 23.4H24"
        stroke="#fff4cc"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.75"
      />
      {/* Pearl finials on crown peaks */}
      <circle cx="6.8" cy="9.6" r="1.6" fill="#ffe899" stroke={INK} strokeWidth="1.1" />
      <circle cx="16" cy="6.4" r="1.9" fill="#ffe899" stroke={INK} strokeWidth="1.1" />
      <circle cx="25.2" cy="9.6" r="1.6" fill="#ffe899" stroke={INK} strokeWidth="1.1" />
      {/* Central star-sapphire gem */}
      <polygon
        points="16,13.6 18.6,17 16,20.2 13.4,17"
        fill="#75e0ff"
        stroke={INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="15.4" cy="16.2" r="0.8" fill="#ffffff" />
      <circle cx="10.4" cy="18.6" r="1.1" fill="#ff96cc" />
      <circle cx="21.6" cy="18.6" r="1.1" fill="#ff96cc" />
    </>
  ),

  magnet_heart: (
    <>
      {/* 3D horseshoe magnet body */}
      <path
        d="M7.2 8.2V17.4C7.2 22.4 11.1 26.4 16 26.4C20.9 26.4 24.8 22.4 24.8 17.4V8.2H19.6V17.4C19.6 19.5 18 21.2 16 21.2C14 21.2 12.4 19.5 12.4 17.4V8.2Z"
        fill="#ff4d72"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Shaded outer depth & highlight rim */}
      <path
        d="M16 21.2C18 21.2 19.6 19.5 19.6 17.4V11.6H24.6V17.4C24.6 22.4 20.8 26.2 16 26.2Z"
        fill="#c7264c"
        opacity="0.52"
      />
      <path
        d="M9.4 12.2V17.4C9.4 20.8 11.8 23.4 15 24"
        stroke="#ffadbe"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Silver magnetic pole caps with rivets */}
      <rect
        x="6.8"
        y="6.2"
        width="6"
        height="4.8"
        rx="1.2"
        fill="#e6eef7"
        stroke={INK}
        strokeWidth="1.4"
      />
      <rect
        x="19.2"
        y="6.2"
        width="6"
        height="4.8"
        rx="1.2"
        fill="#dce6f2"
        stroke={INK}
        strokeWidth="1.4"
      />
      <path d="M7.6 8.2H12M20 8.2H24.4" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" />
      {/* Floating glowing love heart & magnetic waves between poles */}
      <path
        d="M16 14.4C15.7 14.2 13 12.2 13 10.2C13 9 13.9 8.2 14.9 8.2C15.4 8.2 15.8 8.5 16 9C16.2 8.5 16.6 8.2 17.1 8.2C18.1 8.2 19 9 19 10.2C19 12.2 16.3 14.2 16 14.4Z"
        fill="#ff87c2"
        stroke={INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M13.6 5.4C14.8 4.4 17.2 4.4 18.4 5.4"
        stroke="#ffe58f"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="16" cy="3.6" r="0.9" fill="#ffb8dc" />
    </>
  ),

  meteor_tail: (
    <>
      {/* Multi-ribbon blazing stardust tail */}
      <path
        d="M4.2 27.6C7.6 21.6 11.4 16.4 18.6 9.8L22.2 13.4C15.6 20.6 10.4 24.4 4.2 27.6Z"
        fill="#ff9b42"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M6.4 25.4C10.2 20.6 14.2 16.4 19.6 11.4L21.2 13C15.8 18.4 11.4 22.2 6.4 25.4Z"
        fill="#ffe67d"
      />
      <path
        d="M4.6 21.4L13.2 12.8M11.6 27.4L19.4 19.6"
        stroke="#c89eff"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Glowing meteor star-core */}
      <circle cx="21.4" cy="10.6" r="6" fill="#ff6642" stroke={INK} strokeWidth="1.6" />
      <circle cx="20.6" cy="9.8" r="3.8" fill="#ffd257" />
      <path
        d="M21.4 6.2L22.4 9.2L25.4 10.2L22.4 11.2L21.4 14.2L20.4 11.2L17.4 10.2L20.4 9.2Z"
        fill="#fffbe6"
      />
      {/* Trailing sparkles */}
      <circle cx="7.4" cy="14.2" r="1.3" fill="#ffe680" />
      <circle cx="17.8" cy="24.6" r="1.2" fill="#ffd4f0" />
      <circle cx="12.2" cy="8.2" r="1" fill="#8ce0ff" />
    </>
  ),

  sun_emblem: (
    <>
      {/* Alternating long pointed & short scalloped sun rays */}
      <path
        d="M16 2.4L18 7.8L22.8 5.2L21.2 10.4L26.8 10.8L23.4 14.8L29.6 16L23.4 17.2L26.8 21.2L21.2 21.6L22.8 26.8L18 24.2L16 29.6L14 24.2L9.2 26.8L10.8 21.6L5.2 21.2L8.6 17.2L2.4 16L8.6 14.8L5.2 10.8L10.8 10.4L9.2 5.2L14 7.8Z"
        fill="#ffbe3b"
        stroke={INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Concentric stepped gold medallion */}
      <circle cx="16" cy="16" r="7.4" fill="#ffe066" stroke={INK} strokeWidth="1.6" />
      <circle cx="16" cy="16" r="5.2" fill="#ff9e3d" stroke="#b35e12" strokeWidth="1.1" />
      {/* Inner faceted sun core & highlight */}
      <circle cx="16" cy="16" r="3.4" fill="#fff4bd" />
      <polygon
        points="16,13.6 18.2,16 16,18.4 13.8,16"
        fill="#ff5470"
        stroke={INK}
        strokeWidth="0.9"
      />
      <circle cx="15.3" cy="15.3" r="0.65" fill="#ffffff" />
    </>
  ),
};

export function RelicIcon({ iconKey, size = 18, className = '' }: RelicIconProps) {
  const shape = RELIC_SHAPES[iconKey] ?? RELIC_SHAPES.crystal_prism;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 align-middle ${className}`}
    >
      {shape}
    </svg>
  );
}
