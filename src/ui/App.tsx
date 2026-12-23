import { useEffect, useRef, useState } from 'react'
import { startBuilding, useBuilt } from '../builder'
import { MATERIALS, isGear, newGear, runInfo, sameShape, type Material, type SymbolLayer, type Zone } from '../design'
import { gearInfo } from '../art/gear'
import { designFromHash, keepDraft, lastDraft } from '../storage'
import { edit, useForge, type Tab } from '../store'
import { Viewer, type View } from '../viewer'
import { BLANK, CHAPTERS } from '../presets'
import { GearPanel } from './GearPanel'
import { FinishPanel, LowerPanel, PadPanel, SurfacePanel, SymbolsPanel, UpperPanel } from './panels'

const TABS: [Tab, string, string][] = [
  // icon paths on a 24 grid: a pad with the part being edited filled in
  ['pad', 'Pad', 'M4 20V14C4 7 8 3 12 3s8 4 8 11v6Z'],
  ['surface', 'Surface', 'M7 16v-2.500C7 9 9.500 6 12 6s5 3 5 7.500V16Z'],
  ['upper', 'Upper trim', 'M4 17V14C4 7 8 3 12 3s8 4 8 11v3h-2.600V14C17.400 9 15 5.700 12 5.700S6.600 9 6.600 14v3Z'],
  ['lower', 'Lower trim', 'M4 16.800H20V20H4Z'],
  ['symbols', 'Symbols', 'M12 7l1.700 3.500 3.800.5-2.800 2.700.7 3.800-3.400-1.800-3.400 1.800.7-3.800L6.500 11l3.800-.5Z'],
  ['gear', 'Accessories', 'M12 6.500a4 4 0 0 0-4 4c0 1.500.7 2.500 1.600 3.200V16h4.800v-2.300c.9-.7 1.600-1.700 1.600-3.200a4 4 0 0 0-4-4Z'],
  ['finish', 'Save & print', 'M10.700 7h2.600v5h3L12 17l-4.300-5h3Z'],
]
const MADE: Record<Material, string> = { bone: 'Bone', steel: 'Steel', brass: 'Brass', leather: 'Leather', paper: 'Parchment', wax: 'Wax and cloth', fur: 'Fur and stone' }
const VIEWS: [View, string][] = [['angle', 'Angle'], ['front', 'Outside'], ['left', 'Side'], ['top', 'Top'], ['back', 'Inside']]

export function App() {
  const { tab, setTab, design, selected, painted, setPainted, undo, redo, notice } = useForge()
  const past = useForge((s) => s.past.length), future = useForge((s) => s.future.length)
  const host = useRef<HTMLDivElement>(null), viewer = useRef<Viewer | null>(null), panel = useRef<HTMLDivElement>(null)
  const { pad, gear, size, busy, error, design: built } = useBuilt(), paint = design.paint
  const [colours, setColours] = useState(false)

  useEffect(() => {
    try { viewer.current = new Viewer(host.current!) }
    catch { useBuilt.setState({ error: 'This browser could not start 3D graphics. Try turning on hardware acceleration.' }); return }
    let stop = () => {}, off = false
    ;(window as unknown as { forge: unknown }).forge = { viewer: viewer.current, store: useForge, built: useBuilt, looks: [BLANK, ...CHAPTERS], newGear } // for the test scripts
    void (async () => {
      try {
        const d = designFromHash() ?? (await lastDraft().catch(() => null))
        if (d && !off) useForge.setState({ design: d })
      } catch { useForge.getState().say('That share link is damaged, so a blank pad was opened.', true) }
      if (!off) stop = startBuilding()
    })()
    return () => { off = true; stop(); viewer.current?.dispose() }
  }, [])

  useEffect(() => { if (pad) viewer.current?.setPad(pad) }, [pad])
  useEffect(() => { viewer.current?.setGear(gear) }, [gear])
  // new colours wait for the shape they belong to
  const showing = built && !sameShape(built, design) ? built.paint : paint
  useEffect(() => viewer.current?.setPaint(showing, painted), [showing, painted, pad, gear])
  // what is selected, if the open tab is the one for it
  const active = design.symbols.find((s) => s.id === selected && tab === (isGear(s.art) ? 'gear' : 'symbols')) ?? null
  useEffect(() => { viewer.current?.setSelection(active) }, [design, active])
  // the sliders that move, size or turn a symbol bring up the middle lines too
  const live = useForge((s) => s.live), held = useRef<SymbolLayer | null>(null)
  useEffect(() => {
    if (!live) { held.current = null; viewer.current?.hideGuides(); return }
    const s = active
    if (!s) return
    const was = (held.current ??= s)
    if ((['x', 'y', 'size', 'rotation', 'stretch'] as const).some((k) => s[k] !== was[k])) viewer.current?.guide(s)
  }, [design, live, active])
  useEffect(() => { const t = setTimeout(() => void keepDraft(design).catch(() => {}), 150); return () => clearTimeout(t) }, [design])
  useEffect(() => {
    const flush = () => void keepDraft(useForge.getState().design).catch(() => {})
    addEventListener('pagehide', flush)
    return () => removeEventListener('pagehide', flush)
  }, [])
  useEffect(() => { panel.current?.scrollTo(0, 0) }, [tab])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if ((t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') || document.querySelector('dialog[open]')) return
      const st = useForge.getState(), s = st.design.symbols.find((x) => x.id === st.selected)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      else if (!s || st.tab !== (isGear(s.art) ? 'gear' : 'symbols')) return
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); edit.removeSymbol(s.id) }
      else if (e.key === 'Escape') st.select(null)
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); edit.copySymbol(s.id) }
      else if (e.key.startsWith('Arrow') && t.tagName !== 'INPUT') {
        e.preventDefault()
        const k = e.shiftKey ? 0.5 : 0.1, [dx, dy] = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] }[e.key] ?? [0, 0]
        edit.symbol(s.id, { x: +(s.x + dx).toFixed(2), y: +(s.y + dy).toFixed(2) })
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [undo, redo])

  const metal = (k: Zone) => paint.metal[k === 'pattern' && !paint.pattern ? 'panel' : k]
  const made = new Set(design.symbols.flatMap((s) => (s.hidden ? [] : s.art.kind === 'model' ? [2] : s.art.kind === 'gear' ? [...(gearInfo(s.art.name)?.mats ?? []), ...(runInfo(s.art) && s.bolted ? [2] : [])] : [])))
  const used = MATERIALS.filter((_, i) => made.has(i + 1))
  const swatch = (k: Zone, name: string) => (
    <div key={k}>
      <label><input type="color" value={paint[k] || paint.panel} onChange={(e) => edit.paint({ [k]: e.target.value })} />{name}</label>
      <button aria-pressed={metal(k)} aria-label={`${name} metallic`} onClick={() => edit.paint({ metal: { ...paint.metal, [k]: !metal(k) }, [k]: paint[k] || paint.panel })}>Metallic</button>
    </div>
  )
  return (
    <div className="app">
      <header className="top">
        <h1>Pauldron Forge</h1>
        <input className="name" aria-label="Pad name" value={design.name} maxLength={60} onChange={(e) => edit.design({ name: e.target.value })} />
        <div className="acts">
          <button onClick={undo} disabled={!past} title="Undo (Ctrl+Z)">Undo</button>
          <button onClick={redo} disabled={!future} title="Redo (Ctrl+Y)">Redo</button>
          <button className="primary" onClick={() => setTab('finish')}>Download</button>
        </div>
      </header>
      <nav className="rail" aria-label="Steps">{TABS.map(([k, name, path]) => (
        <button key={k} aria-current={tab === k ? 'step' : undefined} onClick={() => setTab(k)}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M4 20V14C4 7 8 3 12 3s8 4 8 11v6Z" className="ghost" /><path d={path} className="part" /></svg>{name}
        </button>
      ))}</nav>
      <div className="panel" ref={panel}>
        {tab === 'pad' && <PadPanel />}
        {tab === 'surface' && <SurfacePanel />}
        {tab === 'upper' && <UpperPanel />}
        {tab === 'lower' && <LowerPanel />}
        {tab === 'symbols' && <SymbolsPanel />}
        {tab === 'gear' && <GearPanel />}
        {tab === 'finish' && <FinishPanel snapshot={() => viewer.current?.snapshot() ?? ''} />}
      </div>
      <main className="stage">
        <div className="canvas" ref={host} data-ready={!busy && !!pad} />
        <div className="views" role="group" aria-label="View">{VIEWS.map(([v, n]) => <button key={v} onClick={() => viewer.current?.look(v)}>{n}</button>)}</div>
        <div className="painter">
          <button aria-pressed={painted} onClick={() => setPainted(!painted)}>Paint preview</button>
          <button aria-expanded={colours} onClick={() => setColours(!colours)}>Colours</button>
          {colours && <div className="swatches">{swatch('panel', 'Panel')}{design.surface.pattern !== 'smooth' && swatch('pattern', 'Pattern')}{swatch('trim', 'Trim')}{swatch('symbol', 'Symbol')}{swatch('detail', 'Rivets')}{used.length > 0 && <b>Accessories</b>}{used.map((m) => swatch(m, MADE[m]))}<small>Only for looking. Prints have no colour.</small></div>}
        </div>
        <p className="status" role="status">{error ? <b>{error}</b> : busy ? 'Shaping…' : pad ? `${size.map((v) => v.toFixed(1)).join(' × ')} mm` : ''}</p>
        {active && <p className="tip">Drag to move (Alt: no snapping). {runInfo(active.art) ? 'The dot turns it.' : 'Corner dot sizes and turns.'}</p>}
        {notice && <p className={`notice ${notice.bad ? 'bad' : ''}`} role="alert">{notice.text}</p>}
      </main>
    </div>
  )
}
