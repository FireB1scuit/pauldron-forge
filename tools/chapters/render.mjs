// Step 1: draws every source SVG large, in its own colours. node tools/chapters/render.mjs <wh40k-icon checkout> <work folder>
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
const [repo, out] = process.argv.slice(2), root = repo + '/src/svgs', N = 1024
const icons = JSON.parse(readFileSync('node_modules/@iconify-json/game-icons/icons.json', 'utf8')).icons
const ngon = (n, r1, r2, a0 = -90) => Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? r2 : r1, a = ((a0 + (i * 180) / n) * Math.PI) / 180; return `${(256 + r * Math.cos(a)).toFixed(1)},${(256 + r * Math.sin(a)).toFixed(1)}` }).join(' ')
const own = {
  disc: '<circle cx="256" cy="256" r="250"/>', ring: '<circle cx="256" cy="256" r="225" fill="none" stroke="#000" stroke-width="44"/>',
  halo: `<circle cx="256" cy="256" r="165" fill="none" stroke="#000" stroke-width="36"/>${Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30} 256 256)" d="M232 82L256 ${i % 3 ? 26 : 0}L280 82Z"/>`).join('')}`,
  burst: `<polygon points="${ngon(12, 252, 150)}"/>`, burst4: `<polygon points="${ngon(4, 256, 120, -45)}"/>`,
  star4: `<polygon points="${ngon(4, 252, 62)}"/>`, star5: `<polygon points="${ngon(5, 252, 100)}"/>`, star8: `<polygon points="${ngon(8, 252, 130)}"/>`,
  shield: '<path d="M46 30H466V240C466 370 370 445 256 500C142 445 46 370 46 240Z"/>', bolt: '<path d="M330 6L104 292H236L170 506L412 208H276Z"/>',
  sword: '<path d="M256 0L286 40V340H380V374L286 384V452L306 476L256 512L206 476L226 452V384L132 374V340H226V40Z"/>',
  spear: '<path d="M256 0L300 80L268 116V512H244V116L212 80Z"/>', trident: '<path d="M256 0L296 80H274V252C330 250 356 226 356 170V96H336L372 26L408 96H388V176C388 250 340 286 274 288V512H238V288C172 286 124 250 124 176V96H104L140 26L176 96H156V170C156 226 182 250 238 252V80H216Z"/>',
  fitchy: '<path d="M196 0H316L292 116H380L440 90V230L380 204H288V360L256 512L224 360V204H132L72 230V90L132 116H220Z"/>',
  bar: '<path d="M0 150Q60 190 110 190H402Q452 190 512 150V362Q452 322 402 322H110Q60 322 0 362Z"/>', frame: '<path fill-rule="evenodd" d="M20 70H492V442H20ZM60 110V402H452V110Z"/>',
  triangle: '<path fill="none" stroke="#000" stroke-width="30" d="M256 30L482 440H30Z"/>', crescent: '<path d="M20 130A240 240 0 1 0 492 130A236 180 0 0 1 20 130Z"/>',
star6: `<polygon points="${ngon(6, 252, 130)}"/>`, blob: '<path d="M256 0C300 120 420 220 420 348A164 164 0 0 1 92 348C92 220 212 120 256 0Z"/>',
  // a skull bold enough to survive being tiny
  mask: '<path fill-rule="evenodd" d="M256 10C390 10 470 100 470 220C470 290 440 330 400 356V420H352V500H160V420H112V356C72 330 42 290 42 220C42 100 122 10 256 10ZM96 232C96 300 130 326 172 326C214 326 232 296 232 262C190 256 140 240 96 232ZM416 232C372 240 322 256 280 262C280 296 298 326 340 326C382 326 416 300 416 232Z"/>',
}
const files = {}
const walk = (d) => { for (const f of readdirSync(`${root}/${d}`, { withFileTypes: true })) if (f.isDirectory()) walk(`${d}/${f.name}`); else if (f.name.endsWith('.svg')) files[`w:${d}/${f.name.slice(0, -4)}`] = readFileSync(`${root}/${d}/${f.name}`, 'utf8') }
walk('human_imperium/astartes_chapters'); walk('human_imperium/astartes_legion'); walk('human_imperium/adeptus_astartes'); walk('chaos/legions')
for (const d of ['human_imperium', 'chaos']) for (const f of readdirSync(`${root}/${d}`)) if (f.endsWith('.svg')) files[`w:${d}/${f.slice(0, -4)}`] = readFileSync(`${root}/${d}/${f}`, 'utf8')
const wrap = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" color="#000">${body}</svg>`
for (const [k, v] of Object.entries(own)) files[k] = wrap(v)
for (const [, n] of readFileSync('tools/chapters/recreated.txt', 'utf8').matchAll(/g:([a-z-]+)/g)) { if (!icons[n]) throw new Error('no icon ' + n); files['g:' + n] = wrap(icons[n].body) }
files['g:eagle-emblem'] = wrap(icons['eagle-emblem'].body)
for (const [, t] of readFileSync('tools/chapters/recreated.txt', 'utf8').matchAll(/text:(\S)/g)) files['text:' + t] = wrap(`<text x="256" y="430" text-anchor="middle" font-family="Georgia" font-weight="700" font-size="500">${t}</text>`)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: 'chrome' }), jobs = Object.entries(files), index = {}
const work = async () => {
  const p = await b.newPage()
  for (let j; (j = jobs.pop());) {
    const url = await p.evaluate(async ([svg, N]) => {
      // give it a pixel size, so it is drawn sharp
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, vb = (doc.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
      const w = vb[2] || parseFloat(doc.getAttribute('width')), h = vb[3] || parseFloat(doc.getAttribute('height')), k = N / Math.max(w, h)
      doc.setAttribute('width', w * k); doc.setAttribute('height', h * k)
      if (!vb[2]) doc.setAttribute('viewBox', `0 0 ${w} ${h}`)
      const im = new Image(); im.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(new XMLSerializer().serializeToString(doc)); await im.decode()
      const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; c.getContext('2d').drawImage(im, 0, 0, w * k, h * k); return c.toDataURL('image/png')
    }, [j[1], N]).catch((e) => { throw new Error(j[0] + ' ' + e) })
    const f = `${Object.keys(index).length}_${Math.random().toString(36).slice(2, 7)}.png`; index[j[0]] = f
    writeFileSync(`${out}/${f}`, Buffer.from(url.split(',')[1], 'base64'))
  }
}
await Promise.all([work(), work(), work(), work()]); writeFileSync(`${out}/index.json`, JSON.stringify(index)); console.log(Object.keys(index).length, 'drawn'); await b.close()
