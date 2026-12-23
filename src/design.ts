// The design document: everything needed to rebuild a pad. Sizes are millimetres.

export type PadType = 'tacticus' | 'phobos' | 'gravis' | 'terminator'

/** Where a symbol's artwork comes from. */
export type Art =
  | { kind: 'icon'; name: string }
  | { kind: 'mark'; name: string }
  | { kind: 'chapter'; name: string }
  | { kind: 'text'; text: string; font: string }
  | { kind: 'image'; id: string; name: string; data: string; invert: boolean; threshold: number; depth: boolean }

export type Relief = 'flat' | 'bevel' | 'round' | 'chisel' | 'outline' | 'depth'
export type PlateShape = 'none' | 'circle' | 'ring' | 'shield' | 'square' | 'diamond' | 'hex'

export interface SymbolLayer {
  id: string
  art: Art
  x: number // across the pad, measured along the surface from its centre
  y: number // up the pad, likewise
  size: number
  stretch: number // width multiplier
  rotation: number // degrees, clockwise as seen from outside
  flip: boolean
  relief: Relief
  height: number // negative = carved in
  soft: number // 0..1, how far the bevel or rounding reaches in
  weight: number // thicken (+) or thin (-) the artwork, mm
  gap: number // clear space kept around the symbol, mm
  plate: PlateShape
  plateSize: number // relative to the symbol
  plateHeight: number
  hidden: boolean
}

export type Profile = 'none' | 'flat' | 'bevel' | 'stepped' | 'channel' | 'double' | 'chain'
export type EdgeCut = 'straight' | 'crenel' | 'teeth' | 'scallop'
export type Detail =
  | 'none' | 'rivets' | 'bolts' | 'spikes' | 'squares' | 'diamonds' | 'icon'
  | 'hazard' | 'chevrons' | 'meander' | 'runes' | 'notches'

/** Chain sits straight on the pad with no band under it, so nothing else can decorate it. */
export const isChain = (p: Profile) => p === 'chain'

/** Two trims of the same shape can meet on a diagonal, like a picture frame. Otherwise 'joined' leaves the corner to the lower one. */
export const joins = (upper: { profile: Profile }, lower: { profile: Profile }) => upper.profile === lower.profile && upper.profile !== 'none' && !isChain(upper.profile)

export interface Trim {
  profile: Profile
  width: number
  height: number
  edge: EdgeCut
  edgeSize: number
  edgeDepth: number
  detail: Detail
  detailSize: number
  detailGap: number // spacing, centre to centre
  detailHeight: number // negative = carved in
  detailArt: Art
}

export interface UpperTrim extends Trim {
  crest: number // extra height of the raised fin, 0 = off
  crestWidth: number
  crestFrom: number // 0 = lower front corner, 1 = lower back corner
  crestTo: number
  block: boolean // raised centre block at the top
}

export interface LowerTrim extends Trim {
  flare: number // how far the bottom lip kicks out
  plate: boolean // raised centre plate
  plateWidth: number
  plateRise: number
  plateHeight: number
  tab: boolean // hanging tab (gravis and terminator only)
}

export type Pattern =
  | 'smooth' | 'studs' | 'spikes' | 'rivets' | 'icon'
  | 'scales' | 'feathers' | 'chainmail' | 'hex' | 'quilt' | 'plates' | 'weave'
  | 'ribs' | 'bands' | 'hazard' | 'checker'
  | 'circuit' | 'runes' | 'cracks' | 'hammered'
  | 'halved' | 'quartered' | 'pale' | 'bend' | 'saltire' | 'chevron'

export interface Surface {
  pattern: Pattern
  size: number
  height: number // negative = carved in
  rotation: number
  margin: number // plain gap next to the trim
  art: Art
  scratches: number
  dents: number
  bullets: number
  chips: number
  wearDepth: number
  seed: number
}

/** The areas that can be painted in the preview. */
export type Zone = 'panel' | 'pattern' | 'trim' | 'symbol' | 'detail'
/** Preview colours. An empty pattern colour means the surface pattern matches the panel. */
export type Colours = Record<Zone, string> & { metal: Record<Zone, boolean> }
export const ZONES: Zone[] = ['panel', 'pattern', 'trim', 'symbol', 'detail']
export const colours = (c: Record<Zone, string>, metal: Zone[] = []): Colours =>
  ({ ...c, metal: Object.fromEntries(ZONES.map((z) => [z, metal.includes(z)])) as Record<Zone, boolean> })
export const PAINT = colours({ panel: '#2f4a73', pattern: '', trim: '#c9a24b', symbol: '#e9e4d6', detail: '#a9adad' })

export interface Design {
  version: 3
  name: string
  pad: PadType
  large: boolean // terminator only: the bigger Leviathan-box size
  side: 'left' | 'right'
  notches: boolean // the shallow slots in the pad's back edge
  corners: 'joined' | 'lower' | 'upper' // how the two trims meet: see joins() for when they can be joined
  surface: Surface
  upper: UpperTrim
  lower: LowerTrim
  symbols: SymbolLayer[]
  paint: Colours // only for the preview
}

/** Whether two designs have the same shape, whatever their name and colours. */
export const sameShape = (a: Design, b: Design) => (Object.keys(a) as (keyof Design)[]).every((k) => k === 'name' || k === 'paint' || a[k] === b[k])

export const icon = (name: string): Art => ({ kind: 'icon', name })

const plainTrim: Trim = {
  profile: 'none', width: 1, height: 0.3,
  edge: 'straight', edgeSize: 1, edgeDepth: 0.4,
  detail: 'none', detailSize: 0.6, detailGap: 1.7, detailHeight: 0.28, detailArt: icon('fleur-de-lys'),
}

/** Every pad starts blank. The widths are what each kit's own trim uses, ready for when one is added. */
export function padDefaults(pad: PadType): { upper: UpperTrim; lower: LowerTrim } {
  const trim: Trim = { ...plainTrim, width: pad === 'terminator' ? 1.2 : 1 }
  const notched = pad === 'gravis' || pad === 'terminator'
  return {
    upper: {
      ...trim, width: notched ? 0.8 : trim.width,
      crest: 0, crestWidth: 0.6, crestFrom: 0.12, crestTo: 0.88, block: false,
    },
    lower: {
      ...trim, flare: 0, plate: false, plateWidth: 3, plateRise: 0.6, plateHeight: 0.25,
      tab: notched,
    },
  }
}

/** The plain band moulded on the kit part (terminators have none). */
export function kitTrim(d: Design): Design {
  if (d.pad === 'terminator') return d
  return { ...d, upper: { ...d.upper, profile: 'flat', block: d.pad === 'gravis' }, lower: { ...d.lower, profile: 'flat' } }
}

export const DEFAULT_SURFACE: Surface = {
  pattern: 'smooth', size: 1.4, height: 0.25, rotation: 0, margin: 0.15, art: icon('fleur-de-lys'),
  scratches: 0, dents: 0, bullets: 0, chips: 0, wearDepth: 0.2, seed: 1,
}

/** Good starting sizes for a surface pattern. */
export function patternDefaults(p: Pattern): Pick<Surface, 'size' | 'height'> {
  const tall = ({ spikes: [2, 0.7], studs: [1.6, 0.4], rivets: [1.5, 0.3], icon: [2.4, 0.3] } as Partial<Record<Pattern, [number, number]>>)[p]
  if (tall) return { size: tall[0], height: tall[1] }
  return ['halved', 'quartered', 'pale', 'bend', 'saltire', 'chevron'].includes(p) ? { size: 1.6, height: 0.15 } : { size: 1.4, height: 0.2 }
}

/** Good starting sizes for a trim decoration: single pieces, or a band of pattern. */
export function detailDefaults(d: Detail, width: number): Pick<Trim, 'detailSize' | 'detailGap' | 'detailHeight'> {
  const band = ['hazard', 'chevrons', 'meander', 'runes', 'notches'].includes(d)
  return { detailSize: band ? Math.max(0.8, width * 0.9) : d === 'icon' ? 0.95 : 0.6, detailGap: d === 'icon' ? 2 : 1.7, detailHeight: band ? 0.15 : 0.28 }
}

let counter = 0
export const newId = () => `s${Date.now().toString(36)}${(counter++).toString(36)}`

export function newSymbol(art: Art, over: Partial<SymbolLayer> = {}): SymbolLayer {
  return {
    id: newId(), art, x: 0, y: 0, size: 5.4, stretch: 1, rotation: 0, flip: false,
    relief: 'bevel', height: 0.35, soft: 0.35, weight: 0, gap: 0.25,
    plate: 'none', plateSize: 1.25, plateHeight: 0.2, hidden: false, ...over,
  }
}

export function newDesign(pad: PadType = 'tacticus'): Design {
  return {
    version: 3, name: 'Untitled pad', pad, large: false, side: 'left', notches: true, corners: 'joined',
    surface: { ...DEFAULT_SURFACE }, ...padDefaults(pad), symbols: [], paint: PAINT,
  }
}

/** Key under which an artwork's prepared mask is cached. */
export function artKey(a: Art): string {
  switch (a.kind) {
    case 'image': return `image:${a.id}:${a.invert}:${a.threshold}:${a.depth}`
    case 'text': return `text:${a.font}:${a.text}`
    default: return `${a.kind}:${a.name}`
  }
}

/** Every artwork a design needs before it can be built. */
export function artsIn(d: Design): Art[] {
  const out = d.symbols.filter((s) => !s.hidden).map((s) => s.art)
  if (d.surface.pattern === 'icon') out.push(d.surface.art)
  for (const t of [d.upper, d.lower]) if (t.profile !== 'none' && !isChain(t.profile) && t.detail === 'icon') out.push(t.detailArt)
  return out
}
