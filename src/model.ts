// Settings and saved state, with validation: bad stored data never breaks the app.
import { type Trip } from './trip.ts'
export type Settings = { unit: 'mph' | 'kmh'; tolerance: number; cameraMetres: number; overAlert: boolean; breakMins: number; autoPark: boolean; demo: boolean; mediaKey: string; minimal: boolean }
export type Park = { lat: number; lon: number; t: number } | null
export const DEFAULTS: Settings = { unit: 'mph', tolerance: 2, cameraMetres: 500, overAlert: true, breakMins: 120, autoPark: true, demo: false, mediaKey: '', minimal: false }
export const HISTORY = 30
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)

export function settings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    unit: r.unit === 'kmh' ? 'kmh' : 'mph', tolerance: num(r.tolerance, 0, 20, 2), cameraMetres: num(r.cameraMetres, 0, 1500, 500),
    overAlert: bool(r.overAlert, true), breakMins: num(r.breakMins, 0, 300, 120), autoPark: bool(r.autoPark, true),
    demo: bool(r.demo, false), mediaKey: typeof r.mediaKey === 'string' ? r.mediaKey.trim().slice(0, 64) : '', minimal: bool(r.minimal, false),
  }
}
export function trip(raw: unknown): Trip | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const keys = ['start', 'end', 'metres', 'movingMs', 'top', 'overMs', 'brakes', 'surges'] as const
  if (!keys.every((k) => typeof r[k] === 'number' && Number.isFinite(r[k]) && (r[k] as number) >= 0)) return null
  return Object.fromEntries(keys.map((k) => [k, r[k]])) as Trip
}
export const history = (raw: unknown): Trip[] => (Array.isArray(raw) ? raw.map(trip).filter((t): t is Trip => !!t).slice(-HISTORY) : [])
export function park(raw: unknown): Park {
  const r = raw as Record<string, unknown> | null
  return r && typeof r.lat === 'number' && typeof r.lon === 'number' && typeof r.t === 'number' && Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180 ? { lat: r.lat, lon: r.lon, t: r.t } : null
}

export const speedIn = (s: Settings, mps: number) => Math.round(mps * (s.unit === 'mph' ? 2.236936 : 3.6))
export const limitIn = (s: Settings, kmh: number) => Math.round(s.unit === 'mph' ? kmh / 1.609344 : kmh)
export const unitName = (s: Settings) => (s.unit === 'mph' ? 'mph' : 'km/h')
export function dist(s: Settings, metres: number): string {
  if (s.unit === 'kmh') return metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`
  return metres < 320 ? `${Math.round((metres * 1.09361) / 10) * 10} yd` : `${(metres / 1609.344).toFixed(1)} mi`
}
export function duration(ms: number): string {
  const m = Math.floor(ms / 60000)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}
export const clock = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
