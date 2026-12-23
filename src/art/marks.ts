// Simple field markings, drawn for this project on a 512 x 512 canvas.
const ring = (r: number, w: number) => {
  const c = (q: number, cw: number) => `M${256 - q} 256a${q} ${q} 0 1 ${cw} ${2 * q} 0a${q} ${q} 0 1 ${cw} ${-2 * q} 0Z`
  return c(r, 1) + c(r - w, 0)
}
const bar = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`
const chev = (y: number) => `M256 ${y}L456 ${y + 150}V${y + 240}L256 ${y + 90}L56 ${y + 240}V${y + 150}Z`

export const MARKS: Record<string, { label: string; path: string }> = {
  arrow: { label: 'Arrow', path: 'M256 30L436 230H326V482H186V230H76Z' },
  arrowOutline: { label: 'Arrow, hollow', path: 'M256 30L436 230H326V482H186V230H76ZM256 96L162 194H226V442H286V194H350Z' },
  crossArrows: { label: 'Four arrows', path: 'M256 20L336 116H284V228H396V176L492 256L396 336V284H284V396H336L256 492L176 396H228V284H116V336L20 256L116 176V228H228V116H176Z' },
  chevronUp: { label: 'Chevron', path: chev(120) },
  chevronTwo: { label: 'Two chevrons', path: chev(60) + chev(212) },
  chevronDown: { label: 'Chevron, down', path: 'M256 392L56 242V152L256 302L456 152V242Z' },
  burst: { label: 'Eight-point burst', path: (() => {
    let p = ''
    for (let i = 0; i < 16; i++) { const r = i % 2 ? 92 : i % 4 ? 180 : 240, a = (i * Math.PI) / 8 - Math.PI / 2; p += `${i ? 'L' : 'M'}${(256 + r * Math.cos(a)).toFixed(1)} ${(256 + r * Math.sin(a)).toFixed(1)}` }
    return p + 'Z' })() },
  splitBurst: { label: 'Split chevrons', path: 'M256 40L420 200H312V160L256 104L200 160V200H92ZM256 472L92 312H200V352L256 408L312 352V312H420Z' },
  cross: { label: 'Cross', path: 'M196 40H316V196H472V316H316V472H196V316H40V196H196Z' },
  crossFlared: { label: 'Flared cross', path: 'M176 36H336L292 220L476 176V336L292 292L336 476H176L220 292L36 336V176L220 220Z' },
  crossCapped: { label: 'Capped cross', path: 'M176 40H336V104H296V216H408V176H472V336H408V296H296V408H336V472H176V408H216V296H104V336H40V176H104V216H216V104H176Z' },
  saltire: { label: 'Saltire', path: 'M120 40L256 176L392 40L472 120L336 256L472 392L392 472L256 336L120 472L40 392L176 256L40 120Z' },
  ring: { label: 'Ring', path: ring(230, 62) },
  roundel: { label: 'Roundel', path: ring(230, 46) + 'M256 146a110 110 0 1 1 0 220a110 110 0 1 1 0 -220Z' },
  disc: { label: 'Disc', path: 'M256 36a220 220 0 1 1 0 440a220 220 0 1 1 0 -440Z' },
  diamond: { label: 'Diamond', path: 'M256 30L430 256L256 482L82 256Z' },
  triangle: { label: 'Triangle', path: 'M256 60L476 440H36Z' },
  triangleDown: { label: 'Triangle, down', path: 'M256 452L36 72H476Z' },
  bolt: { label: 'Bolt', path: 'M318 24L110 288H232L176 488L402 204H276Z' },
  drop: { label: 'Drop', path: 'M256 30C300 130 400 220 400 330A144 144 0 0 1 112 330C112 220 212 130 256 30Z' },
  shield: { label: 'Shield', path: 'M76 50H436V260C436 370 350 440 256 484C162 440 76 370 76 260Z' },
  bars: { label: 'Three bars', path: bar(66, 60, 90, 392) + bar(211, 60, 90, 392) + bar(356, 60, 90, 392) },
  hourglass: { label: 'Hourglass', path: 'M76 46H436L292 256L436 466H76L220 256Z' },
  crescent: { label: 'Crescent', path: 'M330 40A220 220 0 1 0 330 472A176 176 0 1 1 330 40Z' },
}
