import { useRef, useState } from 'react'
import { artLabel } from '../art/library'
import type { SymbolLayer } from '../design'
import { edit, useForge } from '../store'
import { ArtPreview } from './controls'

const Arrow = ({ down = false }) => <svg viewBox="0 0 12 8" aria-hidden="true"><path d={down ? 'M1.500 1.500 6 6l4.500-4.500' : 'M1.500 6.500 6 2l4.500 4.500'} /></svg>

/** The stack of symbols or accessories, topmost first. Drag by the grip, or use the arrows, to change what lies over what. */
export function Layers({ list }: { list: SymbolLayer[] }) {
  const sel = useForge((s) => s.selected), select = useForge((s) => s.select), rows = useRef<HTMLUListElement>(null)
  const [drag, setDrag] = useState<{ id: string; y0: number; dy: number; from: number; to: number; step: number } | null>(null)
  const top = list.slice().reverse(), many = list.length > 1
  const grab = (e: React.PointerEvent<HTMLElement>, id: string, from: number) => {
    if (e.button !== 0) return
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId)
    const li = rows.current!.children, step = li[1].getBoundingClientRect().top - li[0].getBoundingClientRect().top
    setDrag({ id, y0: e.clientY, dy: 0, from, to: from, step })
  }
  const pull = (e: React.PointerEvent) => {
    if (!drag) return
    const dy = Math.max(-drag.from, Math.min(top.length - 1 - drag.from, (e.clientY - drag.y0) / drag.step)) * drag.step
    setDrag({ ...drag, dy, to: drag.from + Math.round(dy / drag.step) })
  }
  const drop = () => { if (drag && drag.to !== drag.from) edit.moveSymbol(drag.id, drag.from - drag.to); setDrag(null) }
  const shift = (i: number) => {
    if (!drag) return undefined
    if (i === drag.from) return { transform: `translateY(${drag.dy}px)` }
    const by = i > drag.from && i <= drag.to ? -1 : i < drag.from && i >= drag.to ? 1 : 0
    return { transform: `translateY(${by * drag.step}px)`, transition: 'transform .12s' }
  }
  return <>
    <ul className="layers" ref={rows}>{top.map((x, i) => (
      <li key={x.id} aria-current={x.id === sel} className={drag?.id === x.id ? 'held' : undefined} style={shift(i)}>
        {many && <span className="grip" title="Drag to change the order" onPointerDown={(e) => grab(e, x.id, i)} onPointerMove={pull} onPointerUp={drop} onPointerCancel={() => setDrag(null)}>
          <svg viewBox="0 0 8 14" aria-hidden="true">{[2, 7, 12].flatMap((y) => [1.5, 6.5].map((cx) => <circle key={`${cx},${y}`} cx={cx} cy={y} r="1.300" />))}</svg>
        </span>}
        <button className="pick" onClick={() => select(x.id === sel ? null : x.id)}><ArtPreview art={x.art} /><span>{artLabel(x.art)}</span></button>
        {many && <span className="order">
          <button aria-label="Move up" title="Lay it over the one above" disabled={i === 0} onClick={() => edit.moveSymbol(x.id, 1)}><Arrow /></button>
          <button aria-label="Move down" title="Lay it under the one below" disabled={i === top.length - 1} onClick={() => edit.moveSymbol(x.id, -1)}><Arrow down /></button>
        </span>}
        <button className="icon" aria-label={x.hidden ? 'Show' : 'Hide'} aria-pressed={x.hidden} title={x.hidden ? 'Show' : 'Hide'} onClick={() => edit.symbol(x.id, { hidden: !x.hidden })}>{x.hidden ? '○' : '●'}</button>
        <button className="icon" aria-label="Remove" title="Remove" onClick={() => edit.removeSymbol(x.id)}>✕</button>
      </li>
    ))}</ul>
    {many && <p className="hint">The top of the list lies over the rest where they overlap.</p>}
  </>
}
