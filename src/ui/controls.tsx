import { useEffect, useId, useState, type ReactNode } from 'react'
import { artKey, type Art } from '../design'
import { artLabel, artSvg, chapterList, iconNames, loadChapters, loadIcons } from '../art/library'
import { GEAR } from '../art/gear'
import sheet from '../assets/gear.webp?url'
import { useForge } from '../store'

export function Slider({ label, value, min, max, step = 0.05, unit = 'mm', on, hint }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; on: (v: number) => void; hint?: string
}) {
  const id = useId(), { begin, end } = useForge.getState()
  const digits = step >= 1 ? 0 : 2
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    if (text === null) return
    const v = parseFloat(text.replace(',', '.'))
    if (Number.isFinite(v)) on(Math.min(max, Math.max(min, v)))
    setText(null)
  }
  const pct = ((value - min) / (max - min)) * 100, zero = min < 0 && max > 0 ? (-min / (max - min)) * 100 : 0
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <span className="num">
        <input aria-label={`${label}, exact`} inputMode="decimal" value={text ?? String(+value.toFixed(digits))}
          onChange={(e) => setText(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') { commit(); e.currentTarget.blur() } if (e.key === 'Escape') setText(null) }} />
        {unit && <i>{unit}</i>}
      </span>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        style={{ '--a': `${Math.min(pct, zero)}%`, '--b': `${Math.max(pct, zero)}%` } as React.CSSProperties}
        onPointerDown={begin} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
        onChange={(e) => on(+e.target.value)} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

export function Segments<T extends string>({ label, value, options, on }: { label: string; value: T; options: [T, string][]; on: (v: T) => void }) {
  return (
    <div className="field" role="radiogroup" aria-label={label}>
      <span className="flabel">{label}</span>
      <div className="segs">
        {options.map(([v, name]) => <button key={v} role="radio" aria-checked={v === value} onClick={() => on(v)}>{name}</button>)}
      </div>
    </div>
  )
}

export function Toggle({ label, value, on, hint }: { label: string; value: boolean; on: (v: boolean) => void; hint?: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={value} onChange={(e) => on(e.target.checked)} />
      <span className="track" aria-hidden />
      <span>{label}{hint && <small>{hint}</small>}</span>
    </label>
  )
}

export function Tiles<T extends string>({ label, value, options, on, render, cols = 4 }: {
  label: string; value: T; options: [T, string][]; on: (v: T) => void; render: (v: T) => ReactNode; cols?: number
}) {
  return (
    <div className="tiles" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
      {options.map(([v, name]) => (
        <button key={v} role="radio" aria-checked={v === value} onClick={() => on(v)}>{render(v)}<span>{name}</span></button>
      ))}
    </div>
  )
}

export function Section({ title, children, open = true, aside }: { title: string; children: ReactNode; open?: boolean; aside?: ReactNode }) {
  return <details className="section" open={open}><summary><h3>{title}</h3>{aside}</summary><div className="body">{children}</div></details>
}

/** True once the icon library has loaded. */
export function useIcons() {
  const [ok, set] = useState(iconNames().length > 0)
  useEffect(() => { if (!ok) void loadIcons().then(() => set(true)) }, [ok])
  return ok
}

/** True once the chapter badges have loaded. */
export function useChapters() {
  const [ok, set] = useState(chapterList().length > 0)
  useEffect(() => { if (!ok) void loadChapters().then(() => set(true)) }, [ok])
  return ok
}

/** An accessory's picture, cut from the sheet made by tools/gear. */
export function GearPic({ name }: { name: string }) {
  const i = GEAR.findIndex((g) => g.name === name), rows = Math.ceil(GEAR.length / 12)
  return <span className="gearpic" style={{ backgroundImage: `url("${sheet}")`, backgroundSize: `1200% ${rows * 100}%`, backgroundPosition: `${((i % 12) / 11) * 100}% ${(Math.floor(i / 12) / Math.max(1, rows - 1)) * 100}%` }} />
}

export function ArtPreview({ art }: { art: Art }) {
  useIcons(); useChapters()
  if (art.kind === 'gear') return <span className="art gear"><GearPic name={art.name} /></span>
  if (art.kind === 'model') return <span className="art gear"><img src={art.thumb} alt="" /></span>
  if (art.kind === 'image') return <span className="art"><img src={art.data} alt="" className={art.invert ? 'inv' : ''} /></span>
  if (art.kind === 'text') return <span className="art text" style={{ fontFamily: `"${art.font}"` }}>{art.text.slice(0, 3)}</span>
  return <span className="art" key={artKey(art)} title={artLabel(art)} dangerouslySetInnerHTML={{ __html: artSvg(art) ?? '' }} />
}
