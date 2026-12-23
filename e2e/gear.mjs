// Uses the Accessories tab like a person would: node e2e/gear.mjs <folder> <use|files> [url]
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
const [out, part = 'use', url = 'http://127.0.0.1:4317/'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const p = await ctx.newPage(), bad = []
p.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()) })
p.on('pageerror', (e) => bad.push(String(e)))
let fails = 0
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(pass ? 'ok  ' : 'FAIL', name, info) }
const settle = (q = p) => q.waitForFunction(() => { const f = window.forge, s = f?.built.getState(); return s?.pad && !s.busy && s.quality === 'fine' && s.design === f.store.getState().design }, null, { timeout: 15000 })
const design = () => p.evaluate(() => window.forge.store.getState().design)
const gear = () => p.evaluate(() => window.forge.built.getState().gear.map((g) => ({ id: g.id, volume: g.volume })))
const step = (n, q = p) => q.locator('.rail button', { hasText: n }).click()
const shot = (n, q = p) => q.screenshot({ path: `${out}/g_${n}.png` })
const click = (n) => p.getByRole('button', { name: n, exact: true }).click()
const pick = async (n) => { await p.locator('dialog .grid button').filter({ has: p.getByText(n, { exact: true }) }).first().click(); await settle() }

await p.goto(url); await settle()

if (part === 'use') {
  await p.evaluate(() => { window.padWas = window.forge.built.getState().pad })
  const same = () => p.evaluate(() => window.padWas === window.forge.built.getState().pad)
  await step('Accessories'); await shot('empty'); await click('Add an accessory'); await p.waitForSelector('dialog .grid button')
  ok('picker shows every piece', await p.locator('dialog .grid button').count() === 79, String(await p.locator('dialog .grid button').count())); await p.waitForTimeout(300); await shot('picker')
  await p.getByLabel('Search accessories').fill('chain'); await p.waitForTimeout(100); await shot('search'); ok('search', await p.locator('dialog .grid button').count() >= 2); await p.getByLabel('Search accessories').fill('')
  await pick('Skull')
  ok('adding one leaves the pad alone', await same() && (await gear()).length === 1); await shot('one')
  const first = (await design()).symbols[0]
  await click('Random accessory'); await settle(); let s = (await design()).symbols
  ok('random swaps it in place', s.length === 1 && s[0].id === first.id && s[0].art.name !== first.art.name && s[0].x === first.x, s[0].art.name)
  await click('Undo'); await settle(); ok('undo', (await design()).symbols[0].art.name === first.art.name)
  ok('a skull starts rigid', first.rigid === true)
  const shape = () => p.evaluate(() => window.forge.built.getState().gear[0].vertices.reduce((a, b) => a + b, 0)), stiff = await shape()
  await p.getByRole('radio', { name: 'Morphing' }).click(); await settle(); ok('and can be set to morph', (await design()).symbols[0].rigid === false && await shape() !== stiff && await same()); await shot('morph')
  await p.getByRole('radio', { name: 'Rigid' }).click(); await settle()
  // drag it, and turn it with the dot
  await click('Outside'); await p.waitForTimeout(700); await click('Centre'); await settle()
  s = (await design()).symbols[0]; ok('Centre is the true middle', s.x === 0, `${s.x}, ${s.y}`); await shot('centred')
  const c = await p.locator('.canvas').boundingBox(), spot = (o) => p.evaluate((o) => { const v = window.forge.viewer, a = o.clone ? o : v[o].position.clone().project(v.camera); return [a.x, a.y] }, o)
  const dot = await spot('handle'), dx = c.x + (dot[0] + 1) / 2 * c.width, dy = c.y + (1 - dot[1]) / 2 * c.height
  await p.mouse.move(dx, dy); await p.mouse.down(); await p.mouse.move(dx - 40, dy + 60, { steps: 6 }); await p.waitForTimeout(150); await shot('turning'); await p.mouse.up(); await settle()
  let q = (await design()).symbols[0]; ok('the dot sizes and turns it', q.size !== s.size && q.rotation !== s.rotation, `${q.size} mm, ${q.rotation}°`)
  const mx = c.x + c.width / 2, my = c.y + c.height / 2
  await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(mx + 60, my - 60, { steps: 6 }); await p.mouse.up(); await settle()
  q = (await design()).symbols[0]; ok('drag moves it', q.x > 0.3 && await same(), `${q.x}, ${q.y}`)
  // a chain over the lot
  await click('Add an accessory'); await p.getByLabel('Search accessories').fill('chain'); await pick('Chain'); await p.waitForTimeout(200); await shot('chain')
  ok('chain comes with two bolts', (await gear()).length === 4, String((await gear()).length))
  await p.getByRole('radio', { name: 'Round the edge' }).click(); await settle(); ok('or runs round the edge', (await gear()).length === 2); await shot('wrapped')
  s = (await design()).symbols[1]; const rd = await spot('handle'), rx = c.x + (rd[0] + 1) / 2 * c.width, ry = c.y + (1 - rd[1]) / 2 * c.height
  await p.mouse.move(rx, ry); await p.mouse.down(); await p.mouse.move(rx - 30, ry + 50, { steps: 6 }); await p.waitForTimeout(150); await shot('runturn'); await p.mouse.up(); await settle(); q = (await design()).symbols[1]
  ok('the dot turns a chain', q.rotation !== s.rotation, `${s.size} mm ${s.rotation}° -> ${q.size} mm ${q.rotation}°`)
  const hang = p.getByRole('slider', { name: 'Hang', exact: true }); await hang.focus(); const was = (await design()).symbols[1].sag; await p.keyboard.press('ArrowRight'); await settle(); ok('hang changes', (await design()).symbols[1].sag !== was)
  await p.getByRole('button', { name: 'Remove', exact: true }).first().click(); await settle(); ok('remove', (await design()).symbols.length === 1)
  // the order: arrows, then dragging by the grip, for accessories and for symbols
  const order = async () => (await design()).symbols.map((x) => x.id).join(), rows = () => p.locator('.layers li')
  for (const [tab, add] of [['Accessories', () => { const f = window.forge; f.store.getState().change((d) => ({ ...d, symbols: [f.newGear({ kind: 'gear', name: 'tome' }, { id: 'a', y: .5 }), f.newGear({ kind: 'gear', name: 'purity-seal' }, { id: 'b', y: 0, x: .6 }), f.newGear({ kind: 'gear', name: 'skull' }, { id: 'c', x: -1 })] }), true) }],
    ['Symbols', () => { const f = window.forge, g = f.newGear({ kind: 'gear', name: 'bolt' }), s = (o) => ({ ...g, rigid: false, gap: .25, height: .35, size: 4, ...o }); f.store.getState().change((d) => ({ ...d, symbols: [s({ id: 'a', art: { kind: 'chapter', name: 'Ultramarines' }, y: .5 }), { ...g, id: 'g', x: 9 }, s({ id: 'b', art: { kind: 'chapter', name: 'Imperial Fists' }, x: 1, y: .5, size: 3 }), s({ id: 'c', art: { kind: 'chapter', name: 'Black Templars' }, x: -1.5, y: 1.5, size: 3 })] }), true) }]]) {
    await step(tab); await p.evaluate(add); await settle(); const was = await order(), g = was.includes('g'), pic = tab.toLowerCase(), mm = () => p.evaluate(() => { const b = window.forge.built.getState(); return b.pad.volume + b.gear.reduce((s, x) => s + x.volume, 0) })
    await shot(`${pic}-order1`); const m0 = await mm()
    ok(`${tab}: list has the topmost first`, await rows().count() === 3 && await rows().nth(0).getByRole('button', { name: 'Move up' }).isDisabled() && await rows().nth(2).getByRole('button', { name: 'Move down' }).isDisabled())
    await rows().nth(0).getByRole('button', { name: 'Move down' }).click(); await settle(); ok(`${tab}: arrow moves it down one`, await order() === (g ? 'a,g,c,b' : 'a,c,b'), await order())
    const from = await rows().nth(0).locator('.grip').boundingBox(), to = await rows().nth(2).boundingBox()
    await p.mouse.move(from.x + 10, from.y + 20); await p.mouse.down(); await p.mouse.move(from.x + 10, to.y + 30, { steps: 8 }); await p.waitForTimeout(200); await shot(`${pic}-dragging`); await p.mouse.up(); await settle()
    ok(`${tab}: dragging the grip moves it to the bottom`, await order() === (g ? 'b,g,a,c' : 'b,a,c'), await order()); await shot(`${pic}-order2`)
    ok(`${tab}: and the pad follows`, Math.abs(await mm() - m0) > 1e-3, `${m0.toFixed(3)} -> ${(await mm()).toFixed(3)} mm³`)
    await click('Undo'); await click('Undo'); await settle(); ok(`${tab}: undo`, await order() === was, await order())
  }
  await p.evaluate(() => { const f = window.forge; f.store.getState().change((d) => ({ ...d, symbols: [f.newGear({ kind: 'gear', name: 'skull' })] }), true) }); await settle(); await step('Accessories')
  // colours
  await click('Colours'); await p.waitForTimeout(150); await shot('colours'); await click('Colours')
  // clicking a symbol on the pad goes to its own tab, and the lists stay apart
  await step('Symbols'); ok('not listed under Symbols', await p.locator('.layers li').count() === 0)
  await step('Pad'); await p.locator('.looks button').filter({ has: p.getByText('Ultramarines', { exact: true }) }).click(); await settle()
  s = (await design()).symbols; ok('a preset keeps accessories', s.some((x) => x.art.kind === 'gear') && s.some((x) => x.art.kind === 'chapter')); await shot('preset')
  await p.waitForTimeout(300); await p.reload(); await settle(); ok('they survive a reload', (await design()).symbols.some((x) => x.art.kind === 'gear') && (await gear()).length === 1)
  await step('Pad'); await click('Blank pad'); await settle(); ok('blank pad clears them', !(await design()).symbols.length && !(await gear()).length)
  // phone
  const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
  await m.goto(url); await settle(m); await step('Accessories', m); await shot('phone', m)
  ok('phone page does not scroll sideways', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await m.getByRole('button', { name: 'Add an accessory' }).click(); await m.waitForTimeout(300); await shot('phonepicker', m)
} else {
  const stl = async (dl) => {
    const f = readFileSync(await dl.path()), n = f.readUInt32LE(80), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], edges = new Map(); let vol = 0
    for (let t = 0; t < n; t++) {
      const c = [0, 1, 2].map((k) => [0, 4, 8].map((e) => f.readFloatLE(84 + t * 50 + 12 + k * 12 + e))), v = c.map((q) => { q.forEach((x, i) => { lo[i] = Math.min(lo[i], x); hi[i] = Math.max(hi[i], x) }); return q.join() })
      const [A, B, C] = c; vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6
      for (let k = 0; k < 3; k++) { const a = v[k], z = v[(k + 1) % 3], key = a < z ? a + '|' + z : z + '|' + a; edges.set(key, (edges.get(key) ?? 0) + (a < z ? 1 : -1)) }
    }
    return { whole: f.length === 84 + n * 50, open: [...edges.values()].filter((x) => x).length, tris: n, lo, hi, vol }
  }
  // your own model: a stepped pyramid, as an STL
  const tri = [], box = (x0, y0, z0, x1, y1, z1) => { const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]; for (const f of [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]]) tri.push(f.map((i) => v[i])) }
  box(0, 0, 0, 40, 30, 5); box(8, 6, 5, 32, 24, 10); box(16, 12, 10, 24, 18, 16)
  const file = Buffer.alloc(84 + tri.length * 50); file.writeUInt32LE(tri.length, 80); tri.forEach((t, i) => t.flat().forEach((x, k) => file.writeFloatLE(x, 84 + i * 50 + 12 + k * 4)))
  await step('Accessories'); await click('Add an accessory'); await click('Your own model')
  await p.locator('dialog input[type=file]').setInputFiles({ name: 'junk.stl', mimeType: 'model/stl', buffer: Buffer.from('not a model') }); await p.waitForTimeout(400)
  ok('a broken file is refused politely', await p.locator('.sides button').count() === 0); await shot('broken')
  await p.locator('dialog input[type=file]').setInputFiles({ name: 'ziggurat.stl', mimeType: 'model/stl', buffer: file }); await p.waitForSelector('.sides button'); await shot('sides')
  ok('six sides to choose from', await p.locator('.sides button').count() === 6)
  await p.locator('.sides button').first().click(); await p.waitForSelector('dialog', { state: 'detached' }); await settle()
  ok('model sits on the pad', (await gear()).length === 1 && (await gear())[0].volume > 0.5, JSON.stringify(await gear())); await click('Outside'); await p.waitForTimeout(700); await shot('model')
  await p.waitForTimeout(300); await p.reload(); await settle(); ok('model survives a reload', (await design()).symbols[0]?.art.kind === 'model' && (await gear()).length === 1)
  // downloads: one closed solid on every pad, one piece hanging below the edge
  for (const pad of ['Tacticus', 'Phobos', 'Gravis', 'Terminator']) {
    await step('Pad'); await p.locator('.pads button', { hasText: pad }).click(); await settle()
    await p.evaluate(() => { const f = window.forge, own = f.store.getState().design.symbols.filter((s) => s.art.kind === 'model'), g = (name, o) => f.newGear({ kind: 'gear', name }, o); f.store.getState().change((d) => ({ ...d, symbols: [...own, g('run-chain'), g('purity-seal', { x: 2, y: -3.5 }), g('skull', { x: -2, y: 1 })] }), true) }); await settle()
    const v = await p.evaluate(() => { const s = window.forge.built.getState(); return s.pad.volume }); if (pad === 'Gravis') await shot('loaded')
    await step('Save'); const wait = p.waitForEvent('download'); await p.getByRole('button', { name: /^Download (left|this)|^Download STL/ }).first().click()
    const r = await stl(await wait); ok(`${pad} STL`, r.whole && r.open === 0 && r.vol > v + 1, `${r.tris} triangles, ${r.open} open edges, ${v.toFixed(1)} -> ${r.vol.toFixed(1)} mm³, ${r.hi.map((x, i) => (x - r.lo[i]).toFixed(1)).join(' × ')} mm`)
  }
}
ok('no errors', bad.length === 0, bad.join(' | '))
console.log(fails ? `${fails} FAILED` : 'all passed')
await b.close()
