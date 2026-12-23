import { DEFAULT_SURFACE, padDefaults, type Design, type LowerTrim, type Surface, type UpperTrim } from '../design'

interface Look { name: string; note: string; apply: (d: Design) => Design }
const look = (name: string, note: string, surface: Partial<Surface>, upper: Partial<UpperTrim>, lower: Partial<LowerTrim>): Look => ({
  name, note,
  apply: (d) => {
    const base = padDefaults(d.pad), trimmed = { profile: 'flat' as const }
    return {
      ...d, surface: { ...DEFAULT_SURFACE, seed: d.surface.seed, ...surface },
      upper: { ...base.upper, ...(Object.keys(upper).length ? trimmed : {}), ...upper },
      lower: { ...base.lower, ...(Object.keys(lower).length ? trimmed : {}), ...lower, tab: d.lower.tab },
    }
  },
})

export const LOOKS: Look[] = [
  look('Factory', 'As it comes on the sprue', {}, {}, {}),
  look('Riveted', 'Studs around both trims', {}, { detail: 'rivets', detailSize: 0.55 }, { detail: 'rivets', detailSize: 0.55 }),
  look('Veteran', 'Tall crest with bolts', {}, { crest: 1.4, crestFrom: 0.28, crestTo: 1, detail: 'bolts', detailGap: 2 }, { profile: 'stepped' }),
  look('Studded', 'Heavy studs all over', { pattern: 'studs', size: 1.6, height: 0.4 }, { profile: 'round' }, { profile: 'round' }),
  look('Dragon scale', 'Scales with a rope edge', { pattern: 'scales', size: 1.3, height: 0.25 }, { profile: 'channel', detail: 'rope', detailSize: 1.1 }, { profile: 'channel', detail: 'rope', detailSize: 1.1 }),
  look('Chained', 'Chain along the bottom', {}, { detail: 'rivets', detailSize: 0.55 }, { width: 1.3, detail: 'chain', detailSize: 1.1, detailHeight: 0.4 }),
  look('Siege', 'Plating and battlements', { pattern: 'plates', size: 1.7, height: 0.15 }, { edge: 'crenel', edgeSize: 1.4, edgeDepth: 0.45, detail: 'bolts', detailSize: 0.55 }, { edge: 'crenel', edgeSize: 1.4, edgeDepth: 0.45, detail: 'hazard', width: 1.2, detailSize: 1.1, detailHeight: 0.18 }),
  look('Spiked', 'Raider spikes and teeth', { pattern: 'spikes', size: 2.1, height: 0.75 }, { edge: 'teeth', edgeSize: 1, edgeDepth: 0.6 }, { edge: 'teeth', edgeSize: 1, edgeDepth: 0.6 }),
  look('Machine cult', 'Circuitry and bolts', { pattern: 'circuit', size: 0.9, height: 0.14 }, { profile: 'stepped', detail: 'bolts', detailSize: 0.6, width: 1.2 }, { profile: 'stepped', detail: 'bolts', detailSize: 0.6, width: 1.2 }),
  look('Veteran of the front', 'Rivets, dents and scars', { scratches: 22, dents: 5, bullets: 3, chips: 14, wearDepth: 0.17 }, { detail: 'rivets', detailSize: 0.55 }, { detail: 'rivets', detailSize: 0.55 }),
]
