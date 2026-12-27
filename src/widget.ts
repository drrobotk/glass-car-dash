// Text for the dashboard widget, saved on the phone and read by the widget from the app's local storage.
import * as m from './model.ts'
import { score, type Trip } from './trip.ts'
export const KEYS = ['title', 'trip', 'car', 'asof'] as const
export function widgetValues(s: m.Settings, history: Trip[], park: m.Park, now: number): Record<(typeof KEYS)[number], string> {
  const tag = s.demo ? 'DEMO ' : '', last = history.at(-1)
  const day = (t: number) => { const d = new Date(t); return `${d.toDateString().slice(0, 3)} ${d.getDate()}/${d.getMonth() + 1} ${m.clock(t)}` }
  return {
    title: `${tag}Car Dash`,
    trip: last ? `${tag}Last: ${m.dist(s, last.metres)}, ${m.duration(last.movingMs)}\n${tag}Score ${score(last)}` : `${tag}No trips yet`,
    car: park ? `${tag}Parked ${day(park.t)}` : `${tag}No parked spot`,
    asof: `${tag}saved ${day(now)}`,
  }
}
