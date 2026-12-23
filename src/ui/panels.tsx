import { useEffect, useRef, useState } from 'react'
import {
  detailDefaults, isChain, isGear, joins, newDesign, padDefaults, patternDefaults, type Art, type Detail, type EdgeCut, type LowerTrim, type PadType, type Pattern, type PlateShape,
  type Profile, type Relief, type SymbolLayer, type Trim, type UpperTrim,
} from '../design'
import { CHAPTER_MIN, artLabel } from '../art/library'
import { buildWhole, useBuilt } from '../builder'
import { MIN_WALL } from '../geometry/build'
import { STAMP_DETAILS } from '../geometry/patterns'
import { BLANK, CHAPTERS, ownName, type Preset } from '../presets'
import { CRISP, chapterNames, rollArt, rollPad } from '../random'
import { stlBytes } from '../geometry/stl'
import { specFor } from '../geometry/surface'
import { deletePad, download, fileName, listPads, savePad, shareLink, type Saved } from '../storage'
import { edit, reviveDesign, useForge } from '../store'
import { ArtPreview, Section, Segments, Slider, Tiles, Toggle } from './controls'
import { Library } from './Library'
import { PatternThumb, TrimThumb } from './thumbs'

// renders of the real models, made by e2e/thumbs.mjs
const PICS = import.meta.glob<string>('../assets/*.webp', { eager: true, import: 'default', query: '?url' })
const pic = (n: string) => PICS[`../assets/${n}.webp`]
export const lookId = (name: string) => 'look-' + name.toLowerCase().replace(/'/g, '').replace(/ /g, '-')

const PADS: [PadType, string, string][] = [
  ['tacticus', 'Tacticus', 'Standard power armour'], ['phobos', 'Phobos', 'Cut away at the sides'],
  ['gravis', 'Gravis', 'Wider, hanging tab'], ['terminator', 'Terminator', 'Tallest, hanging tab'],
]

function ArtPicker({ art, on, label }: { art: Art; on: (a: Art) => void; label: string }) {
  const [open, setOpen] = useState(false)
  return <>
    <button className="artpick" onClick={() => setOpen(true)}><ArtPreview art={art} /><span>{label}<b>{artLabel(art)}</b></span><em>Change</em></button>
    {art.kind === 'chapter' && <p className="hint">Chapter symbols need about {CHAPTER_MIN} mm to print cleanly. A simpler symbol works better when it is repeated this small.</p>}
    {open && <Library title={label} onPick={on} onClose={() => setOpen(false)} />}
  </>
}

let keepLast = false // remembered while moving between steps
export function PadPanel() {
  const d = useForge((s) => s.design), spec = specFor(d), [keep, setKeep] = useState(keepLast)
  const roll = async () => {
    try { const names = await chapterNames(), f = useForge.getState(); f.load(rollPad({ ...f.design, name: ownName(f.design) }, Math.random, names, keep && f.design.symbols.some((s) => !isGear(s.art)))); f.setPainted(true) }
    catch { useForge.getState().say('The symbols could not be loaded. Check your connection and try again.', true) }
  }
  const use = (p: Preset) => { const f = useForge.getState(); f.load(p.apply(f.design)); if (p !== BLANK) f.setPainted(true) }
  return <>
    <Section title="Shoulder pad">
      <div className="pads" role="radiogroup" aria-label="Pad type">{PADS.map(([k, name, note]) => (
        <button key={k} role="radio" aria-checked={d.pad === k} onClick={() => edit.pad(k)}><img src={pic(`pad-${k}`)} alt="" /><b>{name}</b><span>{note}</span></button>
      ))}</div>
      {d.pad === 'terminator' && <Segments label="Size" value={d.large ? 'large' : 'standard'} options={[['standard', 'Standard'], ['large', 'Leviathan, larger']]} on={(v) => edit.design({ large: v === 'large' })} />}
      {spec.step
        ? <><Segments label="Shoulder" value={d.side} options={[['left', 'Left'], ['right', 'Right']]} on={(side) => edit.design({ side })} />
          <p className="hint">This pad has a clearance step at the front, so left and right are different parts.</p></>
        : <p className="hint">This pad fits either shoulder.</p>}
      {spec.tab && <Toggle label="Hanging tab" value={d.lower.tab} on={(tab) => edit.lower({ tab })} />}
      <Toggle label="Notches in the back edge" value={d.notches} on={(notches) => edit.design({ notches })} />
    </Section>
    <Section title="Random">
      <button className="primary wide" onClick={() => void roll()}>Random pad</button>
      {d.symbols.length > 0 && <Toggle label="Keep my symbols" value={keep} on={(v) => { keepLast = v; setKeep(v) }} />}
      <p className="hint">Rolls a new surface, trims, symbol and colours for this type of pad. Undo brings back the one before.</p>
    </Section>
    <Section title="Start from a chapter">
      <p className="hint">Sets the surface, trims, symbol and colours on this type of pad. Change anything you like afterwards.</p>
      <button className="quiet wide" onClick={() => use(BLANK)}>Blank pad</button>
      {[...new Set(CHAPTERS.map((c) => c.group))].map((g) => <div key={g}>
        <h4>{g}</h4>
        <div className="looks">{CHAPTERS.filter((c) => c.group === g).map((c) => (
          <button key={c.name} onClick={() => use(c)}><img src={pic(lookId(c.name))} alt="" loading="lazy" /><b>{c.name}</b></button>
        ))}</div>
      </div>)}
    </Section>
  </>
}

const PATTERNS: [string, [Pattern, string][]][] = [
  ['Pieces', [['smooth', 'Smooth'], ['studs', 'Studs'], ['spikes', 'Spikes'], ['rivets', 'Rivets'], ['icon', 'Symbol']]],
  ['Armour', [['scales', 'Scales'], ['feathers', 'Feathers'], ['chainmail', 'Chainmail'], ['hex', 'Hexes'], ['quilt', 'Quilted'], ['plates', 'Plating'], ['weave', 'Weave'], ['ribs', 'Ribs'], ['bands', 'Bands']]],
  ['Texture', [['circuit', 'Circuitry'], ['runes', 'Runes'], ['cracks', 'Cracked'], ['hammered', 'Hammered'], ['hazard', 'Hazard'], ['checker', 'Checks']]],
  ['Heraldic', [['halved', 'Halved'], ['quartered', 'Quartered'], ['pale', 'Stripe'], ['bend', 'Sash'], ['saltire', 'Saltire'], ['chevron', 'Chevron']]],
]

export function SurfacePanel() {
  const d = useForge((s) => s.design), s = d.surface, deepest = -(specFor(d).wall - MIN_WALL)
  const set = edit.surface
  const choose = (pattern: Pattern) => {
    set({ pattern, ...patternDefaults(pattern) })
  }
  return <>
    {PATTERNS.map(([title, list]) => (
      <Section key={title} title={title}><Tiles label={title} value={s.pattern} options={list} on={choose} cols={4} render={(p) => <PatternThumb kind={p} />} /></Section>
    ))}
    {s.pattern !== 'smooth' && <Section title="Adjust the pattern">
      {s.pattern === 'icon' && <ArtPicker art={s.art} label="Repeated symbol" on={(art) => set({ art })} />}
      {!['halved', 'quartered'].includes(s.pattern) && <Slider label="Size" value={s.size} min={0.5} max={5} on={(size) => set({ size })} />}
      <Slider label="Height" value={s.height} min={deepest} max={1.5} step={0.01} on={(height) => set({ height })} hint="Below zero carves into the pad." />
      <Slider label="Turn" value={s.rotation} min={-90} max={90} step={1} unit="°" on={(rotation) => set({ rotation })} />
      <Slider label="Gap to trim" value={s.margin} min={0} max={1.5} on={(margin) => set({ margin })} />
      {['cracks', 'hammered', 'circuit', 'runes'].includes(s.pattern) && <button className="quiet" onClick={() => set({ seed: s.seed + 1 })}>Shuffle</button>}
    </Section>}
    <Section title="Battle damage" open={s.scratches + s.dents + s.bullets + s.chips > 0}>
      <Slider label="Scratches" value={s.scratches} min={0} max={60} step={1} unit="" on={(scratches) => set({ scratches })} />
      <Slider label="Dents" value={s.dents} min={0} max={20} step={1} unit="" on={(dents) => set({ dents })} />
      <Slider label="Bullet hits" value={s.bullets} min={0} max={15} step={1} unit="" on={(bullets) => set({ bullets })} />
      <Slider label="Chipped trim" value={s.chips} min={0} max={40} step={1} unit="" on={(chips) => set({ chips })} />
      <Slider label="Depth" value={s.wearDepth} min={0.05} max={0.5} step={0.01} on={(wearDepth) => set({ wearDepth })} />
      <button className="quiet" onClick={() => set({ seed: s.seed + 1 })}>Shuffle the damage</button>
    </Section>
  </>
}

const PROFILES: [Profile, string][] = [['none', 'None'], ['flat', 'Flat'], ['bevel', 'Bevelled'], ['stepped', 'Stepped'], ['channel', 'Channel'], ['double', 'Twin bead'], ['chain', 'Chain']]
const EDGES: [EdgeCut, string][] = [['straight', 'Straight'], ['crenel', 'Battlement'], ['teeth', 'Teeth'], ['scallop', 'Scalloped']]
const DETAILS: [Detail, string][] = [
  ['none', 'Plain'], ['rivets', 'Rivets'], ['bolts', 'Bolts'], ['spikes', 'Spikes'], ['squares', 'Squares'], ['diamonds', 'Diamonds'], ['icon', 'Symbol'],
  ['hazard', 'Hazard'], ['chevrons', 'Chevrons'], ['meander', 'Meander'], ['runes', 'Runes'], ['notches', 'Notches'],
]

function TrimBody({ t, set, which }: { t: Trim; set: (p: Partial<Trim>) => void; which: 'upper' | 'lower' }) {
  const d = useForge((s) => s.design), both = d.upper.profile !== 'none' && d.lower.profile !== 'none'
  const pieces = STAMP_DETAILS.has(t.detail)
  return <>
    <Section title="Shape">
      <Tiles label="Trim shape" value={t.profile} options={PROFILES} on={(profile) => set({ profile, ...(isChain(profile) !== isChain(t.profile) ? { height: isChain(profile) ? 0.45 : 0.3 } : {}) })} render={(p) => <TrimThumb profile={p} />} />
      {t.profile !== 'none' && <>
        <Slider label="Width" value={t.width} min={0.4} max={3} on={(width) => set({ width })} />
        <Slider label="Height" value={t.height} min={0.1} max={1.2} on={(height) => set({ height })} />
      </>}
      {t.profile === 'none' && <p className="hint">The pad is bare here. Pick a shape to add a trim, then decorate it.</p>}
      {both && (joins(d.upper, d.lower)
        ? <Segments label="Corners" value={d.corners} options={[['joined', 'Joined'], ['lower', 'Lower trim'], ['upper', 'Upper trim']]} on={(corners) => edit.design({ corners })} />
        : <><Segments label="Corners" value={d.corners === 'upper' ? 'upper' : 'joined'} options={[['joined', 'Lower trim'], ['upper', 'Upper trim']]} on={(corners) => edit.design({ corners })} />
          <p className="hint">Give both trims the same shape to join them on a diagonal.</p></>)}
    </Section>
    {t.profile !== 'none' && !isChain(t.profile) && <>
      <Section title="Decoration">
        <Tiles label="Trim decoration" value={t.detail} options={DETAILS} on={(detail) => set({ detail, ...detailDefaults(detail, t.width) })}
          render={(p) => <TrimThumb detail={p} />} />
        {t.detail !== 'none' && <>
          {t.detail === 'icon' && <ArtPicker art={t.detailArt} label="Repeated symbol" on={(detailArt) => set({ detailArt })} />}
          <Slider label="Size" value={t.detailSize} min={0.3} max={2.5} on={(detailSize) => set({ detailSize })} hint={pieces ? 'Pieces never get wider than the trim.' : undefined} />
          {pieces && <Slider label="Spacing" value={t.detailGap} min={0.6} max={5} on={(detailGap) => set({ detailGap })} hint="Always spread evenly, in whole pieces." />}
          <Slider label="Height" value={t.detailHeight} min={-0.5} max={1} step={0.01} on={(detailHeight) => set({ detailHeight })} hint="Below zero carves into the trim." />
        </>}
      </Section>
      <Section title="Inner edge" open={t.edge !== 'straight'}>
        <Tiles label="Inner edge" value={t.edge} options={EDGES} on={(edge) => set({ edge })} render={(p) => <TrimThumb edge={p} />} />
        {t.edge !== 'straight' && <>
          <Slider label="Length" value={t.edgeSize} min={0.5} max={3} on={(edgeSize) => set({ edgeSize })} />
          <Slider label="Depth" value={t.edgeDepth} min={0.1} max={1.5} on={(edgeDepth) => set({ edgeDepth })} />
        </>}
      </Section>
    </>}
    <button className="quiet" onClick={() => {
      const { design } = useForge.getState(), from = design[which]
      const { profile, width, height, edge, edgeSize, edgeDepth, detail, detailSize, detailGap, detailHeight, detailArt } = from
      const p = { profile, width, height, edge, edgeSize, edgeDepth, detail, detailSize, detailGap, detailHeight, detailArt }
      if (which === 'upper') edit.lower(p); else edit.upper(p)
      useForge.getState().say(`Copied to the ${which === 'upper' ? 'lower' : 'upper'} trim.`)
    }}>Copy this to the {which === 'upper' ? 'lower' : 'upper'} trim</button>
  </>
}

export function UpperPanel() {
  const t = useForge((s) => s.design.upper), set = (p: Partial<UpperTrim>) => edit.upper(p)
  return <>
    <TrimBody t={t} set={set} which="upper" />
    <Section title="Raised crest" open={t.crest > 0}>
      <Slider label="Crest height" value={t.crest} min={0} max={3} on={(crest) => set({ crest })} hint="A fin along the top edge, as on veteran pads." />
      {t.crest > 0 && <>
        <Slider label="Thickness" value={t.crestWidth} min={0.5} max={2} on={(crestWidth) => set({ crestWidth })} />
        <Slider label="Starts at" value={Math.round(t.crestFrom * 100)} min={0} max={95} step={1} unit="%" on={(v) => set({ crestFrom: Math.min(v / 100, t.crestTo - 0.05) })} />
        <Slider label="Ends at" value={Math.round(t.crestTo * 100)} min={5} max={100} step={1} unit="%" on={(v) => set({ crestTo: Math.max(v / 100, t.crestFrom + 0.05) })} />
      </>}
    </Section>
    {t.profile !== 'none' && !isChain(t.profile) && <Section title="Centre block" open={t.block}><Toggle label="Raised block at the top" value={t.block} on={(block) => set({ block })} /></Section>}
  </>
}

export function LowerPanel() {
  const t = useForge((s) => s.design.lower), set = (p: Partial<LowerTrim>) => edit.lower(p)
  return <>
    <TrimBody t={t} set={set} which="lower" />
    {t.profile !== 'none' && <Section title="Flared lip" open={t.flare > 0}><Slider label="Flare" value={t.flare} min={0} max={1.5} on={(flare) => set({ flare })} hint="Kicks the bottom edge outward." /></Section>}
    <Section title="Centre plate" open={t.plate}>
      <Toggle label="Raised plate in the middle" value={t.plate} on={(plate) => set({ plate })} hint="A place for a number or small symbol." />
      {t.plate && <>
        <Slider label="Width" value={t.plateWidth} min={1} max={7} on={(plateWidth) => set({ plateWidth })} />
        <Slider label="Rise above trim" value={t.plateRise} min={0} max={3} on={(plateRise) => set({ plateRise })} />
        <Slider label="Height" value={t.plateHeight} min={0.05} max={0.8} on={(plateHeight) => set({ plateHeight })} />
      </>}
    </Section>
  </>
}

const RELIEFS: [Relief, string][] = [['flat', 'Flat'], ['bevel', 'Bevelled'], ['round', 'Rounded'], ['chisel', 'Chiselled'], ['outline', 'Outline']]
const PLATES: [PlateShape, string][] = [['none', 'None'], ['circle', 'Disc'], ['ring', 'Ring'], ['shield', 'Shield'], ['square', 'Square'], ['diamond', 'Diamond'], ['hex', 'Hex']]

export function SymbolsPanel() {
  const d = useForge((s) => s.design), sel = useForge((s) => s.selected), select = useForge((s) => s.select)
  const [adding, setAdding] = useState(false), [swapping, setSwapping] = useState(false)
  const list = d.symbols.filter((x) => !isGear(x.art)), s = list.find((x) => x.id === sel), wall = specFor(d).wall - MIN_WALL
  const set = (p: Parameters<typeof edit.symbol>[1]) => s && edit.symbol(s.id, p)
  const swap = (art: Art): Partial<SymbolLayer> => s ? { art, relief: s.relief === 'depth' ? 'flat' : s.relief, ...(art.kind === 'chapter' ? { soft: Math.min(s.soft, CRISP) } : {}) } : {}
  const roll = async () => {
    try {
      const art = rollArt(Math.random, await chapterNames(), s?.art)
      if (s) useForge.getState().change((x) => ({ ...x, symbols: x.symbols.map((y) => (y.id === s.id ? { ...y, ...swap(art), relief: 'flat' } : y)) }), true)
      else edit.addSymbol(art, art.kind === 'chapter' ? { soft: CRISP } : {})
    } catch { useForge.getState().say('The symbols could not be loaded. Check your connection and try again.', true) }
  }
  return <>
    <div className="row"><button className="primary" onClick={() => setAdding(true)}>Add a symbol</button><button className="quiet" onClick={() => void roll()}>Random symbol</button></div>
    {s && <p className="hint">Random swaps the selected symbol and keeps its place and size.</p>}
    {adding && <Library title="Add a symbol" onPick={(a) => edit.addSymbol(a, a.kind === 'image' && a.depth ? { relief: 'depth' } : a.kind === 'chapter' ? { soft: CRISP } : {})} onClose={() => setAdding(false)} />}
    {swapping && s && <Library title="Swap symbol" onPick={(art) => set(swap(art))} onClose={() => setSwapping(false)} />}
    {list.length === 0 && <p className="empty">No symbols yet. Pick from over 4,000, type letters or numbers, or use your own picture. Then drag it into place on the pad.</p>}
    {list.length > 0 && <ul className="layers">{list.slice().reverse().map((x) => (
      <li key={x.id} aria-current={x.id === sel}>
        <button className="pick" onClick={() => select(x.id === sel ? null : x.id)}><ArtPreview art={x.art} /><span>{artLabel(x.art)}</span></button>
        <button className="icon" aria-label={x.hidden ? 'Show' : 'Hide'} aria-pressed={x.hidden} title={x.hidden ? 'Show' : 'Hide'} onClick={() => edit.symbol(x.id, { hidden: !x.hidden })}>{x.hidden ? '○' : '●'}</button>
        <button className="icon" aria-label="Remove" title="Remove" onClick={() => edit.removeSymbol(x.id)}>✕</button>
      </li>
    ))}</ul>}
    {list.length > 0 && !s && <p className="hint">Pick a symbol in the list, or click it on the pad, to change it.</p>}
    {s && <>
      <Section title="Symbol">
        <div className="row"><button className="quiet" onClick={() => setSwapping(true)}>Swap</button><button className="quiet" onClick={() => edit.copySymbol(s.id)}>Duplicate</button><button className="quiet" title="Put it in the middle of the pad" onClick={() => edit.centreSymbol(s.id)}>Centre</button>
          {list.length > 1 && <><button className="quiet" onClick={() => edit.moveSymbol(s.id, 1)}>Forward</button><button className="quiet" onClick={() => edit.moveSymbol(s.id, -1)}>Back</button></>}</div>
        {s.art.kind === 'text' && <label className="textfield">Text<input value={s.art.text} maxLength={16} onChange={(e) => s.art.kind === 'text' && set({ art: { ...s.art, text: e.target.value } })} /></label>}
        {s.art.kind === 'image' && <>
          <Toggle label="Use shading as sculpted depth" value={s.art.depth} hint="For greyscale height pictures: bright is high." on={(depth) => s.art.kind === 'image' && set({ art: { ...s.art, depth }, relief: depth ? 'depth' : 'flat' })} />
          <Toggle label="Swap light and dark" value={s.art.invert} on={(invert) => s.art.kind === 'image' && set({ art: { ...s.art, invert } })} />
          {!s.art.depth && <Slider label="Darkness cut-off" value={Math.round(s.art.threshold * 100)} min={5} max={95} step={5} unit="%" on={(v) => s.art.kind === 'image' && set({ art: { ...s.art, threshold: v / 100 } })} />}
        </>}
      </Section>
      <Section title="Sculpting">
        {s.relief !== 'depth' && <Segments label="Style" value={s.relief} options={RELIEFS} on={(relief) => set({ relief })} />}
        <Slider label="Height" value={s.height} min={-wall} max={1.6} step={0.01} on={(height) => set({ height })} hint="Below zero carves it into the pad." />
        {['bevel', 'round', 'chisel', 'outline'].includes(s.relief) && <Slider label={s.relief === 'outline' ? 'Line width' : 'Softness'} value={Math.round(s.soft * 100)} min={5} max={100} step={5} unit="%" on={(v) => set({ soft: v / 100 })} />}
        <Slider label="Thicken" value={s.weight} min={-0.2} max={0.4} step={0.01} on={(weight) => set({ weight })} hint="Thickens thin lines so they print." />
        <Slider label="Clear space" value={s.gap} min={0} max={1.5} on={(gap) => set({ gap })} hint="Keeps the surface pattern away from the symbol." />
      </Section>
      <Section title="Placement">
        <Slider label="Size" value={s.size} min={1} max={12} on={(size) => set({ size })} hint={s.art.kind === 'chapter' && s.size < CHAPTER_MIN ? `Below ${CHAPTER_MIN} mm the finest lines of this symbol may not print.` : undefined} />
        <Slider label="Turn" value={s.rotation} min={-180} max={180} step={1} unit="°" on={(rotation) => set({ rotation })} />
        <Slider label="Across" value={s.x} min={-6} max={6} on={(x) => set({ x })} />
        <Slider label="Up" value={s.y} min={-4.5} max={6} on={(y) => set({ y })} />
        <Slider label="Stretch" value={Math.round(s.stretch * 100)} min={40} max={200} step={5} unit="%" on={(v) => set({ stretch: v / 100 })} />
        <div className="row"><button className="quiet" aria-pressed={s.flip} onClick={() => set({ flip: !s.flip })}>Mirror</button><button className="quiet" onClick={() => set({ rotation: 0, stretch: 1 })}>Straighten</button></div>
      </Section>
      <Section title="Backing" open={s.plate !== 'none'}>
        <Segments label="Shape" value={s.plate} options={PLATES} on={(plate) => set({ plate })} />
        {s.plate !== 'none' && <>
          <Slider label="Size" value={Math.round(s.plateSize * 100)} min={80} max={200} step={5} unit="%" on={(v) => set({ plateSize: v / 100 })} />
          <Slider label="Height" value={s.plateHeight} min={-wall} max={0.8} step={0.01} on={(plateHeight) => set({ plateHeight })} />
        </>}
      </Section>
    </>}
  </>
}

export function FinishPanel({ snapshot }: { snapshot: () => string }) {
  const d = useForge((s) => s.design), { say, load } = useForge.getState()
  const pad = useBuilt((s) => s.pad), gear = useBuilt((s) => s.gear), size = useBuilt((s) => s.size), [working, setWorking] = useState(false), [pads, setPads] = useState<Saved[]>([])
  const [quality, setQuality] = useState<'fine' | 'print'>('print'), file = useRef<HTMLInputElement>(null)
  const refresh = () => listPads().then(setPads).catch(() => say('Saved pads are not available in this browser window.', true))
  useEffect(() => { void refresh() }, []) // eslint-disable-line
  const spec = specFor(d)
  const get = async (sides: ('left' | 'right')[]) => {
    setWorking(true)
    try {
      for (const side of sides) {
        const r = await buildWhole({ ...d, side }, quality)
        download(stlBytes(r.pad), `${fileName(d)}${spec.step ? `-${side}` : ''}.stl`, 'model/stl')
      }
      say(sides.length > 1 ? 'Both pads downloaded.' : 'STL downloaded.')
    } catch (e) { say((e as Error).message, true) }
    setWorking(false)
  }
  const keep = async () => {
    try { await savePad({ id: crypto.randomUUID(), name: d.name, when: Date.now(), thumb: snapshot(), design: d }); await refresh(); say('Saved to your pads.') }
    catch { say('This pad could not be saved in this browser.', true) }
  }
  return <>
    <Section title="Download for printing">
      <Segments label="Mesh" value={quality} options={[['fine', 'Standard'], ['print', 'Finest']]} on={setQuality} />
      <button className="primary wide" disabled={working} onClick={() => void get([d.side])}>{working ? 'Preparing…' : spec.step ? `Download ${d.side} pad (STL)` : 'Download STL'}</button>
      {spec.step && <button className="quiet wide" disabled={working} onClick={() => void get(['left', 'right'])}>Download left and right</button>}
      {pad && <dl className="facts">
        <div><dt>Size</dt><dd>{size.map((v) => v.toFixed(1)).join(' × ')} mm</dd></div>
        <div><dt>Resin</dt><dd>{((pad.volume + gear.reduce((s, g) => s + g.volume, 0)) / 1000).toFixed(2)} ml before supports</dd></div>
        <div><dt>Mesh</dt><dd>One closed solid</dd></div>
      </dl>}
      {pad?.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
      <p className="hint">The file is in millimetres and has no supports. Tilt it and add supports in your slicer.</p>
    </Section>
    <Section title="Your pads" aside={<small>{pads.length || ''}</small>}>
      <button className="quiet wide" onClick={() => void keep()}>Save this pad</button>
      {pads.length === 0 ? <p className="hint">Saved pads stay in this browser. Download a design file as a backup.</p> :
        <ul className="saved">{pads.map((p) => (
          <li key={p.id}>
            <button onClick={() => { try { load(reviveDesign(p.design)); say(`Opened “${p.name}”.`) } catch (e) { say((e as Error).message, true) } }}><img src={p.thumb} alt="" /><span>{p.name}</span></button>
            <button className="icon" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => { if (confirm(`Delete “${p.name}”? This can't be undone.`)) void deletePad(p.id).then(refresh) }}>✕</button>
          </li>))}</ul>}
    </Section>
    <Section title="Move or share a design" open={false}>
      <div className="row">
        <button className="quiet" onClick={() => download(JSON.stringify(d, null, 1), `${fileName(d)}.pauldron.json`, 'application/json')}>Download design file</button>
        <button className="quiet" onClick={() => file.current?.click()}>Open design file</button>
      </div>
      <button className="quiet wide" onClick={() => {
        const { url, dropped } = shareLink(d)
        navigator.clipboard.writeText(url).then(() => say(dropped ? 'Link copied, without your uploaded pictures.' : 'Link copied.'), () => say('The link could not be copied.', true))
      }}>Copy share link</button>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = ''
        void f?.text().then((t) => { load(reviveDesign(JSON.parse(t))); say('Design opened.') }).catch(() => say('That is not a Pauldron Forge design file.', true))
      }} />
      <button className="quiet wide" onClick={() => load({ ...newDesign(d.pad), ...padDefaults(d.pad) })}>Start again with a blank pad</button>
    </Section>
  </>
}
