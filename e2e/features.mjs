// Uses each feature like a person would and checks the result: node e2e/features.mjs <folder> [url]
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
const [out, url = 'http://127.0.0.1:4317/'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] })
const p = await ctx.newPage(), bad = []
p.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()) })
p.on('pageerror', (e) => bad.push(String(e)))
p.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`) })
let fails = 0
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(pass ? 'ok  ' : 'FAIL', name, info) }
const settle = (q = p) => q.waitForFunction(() => { const f = window.forge, s = f?.built.getState(); return s?.pad && !s.busy && s.quality === 'fine' && s.design === f.store.getState().design }, null, { timeout: 15000 })
const design = (q = p) => q.evaluate(() => window.forge.store.getState().design)
const volume = () => p.evaluate(() => window.forge.built.getState().pad.volume)
const step = (n) => p.locator('.rail button', { hasText: n }).click()
const shot = (n) => p.screenshot({ path: `${out}/f_${n}.png` })
const click = (n) => p.getByRole('button', { name: n, exact: true }).click()

await p.goto(url); await settle()
let d = await design()
ok('opens on a blank pad', d.upper.profile === 'none' && d.lower.profile === 'none' && d.surface.pattern === 'smooth' && !d.symbols.length)
const blank = await volume(); await shot('blank')

// chapters open first; pick one, and find one by searching
await step('Symbols'); await click('Add a symbol'); await p.waitForSelector('.shelf section button')
ok('window opens on Chapters', await p.locator('.library nav button').first().innerText() === 'Chapters' && await p.locator('.library nav [aria-current=true]').innerText() === 'Chapters', await p.locator('.shelf section button').count() + ' symbols'); await shot('chapters')
await click('Ultramarines'); await settle(); ok('chapter symbol raises the pad', await volume() > blank + 0.5, (await volume() - blank).toFixed(2) + ' mm³'); await shot('chapter')
await click('Swap'); await p.getByLabel('Search symbols').fill('black templ'); await click('Black Templars'); await settle(); ok('search finds a chapter', (await design()).symbols[0].art.name === 'Black Templars')
await p.getByRole('button', { name: 'Remove', exact: true }).click(); await settle()

// letters
await click('Add a symbol'); await click('Letters')
await p.getByLabel('Letters or numbers').fill('IX'); await click('Use these letters'); await settle()
ok('letters raise the pad', await volume() > blank + 0.5, (await volume() - blank).toFixed(2) + ' mm³'); await shot('letters')
await click('Undo'); await settle(); ok('undo removes them', (await design()).symbols.length === 0 && Math.abs(await volume() - blank) < 0.01)
await click('Redo'); await settle(); ok('redo brings them back', (await design()).symbols.length === 1)
await p.getByRole('button', { name: 'Remove', exact: true }).click(); await settle()

// your own pictures: an SVG with a clear background, and a white-backed PNG
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 5L95 95H5Z"/></svg>'
await click('Add a symbol'); await click('Your own')
await p.locator('dialog input[type=file]').setInputFiles({ name: 'chapter.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) })
await p.waitForSelector('dialog', { state: 'detached' }); await settle()
const svgAdd = await volume() - blank; ok('SVG upload', svgAdd > 1, svgAdd.toFixed(2) + ' mm³'); await shot('svg')
const picture = (bg, ink) => p.evaluate(([bg, ink]) => { const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 300, 300); g.fillStyle = ink; g.beginPath(); g.moveTo(150, 75); g.lineTo(225, 225); g.lineTo(75, 225); g.fill(); return c.toDataURL().split(',')[1] }, [bg, ink])
for (const [name, bg, ink] of [['white', '#fff', '#111'], ['black', '#000', '#eee']]) {
await click('Swap'); await click('Your own')
await p.locator('dialog input[type=file]').setInputFiles({ name: 'chapter.png', mimeType: 'image/png', buffer: Buffer.from(await picture(bg, ink), 'base64') })
await p.waitForSelector('dialog', { state: 'detached' }); await settle()
const pngAdd = await volume() - blank; ok(`PNG on ${name} gives the same shape`, Math.abs(pngAdd / svgAdd - 1) < 0.06, pngAdd.toFixed(2) + ' mm³')
}

// random symbols and pads, and metallic paint
const before = (await design()).symbols[0]
await click('Random symbol'); await settle(); let r1 = (await design()).symbols
ok('random swaps the selected symbol in place', r1.length === 1 && r1[0].id === before.id && r1[0].size === before.size && r1[0].relief === 'flat' && ['chapter', 'mark'].includes(r1[0].art.kind), r1[0].art.name); await shot('randomsymbol')
await click('Random symbol'); await settle(); const r2 = (await design()).symbols[0].art.name
await click('Undo'); await settle(); ok('each roll undoes on its own', (await design()).symbols[0].art.name === r1[0].art.name && r2 !== r1[0].art.name)
await click('Undo'); await settle(); ok('back to the picture', (await design()).symbols[0].art.kind === 'image')
await step('Pad'); await click('Random pad'); await settle(); let rp = await design(); await shot('randompad')
ok('random pad', rp.pad === 'tacticus' && rp.symbols.length === 1 && rp.symbols[0].art.kind !== 'image' && rp.upper.profile !== 'none' && rp.lower.profile !== 'none', `${rp.surface.pattern}, ${rp.upper.profile}, ${rp.lower.profile}, ${rp.symbols[0].art.name}`)
ok('random pad brings its own colours', await p.evaluate(() => window.forge.store.getState().painted) && JSON.stringify(rp.paint) !== JSON.stringify(d.paint), [rp.paint.panel, rp.paint.trim, rp.paint.symbol].join(' '))
await p.evaluate(() => window.forge.store.getState().change((x) => ({ ...x, paint: { ...x.paint, trim: '#c9a24b', metal: { panel: false, pattern: false, trim: false, symbol: false, detail: false } } }), true))
await click('Colours'); const pixels = () => p.evaluate(() => { const c = document.querySelector('.canvas canvas'), k = document.createElement('canvas'); k.width = k.height = 64; const g = k.getContext('2d'); g.drawImage(c, 0, 0, 64, 64); return [...g.getImageData(0, 0, 64, 64).data] })
await p.getByRole('button', { name: 'Trim metallic' }).click(); await p.waitForTimeout(150); const shiny = await pixels(); await shot('metal')
ok('metallic turns on for one colour', await p.evaluate(() => { const had = false, hadPanel = false; const s = window.forge.store.getState(), m = s.design.paint.metal; return s.painted && m.trim === !had && m.panel === hadPanel }))
await p.getByRole('button', { name: 'Trim metallic' }).click(); await p.waitForTimeout(150); const matt = await pixels(); ok('and changes the picture', matt.some((v, i) => Math.abs(v - shiny[i]) > 12))
await click('Paint preview'); await click('Colours')
await p.getByText('Keep my symbols').click(); await click('Random pad'); await settle(); ok('random pad can keep symbols', (await design()).symbols[0].id === rp.symbols[0].id); await p.getByText('Keep my symbols').click()
for (let i = 0; i < 8 && (await design()).symbols[0].art.kind !== 'image'; i++) await click('Undo')
await settle(); ok('undo returns to the pad before', (await design()).symbols[0].art.kind === 'image' && (await design()).upper.profile === 'none' && (await design()).paint.panel === d.paint.panel)

// chapter presets
ok('a preset for each chapter', await p.locator('.looks button').count() === 45 && await p.locator('.looks img').evaluateAll((l) => l.every((i) => i.getAttribute('src'))), String(await p.locator('.looks button').count()))
const chapter = (n) => p.locator('.looks button').filter({ has: p.getByText(n, { exact: true }) }).click()
await chapter('Lamenters'); await settle(); let l = await design(); await shot('lamenters')
ok('Lamenters: black and white checks', l.surface.pattern === 'checker' && l.paint.panel !== l.paint.pattern && l.symbols[0].art.name === 'Lamenters' && l.name === 'Lamenters' && l.pad === 'tacticus')
await click('Colours'); ok('the pattern has its own colour', await p.getByRole('button', { name: 'Pattern metallic' }).count() === 1); await click('Colours')
await chapter('Alpha Legion'); await settle(); l = await design(); await shot('alpha'); ok('Alpha Legion: scales', l.surface.pattern === 'scales' && l.paint.metal.panel)
const vol = await volume(), built = await p.evaluate(() => window.forge.built.getState().pad.volume); await p.evaluate(() => { window.padWas = window.forge.built.getState().pad })
await click('Colours'); await p.locator('.swatches input').first().fill('#ff8800'); await settle(); ok('recolouring does not rebuild the pad', await p.evaluate(() => window.padWas === window.forge.built.getState().pad) && (await design()).paint.panel === '#ff8800' && vol === built); await click('Colours')
await click('Blank pad'); await settle(); l = await design(); ok('blank pad', !l.symbols.length && l.upper.profile === 'none' && l.surface.pattern === 'smooth' && l.name === 'Untitled pad' && Math.abs(await volume() - blank) < 0.01)
for (let i = 0; i < 4; i++) await click('Undo')
await settle(); ok('and back again', (await design()).symbols[0]?.art.kind === 'image')
await step('Symbols'); await p.locator('.layers .pick').first().click()

// size and turn with the corner handle; drag to move
await click('Outside'); await p.waitForTimeout(700)
{
  // hold it: both middle lines show; drag away: they dim; come back close: it snaps to the middle
  await click('Centre'); await settle(); const mid = (await design()).symbols[0], lines = () => p.evaluate(() => window.forge.viewer.guides.map((g) => g.visible && g.material.linewidth))
  const box = await p.locator('.canvas').boundingBox(), hx = box.x + box.width / 2, hy = box.y + box.height / 2
  ok('no middle lines until it is held', (await lines()).every((v) => v === false))
  await p.mouse.move(hx, hy); await p.mouse.down(); ok('middle lines light up when held in the middle', (await lines()).every((v) => v === 3.5), String(await lines()))
  await p.mouse.move(hx + 70, hy - 50, { steps: 5 }); await p.waitForTimeout(150); ok('and dim when dragged off it', (await lines()).every((v) => v === 1.5)); await shot('guides')
  await p.mouse.move(hx + 9, hy - 50, { steps: 5 }); await p.waitForTimeout(150); ok('snaps across only', (await design()).symbols[0].x === 0 && (await design()).symbols[0].y > mid.y + 0.3 && String(await lines()) === '3.5,1.5')
  await p.mouse.move(hx + 9, hy + 8, { steps: 5 }); await p.waitForTimeout(150); let q = (await design()).symbols[0]; ok('snaps to the exact middle', q.x === 0 && q.y === mid.y); await shot('snapped')
  await p.keyboard.down('Alt'); await p.mouse.move(hx + 10, hy + 9); q = (await design()).symbols[0]; ok('Alt lets it sit just off the middle', q.x !== 0 && q.y !== mid.y); await p.keyboard.up('Alt')
  await p.mouse.move(hx + 60, hy + 40); await p.mouse.up(); await settle(); ok('lines go when let go', (await lines()).every((v) => v === false))
  await click('Centre'); await settle(); q = (await design()).symbols[0]; ok('Centre button', q.x === 0 && q.y === mid.y, `${q.x}, ${q.y}`)
  // the corner dot, then the sliders
  const dot = await p.evaluate(() => { const v = window.forge.viewer, a = v.handle.position.clone().project(v.camera); return [a.x, a.y] }), dx = box.x + (dot[0] + 1) / 2 * box.width, dy = box.y + (1 - dot[1]) / 2 * box.height
  await p.mouse.move(dx, dy); await p.mouse.down(); await p.mouse.move(dx - 40, dy + 70, { steps: 5 }); await p.waitForTimeout(150); q = (await design()).symbols[0]
  ok('middle lines show while sizing and turning', (await lines()).every((v) => v === 3.5) && q.size !== mid.size && q.rotation !== mid.rotation, `${q.size} mm, ${q.rotation}°`); await shot('turning')
  await p.mouse.up(); await settle(); ok('and go afterwards', (await lines()).every((v) => v === false))
  await p.getByRole('radio', { name: 'Bevelled', exact: true }).click(); await settle()
  for (const [name, want] of [['Turn', true], ['Size', true], ['Softness', false]]) {
    const r = await p.getByRole('slider', { name, exact: true }).first(); await r.scrollIntoViewIfNeeded(); const k = await r.boundingBox()
    await p.mouse.move(k.x + k.width * 0.5, k.y + k.height / 2); await p.mouse.down(); await p.mouse.move(k.x + k.width * 0.62, k.y + k.height / 2, { steps: 4 }); await p.waitForTimeout(150)
    ok(`${name} slider ${want ? 'shows them' : 'does not'}`, (await lines()).every((v) => !!v === want), String(await lines())); await p.mouse.up(); await settle()
    ok('none left over', (await lines()).every((v) => v === false))
  }
  while (JSON.stringify((await design()).symbols[0]) !== JSON.stringify({ ...mid })) { await click('Undo'); await p.waitForTimeout(20) }
  await settle()
}
const c = await p.locator('.canvas').boundingBox(), mx = c.x + c.width / 2, my = c.y + c.height / 2
await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(mx + 50, my - 60, { steps: 6 }); await p.mouse.up(); await settle()
let s = (await design()).symbols[0]; ok('drag right and up moves it right and up', s.x > 0.3 && s.y > 0.3, `${s.x}, ${s.y}`); await shot('moved')
await p.keyboard.press('ArrowLeft'); ok('arrow keys nudge', Math.abs((await design()).symbols[0].x - (s.x - 0.1)) < 0.011)

// back notches, and the trim shapes on offer
await step('Pad'); const slotted = await volume(); await p.getByText('Notches in the back edge').click(); await settle()
ok('back notches switch off', await volume() > slotted + 1, (await volume() - slotted).toFixed(2) + ' mm³'); await p.getByText('Notches in the back edge').click(); await settle(); ok('and on again', Math.abs(await volume() - slotted) < 0.01)
await step('Upper trim'); const shapes = (await p.getByRole('radiogroup', { name: 'Trim shape' }).innerText()).split('\n').filter(Boolean); ok('trim shapes', !shapes.some((x) => /rope|round|slope/i.test(x)) && shapes.length === 7, shapes.join(', '))

// who owns the corners
ok('no corner choice with one trim', await p.getByRole('radiogroup', { name: 'Corners' }).count() === 0)
await p.getByRole('radio', { name: 'Flat' }).click(); await step('Lower trim'); await p.getByRole('radio', { name: 'Stepped' }).click(); await settle()
const picked = () => p.getByRole('radiogroup', { name: 'Corners' }).locator('[aria-checked=true]').innerText()
ok('unlike trims: the lower one owns the corners', await picked() === 'Lower trim'); const cornerA = await volume()
await p.getByRole('radio', { name: 'Upper trim', exact: true }).click(); await settle(); await shot('corners')
ok('upper trim can own them', (await design()).corners === 'upper' && await volume() !== cornerA)
await p.getByRole('radio', { name: 'Lower trim', exact: true }).click(); await p.getByRole('radio', { name: 'Flat' }).click(); await settle(); ok('matching trims are joined', await picked() === 'Joined' && (await design()).corners === 'joined')
await p.getByRole('radio', { name: 'None', exact: true }).click(); await step('Upper trim'); await p.getByRole('radio', { name: 'None', exact: true }).click(); await settle()

// pads, both sides, STL files
await step('Pad'); await p.locator('.pads button', { hasText: 'Gravis' }).click(); await settle()
ok('symbol survives changing pad', (await design()).symbols.length === 1 && (await design()).upper.profile === 'none'); await shot('gravis')
const stl = async (dl) => {
  const f = readFileSync(await dl.path()), n = f.readUInt32LE(80), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], edges = new Map()
  for (let t = 0; t < n; t++) {
    const v = [0, 1, 2].map((k) => { const o = 84 + t * 50 + 12 + k * 12, q = [0, 4, 8].map((e) => f.readFloatLE(o + e)); q.forEach((x, i) => { lo[i] = Math.min(lo[i], x); hi[i] = Math.max(hi[i], x) }); return q.join() })
    for (let k = 0; k < 3; k++) { const a = v[k], z = v[(k + 1) % 3], key = a < z ? a + '|' + z : z + '|' + a; edges.set(key, (edges.get(key) ?? 0) + (a < z ? 1 : -1)) }
  }
  return { name: dl.suggestedFilename(), whole: f.length === 84 + n * 50, open: [...edges.values()].filter((x) => x).length, tris: n, lo, hi }
}
await step('Save'); const got = []; p.on('download', (x) => got.push(x))
await p.getByRole('button', { name: 'Download left and right' }).click()
for (let i = 0; i < 100 && got.length < 2; i++) await p.waitForTimeout(200)
for (const g of got) { const r = await stl(g); ok(`STL ${r.name}`, r.whole && r.open === 0, `${r.tris} triangles, ${r.open} open edges, ${r.hi.map((x, i) => (x - r.lo[i]).toFixed(1)).join(' × ')} mm`) }
ok('two files', got.length === 2)

// saving and opening
await p.getByLabel('Pad name').fill('Sergeant'); await click('Save this pad'); await p.waitForSelector('.saved li')
await p.waitForTimeout(250); await p.reload(); await settle(); d = await design()
ok('work survives a reload', d.name === 'Sergeant' && d.symbols.length === 1 && d.pad === 'gravis', JSON.stringify([d.name, d.pad, d.symbols.length]))
await step('Pad'); await p.locator('.looks button').filter({ has: p.getByText('Imperial Fists', { exact: true }) }).click(); await settle()
await step('Save'); await p.locator('.saved li button').first().click(); await settle()
ok('saved pad opens again', (await design()).upper.profile === 'none'); await shot('saved')
await step('Upper trim'); await p.getByRole('radio', { name: 'Chain' }).click()
await step('Save'); await p.getByText('Move or share a design').click(); await click('Copy share link')
const link = await p.evaluate(() => navigator.clipboard.readText())
const q = await (await b.newContext()).newPage(); await q.goto(link); await settle(q); d = await design(q)
ok('share link opens the same pad', d.pad === 'gravis' && d.upper.profile === 'chain' && d.name === 'Sergeant', `${link.length} characters`)

// phone
const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
await m.goto(url); await settle(m); await m.locator('.rail button', { hasText: 'Upper' }).click(); await m.getByRole('radio', { name: 'Flat' }).click(); await settle(m); await m.waitForTimeout(200)
await m.screenshot({ path: `${out}/f_phone.png` })
ok('phone page does not scroll sideways', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
ok('no errors', bad.length === 0, bad.join(' | '))
console.log(fails ? `${fails} FAILED` : 'all passed')
await b.close()
