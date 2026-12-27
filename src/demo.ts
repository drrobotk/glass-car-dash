// A made-up drive for trying the app indoors and for store review. No network is used.
import { bearing, type Point } from './geo.ts'
import { type Patch } from './roads.ts'
import { type Fix } from './trip.ts'
const A = { lat: 51.5, lon: -0.12 }
const east = (m: number): Point => ({ lat: A.lat, lon: A.lon + m / (111320 * Math.cos((A.lat * Math.PI) / 180)) })
export const PATCH: Patch = {
  centre: A,
  ways: [
    { id: 1, name: 'Demo High Street', highway: 'residential', tags: { maxspeed: '30 mph' }, pts: [east(-50), east(600)] },
    { id: 2, name: 'Demo Ring Road', highway: 'primary', tags: { maxspeed: '40 mph' }, pts: [east(600), east(2400)] },
    { id: 3, name: 'Demo Lane', highway: 'unclassified', tags: {}, pts: [east(2400), east(3600)] },
  ],
  cameras: [{ ...east(1500), kmh: 40 * 1.609344 }],
}
// Speed in mph at each second of the loop.
const PLAN = [...Array(8).fill(0), 8, 16, 23, 28, 29, 29, ...Array(30).fill(29), 33, 38, 40, 42, 45, 45, 44, 41, ...Array(36).fill(39), 30, 17, 6, 0, 0, 0, 0, 8, 18, 27, 33, 40, ...Array(20).fill(41)]
export function demoFix(second: number, t: number): Fix {
  const i = second % PLAN.length
  let m = 0
  for (let j = 0; j <= i; j++) m += PLAN[j] * 0.44704
  return { ...east(m), speed: PLAN[i] * 0.44704, heading: bearing(A, east(3600)), accuracy: 5, t }
}
export const DEMO_PERIOD = PLAN.length
