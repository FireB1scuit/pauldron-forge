import { useEffect, useMemo, useRef, useState } from 'react'
import type { Art } from '../design'
import { FONTS, SHELVES, chapterList, chapterPath, iconBody, iconNames, label } from '../art/library'
import { MARKS } from '../art/marks'
import { importImage } from '../art/raster'
import { newId } from '../design'
import { useForge } from '../store'
import { useChapters, useIcons } from './controls'

const PAGE = 180

/** Pick any symbol: library, letters, or your own picture. */
export function Library({ onPick, onClose, title }: { onPick: (a: Art) => void; onClose: () => void; title: string }) {
  const ready = useIcons(), badges = useChapters(), ref = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState(''), [shelf, setShelf] = useState('Chapters'), [count, setCount] = useState(PAGE)
  const [text, setText] = useState('VII'), [font, setFont] = useState(FONTS[0].id), [over, setOver] = useState(false)
  const say = useForge((s) => s.say)
  useEffect(() => { ref.current?.showModal() }, [])
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!ready || !words.length) return null
    // whole-word matches first
    return iconNames().filter((n) => words.every((w) => n.includes(w)))
      .sort((a, b) => +!words.every((w) => a.split('-').includes(w)) - +!words.every((w) => b.split('-').includes(w)) || a.length - b.length)
  }, [q, ready])
  const groups = useMemo((): [string, string[]][] => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!badges) return []
    if (!words.length) return chapterList()
    const hits = chapterList().flatMap(([, l]) => l).filter((n) => words.every((w) => n.toLowerCase().includes(w)))
    return hits.length ? [['Chapters', hits]] : []
  }, [q, badges])
  const names = found ?? (shelf === 'Everything' ? iconNames() : SHELVES.find((s) => s.name === shelf)?.icons ?? [])
  const pick = (a: Art) => { onPick(a); onClose() }
  const take = async (f?: File | null) => {
    if (!f) return
    try {
      const im = await importImage(f)
      pick({ kind: 'image', id: newId(), name: im.name, data: im.data, invert: im.invert, threshold: 0.5, depth: false })
    } catch (e) { say((e as Error).message, true) }
  }
  const shelves = ['Chapters', 'Markings', ...SHELVES.map((s) => s.name), 'Everything', 'Letters', 'Your own']
  const choose = (s: string) => { setShelf(s); list.current?.scrollTo(0, 0); setQ(''); setCount(PAGE) }
  return (
    <dialog ref={ref} className="library" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <header>
        <h2>{title}</h2>
        <input type="search" autoFocus placeholder="Search chapters and 4,000 symbols: Ultramarines, wolf…" value={q} onChange={(e) => { setQ(e.target.value); setCount(PAGE) }} aria-label="Search symbols" />
        <button className="icon" onClick={onClose} aria-label="Close">✕</button>
      </header>
      <nav>{shelves.map((s) => <button key={s} aria-current={!found && s === shelf} onClick={() => choose(s)}>{s}</button>)}</nav>
      <div className="shelf" ref={list}>
        {(found || shelf === 'Chapters') && <>
          {!badges && <p className="hint">Loading chapters…</p>}
          {groups.map(([g, l]) => <section key={g}>
            <h3>{g} <i>{l.length}</i></h3>
            <div className="grid">{l.map((n) => (
              <button key={n} onClick={() => pick({ kind: 'chapter', name: n })}><svg viewBox="0 0 1024 1024"><path d={chapterPath(n)} fill="currentColor" fillRule="evenodd" /></svg><span>{n}</span></button>
            ))}</div>
          </section>)}
          {!!groups.length && !!found?.length && <h3>Other symbols <i>{found.length}</i></h3>}
        </>}
        {!found && shelf === 'Markings' && <div className="grid">{Object.entries(MARKS).map(([k, m]) => (
          <button key={k} onClick={() => pick({ kind: 'mark', name: k })}><svg viewBox="0 0 512 512"><path d={m.path} fill="currentColor" /></svg><span>{m.label}</span></button>
        ))}</div>}
        {!found && shelf === 'Letters' && <form className="letters" onSubmit={(e) => { e.preventDefault(); if (text.trim()) pick({ kind: 'text', text: text.trim(), font }) }}>
          <label>Letters or numbers<input value={text} maxLength={16} onChange={(e) => setText(e.target.value)} /></label>
          <div className="fonts" role="radiogroup" aria-label="Lettering">{FONTS.map((f) => (
            <button type="button" key={f.id} role="radio" aria-checked={f.id === font} onClick={() => setFont(f.id)}><b style={{ fontFamily: `"${f.id}"` }}>{text || 'VII'}</b><span>{f.name}</span></button>
          ))}</div>
          <button className="primary" disabled={!text.trim()}>Use these letters</button>
        </form>}
        {!found && shelf === 'Your own' && <div className={`drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]) }}>
          <p><b>Drop an SVG, PNG or JPG here</b></p>
          <p>Dark areas become the raised symbol. Pictures with a see-through background use their outline. You can flip this afterwards, or use a greyscale picture as sculpted depth.</p>
          <button className="primary" onClick={() => file.current?.click()}>Choose a file</button>
          <input ref={file} type="file" accept="image/*,.svg" hidden onChange={(e) => void take(e.target.files?.[0])} />
          <p className="hint">Your picture stays on this computer.</p>
        </div>}
        {(found || !['Chapters', 'Markings', 'Letters', 'Your own'].includes(shelf)) && <>
          {!ready && <p className="hint">Loading symbols…</p>}
          {found?.length === 0 && badges && !groups.length && <p className="empty">Nothing matches “{q}”. Try a simpler word, or add your own picture under <button className="link" onClick={() => choose('Your own')}>Your own</button>.</p>}
          <div className="grid">{ready && names.slice(0, count).map((n) => (
            <button key={n} onClick={() => pick({ kind: 'icon', name: n })}>
              <svg viewBox="0 0 512 512" dangerouslySetInnerHTML={{ __html: iconBody(n) ?? '' }} /><span>{label(n)}</span>
            </button>
          ))}</div>
          {names.length > count && <button className="more" onClick={() => setCount(count + PAGE * 2)}>Show more ({names.length - count} left)</button>}
        </>}
      </div>
      <footer>Symbols by the artists of <a href="https://game-icons.net" target="_blank" rel="noreferrer">game-icons.net</a>, CC BY 3.0. Chapter symbols adapted from <a href="https://github.com/Certseeds/wh40k-icon" target="_blank" rel="noreferrer">wh40k-icon</a>, CC BY-NC-SA 4.0: for your own models, not for sale. Chapter names and badges belong to Games Workshop.</footer>
    </dialog>
  )
}
