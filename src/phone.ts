// The phone screen: live preview, controls, trips, parked car and settings.
import type { App, Gesture } from './app.ts'
import * as m from './model.ts'
import { render } from './render.ts'
import { score } from './trip.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export function initPhone(app: App, host: { input: (g: Gesture) => void; save: () => void; problem: () => string; hosted: boolean }): () => void {
  const canvas = $<HTMLCanvasElement>('preview'), c = canvas.getContext('2d')!
  const s = app.settings
  document.querySelectorAll<HTMLButtonElement>('[data-gesture]').forEach((b) => (b.onclick = () => host.input(b.dataset.gesture as Gesture)))
  const bind = (id: string, key: keyof m.Settings) => {
    const el = $<HTMLInputElement>(id)
    const show = () => { if (el.type === 'checkbox') el.checked = !!s[key]; else if (document.activeElement !== el) el.value = String(s[key]) }
    el.onchange = () => {
      if (key === 'demo') app.setDemo(el.checked)
      else { Object.assign(s, m.settings({ ...s, [key]: el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value })); host.save() }
      el.blur(); draw()
    }
    return show
  }
  const shows = [bind('demo', 'demo'), bind('unit', 'unit'), bind('tolerance', 'tolerance'), bind('overAlert', 'overAlert'), bind('cameraMetres', 'cameraMetres'), bind('breakMins', 'breakMins'), bind('autoPark', 'autoPark'), bind('mediaKey', 'mediaKey')]
  $('forget').onclick = () => app.forgetCar()
  $('erase').onclick = () => { if (confirm('Delete all trips and the parked spot?')) app.erase() }
  $('export').onclick = () => {
    const box = $<HTMLTextAreaElement>('exported'), snap = app.snapshot()
    box.hidden = false; box.value = JSON.stringify({ history: snap.history, park: snap.park }, null, 2); box.select()
  }
  let listSig = ''
  function draw() {
    const v = app.view()
    render(c, v)
    $('status').textContent = host.problem() || (host.hosted ? (v.speed === null ? 'Waiting for GPS' : 'Live') : 'Preview only: open in the Even app to use it on your glasses')
    $('status').dataset.tone = host.problem() ? 'bad' : v.speed === null ? 'wait' : 'good'
    shows.forEach((f) => f())
    const park = app.park
    $('parked').textContent = park ? `Parked ${new Date(park.t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}${v.car ? `, ${v.car.distance} away` : ''}` : 'No parked spot yet'
    const link = $<HTMLAnchorElement>('map')
    link.hidden = !park
    if (park) link.href = `https://www.openstreetmap.org/?mlat=${park.lat}&mlon=${park.lon}#map=18/${park.lat}/${park.lon}`
    $<HTMLButtonElement>('forget').hidden = !park
    const sig = JSON.stringify([app.history, s.unit])
    if (sig === listSig) return
    listSig = sig
    const items = [...app.history].reverse().map((t) => {
      const li = document.createElement('li'), a = document.createElement('div'), b = document.createElement('b')
      a.innerHTML = '<strong></strong><span></span>'
      a.firstElementChild!.textContent = `${m.dist(s, t.metres)} in ${m.duration(t.movingMs)}`
      a.lastElementChild!.textContent = `${new Date(t.start).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${m.clock(t.start)}, top ${m.speedIn(s, t.top)} ${m.unitName(s)}, ${t.brakes + t.surges} harsh`
      b.textContent = String(score(t)); li.append(a, b)
      return li
    })
    $('trips').replaceChildren(...items)
    $('notrips').hidden = !!items.length
  }
  draw()
  return draw
}
