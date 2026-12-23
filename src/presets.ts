// Ready-made pads for well-known chapters, and the blank one. Colours follow each chapter's
// published livery; the runes, rivets and so on are picked to suit it.
import {
  DEFAULT_SURFACE, colours, isGear, repaint, detailDefaults, newSymbol, padDefaults, patternDefaults,
  type Art, type Design, type LowerTrim, type Surface, type SymbolLayer, type Trim, type UpperTrim, type Zone,
} from './design'
import { middleOf } from './geometry/surface'
import { CRISP } from './random'

export interface Preset { name: string; group: string; apply: (d: Design) => Design }

export const UNTITLED = 'Untitled pad'
export const BLANK: Preset = {
  name: 'Blank', group: '',
  apply: (d) => ({ ...d, name: ownName(d), surface: { ...DEFAULT_SURFACE }, ...bareTrims(d), corners: 'joined', symbols: [] }),
}
const bareTrims = (d: Design) => { const b = padDefaults(d.pad); return { upper: b.upper, lower: { ...b.lower, tab: d.lower.tab } } }

interface Livery {
  /** Panel, trim, symbol, small pieces, and (when it differs from the panel) the surface pattern. */
  paint: [string, string, string, string, string?]
  metal?: Zone[]
  surface?: Partial<Surface>
  both?: Partial<Trim>
  upper?: Partial<UpperTrim>
  lower?: Partial<LowerTrim>
  symbol?: Partial<SymbolLayer>
  art?: string // when the badge has another name in the library
}

const STEEL = '#b4babd', GOLD = '#d0a03a', DARK = '#3a3f45', BRONZE = '#a8703a', BLACK = '#17191c', WHITE = '#ebe9e1', BONE = '#ddd0ab'
const mark = (name: string): Art => ({ kind: 'mark', name })
/** Two-colour liveries run right up to the trim and the symbol. */
const flat = (pattern: Surface['pattern'], over: Partial<Surface> = {}): Partial<Surface> => ({ pattern, height: 0.1, margin: 0, ...over })
const disc: Partial<SymbolLayer> = { plate: 'circle', plateSize: 1.2, size: 4.2 }

const FIRST: Record<string, Livery> = {
  'Ultramarines': { paint: ['#1d4c9f', GOLD, WHITE, '#1d4c9f'], metal: ['trim'], lower: { detail: 'meander', width: 1.2 } },
  'Dark Angels': { paint: ['#12432c', STEEL, WHITE, '#8f1a1c'], metal: ['trim'], both: { profile: 'double' }, lower: { detail: 'diamonds' } },
  'Blood Angels': { paint: ['#a8141b', GOLD, BLACK, '#c01822'], metal: ['trim', 'detail'], both: { profile: 'stepped' }, lower: { detail: 'icon', detailArt: mark('drop'), width: 1.2 } },
  'Space Wolves': { paint: ['#7f98ab', STEEL, BLACK, '#93201d'], metal: ['trim'], both: { detail: 'runes', width: 1.1 } },
  'Imperial Fists': { paint: ['#eaae12', BLACK, BLACK, STEEL], metal: ['detail'], both: { edge: 'crenel', edgeSize: 1.4, edgeDepth: 0.35, detail: 'bolts' } },
  'White Scars': { paint: [WHITE, '#a5161b', '#a5161b', GOLD], metal: ['detail'], both: { profile: 'bevel' }, lower: { detail: 'icon', detailArt: mark('bolt'), width: 1.2 } },
  'Iron Hands': { paint: [BLACK, '#8b9297', '#c9ced1', STEEL], metal: ['trim', 'symbol', 'detail'], both: { profile: 'channel', detail: 'bolts' } },
  'Salamanders': { paint: ['#1b1d1e', '#1f8038', WHITE, GOLD], metal: ['detail'], surface: { pattern: 'scales', size: 1.2, height: 0.18 }, both: { profile: 'bevel', detail: 'rivets' } },
  'Raven Guard': { paint: ['#1a1d21', DARK, WHITE, STEEL], metal: ['trim', 'detail'], surface: { pattern: 'feathers', size: 1.4, height: 0.16 }, both: { profile: 'stepped' } },
}
const FAMOUS: Record<string, Livery> = {
  'Black Templars': { paint: [WHITE, DARK, BLACK, STEEL], metal: ['trim', 'detail'], upper: { detail: 'rivets' }, lower: { profile: 'chain', width: 1.2, height: 0.5 } },
  'Crimson Fists': { paint: ['#1a2f5e', STEEL, '#b0151f', '#b0151f'], metal: ['trim'], both: { detail: 'bolts' }, symbol: disc, art: 'Imperial Fists 2' },
  'Flesh Tearers': { paint: [BLACK, '#9ba1a5', WHITE, '#8c1218'], metal: ['trim'], both: { edge: 'teeth', edgeSize: 1, edgeDepth: 0.4 }, lower: { detail: 'rivets' } },
  'Blood Ravens': { paint: [BONE, BLACK, '#7c161a', GOLD], metal: ['detail'], lower: { detail: 'runes', width: 1.2 } },
  'Deathwatch': { paint: ['#b2b8bc', '#80878d', BLACK, BLACK], metal: ['panel', 'trim'], both: { profile: 'stepped' }, lower: { profile: 'stepped', detail: 'runes', width: 1.2 } },
  'Grey Knights': { paint: ['#93a4b5', GOLD, '#8d161b', '#5b1216'], metal: ['panel', 'trim'], both: { detail: 'runes', width: 1.1 } },
  'Raptors': { paint: ['#626845', '#3f452e', WHITE, '#262a1d'], surface: { scratches: 16, dents: 3, chips: 10, wearDepth: 0.15 }, both: { profile: 'bevel' } },
  'Carcharodons': { paint: ['#23282d', '#8a959c', WHITE, WHITE], both: { edge: 'teeth', edgeSize: 1, edgeDepth: 0.45 }, lower: { detail: 'spikes' }, surface: { scratches: 12, wearDepth: 0.14 } },
  'Minotaurs': { paint: ['#b07a42', '#4f3a28', '#8f1518', GOLD], metal: ['panel', 'trim', 'detail'], lower: { detail: 'meander', width: 1.2 } },
  'Lamenters': { paint: [BLACK, '#e2b021', '#b5121d', BLACK, WHITE], surface: flat('checker', { size: 1.3 }), both: { profile: 'bevel' }, lower: { detail: 'icon', detailArt: mark('drop'), width: 1.2 } },
  'Dark Krakens': { paint: ['#53307f', BLACK, WHITE, '#a39c8c'], metal: ['detail'], both: { edge: 'scallop', edgeSize: 1.5, edgeDepth: 0.4, detail: 'rivets' } },
  'Legion of the Damned': { paint: ['#141414', '#2b2725', BONE, BONE, '#f2700f'], surface: { pattern: 'cracks', size: 1.7, height: 0.2, margin: 0.05 }, both: { detail: 'spikes' }, symbol: { size: 4.5 } },
  'Red Scorpions': { paint: ['#303338', '#cf9f22', '#ac141b', BLACK], both: { detail: 'rivets' }, symbol: disc },
  'Exorcists': { paint: ['#9e151a', BLACK, BONE, GOLD], metal: ['detail'], both: { detail: 'runes', width: 1.1 } },
  'Howling Griffons': { paint: ['#a8171b', GOLD, BLACK, '#a8171b', '#e8b11d'], metal: ['trim'], surface: flat('quartered'), both: { profile: 'stepped' }, lower: { detail: 'diamonds' }, symbol: { gap: 0 } },
  'Novamarines': { paint: ['#24468a', '#16264b', WHITE, STEEL, BONE], metal: ['detail'], surface: flat('quartered'), both: { detail: 'rivets' }, symbol: { ...disc, gap: 0 } },
  'Celestial Lions': { paint: ['#1f67b8', GOLD, WHITE, '#1f67b8'], metal: ['trim'], both: { profile: 'double' }, lower: { detail: 'diamonds' } },
  'Silver Skulls': { paint: [BLACK, '#a9b0b4', '#cfd4d6', STEEL], metal: ['trim', 'symbol', 'detail'], both: { profile: 'channel', detail: 'rivets' } },
  'Mortifactors': { paint: [BLACK, BONE, BONE, '#5a4a30'], lower: { detail: 'notches', width: 1.2 }, symbol: { size: 4.4 } },
  'Mentors': { paint: [WHITE, '#174a33', '#a5161b', STEEL], metal: ['detail'], both: { profile: 'bevel', detail: 'bolts' } },
  'Soul Drinkers': { paint: ['#54247a', GOLD, '#e0b04a', BONE], metal: ['trim', 'symbol'], both: { edge: 'scallop', edgeSize: 1.4, edgeDepth: 0.4 }, lower: { detail: 'diamonds' } },
  'Scythes of the Emperor': { paint: [BLACK, '#e5b31c', '#e5b31c', BLACK], lower: { detail: 'hazard', width: 1.2 } },
  'Executioners': { paint: ['#54687a', BRONZE, '#8f1518', STEEL], metal: ['panel', 'trim', 'detail'], both: { profile: 'stepped', detail: 'bolts' } },
  'Fire Hawks': { paint: ['#eab020', '#b5321a', '#a3161a', GOLD], metal: ['detail'], both: { edge: 'teeth', edgeSize: 1.3, edgeDepth: 0.5 }, lower: { detail: 'rivets' } },
  'Marines Errant': { paint: ['#2559a6', GOLD, '#a5161b', '#a5161b', WHITE], metal: ['trim'], surface: flat('halved'), both: { profile: 'bevel' }, symbol: { gap: 0 } },
  "Emperor's Spears": { paint: ['#55a5d4', WHITE, BLACK, '#23679b'], lower: { detail: 'runes', width: 1.2 } },
  'Tome Keepers': { paint: [BONE, BLACK, BLACK, GOLD], metal: ['detail'], both: { profile: 'stepped' }, lower: { detail: 'runes', width: 1.2 } },
}

const TRAITORS: Record<string, Livery> = {
  // sea blue scales, like the hydra's hide
  'Alpha Legion': { paint: ['#1b6f86', STEEL, '#dfe6e4', '#2f9a5a'], metal: ['panel', 'trim', 'detail'], surface: { pattern: 'scales', size: 1.2, height: 0.2 }, both: { profile: 'bevel' }, lower: { detail: 'diamonds' } },
  'Black Legion': { paint: ['#17191c', GOLD, GOLD, GOLD], metal: ['trim', 'symbol', 'detail'], both: { profile: 'stepped' }, lower: { detail: 'spikes' } },
  'Death Guard': { paint: ['#8a9155', '#8a6236', '#e4dcb8', '#5c4a2c'], metal: ['trim', 'detail'], surface: { pattern: 'hammered', size: 1.6, height: 0.12, dents: 6, scratches: 10, chips: 14, wearDepth: 0.17 }, both: { detail: 'rivets' } },
  "Emperor's Children": { paint: ['#7a2f86', GOLD, GOLD, '#d98bc0'], metal: ['trim', 'symbol'], both: { edge: 'scallop', edgeSize: 1.4, edgeDepth: 0.4 }, lower: { detail: 'diamonds' } },
  'Iron Warriors': { paint: ['#7d848a', '#e3ae18', '#e3ae18', '#17191c'], metal: ['panel'], upper: { detail: 'bolts' }, lower: { detail: 'hazard', width: 1.2 }, art: 'Iron Warriors 2' },
  // lightning plays over their armour
  'Night Lords': { paint: ['#18224c', '#a8803c', '#b3161c', '#b3161c', '#8cc4f2'], metal: ['trim'], surface: { pattern: 'cracks', size: 2.3, height: 0.14, margin: 0.05 }, both: { profile: 'bevel' }, lower: { detail: 'icon', detailArt: mark('bolt'), width: 1.2 }, symbol: { gap: 0.15 } },
  'Thousand Sons': { paint: ['#1a86b8', GOLD, '#f0c648', '#14608a'], metal: ['trim'], both: { profile: 'flat', detail: 'notches', width: 1.1 } },
  // covered in scripture
  'Word Bearers': { paint: ['#74161a', STEEL, '#eee6cf', '#2a0c0d', '#a8742f'], metal: ['trim'], surface: { pattern: 'runes', size: 1.25, height: 0.12, margin: 0.2 }, both: { profile: 'stepped' }, lower: { detail: 'rivets' }, symbol: { gap: 0.5 } },
  'World Eaters': { paint: ['#9c1519', BRONZE, '#e4d9b8', GOLD], metal: ['trim', 'detail'], both: { edge: 'teeth', edgeSize: 1.2, edgeDepth: 0.5, detail: 'spikes' } },
}

const preset = (group: string) => ([name, l]: [string, Livery]): Preset => ({
  name, group,
  apply: (d) => {
    const base = bareTrims(d), trim = <T extends Trim>(b: T, own: Partial<T> = {}): T => {
      const t = { ...b, profile: 'flat' as const, ...l.both, ...own }
      return { ...t, ...detailDefaults(t.detail, t.width) }
    }
    const [panel, trimC, symbol, detail, pattern = ''] = l.paint, surface = { ...DEFAULT_SURFACE, ...(l.surface?.pattern ? patternDefaults(l.surface.pattern) : {}), ...l.surface }
    const next: Design = {
      ...d, name: ownName(d, name), surface, corners: 'joined', upper: trim(base.upper, l.upper), lower: trim(base.lower, l.lower),
      paint: repaint(d.paint, colours({ panel, trim: trimC, symbol, detail, pattern }, l.metal)), symbols: [],
    }
    return { ...next, symbols: [newSymbol({ kind: 'chapter', name: l.art ?? name }, { size: 4.9, soft: CRISP, y: middleOf(next), ...l.symbol }), ...d.symbols.filter((s) => isGear(s.art))] }
  },
})
export const CHAPTERS: Preset[] = [...Object.entries(FIRST).map(preset('First Founding')), ...Object.entries(FAMOUS).map(preset('Famous chapters')), ...Object.entries(TRAITORS).map(preset('Traitor legions'))]

/** Presets name the pad after themselves, but never over a name someone typed. */
const names = new Set([UNTITLED, ...CHAPTERS.map((c) => c.name)])
export function ownName(d: Design, name = UNTITLED) { return names.has(d.name) ? name : d.name }
