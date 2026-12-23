import { create } from 'zustand'
import {
  DEFAULT_SURFACE, PAINT, ZONES, isGear, joins, newDesign, newGear, newSymbol, padDefaults, type Art, type Colours, type Design, type LowerTrim, type PadType,
  type Surface, type SymbolLayer, type UpperTrim,
} from './design'
import { gearInfo } from './art/gear'
import { middleOf, specFor } from './geometry/surface'

export type Tab = 'pad' | 'surface' | 'upper' | 'lower' | 'symbols' | 'gear' | 'finish'

interface State {
  design: Design
  selected: string | null
  tab: Tab
  live: boolean // a slider or drag is moving right now
  past: Design[]
  future: Design[]
  painted: boolean // the paint preview is on
  notice: { text: string; bad?: boolean } | null
  setTab: (t: Tab) => void
  select: (id: string | null) => void
  change: (f: (d: Design) => Design, ownStep?: boolean) => void
  begin: () => void
  end: () => void
  undo: () => void
  redo: () => void
  load: (d: Design) => void
  setPainted: (on: boolean) => void
  say: (text: string, bad?: boolean) => void
}

// colours used to be kept here rather than in the design, so old designs still pick theirs up
const stored = (): Partial<Colours> & { on?: boolean } => { try { return JSON.parse(localStorage.getItem('forge-paint') ?? '{}') ?? {} } catch { return {} } }

let gestureStart: Design | null = null
let lastPush = 0
let noticeTimer = 0

export const useForge = create<State>((set, get) => ({
  design: newDesign(), selected: null, tab: 'pad', live: false, past: [], future: [], painted: !!stored().on, notice: null,
  setTab: (tab) => set({ tab }),
  select: (selected) => set({ selected }),
  change: (f, ownStep) => {
    const { design, past, live } = get(), next = f(design)
    if (next === design) return
    if (live) return set({ design: next })
    // quick repeat edits (typing, clicking a stepper) collapse into one undo step
    const now = Date.now(), merge = !ownStep && now - lastPush < 350 && past.length > 0
    lastPush = ownStep ? 0 : now
    set({ design: next, past: merge ? past : [...past.slice(-79), design], future: [] })
  },
  begin: () => { if (!get().live) { gestureStart = get().design; set({ live: true }) } },
  end: () => {
    const { design, past, live } = get()
    if (!live) return
    const moved = gestureStart && gestureStart !== design
    set({ live: false, ...(moved ? { past: [...past.slice(-79), gestureStart!], future: [] } : {}) })
    gestureStart = null; lastPush = 0
  },
  undo: () => {
    const { past, design, future, selected } = get()
    if (!past.length) return
    const d = past[past.length - 1]; lastPush = 0
    set({ design: d, past: past.slice(0, -1), future: [design, ...future], selected: d.symbols.some((s) => s.id === selected) ? selected : null })
  },
  redo: () => {
    const { past, design, future } = get()
    if (!future.length) return
    lastPush = 0
    set({ design: future[0], past: [...past, design], future: future.slice(1) })
  },
  load: (d) => { lastPush = 0; set({ past: [...get().past.slice(-79), get().design], future: [], design: d, selected: null }) },
  setPainted: (on) => { try { localStorage.setItem('forge-paint', JSON.stringify({ ...stored(), on })) } catch { /* private window */ } set({ painted: on }) },
  say: (text, bad) => { clearTimeout(noticeTimer); set({ notice: { text, bad } }); noticeTimer = window.setTimeout(() => set({ notice: null }), bad ? 7000 : 3500) },
}))

const change = (f: (d: Design) => Design) => useForge.getState().change(f)
export const edit = {
  surface: (p: Partial<Surface>) => change((d) => ({ ...d, surface: { ...d.surface, ...p } })),
  upper: (p: Partial<UpperTrim>) => change((d) => ({ ...d, upper: { ...d.upper, ...p } })),
  lower: (p: Partial<LowerTrim>) => change((d) => ({ ...d, lower: { ...d.lower, ...p } })),
  paint: (p: Partial<Colours>) => {
    change((d) => ({ ...d, paint: { ...d.paint, ...p } }))
    useForge.getState().setPainted(true)
  },
  design: (p: Partial<Design>) => change((d) => ({ ...d, ...p })),
  /** Swap the pad but keep the look: only sizes tied to the pad itself change. */
  pad: (pad: PadType) => change((d) => {
    if (d.pad === pad) return d
    const was = padDefaults(d.pad), now = padDefaults(pad)
    return {
      ...d, pad,
      upper: { ...d.upper, width: d.upper.width === was.upper.width ? now.upper.width : d.upper.width },
      lower: { ...d.lower, tab: now.lower.tab, width: d.lower.width === was.lower.width ? now.lower.width : d.lower.width },
    }
  }),
  addSymbol: (art: Art, over: Partial<SymbolLayer> = {}) => {
    const s = (isGear(art) ? newGear : newSymbol)(art, { y: middleOf(useForge.getState().design), ...over })
    change((d) => ({ ...d, symbols: [...d.symbols, s] }))
    useForge.getState().select(s.id)
  },
  symbol: (id: string, p: Partial<SymbolLayer>) =>
    change((d) => ({ ...d, symbols: d.symbols.map((s) => (s.id === id ? { ...s, ...p } : s)) })),
  centreSymbol: (id: string) => edit.symbol(id, { x: 0, y: middleOf(useForge.getState().design) }),
  removeSymbol: (id: string) => {
    change((d) => ({ ...d, symbols: d.symbols.filter((s) => s.id !== id) }))
    if (useForge.getState().selected === id) useForge.getState().select(null)
  },
  copySymbol: (id: string) => {
    const s = useForge.getState().design.symbols.find((x) => x.id === id)
    if (s) { const { id: _, ...rest } = s; edit.addSymbol(s.art, { ...rest, x: s.x + 0.6, y: s.y - 0.6 }) }
  },
  /** Up (+) or down (-) the stack among its own kind: accessories always lie above symbols. */
  moveSymbol: (id: string, by: number) => change((d) => {
    const it = d.symbols.find((s) => s.id === id)
    if (!it) return d
    const kind = d.symbols.filter((s) => isGear(s.art) === isGear(it.art)), i = kind.indexOf(it), j = Math.max(0, Math.min(kind.length - 1, i + by))
    if (i === j) return d
    kind.splice(i, 1); kind.splice(j, 0, it)
    return { ...d, symbols: d.symbols.map((s) => (isGear(s.art) === isGear(it.art) ? kind.shift()! : s)) }
  }),
}

function revivePaint(p: Partial<Colours>): Colours {
  const out: Colours = { ...PAINT, metal: { ...PAINT.metal } }
  for (const z of ZONES) {
    if (typeof p[z] === 'string' && (/^#[0-9a-f]{6}$/i.test(p[z]) || (z === 'pattern' && !p[z]))) out[z] = p[z]
    if (typeof p.metal?.[z] === 'boolean') out.metal[z] = p.metal[z]
  }
  return out
}

/** Accept a design from a file or link, filling in anything missing. */
export function reviveDesign(raw: unknown): Design {
  const r = raw as Partial<Design> | null
  if (!r || typeof r !== 'object' || !['tacticus', 'phobos', 'gravis', 'terminator'].includes(r.pad as string))
    throw new Error('That does not look like a Pauldron Forge design.')
  const base = newDesign(r.pad)
  // take only known fields, and only when they have the right type
  const fill = <T extends object>(def: T, got: unknown): T => {
    const out = { ...def } as Record<string, unknown>, g = (got && typeof got === 'object' ? got : {}) as Record<string, unknown>
    for (const k of Object.keys(out)) {
      const v = g[k]
      if (typeof v === typeof out[k] && v !== null && (typeof v !== 'number' || Number.isFinite(v))) out[k] = v
    }
    return out as T
  }
  const large = !!r.large, upper = fill(base.upper, r.upper), lower = fill(base.lower, r.lower)
  // trim shapes that have been dropped become their closest match
  const old: Record<string, UpperTrim['profile']> = { round: 'bevel', slope: 'flat', rope: 'double' }
  for (const t of [upper, lower]) t.profile = old[t.profile] ?? t.profile
  // the crest used to be one-sided with a rounded end
  if (upper.crestTo === 1 && (upper.crestFrom === 0.28 || upper.crestFrom === 0.3)) Object.assign(upper, { crestFrom: base.upper.crestFrom, crestTo: base.upper.crestTo, crestWidth: base.upper.crestWidth, crest: Math.min(upper.crest, 1) })
  // the upper trim's width used to include the bare rim beside the clearance step
  const step = specFor({ pad: base.pad, large }).step
  if (((r.version as number) ?? 1) < 2 && step) upper.width = Math.max(0.7, Math.round((upper.width - step.depth) * 100) / 100)
  // joined corners are newer: matching trims get them, and a choice made for unlike trims stays
  const was = r.corners as string, corners: Design['corners'] = ((r.version as number) ?? 1) < 3 && (was !== 'upper' || joins(upper, lower)) ? 'joined' : was === 'upper' || was === 'lower' ? was : 'joined'
  return {
    version: 3, pad: base.pad,
    name: typeof r.name === 'string' ? r.name.slice(0, 80) : base.name,
    large, notches: r.notches !== false, corners, side: r.side === 'right' ? 'right' : 'left',
    surface: fill(DEFAULT_SURFACE, r.surface), upper, lower,
    paint: revivePaint(r.paint ?? stored()),
    // accessories that have been dropped from the library are left out
    symbols: (Array.isArray(r.symbols) ? r.symbols : []).filter((s) => s?.art?.kind && (s.art.kind !== 'gear' || gearInfo(s.art.name))).slice(0, 40).map((s) => {
      const def = (isGear(s.art) ? newGear : newSymbol)(s.art)
      return { ...fill(def, s), id: def.id }
    }),
  }
}
