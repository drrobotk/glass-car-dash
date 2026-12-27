// The app's state and behaviour, independent of the glasses bridge so it can be tested with plain Node.
import { bearing, compass, distance } from './geo.ts'
import * as m from './model.ts'
import * as R from './roads.ts'
import * as T from './trip.ts'
import { DEMO_PERIOD, PATCH, demoFix } from './demo.ts'
import type { Media, Action } from './media.ts'
import type { Page, View } from './render.ts'

export type Saved = { settings: m.Settings; history: T.Trip[]; park: m.Park; current: { trip: T.Trip; lat: number; lon: number } | null }
export type Gesture = 'tap' | 'long' | 'up' | 'down' | 'double'
export type Deps = {
  now: () => number
  fetchPatch: (at: { lat: number; lon: number }) => Promise<R.Patch>
  media: { status: (key: string) => Promise<Media>; send: (key: string, a: Action) => Promise<unknown> }
  changed: () => void; save: () => void; exit: () => void
}
const FIX_STALE = 10_000, CURRENT_MAX_AGE = T.IDLE_END

export function createApp(saved: Saved, deps: Deps) {
  const s = saved.settings
  let history = saved.history, park = saved.park, page: Page = 'drive'
  let k = T.tracker(), pos: { lat: number; lon: number } | null = null, fixAt = 0
  let patch: R.Patch | null = null, wayId: number | null = null, road = '', limit: R.Limit | null = null
  let fetching = false, nextFetch = 0, roadError = '', note = '', noteUntil = 0
  let media: Media | null = null, mediaError = '', mediaAt = 0, mediaBusy = false
  let demoSecond = 0, demoBackup: { history: T.Trip[]; park: m.Park; k: T.Tracker } | null = null

  // A trip interrupted a moment ago carries on; an older one is closed and its end point is where the car is.
  if (saved.current) {
    const c = saved.current
    if (deps.now() - c.trip.end < CURRENT_MAX_AGE) { k = T.tracker(c.trip); pos = { lat: c.lat, lon: c.lon } }
    else close(c.trip, c)
  }

  if (s.demo) { demoBackup = { history, park, k }; history = []; park = null; k = T.tracker(); pos = null }

  const say = (textValue: string, ms = 4000) => { note = textValue; noteUntil = deps.now() + ms; deps.changed() }
  function close(t: T.Trip, at: { lat: number; lon: number } | null) {
    if (!T.worthKeeping(t)) return
    history = [...history, t].slice(-m.HISTORY)
    if (s.autoPark && at) park = { lat: at.lat, lon: at.lon, t: t.end }
  }
  function endTrip() {
    if (!k.trip) return say('No trip to end')
    const t = k.trip; k.trip = null; k.lastMoved = 0
    close(t, pos); deps.save(); say(T.worthKeeping(t) ? 'Trip saved' : 'Trip too short to keep')
  }
  function parkHere() {
    if (!pos) return say('Waiting for GPS')
    park = { ...pos, t: deps.now() }; deps.save(); say('Parking spot saved')
  }

  function match() {
    if (!patch || !pos) return
    const hit = R.matchWay(patch.ways, pos, k.heading, wayId)
    if (!hit) { wayId = null; road = ''; limit = null; return }
    wayId = hit.way.id; road = hit.way.name; limit = R.limitFor(hit.way, pos)
  }
  async function refresh() {
    if (s.demo || fetching || !pos || deps.now() < nextFetch || !R.stale(patch, pos)) return
    fetching = true; nextFetch = deps.now() + 10_000
    try {
      const got = await deps.fetchPatch(pos)
      if (!s.demo) { patch = got; roadError = ''; match(); deps.changed() }
    } catch { roadError = 'Road data unavailable'; nextFetch = deps.now() + 30_000; deps.changed() } finally { fetching = false }
  }

  function location(fix: T.Fix, simulated = false) {
    if (s.demo && !simulated) return
    const limitMps = limit ? (limit.kmh + (s.tolerance * (s.unit === 'mph' ? 1.609344 : 1))) / 3.6 : null
    const before = k.trip, at = pos
    const r = T.feed(k, fix, limitMps)
    if (!r.counted) return
    if (r.finished) close(r.finished, at)
    pos = { lat: fix.lat, lon: fix.lon }; fixAt = deps.now()
    if (s.demo) patch = PATCH
    match()
    if (r.finished || (!before && k.trip)) deps.save()
    void refresh()
    deps.changed()
  }

  async function pollMedia() {
    if (!s.mediaKey || mediaBusy || deps.now() - mediaAt < (page === 'media' ? 3000 : 20_000)) return
    mediaBusy = true; mediaAt = deps.now()
    try { media = await deps.media.status(s.mediaKey); mediaError = media.access ? '' : 'allow notification access in Car Dash Media' }
    catch (e) { mediaError = e instanceof Error ? e.message : 'media app not running' }
    finally { mediaBusy = false; deps.changed() }
  }
  async function control(a: Action) {
    if (s.demo) return say(a === 'play_pause' ? 'Demo: play / pause' : `Demo: ${a} track`, 2000)
    try { await deps.media.send(s.mediaKey, a); mediaError = ''; mediaAt = deps.now() - 19_000; say(a === 'play_pause' ? 'Play / pause sent' : `${a === 'next' ? 'Next' : 'Previous'} track sent`, 2000); setTimeout(() => { mediaAt = 0; void pollMedia() }, 900) }
    catch (e) { mediaError = e instanceof Error ? e.message : 'media app not running'; say(mediaError) }
  }

  function setDemo(on: boolean) {
    if (on === s.demo) return
    s.demo = on
    if (on) { demoBackup = { history, park, k }; history = []; park = null; k = T.tracker(); demoSecond = 0 }
    else if (demoBackup) { ({ history, park, k } = demoBackup); demoBackup = null }
    else { k = T.tracker() }
    pos = null; fixAt = 0; patch = null; wayId = null; road = ''; limit = null; nextFetch = 0; media = null; mediaError = ''
    deps.save(); deps.changed()
  }

  /** Call about once a second. */
  function tick() {
    const t = deps.now()
    if (s.demo) {
      if (demoSecond % DEMO_PERIOD === 0 && demoSecond) { k = T.tracker(k.trip ? { ...k.trip } : null); patch = PATCH; wayId = null }
      location(demoFix(demoSecond, t), true); demoSecond++
    } else if (k.trip && k.lastMoved && t - k.lastMoved > T.IDLE_END) {
      const done = k.trip; k.trip = null; close(done, pos); deps.save()
    }
    if (fixAt && t - fixAt > FIX_STALE) { k.speed = 0; }
    void refresh(); void pollMedia(); deps.changed()
  }

  const pages = (): Page[] => (s.mediaKey || s.demo ? ['drive', 'trip', 'car', 'media'] : ['drive', 'trip', 'car'])
  function input(g: Gesture) {
    if (g === 'double') return deps.exit()
    if (g === 'up' || g === 'down') {
      const list = pages(), i = Math.max(0, list.indexOf(page))
      page = list[(i + (g === 'down' ? 1 : list.length - 1)) % list.length]; noteUntil = 0; mediaAt = 0; void pollMedia()
    } else if (g === 'tap') {
      if (page === 'drive') { s.minimal = !s.minimal; deps.save() }
      else if (page === 'trip') say('End the trip from the menu', 2500)
      else if (page === 'car') { if (park) say('Menu: park here to move it', 2500); else parkHere() }
      else void control('play_pause')
    } else if (g === 'long' && page === 'media') void control('next')
    deps.changed()
  }

  function menu(): [string, () => void][] {
    const demo: [string, () => void] = [s.demo ? 'Demo: turn off' : 'Demo drive', () => setDemo(!s.demo)]
    const go = (p: Page): [string, () => void] => [`Show ${p}`, () => { page = p; deps.changed() }]
    const others = pages().filter((p) => p !== page).map(go)
    if (page === 'media') return [['Next track', () => void control('next')], ['Previous track', () => void control('previous')], ...others]
    if (page === 'car') return [['Park here', parkHere], ['Forget car', () => { park = null; deps.save(); say('Parking spot cleared') }], ...others, demo]
    return [['End trip', endTrip], ['Park here', parkHere], ...others, demo]
  }

  function view(): View {
    const t = deps.now(), live = !!fixAt && t - fixAt <= FIX_STALE
    const speed = live ? m.speedIn(s, k.speed) : null
    const lim = limit ? m.limitIn(s, limit.kmh) : null
    const over = s.overAlert && speed !== null && lim !== null && speed > lim + s.tolerance
    const ahead = live && patch && pos && s.cameraMetres ? R.cameraAhead(patch.cameras, pos, k.heading, s.cameraMetres) : null
    const camera = ahead && { text: m.dist(s, ahead.metres), frac: Math.max(0, 1 - ahead.metres / s.cameraMetres), limit: ahead.camera.kmh === null ? null : m.limitIn(s, ahead.camera.kmh) }
    const tr = k.trip
    const trip = tr ? {
      distance: m.dist(s, tr.metres), time: m.duration(tr.movingMs), score: T.score(tr), average: tr.movingMs ? m.speedIn(s, tr.metres / (tr.movingMs / 1000)) : 0,
      top: m.speedIn(s, tr.top), over: m.duration(tr.overMs), events: tr.brakes + tr.surges,
    } : null
    let car: View['car'] = null
    if (park) {
      const to = pos ? bearing(pos, park) : null
      car = {
        distance: pos ? m.dist(s, distance(pos, park)) : '--', turn: to !== null && k.heading !== null && live && k.speed > 1 ? (to - k.heading + 360) % 360 : null,
        compass: to === null ? '?' : compass(to), since: `parked ${m.clock(park.t)}`, here: !!pos && distance(pos, park) < 20,
      }
    }
    const shown: Page = camera ? 'drive' : page
    const demoMedia = { title: 'Demo Song', artist: 'The Test Drivers', playing: true, error: '' }
    const lines: string[] = []
    if (noteUntil > t) lines.push(note)
    if (s.breakMins && tr && tr.movingMs >= s.breakMins * 60_000) lines.push(`Take a break: ${m.duration(tr.movingMs)} at the wheel`)
    if (shown === 'drive') {
      if (!live) lines.push(pos ? 'GPS signal lost' : 'Waiting for GPS. Keep the Even app open.')
      else if (road) lines.push(road)
      if (roadError && !patch) lines.push(roadError)
      if (!s.minimal && tr) lines.push(`${m.dist(s, tr.metres)}  ${m.duration(tr.movingMs)}`)
    } else if (shown === 'trip') {
      lines.push(tr ? `Over the limit: ${tr.overMs < 60_000 ? `${Math.round(tr.overMs / 1000)} s` : m.duration(tr.overMs)}` : `${history.length} saved ${history.length === 1 ? 'trip' : 'trips'}`)
      const last = history.at(-1)
      if (last) lines.push(`Last: ${m.dist(s, last.metres)}, ${m.duration(last.movingMs)}, score ${T.score(last)}`)
    } else if (shown === 'car') lines.push(park ? 'Walk with the Even app open' : 'Or just drive: it saves when you stop')
    const names = { drive: 'Tap: minimal', trip: 'Menu: end trip', car: park ? 'Menu: move spot' : 'Tap: park here', media: 'Tap: play/pause  Hold: next' }
    return {
      page: shown, minimal: s.minimal, demo: s.demo, unit: m.unitName(s), speed, limit: lim, estimated: !!limit?.estimated, over, camera,
      heading: live ? k.heading : null, trip, car,
      media: s.demo ? demoMedia : media || mediaError ? { title: media?.title ?? '', artist: media?.artist ?? '', playing: !!media?.playing, error: mediaError } : { title: '', artist: '', playing: false, error: 'waiting for the media app' },
      lines: lines.slice(0, 3).join('\n'), pages: pages().length, index: Math.max(0, pages().indexOf(shown)),
      hint: s.minimal && shown === 'drive' && !s.demo ? '' : `${s.demo ? 'DEMO | ' : ''}${names[shown]}  Swipe: pages`,
    }
  }

  return {
    location, tick, input, menu, view, setDemo, parkHere, endTrip, control,
    settings: s,
    get history() { return history }, get park() { return park },
    get trip() { return k.trip },
    forgetCar() { park = null; deps.save(); deps.changed() },
    erase() { history = []; park = null; k = T.tracker(); deps.save(); deps.changed() },
    snapshot(): Saved {
      const real = demoBackup ?? { history, park, k }
      return { settings: { ...s, demo: s.demo }, history: real.history, park: real.park, current: real.k.trip && real.k.last ? { trip: real.k.trip, lat: real.k.last.lat, lon: real.k.last.lon } : real.k.trip && pos && !s.demo ? { trip: real.k.trip, ...pos } : null }
    },
    mediaStatus: () => ({ media, error: mediaError }),
  }
}
export type App = ReturnType<typeof createApp>
