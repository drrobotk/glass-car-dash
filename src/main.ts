import { AppLocationAccuracy, OsEventTypeList as Ev, waitForEvenAppBridge, type AppLocation, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createApp, type Gesture, type Saved } from './app.ts'
import { createGlasses } from './glasses.ts'
import * as M from './media.ts'
import * as m from './model.ts'
import { initPhone } from './phone.ts'
import { fetchPatch } from './roads.ts'
import { createStore, timeout } from './store.ts'
import { KEYS, widgetValues } from './widget.ts'
import './style.css'

const K = { settings: 'cardash.settings.v1', history: 'cardash.history.v1', park: 'cardash.park.v1', current: 'cardash.current.v1' }

/** Outside the Even app the page is a preview, kept in the browser's own storage. */
const browserHost = { get: async (k: string) => localStorage.getItem(k) ?? '', set: async (k: string, v: string) => { localStorage.setItem(k, v); return true } }

async function main() {
  const hosted = typeof (window as any).flutter_inappwebview?.callHandler === 'function'
  const bridge: EvenAppBridge | null = hosted ? await waitForEvenAppBridge() : null
  let problem = ''
  const store = createStore(bridge ? { get: (k) => bridge.getLocalStorage(k), set: (k, v) => bridge.setLocalStorage(k, v) } : browserHost, 2500, (t) => { problem = t })
  let app: ReturnType<typeof createApp> | null = null
  let glasses: ReturnType<typeof createGlasses> | null = null
  let phone: (() => void) | null = null
  const queued: Gesture[] = []

  let exiting = false, resume = () => {}
  const gesture = (g: Gesture) => (app ? app.input(g) : void queued.push(g))
  // Listeners first, so nothing sent early is lost.
  bridge?.onEvenHubEvent((e) => {
    const sys = e.sysEvent, src = e.textEvent ?? sys ?? e.listEvent
    const type = src ? src.eventType ?? Ev.CLICK_EVENT : undefined // the SDK omits a zero value
    if (type === Ev.SYSTEM_EXIT_EVENT || type === Ev.ABNORMAL_EXIT_EVENT) { exiting = true; glasses?.stop(); void save(); void timeout(bridge.stopAppLocationUpdates(), 4000, false); return }
    if (e.menuItemClickEvent) { if (app) app.menu()[(e.menuItemClickEvent.itemID ?? 0) - 1]?.[1](); return }
    if (type === Ev.CLICK_EVENT) gesture('tap')
    else if (type === Ev.DOUBLE_CLICK_EVENT) gesture('double')
    else if (type === Ev.SCROLL_TOP_EVENT) gesture('up')
    else if (type === Ev.SCROLL_BOTTOM_EVENT) gesture('down')
    else if (type === Ev.LONG_PRESS_EVENT) gesture('long')
    else if (type === Ev.FOREGROUND_ENTER_EVENT) { resume(); glasses?.again() }
    else if (type === Ev.FOREGROUND_EXIT_EVENT) void save()
  })
  let heard = 0
  const moved = (l: AppLocation) => { heard = Date.now(); app?.location({ lat: l.latitude, lon: l.longitude, speed: l.speed, heading: l.heading, accuracy: l.accuracy, t: heard }) }
  bridge?.onAppLocationChanged(moved)

  const saved: Saved = {
    settings: m.settings(await store.read(K.settings, null)),
    history: m.history(await store.read(K.history, [])),
    park: m.park(await store.read(K.park, null)),
    current: null,
  }
  const cur = (await store.read(K.current, null)) as { trip?: unknown; lat?: unknown; lon?: unknown } | null
  const curTrip = m.trip(cur?.trip)
  if (curTrip && typeof cur?.lat === 'number' && typeof cur.lon === 'number') saved.current = { trip: curTrip, lat: cur.lat, lon: cur.lon }

  let saving = Promise.resolve(), savedAt = 0
  function save(): Promise<void> {
    if (!app) return saving
    savedAt = Date.now()
    saving = saving.then(async () => {
      const snap = app!.snapshot()
      await store.write(K.settings, JSON.stringify(snap.settings))
      await store.write(K.history, JSON.stringify(snap.history))
      await store.write(K.park, snap.park ? JSON.stringify(snap.park) : '')
      await store.write(K.current, snap.current ? JSON.stringify(snap.current) : '')
      const w = widgetValues(snap.settings, app!.history, app!.park, Date.now())
      for (const key of KEYS) await store.write(`cardash.w.${key}`, w[key])
    }).catch((e) => { problem = `Saving failed: ${String(e)}` })
    return saving
  }

  app = createApp(saved, {
    now: () => Date.now(),
    fetchPatch: (at) => fetchPatch(at),
    media: { status: (key) => M.status(key), send: (key, a) => M.send(key, a) },
    changed: () => { glasses?.flush(); phone?.() },
    save: () => void save(),
    exit: () => { void save(); void bridge?.shutDownPageContainer(1) },
  })
  phone = initPhone(app, { input: gesture, save: () => void save(), problem: () => problem, hosted })
  if (bridge) {
    glasses = createGlasses(bridge, () => ({ view: app!.view(), menu: app!.menu().map(([n]) => n) }))
    void glasses.create()
  }
  queued.splice(0).forEach(gesture)
  // If the stream of fixes stalls, ask for one directly so the speed does not freeze or blank.
  let asking = false, resubscribed = 0
  const subscribe = () => timeout(bridge!.startAppLocationUpdates({ accuracy: AppLocationAccuracy.High, intervalMs: 1000, distanceFilter: 0 }), 5000, false)
  setInterval(() => {
    if (exiting) return
    // The phone may drop the location stream while locked or in the background: ask for it again.
    if (bridge && !app!.settings.demo && heard && Date.now() - heard > 20_000 && Date.now() - resubscribed > 30_000) { resubscribed = Date.now(); void subscribe() }
    if (bridge && !asking && !app!.settings.demo && Date.now() - heard > 5000) {
      asking = true
      void timeout(bridge.getAppLocation({ accuracy: AppLocationAccuracy.High, timeoutMs: 4000 }), 5000, null).then((l) => { if (l && Date.now() - heard > 4000) moved(l); asking = false })
    }
    app!.tick()
    if (Date.now() - savedAt > 15_000) void save()
  }, 1000)
  app.tick()
  resume = () => { if (bridge && !exiting) void subscribe() }
  if (bridge) void subscribe().then((ok) => { if (!ok) problem = 'Location is off. Allow it for the Even app.' })
}
void main()
