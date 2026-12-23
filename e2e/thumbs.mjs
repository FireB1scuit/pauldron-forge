// Renders the pictures used on the Pad tab from the live app: node e2e/thumbs.mjs [url]
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
const url = process.argv[2] ?? 'http://127.0.0.1:4317/'
mkdirSync('src/assets', { recursive: true })
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
let jobs = null
const work = async () => {
  const p = await (await b.newContext({ viewport: { width: 900, height: 700 } })).newPage()
  p.on('pageerror', (e) => console.log(String(e)))
  await p.goto(url)
  await p.waitForSelector('.canvas[data-ready=true]')
  jobs ??= [...(await p.evaluate(() => window.forge.looks.slice(1).map((l) => ({ look: l.name })))), ...['tacticus', 'phobos', 'gravis', 'terminator'].map((pad) => ({ pad }))]
  for (let j; (j = jobs.shift());) {
    await p.evaluate(({ look, pad }) => {
      const f = window.forge, s = f.store.getState()
      s.setPainted(!!look)
      s.change((d) => { const x = f.looks[0].apply(d); return look ? f.looks.find((l) => l.name === look).apply(x) : { ...x, pad, lower: { ...x.lower, tab: pad === 'gravis' || pad === 'terminator' } } })
    }, j)
    await p.waitForFunction(() => { const f = window.forge, s = f.built.getState(); return !s.busy && s.quality === 'fine' && s.design === f.store.getState().design })
    await p.waitForTimeout(100)
    const data = await p.evaluate((look) => window.forge.viewer.snapshot(240, look ? [0.22, 1, 0.24] : undefined), !!j.look)
    const name = j.pad ? `pad-${j.pad}` : 'look-' + j.look.toLowerCase().replace(/'/g, '').replace(/ /g, '-')
    writeFileSync(`src/assets/${name}.webp`, Buffer.from(data.split(',')[1], 'base64'))
  }
}
await Promise.all([work(), work(), work()])
await b.close()
