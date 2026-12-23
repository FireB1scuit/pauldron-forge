// Rolls random pads and symbols. Choices are weighted towards pieces that go together and print well.
import {
  DEFAULT_SURFACE, colours, detailDefaults, icon, isChain, isGear, repaint, newSymbol, padDefaults, patternDefaults,
  type Art, type Colours, type Design, type Detail, type EdgeCut, type Pattern, type PlateShape, type Profile, type Trim, type Zone,
} from './design'
import { middleOf } from './geometry/surface'
import { MARKS } from './art/marks'
import { chapterList, loadChapters } from './art/library'

type Rng = () => number
const from = <T>(r: Rng, list: readonly T[]) => list[Math.floor(r() * list.length)]
/** Pick by weight: [[what, how likely], ...] */
const weigh = <T>(r: Rng, list: [T, number][]): T => {
  let x = r() * list.reduce((s, [, w]) => s + w, 0)
  for (const [v, w] of list) if ((x -= w) < 0) return v
  return list[list.length - 1][0]
}
const between = (r: Rng, lo: number, hi: number) => Math.round((lo + (hi - lo) * r()) * 100) / 100

/** Chapter symbols start with a tight bevel, so their narrow parts stand as tall as the rest. */
export const CRISP = 0.15

const CALM: [Pattern, number][] = [['smooth', 14], ['halved', 1], ['quartered', 1], ['pale', 1], ['bend', 1], ['chevron', 1]]
const BUSY: [Pattern, number][] = [
  ['scales', 2], ['feathers', 1.5], ['chainmail', 1.5], ['hex', 1.5], ['quilt', 1.5], ['plates', 2], ['weave', 1], ['ribs', 1], ['bands', 1], ['studs', 2],
  ['spikes', 1], ['rivets', 1], ['circuit', 1.5], ['runes', 1], ['cracks', 1.5], ['hammered', 2],
]
const PROFILES: [Profile, number][] = [['flat', 5], ['bevel', 3], ['stepped', 3], ['channel', 2], ['double', 2.5]]
const DETAILS: [Detail, number][] = [
  ['none', 7], ['rivets', 4], ['bolts', 3], ['spikes', 1], ['squares', 1.5], ['diamonds', 1.5], ['icon', 2], ['hazard', 1], ['chevrons', 1], ['meander', 1], ['runes', 1], ['notches', 1],
]
const EDGES: [EdgeCut, number][] = [['straight', 10], ['crenel', 1.5], ['teeth', 1], ['scallop', 1]]
const PLATES: [PlateShape, number][] = [['circle', 3], ['shield', 3], ['hex', 1]]
/** Solid shapes that still read when repeated about a millimetre wide. */
const SMALL: Art[] = [...['drop', 'crossFlared', 'saltire', 'triangle', 'shield', 'bolt', 'arrow'].map((name): Art => ({ kind: 'mark', name })), icon('fleur-de-lys')]

function rollTrim<T extends Trim>(r: Rng, base: T): T {
  const width = Math.round(base.width * between(r, 0.95, 1.25) * 20) / 20, detail = weigh(r, DETAILS), edge = weigh(r, EDGES)
  return {
    ...base, profile: weigh(r, PROFILES), width, height: between(r, 0.25, 0.4),
    edge, edgeSize: between(r, 1, 1.5), edgeDepth: between(r, 0.35, 0.5),
    detail, ...detailDefaults(detail, width), detailArt: from(r, SMALL),
  }
}

/** A bare disc or ring looks like a mistake when it turns up on its own. */
const BADGES = Object.keys(MARKS).filter((k) => k !== 'disc' && k !== 'ring')

/** Only shapes already checked for printing: every chapter symbol, and the simple field markings. */
export function rollArt(r: Rng, chapters: string[], not?: Art): Art {
  for (;;) {
    const a: Art = r() < 0.9 ? { kind: 'chapter', name: from(r, chapters) } : { kind: 'mark', name: from(r, BADGES) }
    if (!not || !('name' in not) || a.kind !== not.kind || a.name !== not.name) return a
  }
}

const FLAT = ['#1d4c9f', '#1a2f5e', '#55a5d4', '#7f98ab', '#12432c', '#1f8038', '#626845', '#a8141b', '#6e1418', '#b5321a', '#e07a1a', '#eaae12', '#ddd0ab', '#ebe9e1', '#8a959c', '#3a3f45', '#17191c', '#54247a', '#8b3a6b', '#1c6f73', '#5a3b26']
const METAL = ['#d0a03a', '#b4babd', '#80878d', '#a8703a', '#3a3f45', '#c2694a']
const light = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }
/** Colours that stand out from what they sit on. `two` gives the surface pattern a colour of its own. */
export function rollPaint(r: Rng, two: boolean, plated: boolean): Colours {
  const metal: Zone[] = [], used: string[] = []
  const roll = (zone: Zone, shiny: number, off: string[], gap: number) => {
    const m = r() < shiny, far = (c: string) => !used.includes(c) && off.every((o) => Math.abs(light(c) - light(o)) > gap)
    const c = from(r, [m ? METAL : FLAT, FLAT].map((l) => l.filter(far)).find((l) => l.length) ?? ['#ebe9e1'])
    if (m && METAL.includes(c)) metal.push(zone)
    used.push(c)
    return c
  }
  const panel = roll('panel', 0.12, [], 0), pattern = two ? roll('pattern', 0.1, [panel], 0.2) : ''
  const trim = roll('trim', 0.6, [panel], 0.12), symbol = roll('symbol', 0.2, plated ? [trim] : two ? [panel, pattern] : [panel], two && !plated ? 0.12 : 0.3)
  return colours({ panel, pattern, trim, symbol, detail: roll('detail', 0.6, [trim], 0.15) }, metal)
}

/** A new surface, trims, symbol and colours. The pad type, side and name are the user's own, so they stay. */
export function rollPad(d: Design, r: Rng, chapters: string[], keepSymbols = false): Design {
  const base = padDefaults(d.pad), busy = r() < 0.45, pattern = weigh(r, busy ? BUSY : CALM), worn = r() < 0.15
  const upper = rollTrim(r, base.upper), style = r()
  // matching trims look best, and share their corners, so only a chain breaks the pair
  const lower = style < 0.55 ? { ...base.lower, ...shared(upper) }
    : style < 0.8 ? { ...rollTrim(r, base.lower), profile: upper.profile, height: upper.height, edge: upper.edge }
      : style < 0.9 ? { ...base.lower, profile: 'chain' as const, width: 1.2, height: 0.5 } : { ...rollTrim(r, base.lower), profile: upper.profile }
  if (r() < 0.18) upper.crest = between(r, 0.7, 1.3)
  else if (r() < 0.12) upper.block = true
  if (!isChain(lower.profile) && r() < 0.15) lower.flare = between(r, 0.3, 0.7)
  lower.tab = d.lower.tab
  const crowded = upper.edge !== 'straight' || lower.edge !== 'straight' || upper.width > base.upper.width * 1.15
  // chunky surfaces would swallow a bare symbol, so give it something to sit on
  const chunky = ['studs', 'spikes', 'rivets', 'scales', 'feathers', 'chainmail', 'cracks', 'circuit', 'runes'].includes(pattern), plate = chunky || r() < 0.12 ? weigh(r, PLATES) : 'none'
  const art = rollArt(r, chapters), layout = ['halved', 'quartered', 'pale', 'bend', 'chevron'].includes(pattern)
  return {
    ...d,
    surface: {
      ...DEFAULT_SURFACE, pattern, ...patternDefaults(pattern), seed: 1 + Math.floor(r() * 9999),
      ...(worn ? { scratches: Math.round(between(r, 8, 24)), dents: Math.round(between(r, 2, 6)), bullets: Math.round(between(r, 0, 3)), chips: Math.round(between(r, 4, 14)), wearDepth: 0.17 } : {}),
    },
    upper, lower, corners: 'joined', paint: repaint(d.paint, rollPaint(r, layout || (busy && r() < 0.25), plate !== 'none')),
    symbols: keepSymbols ? d.symbols : [...d.symbols.filter((s) => isGear(s.art)), newSymbol(art, {
      y: middleOf({ ...d, upper, lower }), size: plate !== 'none' ? 4 : crowded ? 4.4 : 4.8, soft: art.kind === 'chapter' ? CRISP : 0.35, plate, plateSize: 1.2,
    })],
  }
}

const shared = ({ profile, height, edge, edgeSize, edgeDepth, detail, detailSize, detailGap, detailHeight, detailArt }: Trim) =>
  ({ profile, height, edge, edgeSize, edgeDepth, detail, detailSize, detailGap, detailHeight, detailArt })

export async function chapterNames() {
  await loadChapters()
  return chapterList().flatMap(([, l]) => l)
}
