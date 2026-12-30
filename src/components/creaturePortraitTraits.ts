import {
  CREATURES,
  type CreatureConfig,
  type CreatureVectorShape,
  type ElementType,
  getCreature,
} from '../data/creatures';

export type PortraitEarStyle =
  'fox' | 'cat' | 'hamster' | 'otter' | 'sheep' | 'horn' | 'fin' | 'none';
export type PortraitHeadgearStyle =
  | 'shroom'
  | 'crystal'
  | 'crown'
  | 'leaf'
  | 'flower'
  | 'flame'
  | 'goggles'
  | 'halo'
  | 'lantern'
  | 'bubble'
  | 'pearl'
  | 'beak'
  | 'star'
  | 'chest'
  | 'anvil'
  | 'none';
export type PortraitBodyStyle = 'round' | 'gem' | 'blob' | 'box' | 'armor';
export type PortraitAccessoryStyle =
  'tail' | 'wings' | 'shell' | 'quills' | 'scarf' | 'crown' | 'halo' | 'none';
export type PortraitEyeStyle = 'cute' | 'fierce' | 'sleepy';

export interface CreaturePortraitTrait {
  readonly ears: PortraitEarStyle;
  readonly headgear: PortraitHeadgearStyle;
  readonly body: PortraitBodyStyle;
  readonly acc: PortraitAccessoryStyle;
  readonly eyes: PortraitEyeStyle;
}

export interface ElementEnamelPalette {
  readonly rimLight: string;
  readonly rimMid: string;
  readonly rimDark: string;
  readonly dishTop: string;
  readonly dishBottom: string;
  readonly ambientRim: string;
}

export const ELEMENT_ENAMEL_PALETTES: Readonly<Record<ElementType, ElementEnamelPalette>> = {
  fire: {
    rimLight: '#ffc88c',
    rimMid: '#d96b38',
    rimDark: '#692412',
    dishTop: '#4a2326',
    dishBottom: '#1c0d14',
    ambientRim: '#ff9654',
  },
  water: {
    rimLight: '#d9f4ff',
    rimMid: '#66b5e6',
    rimDark: '#1e4a73',
    dishTop: '#1c3a57',
    dishBottom: '#0d1b2e',
    ambientRim: '#7cd4ff',
  },
  leaf: {
    rimLight: '#d8f5c4',
    rimMid: '#58b88a',
    rimDark: '#1d523d',
    dishTop: '#1e4234',
    dishBottom: '#0e201b',
    ambientRim: '#6ee0af',
  },
  star: {
    rimLight: '#fff0b8',
    rimMid: '#c89b44',
    rimDark: '#593d18',
    dishTop: '#382559',
    dishBottom: '#180f2b',
    ambientRim: '#d9b5ff',
  },
};

/**
 * Compact parameterized feature table covering every creature in CREATURES (21 collectible,
 * 4 table bosses, 4 boss summons, and 3 chest mimics) so every portrait stays lightweight & distinct.
 */
export const CREATURE_PORTRAIT_TRAITS: Readonly<Record<string, CreaturePortraitTrait>> = {
  // Fire (7 collectible)
  ember_fox: { ears: 'fox', headgear: 'flame', body: 'round', acc: 'tail', eyes: 'cute' },
  flame_tail_fox: { ears: 'fox', headgear: 'crown', body: 'round', acc: 'tail', eyes: 'fierce' },
  coal_dragon: { ears: 'horn', headgear: 'goggles', body: 'round', acc: 'wings', eyes: 'cute' },
  lava_mochi_dragon: {
    ears: 'horn',
    headgear: 'anvil',
    body: 'armor',
    acc: 'wings',
    eyes: 'fierce',
  },
  lantern_wisp: { ears: 'none', headgear: 'lantern', body: 'gem', acc: 'none', eyes: 'cute' },
  cinder_ferret: { ears: 'fox', headgear: 'goggles', body: 'round', acc: 'tail', eyes: 'cute' },
  magma_beetle: { ears: 'horn', headgear: 'anvil', body: 'armor', acc: 'shell', eyes: 'cute' },

  // Water (6 collectible)
  bubble_otter: { ears: 'otter', headgear: 'bubble', body: 'round', acc: 'tail', eyes: 'cute' },
  wave_otter: { ears: 'otter', headgear: 'crown', body: 'round', acc: 'scarf', eyes: 'cute' },
  slime_drop: { ears: 'none', headgear: 'bubble', body: 'blob', acc: 'none', eyes: 'cute' },
  pearl_spirit: { ears: 'fin', headgear: 'pearl', body: 'blob', acc: 'halo', eyes: 'cute' },
  snowball_penguin: { ears: 'none', headgear: 'beak', body: 'round', acc: 'scarf', eyes: 'cute' },
  gem_turtle_baby: { ears: 'none', headgear: 'crystal', body: 'gem', acc: 'shell', eyes: 'cute' },

  // Leaf (6 collectible)
  leaf_hedgehog: { ears: 'hamster', headgear: 'leaf', body: 'round', acc: 'quills', eyes: 'cute' },
  crown_hedgehog: {
    ears: 'hamster',
    headgear: 'flower',
    body: 'round',
    acc: 'quills',
    eyes: 'cute',
  },
  shroom_calf: { ears: 'otter', headgear: 'shroom', body: 'round', acc: 'none', eyes: 'cute' },
  umbrella_elephant: { ears: 'fin', headgear: 'shroom', body: 'round', acc: 'crown', eyes: 'cute' },
  clover_cat: { ears: 'cat', headgear: 'leaf', body: 'round', acc: 'tail', eyes: 'cute' },
  shroom_baby: { ears: 'none', headgear: 'shroom', body: 'round', acc: 'crown', eyes: 'cute' },

  // Star (4 collectible)
  stardust_hamster: { ears: 'hamster', headgear: 'star', body: 'round', acc: 'none', eyes: 'cute' },
  galaxy_hamster: { ears: 'hamster', headgear: 'halo', body: 'round', acc: 'wings', eyes: 'cute' },
  cotton_sheep: { ears: 'sheep', headgear: 'halo', body: 'blob', acc: 'none', eyes: 'sleepy' },
  sleepy_dragon_baby: {
    ears: 'horn',
    headgear: 'star',
    body: 'round',
    acc: 'wings',
    eyes: 'sleepy',
  },

  // 4 Floor Bosses
  boss_shroom_king: {
    ears: 'none',
    headgear: 'shroom',
    body: 'round',
    acc: 'crown',
    eyes: 'fierce',
  },
  boss_gem_tortoise: {
    ears: 'none',
    headgear: 'crystal',
    body: 'gem',
    acc: 'shell',
    eyes: 'fierce',
  },
  boss_star_dragon: { ears: 'horn', headgear: 'halo', body: 'gem', acc: 'wings', eyes: 'fierce' },
  boss_magma_smith: {
    ears: 'horn',
    headgear: 'anvil',
    body: 'armor',
    acc: 'crown',
    eyes: 'fierce',
  },

  // 4 Boss Summons
  summon_sporeling: { ears: 'none', headgear: 'shroom', body: 'blob', acc: 'none', eyes: 'cute' },
  summon_crystal_mite: {
    ears: 'none',
    headgear: 'crystal',
    body: 'gem',
    acc: 'none',
    eyes: 'fierce',
  },
  summon_star_wisp: { ears: 'none', headgear: 'star', body: 'blob', acc: 'halo', eyes: 'cute' },
  summon_ember_golem: {
    ears: 'none',
    headgear: 'goggles',
    body: 'armor',
    acc: 'none',
    eyes: 'fierce',
  },

  // Table 5 Secret Final Boss & Summons
  boss_clockwork_lord: {
    ears: 'horn',
    headgear: 'halo',
    body: 'armor',
    acc: 'crown',
    eyes: 'fierce',
  },
  summon_belfry_anchor: {
    ears: 'none',
    headgear: 'crystal',
    body: 'gem',
    acc: 'none',
    eyes: 'fierce',
  },
  summon_belfry_guard: {
    ears: 'horn',
    headgear: 'goggles',
    body: 'armor',
    acc: 'none',
    eyes: 'fierce',
  },
  summon_clockwork_doll: {
    ears: 'none',
    headgear: 'goggles',
    body: 'armor',
    acc: 'none',
    eyes: 'fierce',
  },
  summon_shadow_shard: {
    ears: 'none',
    headgear: 'star',
    body: 'blob',
    acc: 'halo',
    eyes: 'fierce',
  },

  // 3 Chest Mimics
  chest_stardust: { ears: 'none', headgear: 'chest', body: 'box', acc: 'none', eyes: 'fierce' },
  chest_crystal: { ears: 'none', headgear: 'chest', body: 'box', acc: 'none', eyes: 'fierce' },
  chest_starlight: { ears: 'none', headgear: 'chest', body: 'box', acc: 'none', eyes: 'fierce' },
};

const SHAPE_FALLBACK_TRAITS: Readonly<Record<CreatureVectorShape, CreaturePortraitTrait>> = {
  fox: { ears: 'fox', headgear: 'flame', body: 'round', acc: 'tail', eyes: 'cute' },
  otter: { ears: 'otter', headgear: 'bubble', body: 'round', acc: 'tail', eyes: 'cute' },
  hedgehog: { ears: 'hamster', headgear: 'leaf', body: 'round', acc: 'quills', eyes: 'cute' },
  slime: { ears: 'none', headgear: 'bubble', body: 'blob', acc: 'none', eyes: 'cute' },
  shroom: { ears: 'none', headgear: 'shroom', body: 'round', acc: 'none', eyes: 'cute' },
  dragon: { ears: 'horn', headgear: 'goggles', body: 'round', acc: 'wings', eyes: 'cute' },
  hamster: { ears: 'hamster', headgear: 'star', body: 'round', acc: 'none', eyes: 'cute' },
  cat: { ears: 'cat', headgear: 'leaf', body: 'round', acc: 'tail', eyes: 'cute' },
  penguin: { ears: 'none', headgear: 'beak', body: 'round', acc: 'scarf', eyes: 'cute' },
  turtle: { ears: 'none', headgear: 'crystal', body: 'gem', acc: 'shell', eyes: 'cute' },
  sheep: { ears: 'sheep', headgear: 'halo', body: 'blob', acc: 'none', eyes: 'sleepy' },
  lantern: { ears: 'none', headgear: 'lantern', body: 'gem', acc: 'none', eyes: 'cute' },
  boss_shroom: { ears: 'none', headgear: 'shroom', body: 'round', acc: 'crown', eyes: 'fierce' },
  boss_turtle: { ears: 'none', headgear: 'crystal', body: 'gem', acc: 'shell', eyes: 'fierce' },
  boss_dragon: { ears: 'horn', headgear: 'halo', body: 'armor', acc: 'wings', eyes: 'fierce' },
  sporeling: { ears: 'none', headgear: 'shroom', body: 'blob', acc: 'none', eyes: 'cute' },
  mite: { ears: 'none', headgear: 'crystal', body: 'gem', acc: 'none', eyes: 'fierce' },
  wisp: { ears: 'none', headgear: 'star', body: 'blob', acc: 'halo', eyes: 'cute' },
  chest: { ears: 'none', headgear: 'chest', body: 'box', acc: 'none', eyes: 'fierce' },
};

export interface ResolvedCreaturePortrait {
  readonly creature: CreatureConfig;
  readonly trait: CreaturePortraitTrait;
  readonly palette: ElementEnamelPalette;
  readonly isEvolved: boolean;
  readonly isBoss: boolean;
}

export function resolveCreaturePortrait(creatureId: string): ResolvedCreaturePortrait {
  const creature = CREATURES[creatureId] ?? getCreature(creatureId);
  const trait = CREATURE_PORTRAIT_TRAITS[creature.id] ?? SHAPE_FALLBACK_TRAITS[creature.shape];
  return {
    creature,
    trait,
    palette: ELEMENT_ENAMEL_PALETTES[creature.element],
    isEvolved: Boolean(creature.evolvedFrom),
    isBoss: creature.rarity === 'boss',
  };
}
