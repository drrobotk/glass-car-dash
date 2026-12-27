export type Point = { lat: number; lon: number }
const R = 6371000, rad = (d: number) => (d * Math.PI) / 180
export function distance(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
export function bearing(a: Point, b: Point): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat))
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}
export const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)
/** Distance from p to the segment ab, flat-earth: fine for a few hundred metres. */
export function segmentDistance(p: Point, a: Point, b: Point): number {
  const kx = 111320 * Math.cos(rad(p.lat)), ky = 110540
  const ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * ky, dx = (b.lon - a.lon) * kx, dy = (b.lat - a.lat) * ky
  const len = dx * dx + dy * dy, t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0
  return Math.hypot(ax + t * dx, ay + t * dy)
}
export const compass = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((deg % 360) + 360) % 360) / 45) % 8]
export const inUK = (p: Point) => p.lat > 49.8 && p.lat < 60.9 && p.lon > -8.7 && p.lon < 1.8 && !(p.lon < -5.9 && p.lat < 54)
