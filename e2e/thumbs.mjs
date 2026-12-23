// Renders the pictures used on the Pad tab from the live app: node e2e/thumbs.mjs [url]
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
const url = process.argv[2] ?? 'http://127.0.0.1:4317/'
mkdirSync('src/assets', { recursive: true })
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 900, height: 700 } })
await p.goto(url)
await p.waitForSelector('.canvas[data-ready=true]')
const snap = async (name, set) => {
  await p.evaluate(set.fn, set.arg)
  await p.waitForFunction(() => { const f = window.forge, s = f.built.getState(); return !s.busy && s.quality === 'fine' && s.design === f.store.getState().design })
  await p.waitForTimeout(60)
  const data = await p.evaluate((n) => window.forge.viewer.snapshot(n), 240)
  writeFileSync(`src/assets/${name}.webp`, Buffer.from(data.split(',')[1], 'base64'))
}
const looks = await p.evaluate(() => window.forge.looks.map((l) => l.name))
for (const n of looks) await snap('look-' + n.toLowerCase().replace(/ /g, '-'), { arg: n, fn: (n) => { const f = window.forge; f.store.getState().change((d) => f.looks.find((l) => l.name === n).apply(d)) } })
await p.evaluate(() => window.forge.store.getState().change((d) => window.forge.looks[0].apply(d)))
for (const n of ['Tacticus', 'Phobos', 'Gravis', 'Terminator']) {
  await p.locator('.pads button', { hasText: n }).click()
  await snap('pad-' + n.toLowerCase(), { fn: () => {} })
}
await b.close()
