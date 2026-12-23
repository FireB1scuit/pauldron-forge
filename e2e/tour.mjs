// Walks through the app and saves screenshots: node e2e/tour.mjs <folder> [url]
import { chromium } from '@playwright/test'
const [out, url = 'http://127.0.0.1:4317/'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const bad = []
p.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()) })
p.on('pageerror', (e) => bad.push(String(e)))
const ready = async () => { await p.waitForTimeout(120); await p.waitForSelector('.canvas[data-ready=true]', { timeout: 20000 }); await p.waitForTimeout(120) }
const shot = async (n) => { await ready(); await p.screenshot({ path: `${out}/${n}.png` }) }
const step = (n) => p.locator('.rail button', { hasText: n }).click()
const t0 = Date.now()
await p.goto(url); await ready(); console.log('first pad after', Date.now() - t0, 'ms')
await shot('1_pad')
await step('Surface'); await p.getByRole('radio', { name: 'Scales' }).click(); await shot('2_surface')
await step('Upper trim'); await shot('3_upper_blank'); await p.getByRole('radio', { name: 'Flat' }).click(); await p.getByRole('radio', { name: 'Rivets' }).click(); await shot('3_upper')
await step('Lower trim'); await p.getByRole('radio', { name: 'Chain' }).click(); await shot('4_lower')
await step('Symbols'); await p.getByRole('button', { name: 'Add a symbol' }).click(); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/5_library.png` })
await p.getByPlaceholder(/Search/).fill('wolf'); await p.waitForTimeout(200); await p.getByRole('button', { name: 'Wolf head' }).click(); await shot('6_wolf')
const c = await p.locator('.canvas').boundingBox()
await p.getByRole('button', { name: 'Outside' }).click(); await p.waitForTimeout(700)
const mx = c.x + c.width / 2, my = c.y + c.height / 2
await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(mx + 60, my - 50, { steps: 8 }); await p.screenshot({ path: `${out}/7_dragging.png` }); await p.mouse.up(); await shot('8_dragged')
await p.getByRole('button', { name: 'Paint preview' }).click(); await shot('9_paint')
await step('Save'); await shot('10_finish')
console.log('position:', await p.evaluate(() => document.querySelector('.status').textContent), '| errors:', bad)
await b.close()
