import { useState } from 'react'
import { GEAR, GEAR_MIN, gearInfo } from '../art/gear'
import { artLabel } from '../art/library'
import { isGear, newGear, runInfo, type Art, type SymbolLayer } from '../design'
import { edit, useForge } from '../store'
import { ArtPreview, Section, Segments, Slider } from './controls'
import { GearLibrary } from './GearLibrary'

export function GearPanel() {
  const d = useForge((s) => s.design), sel = useForge((s) => s.selected), select = useForge((s) => s.select)
  const [adding, setAdding] = useState(false), [swapping, setSwapping] = useState(false)
  const list = d.symbols.filter((x) => isGear(x.art)), s = list.find((x) => x.id === sel), run = s && runInfo(s.art), info = s?.art.kind === 'gear' ? gearInfo(s.art.name) : undefined
  const set = (p: Partial<SymbolLayer>) => s && edit.symbol(s.id, p)
  /** A different piece in the same place, at its own natural size. */
  const swap = (art: Art): Partial<SymbolLayer> => {
    const n = newGear(art), was = s && runInfo(s.art), now = runInfo(art)
    return { art, size: n.size, height: n.height, rigid: n.rigid, stretch: 1, bolted: n.bolted, ...(!!was === !!now ? {} : { rotation: n.rotation, sag: n.sag, reach: 1 }) }
  }
  const roll = () => {
    const now = s?.art.kind === 'gear' ? s.art.name : '', pool = GEAR.filter((g) => g.name !== now && (!s || !!g.period === !!run)), art: Art = { kind: 'gear', name: pool[Math.floor(Math.random() * pool.length)].name }
    if (s) useForge.getState().change((x) => ({ ...x, symbols: x.symbols.map((y) => (y.id === s.id ? { ...y, ...swap(art) } : y)) }), true)
    else edit.addSymbol(art)
  }
  return <>
    <div className="row"><button className="primary" onClick={() => setAdding(true)}>Add an accessory</button><button className="quiet" onClick={roll}>Random accessory</button></div>
    {s && <p className="hint">Random swaps the selected accessory and keeps its place.</p>}
    {adding && <GearLibrary title="Add an accessory" onPick={(a) => edit.addSymbol(a)} onClose={() => setAdding(false)} />}
    {swapping && s && <GearLibrary title="Swap accessory" onPick={(a) => set(swap(a))} onClose={() => setSwapping(false)} />}
    {!list.length && <p className="empty">No accessories yet. Add skulls, purity seals, blades, books, ammo or trophies, run a chain or belt right across the pad, or use your own 3D model. Then drag it into place.</p>}
    {!!list.length && <ul className="layers">{list.slice().reverse().map((x) => (
      <li key={x.id} aria-current={x.id === sel}>
        <button className="pick" onClick={() => select(x.id === sel ? null : x.id)}><ArtPreview art={x.art} /><span>{artLabel(x.art)}</span></button>
        <button className="icon" aria-label={x.hidden ? 'Show' : 'Hide'} aria-pressed={x.hidden} title={x.hidden ? 'Show' : 'Hide'} onClick={() => edit.symbol(x.id, { hidden: !x.hidden })}>{x.hidden ? '○' : '●'}</button>
        <button className="icon" aria-label="Remove" title="Remove" onClick={() => edit.removeSymbol(x.id)}>✕</button>
      </li>
    ))}</ul>}
    {!!list.length && !s && <p className="hint">Pick an accessory in the list, or click it on the pad, to change it.</p>}
    {s && <>
      <Section title="Accessory">
        <div className="row"><button className="quiet" onClick={() => setSwapping(true)}>Swap</button><button className="quiet" onClick={() => edit.copySymbol(s.id)}>Duplicate</button><button className="quiet" title="Put it in the middle of the pad" onClick={() => edit.centreSymbol(s.id)}>Centre</button></div>
        {list.length > 1 && <div className="row"><button className="quiet" title="Lay it over the others" onClick={() => edit.moveSymbol(s.id, 1)}>Forward</button><button className="quiet" title="Lay it under the others" onClick={() => edit.moveSymbol(s.id, -1)}>Back</button></div>}
      </Section>
      <Section title="Shape">
        {!run && <Segments label="On the curve" value={s.rigid ? 'rigid' : 'morph'} options={[['rigid', 'Rigid'], ['morph', 'Morphing']]} on={(v) => set({ rigid: v === 'rigid' })} />}
        {!run && <p className="hint">{s.rigid ? 'Keeps its own shape, and is filled in behind where the pad curves away.' : 'Bends to follow the pad.'}</p>}
        <Slider label={run ? 'Thickness' : 'Size'} value={s.size} min={run ? 0.6 : 1} max={run ? 4 : 12} on={(size) => set({ size })}
          hint={info && s.size < info.size * GEAR_MIN ? `Below ${(info.size * GEAR_MIN).toFixed(1)} mm its finest parts may not print.` : s.art.kind === 'model' ? 'Check that no part of your model is thinner than about 0.3 mm at this size.' : undefined} />
        <Slider label="Depth" value={Math.round(s.height * 100)} min={20} max={200} step={5} unit="%" on={(v) => set({ height: v / 100 })} hint="How far it stands out from the pad." />
        <Slider label="Sink in" value={s.sink} min={0} max={1.5} on={(sink) => set({ sink })} hint="Pushes it into the pad." />
      </Section>
      {run && <Section title="Ends">
        <Segments label="Finish" value={s.bolted ? 'bolt' : 'wrap'} options={[['bolt', 'Bolted on'], ['wrap', 'Round the edge']]} on={(v) => set({ bolted: v === 'bolt' })} />
        {s.bolted && <Slider label="Length" value={Math.round(s.reach * 100)} min={25} max={100} step={5} unit="%" on={(v) => set({ reach: v / 100 })} />}
        <Slider label="Hang" value={s.sag} min={-2} max={2} on={(sag) => set({ sag })} hint="Lets the middle droop. Below zero it arches up." />
      </Section>}
      <Section title="Placement">
        <Slider label="Turn" value={s.rotation} min={-180} max={180} step={1} unit="°" on={(rotation) => set({ rotation })} />
        <Slider label="Across" value={s.x} min={-6} max={6} on={(x) => set({ x })} />
        <Slider label="Up" value={s.y} min={-4.5} max={6} on={(y) => set({ y })} />
        {!run && <Slider label="Stretch" value={Math.round(s.stretch * 100)} min={40} max={200} step={5} unit="%" on={(v) => set({ stretch: v / 100 })} />}
        <div className="row"><button className="quiet" aria-pressed={s.flip} onClick={() => set({ flip: !s.flip })}>Mirror</button><button className="quiet" onClick={() => set({ rotation: 0, stretch: 1 })}>Straighten</button></div>
      </Section>
    </>}
  </>
}
