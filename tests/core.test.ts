import assert from 'node:assert/strict'
import * as G from '../src/geo.ts'
import * as R from '../src/roads.ts'
import * as T from '../src/trip.ts'
import * as m from '../src/model.ts'
import * as M from '../src/media.ts'
import { createApp, type Deps, type Saved } from '../src/app.ts'
import { demoFix, DEMO_PERIOD } from '../src/demo.ts'
import { widgetValues } from '../src/widget.ts'

let n = 0, failed = 0
const test = async (name: string, f: () => unknown) => { n++; try { await f() } catch (e) { failed++; console.log('FAIL', name, (e as Error).message) } }
const UK = { lat: 51.5, lon: -0.12 }, FR = { lat: 48.85, lon: 2.35 }, MPH = 1.609344
const east = (metres: number, at = UK) => ({ lat: at.lat, lon: at.lon + metres / (111320 * Math.cos((at.lat * Math.PI) / 180)) })
const north = (metres: number, at = UK) => ({ lat: at.lat + metres / 110540, lon: at.lon })
const way = (id: number, tags: Record<string, string>, a: G.Point, b: G.Point, highway = 'residential'): R.Way => ({ id, name: `Road ${id}`, highway, tags, pts: [a, b] })

await test('distance and bearing', () => {
  assert.ok(Math.abs(G.distance(UK, east(1000)) - 1000) < 3)
  assert.ok(Math.abs(G.bearing(UK, east(100)) - 90) < 1); assert.equal(G.compass(359), 'N'); assert.equal(G.angleDiff(350, 10), 20)
  assert.ok(G.inUK(UK)); assert.ok(!G.inUK(FR)); assert.ok(!G.inUK({ lat: 53.3, lon: -6.3 }), 'Dublin')
})
await test('OpenStreetMap speed values: bare numbers are km/h', () => {
  assert.equal(R.maxspeed('30 mph', UK), 30 * MPH); assert.equal(R.maxspeed('50', FR), 50)
  assert.equal(R.maxspeed('national', UK), 60 * MPH); assert.equal(R.maxspeed('national', UK, true), 70 * MPH)
  for (const bad of ['signals', 'none', '', 'walk', '0']) assert.equal(R.maxspeed(bad, UK), null, bad)
  assert.equal(R.maxspeed('gb:nsl_single', FR), null)
})
await test('estimated limits only in the UK, and marked', () => {
  const w = way(1, {}, UK, east(100))
  assert.deepEqual(R.limitFor(w, UK), { kmh: 30 * MPH, estimated: true })
  assert.equal(R.limitFor(w, FR), null)
  assert.equal(R.limitFor({ ...w, highway: 'primary' }, UK)!.kmh, 60 * MPH)
  assert.equal(R.limitFor({ ...w, highway: 'primary', tags: { dual_carriageway: 'yes' } }, UK)!.kmh, 70 * MPH)
  assert.equal(R.limitFor({ ...w, highway: 'primary', tags: { lit: 'yes' } }, UK)!.kmh, 30 * MPH)
  assert.equal(R.limitFor({ ...w, tags: { maxspeed: '20 mph' } }, UK)!.estimated, false)
})
await test('road matching follows the heading at a junction', () => {
  const ew = way(1, {}, east(-100), east(100)), ns = way(2, {}, north(-100), north(100)), at = north(6, east(3))
  assert.equal(R.matchWay([ew, ns], at, 90, null)!.way.id, 1)
  assert.equal(R.matchWay([ew, ns], at, 0, null)!.way.id, 2)
  assert.equal(R.matchWay([ew, ns], at, 270, null)!.way.id, 1, 'two-way road, other direction')
  assert.equal(R.matchWay([ew], north(80), 90, null), null, 'too far from any road')
})
await test('only cameras ahead are announced', () => {
  const cams = [{ ...east(300), kmh: null }, { ...east(-100), kmh: null }]
  assert.ok(Math.abs(R.cameraAhead(cams, UK, 90, 500)!.metres - 300) < 3)
  assert.ok(Math.abs(R.cameraAhead(cams, UK, 270, 500)!.metres - 100) < 3)
  assert.equal(R.cameraAhead(cams, UK, 0, 500), null); assert.equal(R.cameraAhead(cams, UK, 90, 200), null)
})
await test('road data parsing ignores footpaths and junk', () => {
  const p = R.parse({ elements: [
    { type: 'way', id: 1, tags: { highway: 'footway' }, geometry: [UK, east(5)] },
    { type: 'way', id: 2, tags: { highway: 'primary', ref: 'A1' }, geometry: [UK, east(5)] },
    { type: 'way', id: 3, tags: { highway: 'primary' }, geometry: [null, UK] },
    { type: 'node', tags: { highway: 'speed_camera', maxspeed: '30 mph' }, ...UK }, { type: 'node' }, null] }, UK)
  assert.equal(p.ways.length, 1); assert.equal(p.ways[0].name, 'A1'); assert.equal(p.cameras.length, 1)
  assert.throws(() => R.parse({ remark: 'rate limited' }, UK))
})
await test('mirrors are tried in order and failure is reported', async () => {
  const tried: string[] = []
  const f = (async (url: string) => { tried.push(url); return url === 'b' ? { ok: true, json: async () => ({ elements: [] }) } : { ok: false, status: 504 } }) as unknown as typeof fetch
  await R.fetchPatch(UK, ['a', 'b', 'c'], f); assert.deepEqual(tried, ['a', 'b'])
  await assert.rejects(R.fetchPatch(UK, ['a', 'c'], f), /504/)
})
const drive = (k: T.Tracker, mphs: number[], start = 1000, limit: number | null = null) => { let x = 0, last: ReturnType<typeof T.feed> | null = null
  mphs.forEach((v, i) => { x += v * 0.44704; last = T.feed(k, { ...east(x), speed: v * 0.44704, t: start + i * 1000 }, limit) }); return { x, last } }
await test('trip distance, time, top speed and time over the limit', () => {
  const k = T.tracker(); drive(k, Array(61).fill(40), 1000, 35 * 0.44704)
  assert.ok(Math.abs(k.trip!.metres - 60 * 40 * 0.44704) < 15); assert.equal(k.trip!.movingMs, 60000); assert.equal(k.trip!.overMs, 60000)
  assert.equal(m.speedIn(m.DEFAULTS, k.trip!.top), 40); assert.equal(T.score(k.trip!), 40)
})
await test('harsh braking counts once, gentle braking does not', () => {
  const a = T.tracker(); drive(a, [40, 40, 40, 30, 20, 10, 10]); assert.equal(a.trip!.brakes, 1)
  const b = T.tracker(); drive(b, [40, 40, 38, 36, 34, 32, 30]); assert.equal(b.trip!.brakes, 0); assert.equal(T.score(b.trip!), 100)
})
await test('bad fixes are ignored', () => {
  const k = T.tracker(); drive(k, [30, 30, 30])
  for (const fix of [{ ...UK, speed: 300, t: 9000 }, { lat: NaN, lon: 0, t: 9000 }, { ...UK, accuracy: 500, t: 9000 }, { ...UK, speed: 10, t: 500 }])
    assert.equal(T.feed(k, fix, null).counted, false)
})
await test('speed is derived when the phone gives none', () => {
  const k = T.tracker(); T.feed(k, { ...UK, t: 1000 }, null); T.feed(k, { ...east(20), t: 2000 }, null); T.feed(k, { ...east(40), t: 3000 }, null); for (let i = 3; i <= 6; i++) T.feed(k, { ...east(i * 20), t: 1000 * (i + 1) }, null)
  assert.ok(Math.abs(k.speed - 20) < 1); assert.equal(G.compass(k.heading!), 'E')
})
await test('standing five minutes ends the trip', () => {
  const k = T.tracker(); const { x } = drive(k, Array(30).fill(30))
  assert.ok(T.feed(k, { ...east(x), speed: 0, t: 31_000 + T.IDLE_END }, null).finished); assert.equal(k.trip, null)
})
await test('stored data is validated', () => {
  assert.deepEqual(m.settings('junk'), m.DEFAULTS); assert.equal(m.settings({ tolerance: 999 }).tolerance, 20)
  assert.equal(m.history([{ start: 1 }, null, T.newTrip(5)]).length, 1); assert.equal(m.park({ lat: 200, lon: 0, t: 1 }), null)
  assert.equal(m.dist(m.DEFAULTS, 100), '110 yd'); assert.equal(m.dist(m.DEFAULTS, 1609.344), '1.0 mi'); assert.equal(m.duration(3_900_000), '1 h 05')
})

function rig(saved: Partial<Saved> = {}, patch?: R.Patch, media?: Partial<Deps['media']>) {
  let now = 1_000_000, exits = 0, saves = 0, fetches = 0
  const sent: string[] = []
  const app = createApp({ settings: { ...m.DEFAULTS }, history: [], park: null, current: null, ...saved }, {
    now: () => now, fetchPatch: async () => { fetches++; if (!patch) throw new Error('offline'); return patch },
    media: { status: async () => ({ title: 'Song', artist: 'Band', playing: true, battery: 50, access: true }), send: async (_k, a) => void sent.push(a), ...media },
    changed: () => {}, save: () => saves++, exit: () => exits++,
  })
  let x = 0
  const go = async (mph: number, seconds = 1) => { for (let i = 0; i < seconds; i++) { now += 1000; x += mph * 0.44704; app.location({ ...east(x), speed: mph * 0.44704, heading: 90, accuracy: 5, t: now }); await null } await new Promise((r) => setImmediate(r)) }
  return { app, go, sent, wait: (ms: number) => { now += ms; app.tick() }, get now() { return now }, get exits() { return exits }, get fetches() { return fetches }, get saves() { return saves } }
}
const patch: R.Patch = { centre: UK, ways: [way(1, { maxspeed: '30 mph' }, east(-50), east(5000))], cameras: [{ ...east(600), kmh: 30 * MPH }] }

await test('drive view: speed, limit, road, warning above tolerance', async () => {
  const r = rig({}, patch); await r.go(29, 4)
  let v = r.app.view(); assert.equal(v.speed, 29); assert.equal(v.limit, 30); assert.equal(v.over, false); assert.match(v.lines, /Road 1/)
  await r.go(32, 6); assert.equal(r.app.view().over, false, 'within tolerance')
  await r.go(36, 6); v = r.app.view(); assert.equal(v.over, true)
})
await test('a camera ahead takes over any page, then gives it back', async () => {
  const r = rig({}, patch); await r.go(30, 3); r.app.input('down'); assert.equal(r.app.view().page, 'trip')
  await r.go(30, 14); let v = r.app.view(); assert.equal(v.page, 'drive'); assert.ok(v.camera); assert.equal(v.camera!.limit, 30)
  await r.go(30, 40); v = r.app.view(); assert.equal(v.camera, null); assert.equal(v.page, 'trip')
})
await test('road data is fetched once per patch, and failure backs off', async () => {
  const r = rig({}, patch); await r.go(30, 12); assert.equal(r.fetches, 1)
  const off = rig(); await off.go(30, 20); assert.equal(off.fetches, 1); assert.match(off.app.view().lines, /Road data unavailable/)
  assert.equal(off.app.view().limit, null)
})
await test('GPS loss blanks the speed and says so', async () => {
  const r = rig({}, patch); await r.go(30, 3); r.wait(12_000)
  const v = r.app.view(); assert.equal(v.speed, null); assert.match(v.lines, /GPS signal lost/)
})
await test('taps never end a trip or move a saved spot', async () => {
  const spot = { lat: 51.4, lon: -0.1, t: 5 }, r = rig({ park: spot }, patch); await r.go(30, 30)
  r.app.input('down'); r.app.input('tap'); assert.ok(r.app.trip, 'trip still running')
  r.app.input('down'); r.app.input('tap'); assert.deepEqual(r.app.park, spot)
  r.app.menu().find(([x]) => x === 'Park here')![1](); assert.notEqual(r.app.park!.lat, spot.lat)
})
await test('menu ends the trip, saves it and parks the car', async () => {
  const r = rig({}, patch); await r.go(30, 40)
  r.app.menu().find(([x]) => x === 'End trip')![1]()
  assert.equal(r.app.history.length, 1); assert.ok(r.app.park); assert.equal(r.app.trip, null)
  for (let i = 0; i < 4; i++) { const items = r.app.menu(); assert.ok(items.length <= 10 && items.every(([x]) => Buffer.byteLength(x) <= 32)); r.app.input('down') }
})
await test('a trip cut off by closing the app is closed on the next launch', () => {
  const trip = { ...T.newTrip(1000), end: 2000, metres: 900, movingMs: 60000 }
  const r = rig({ current: { trip, lat: 51.5, lon: -0.1 } }); assert.equal(r.app.history.length, 1); assert.equal(r.app.park!.lat, 51.5)
  const tiny = rig({ current: { trip: { ...trip, metres: 20 }, lat: 51.5, lon: -0.1 } }); assert.equal(tiny.app.history.length, 0); assert.equal(tiny.app.park, null)
})
await test('pages, double tap, and no media page without a key', async () => {
  const r = rig(); const seen: string[] = []; for (let i = 0; i < 4; i++) { seen.push(r.app.view().page); r.app.input('down') }
  assert.deepEqual(seen, ['drive', 'trip', 'car', 'drive']); r.app.input('double'); assert.equal(r.exits, 1)
})
await test('media page plays, skips and reports a wrong key', async () => {
  const r = rig({ settings: { ...m.DEFAULTS, mediaKey: 'k' } }); r.app.input('up'); await new Promise((x) => setImmediate(x))
  assert.equal(r.app.view().page, 'media'); assert.equal(r.app.view().media!.title, 'Song')
  r.app.input('tap'); r.app.input('long'); await new Promise((x) => setImmediate(x)); assert.deepEqual(r.sent, ['play_pause', 'next'])
  await assert.rejects(M.status('x', (async () => ({ status: 401, ok: false })) as unknown as typeof fetch), /wrong pairing key/)
  await assert.rejects(M.status('x', (async () => { throw new TypeError('refused') }) as unknown as typeof fetch), /not running/)
})
await test('demo is labelled, makes no requests and never touches real data', async () => {
  const mine = [{ ...T.newTrip(1), metres: 5000, movingMs: 600000 }], spot = { lat: 51.4, lon: -0.1, t: 5 }
  const r = rig({ history: mine, park: spot, settings: { ...m.DEFAULTS, demo: true } })
  let cameras = 0, overs = 0
  for (let i = 0; i < DEMO_PERIOD * 2; i++) { r.wait(1000); const v = r.app.view(); if (v.camera) cameras++; if (v.over) overs++; assert.ok(v.demo && v.hint.startsWith('DEMO')) }
  assert.ok(cameras > 5 && overs > 3, `cameras ${cameras} over ${overs}`); assert.equal(r.fetches, 0)
  r.app.location({ ...UK, speed: 40, t: r.now + 1 }); assert.ok(r.app.view().speed! < 50)
  r.app.menu().find(([x]) => x === 'End trip')?.[1]()
  assert.deepEqual(r.app.snapshot().history, mine); assert.deepEqual(r.app.snapshot().park, spot)
  r.app.setDemo(false); assert.deepEqual(r.app.history, mine); assert.deepEqual(r.app.park, spot); assert.ok(demoFix(3, 0))
})
await test('widget text, labelled in demo', () => {
  const w = widgetValues(m.DEFAULTS, [{ ...T.newTrip(1), metres: 3218.688, movingMs: 600000 }], { lat: 1, lon: 1, t: Date.UTC(2026, 11, 27, 12) }, Date.UTC(2026, 11, 27, 13))
  assert.match(w.trip, /Last: 2\.0 mi, 10 min\nScore 100/); assert.match(w.car, /Parked Sun 27\/12/)
  assert.ok(Object.values(widgetValues({ ...m.DEFAULTS, demo: true }, [], null, 0)).every((v) => v.startsWith('DEMO ')))
})
console.log(failed ? `FAIL core ${n - failed}/${n}` : `PASS core ${n}/${n}`)
process.exit(failed ? 1 : 0)
