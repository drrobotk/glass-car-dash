// Road names, speed limits and cameras from OpenStreetMap. A patch of road around the car is fetched once
// and matched locally on every fix, so short signal gaps do not blank the display.
import { angleDiff, bearing, distance, inUK, segmentDistance, type Point } from './geo.ts'

export const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
export const ROAD_RADIUS = 500, CAMERA_RADIUS = 2000, REFETCH_AFTER = 300
export type Way = { id: number; name: string; highway: string; tags: Record<string, string>; pts: Point[] }
export type Camera = Point & { kmh: number | null }
export type Patch = { centre: Point; ways: Way[]; cameras: Camera[] }
export type Limit = { kmh: number; estimated: boolean }
const MPH = 1.609344
const DRIVABLE = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^(unclassified|residential|living_street|service|road)$/

export const query = (p: Point) =>
  `[out:json][timeout:20];(way(around:${ROAD_RADIUS},${p.lat.toFixed(5)},${p.lon.toFixed(5)})["highway"];node(around:${CAMERA_RADIUS},${p.lat.toFixed(5)},${p.lon.toFixed(5)})["highway"="speed_camera"];);out body geom qt;`

export function parse(json: unknown, centre: Point): Patch {
  const els = (json as { elements?: any[] })?.elements
  if (!Array.isArray(els)) throw new Error('bad road data')
  const ways: Way[] = [], cameras: Camera[] = []
  for (const e of els) {
    const tags = e?.tags ?? {}
    if (e?.type === 'way' && DRIVABLE.test(tags.highway ?? '') && Array.isArray(e.geometry)) {
      const pts = e.geometry.filter((g: any) => Number.isFinite(g?.lat) && Number.isFinite(g?.lon))
      if (pts.length > 1) ways.push({ id: e.id, name: String(tags.name ?? tags.ref ?? ''), highway: tags.highway, tags, pts })
    } else if (e?.type === 'node' && tags.highway === 'speed_camera' && Number.isFinite(e.lat) && Number.isFinite(e.lon)) {
      cameras.push({ lat: e.lat, lon: e.lon, kmh: maxspeed(tags.maxspeed, e) })
    }
  }
  return { centre, ways, cameras }
}

/** OpenStreetMap maxspeed to km/h. A bare number is km/h; "30 mph" is miles. */
export function maxspeed(tag: string | undefined, at: Point, dual = false): number | null {
  if (!tag) return null
  const t = tag.trim().toLowerCase()
  const n = t.match(/^(\d{1,3})(\s*(mph|km\/h|kmh))?$/)
  if (n) return +n[1] > 0 ? +n[1] * (n[3] === 'mph' ? MPH : 1) : null
  if (inUK(at)) {
    if (t === 'gb:nsl_dual' || t === 'gb:motorway') return 70 * MPH
    if (t === 'gb:nsl_restricted') return 30 * MPH
    if (t === 'gb:nsl_single') return 60 * MPH
    if (t === 'national') return (dual ? 70 : 60) * MPH
  }
  return null
}

export function limitFor(way: Way, at: Point): Limit | null {
  const dual = way.tags.dual_carriageway === 'yes'
  const tagged = maxspeed(way.tags.maxspeed ?? way.tags['maxspeed:forward'] ?? way.tags['maxspeed:backward'] ?? way.tags['maxspeed:type'], at, dual)
  if (tagged) return { kmh: tagged, estimated: false }
  if (!inUK(at)) return null // defaults differ by country: better to show nothing than to guess
  const h = way.highway
  const mph = h.startsWith('motorway') || dual ? 70 : h === 'living_street' || h === 'service' ? 20 : h === 'residential' || way.tags.lit === 'yes' ? 30 : 60
  return { kmh: mph * MPH, estimated: true }
}

/** The road being driven: nearest, preferring one that runs the way the car is heading and the one already matched. */
export function matchWay(ways: Way[], at: Point, heading: number | null, previous: number | null): { way: Way; metres: number } | null {
  let best: { way: Way; metres: number } | null = null, score = Infinity
  for (const way of ways) {
    for (let i = 0; i < way.pts.length - 1; i++) {
      const metres = segmentDistance(at, way.pts[i], way.pts[i + 1])
      if (metres > 40) continue
      let s = metres - (way.id === previous ? 8 : 0)
      if (heading !== null) {
        let off = angleDiff(heading, bearing(way.pts[i], way.pts[i + 1]))
        const oneway = way.tags.oneway === 'yes' || way.highway === 'motorway' || way.tags.junction === 'roundabout'
        if (!oneway) off = Math.min(off, 180 - off)
        s += (off / 90) * 30
      }
      if (way.highway === 'service') s += 6
      if (s < score) { score = s; best = { way, metres } }
    }
  }
  return best
}

export function cameraAhead(cameras: Camera[], at: Point, heading: number | null, within: number): { camera: Camera; metres: number } | null {
  let best: { camera: Camera; metres: number } | null = null
  for (const camera of cameras) {
    const metres = distance(at, camera)
    if (metres > within || (best && metres >= best.metres)) continue
    if (heading !== null && metres > 25 && angleDiff(heading, bearing(at, camera)) > 50) continue
    best = { camera, metres }
  }
  return best
}

export const stale = (patch: Patch | null, at: Point) => !patch || distance(patch.centre, at) > REFETCH_AFTER

export async function fetchPatch(at: Point, mirrors = MIRRORS, doFetch: typeof fetch = fetch, ms = 9000): Promise<Patch> {
  let last: unknown = new Error('no road server')
  for (const url of mirrors) {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), ms)
    try {
      const res = await doFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(query(at))}`, signal: abort.signal })
      if (!res.ok) throw new Error(`road server ${res.status}`)
      return parse(await res.json(), at)
    } catch (e) { last = e } finally { clearTimeout(timer) }
  }
  throw last
}
