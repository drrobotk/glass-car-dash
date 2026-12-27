// Speed smoothing and trip statistics from location fixes. Everything is in metres, seconds and m/s.
import { bearing, distance, type Point } from './geo.ts'

export type Fix = Point & { speed?: number | null; heading?: number | null; accuracy?: number | null; t: number }
export type Trip = { start: number; end: number; metres: number; movingMs: number; top: number; overMs: number; brakes: number; surges: number }
export type Tracker = { trip: Trip | null; last: Fix | null; speed: number; heading: number | null; lastMoved: number; lastEvent: number; mark: { speed: number; t: number } | null }
export const MOVING = 2.2, IDLE_END = 5 * 60_000, GAP = 15_000

export const tracker = (trip: Trip | null = null): Tracker => ({ trip, last: null, speed: 0, heading: null, lastMoved: trip?.end ?? 0, lastEvent: 0, mark: null })
export const newTrip = (t: number): Trip => ({ start: t, end: t, metres: 0, movingMs: 0, top: 0, overMs: 0, brakes: 0, surges: 0 })

/** Feed one fix. limit is in m/s (or null). Returns a trip that just ended through standing still, if any. */
export function feed(k: Tracker, fix: Fix, limit: number | null): { finished: Trip | null; counted: boolean } {
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lon) || (fix.accuracy ?? 0) > 100) return { finished: null, counted: false }
  const prev = k.last
  if (prev && fix.t <= prev.t) return { finished: null, counted: false }
  const dt = prev ? fix.t - prev.t : 0, moved = prev ? distance(prev, fix) : 0
  let raw = typeof fix.speed === 'number' && fix.speed >= 0 ? fix.speed : null
  if (raw === null) raw = prev && dt > 0 && dt <= GAP && moved > Math.max(5, (fix.accuracy ?? 10) / 2) ? moved / (dt / 1000) : 0
  if (raw > 90) return { finished: null, counted: false } // over 200 mph is a bad fix
  const fresh = !prev || dt > GAP
  k.speed = fresh ? raw : k.speed + (raw - k.speed) * 0.6
  if (raw < 0.6 && k.speed < 1.5) k.speed = 0
  if (typeof fix.heading === 'number' && fix.heading >= 0 && raw > MOVING) k.heading = fix.heading % 360
  else if (prev && raw > MOVING && moved > 8) k.heading = bearing(prev, fix)
  let finished: Trip | null = null
  if (k.trip && k.lastMoved && fix.t - k.lastMoved > IDLE_END) { finished = k.trip; k.trip = null }
  if (raw > MOVING) {
    if (!k.trip) k.trip = newTrip(fix.t)
    else if (prev && dt <= GAP) {
      k.trip.metres += moved; k.trip.movingMs += dt
      if (limit !== null && raw > limit) k.trip.overMs += dt
    }
    k.trip.top = Math.max(k.trip.top, k.speed); k.trip.end = fix.t; k.lastMoved = fix.t
  }
  // Harsh braking or acceleration, measured over 1 to 6 seconds so one noisy sample cannot trigger it.
  if (fresh || !k.mark) k.mark = { speed: raw, t: fix.t }
  else if (fix.t - k.mark.t >= 1000) {
    const span = (fix.t - k.mark.t) / 1000, a = (raw - k.mark.speed) / span
    if (span <= 6 && k.trip && fix.t - k.lastEvent > 4000) {
      if (a < -3) { k.trip.brakes++; k.lastEvent = fix.t } else if (a > 2.8) { k.trip.surges++; k.lastEvent = fix.t }
    }
    k.mark = { speed: raw, t: fix.t }
  }
  k.last = fix
  return { finished, counted: true }
}

/** 100 is a smooth trip within the limit. */
export function score(t: Trip): number {
  const per10km = ((t.brakes + t.surges) * 5) / Math.max(1, t.metres / 10000)
  const over = t.movingMs ? (t.overMs / t.movingMs) * 60 : 0
  return Math.max(0, Math.round(100 - per10km - over))
}
export const worthKeeping = (t: Trip) => t.metres >= 200
