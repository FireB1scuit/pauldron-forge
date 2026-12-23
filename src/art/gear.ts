// The accessories: small sculpts stored as height maps, made by tools/gear.
import list from './gear.json'

export interface GearInfo {
  name: string; label: string; group: string
  size: number // mm across its longest side (or, for a run, its width) as sculpted
  tall: number
  mats: number[]
  rigid?: boolean // keeps its shape instead of bending round the pad
  w?: number; h?: number // proportions
  // runs repeat along a line that crosses the whole pad
  period?: number; bolted?: boolean; cord?: number; px?: number
}
const all = new Map((list as GearInfo[]).map((g) => [g.name, g]))
export const GEAR = [...all.values()].filter((g) => g.label)
export const gearInfo = (name: string) => all.get(name)
export const gearGroups = () => [...new Set(GEAR.map((g) => g.group))].map((g): [string, GearInfo[]] => [g, GEAR.filter((x) => x.group === g)])
/** Below this share of its sculpted size a piece's finest parts get too thin to print. */
export const GEAR_MIN = 0.75
