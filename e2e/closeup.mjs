// Close views of chosen designs: node e2e/closeup.mjs <folder> <designs.json> [url]
// designs.json: [{ name, pad, view?, dir?: [x, y, z], at?: [x, y, z], dist?, design?: { upper, lower, surface } }]
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
const [out, list, url = 'http://127.0.0.1:4317/'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const jobs = JSON.parse(readFileSync(list, 'utf8')), bad = []
const work = async () => {
  const p = await b.newPage({ viewport: { width: 1100, height: 760 } })
  p.on('pageerror', (e) => bad.push(String(e)))
  await p.goto(url); await p.waitForSelector('.canvas[data-ready=true]')
  for (let j; (j = jobs.shift());) {
    await p.locator('.pads button', { hasText: j.pad }).click()
    await p.evaluate((j) => { const f = window.forge; f.store.getState().change((d) => { const x = f.looks[0].apply(d), o = j.design ?? {}; return { ...x, ...o, upper: { ...x.upper, ...o.upper }, lower: { ...x.lower, ...o.lower }, surface: { ...x.surface, ...o.surface }, symbols: (j.symbols ?? []).map((s, i) => ({ id: 'c' + i, x: 0, y: 0, size: 5.4, stretch: 1, rotation: 0, flip: false, relief: 'bevel', height: 0.35, soft: 0.15, weight: 0, gap: 0.25, plate: 'none', plateSize: 1.25, plateHeight: 0.2, hidden: false, ...s })) } }) }, j)
    await p.waitForFunction(() => { const f = window.forge, s = f.built.getState(); return !s.busy && s.quality === 'fine' && s.design === f.store.getState().design })
    if (j.view) { await p.getByRole('button', { name: j.view, exact: true }).click(); await p.waitForTimeout(700) }
    if (j.dir) await p.evaluate((j) => window.forge.viewer.lookFrom(j.dir, j.at, j.dist), j)
    await p.waitForTimeout(150)
    const c = await p.locator('.canvas').boundingBox()
    await p.screenshot({ path: `${out}/c_${j.name}.png`, clip: c })
  }
}
await Promise.all([work(), work(), work()])
console.log('errors:', bad)
await b.close()
