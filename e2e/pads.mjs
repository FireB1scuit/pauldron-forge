// Close-ups of varied designs on every pad: node e2e/pads.mjs <folder> [url]
import { chromium } from '@playwright/test'
const [out, url = 'http://127.0.0.1:4317/'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1200, height: 800 } })
const bad = []
p.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()) })
p.on('pageerror', (e) => bad.push(String(e)))
await p.goto(url); await p.waitForSelector('.canvas[data-ready=true]')
const settle = () => p.waitForFunction(() => { const f = window.forge, s = f.built.getState(); return !s.busy && s.quality === 'fine' && s.design === f.store.getState().design })
const c = await p.locator('.canvas').boundingBox()
for (const [pad, look] of [['Phobos', 'Alpha Legion'], ['Gravis', 'Ultramarines'], ['Gravis', 'Lamenters'], ['Terminator', 'Imperial Fists'], ['Phobos', 'Black Templars'], ['Tacticus', 'Howling Griffons']]) {
  await p.locator('.pads button', { hasText: pad }).click()
  await p.locator('.looks button').filter({ has: p.getByText(look, { exact: true }) }).click()
  for (const v of ['Angle', 'Side']) {
    await p.getByRole('button', { name: v, exact: true }).click()
    await settle(); await p.waitForTimeout(700)
    await p.screenshot({ path: `${out}/p_${pad}_${look.replace(/ /g, '')}_${v}.png`, clip: { x: c.x, y: c.y, width: c.width, height: c.height } })
  }
  console.log(pad, look, await p.evaluate(() => window.forge.built.getState().ms), 'ms')
}
console.log('errors:', bad)
await b.close()
