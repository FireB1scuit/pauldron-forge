// Contact sheets of every pattern and trim option: node e2e/sheet.mjs <folder> [url]
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const [out, url = 'http://127.0.0.1:4317/'] = process.argv.slice(2)
const sets = {
  trims: ['none', 'flat', 'round', 'bevel', 'stepped', 'channel', 'double', 'slope', 'rope', 'chain'],
  details: ['rivets', 'bolts', 'spikes', 'squares', 'diamonds', 'icon', 'hazard', 'chevrons', 'meander', 'runes', 'notches'],
  patterns: ['studs', 'spikes', 'rivets', 'icon', 'scales', 'feathers', 'chainmail', 'hex', 'quilt', 'plates', 'weave', 'ribs'],
  patterns2: ['bands', 'hazard', 'checker', 'circuit', 'runes', 'cracks', 'hammered', 'halved', 'quartered', 'pale', 'bend', 'chevron'],
}
const only = process.argv[4]?.split(',')
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
await Promise.all(Object.entries(sets).filter(([k]) => !only || only.includes(k)).map(async ([set, list]) => {
  const p = await b.newPage({ viewport: { width: 700, height: 600 } })
  await p.goto(url); await p.waitForSelector('.canvas[data-ready=true]')
  const pics = []
  for (const v of list) {
    await p.evaluate(([set, v]) => window.forge.store.getState().change((d) => {
      if (set.startsWith('patterns')) return { ...d, surface: { ...d.surface, pattern: v } }
      const t = set === 'trims' ? { profile: v, height: ['rope', 'chain'].includes(v) ? 0.45 : 0.3 } : { profile: 'flat', detail: v, detailHeight: 'hazard chevrons meander runes notches'.includes(v) ? 0.15 : 0.28 }
      return { ...d, upper: { ...d.upper, ...t }, lower: { ...d.lower, ...t } }
    }), [set, v])
    await p.waitForFunction(() => { const f = window.forge, s = f.built.getState(); return !s.busy && s.quality === 'fine' && s.design === f.store.getState().design }, null, { timeout: 8000 }).catch(async () => { throw new Error(set + ' ' + v + ': ' + await p.evaluate(() => window.forge.built.getState().error)) })
    pics.push([v, await p.evaluate(() => window.forge.viewer.snapshot(360))])
  }
  await p.setViewportSize({ width: 6 * 300, height: Math.ceil(list.length / 6) * 310 })
  await p.setContent(`<body style="margin:0;background:#222;color:#fff;font:16px sans-serif;display:grid;grid-template-columns:repeat(6,300px)">${pics.map(([v, d]) => `<div style="height:310px"><img src="${d}" width=290><br style="line-height:0"><span style="position:relative;top:-20px;left:8px">${v}</span></div>`).join('')}`)
  await p.waitForTimeout(200)
  writeFileSync(`${out}/sheet_${set}.png`, await p.screenshot())
}))
await b.close()
