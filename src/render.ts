// Draws the whole 576x288 glasses display (four 288x144 tiles). White on black; the glasses show it green.
export type Page = 'drive' | 'trip' | 'car' | 'media'
export type View = {
  page: Page; minimal: boolean; demo: boolean; unit: string
  speed: number | null; limit: number | null; estimated: boolean; over: boolean
  camera: { text: string; frac: number; limit: number | null } | null
  heading: number | null
  trip: { distance: string; time: string; score: number; average: number; top: number; over: string; events: number } | null
  car: { distance: string; turn: number | null; compass: string; since: string; here: boolean } | null
  media: { title: string; artist: string; playing: boolean; error: string } | null
  lines: string; hint: string; pages: number; index: number
}
const HI = '#fff', MID = '#999', LOW = '#444'
type C = CanvasRenderingContext2D
const FONT = 'sans-serif'

export function fit(c: C, s: string, max: number): string {
  if (c.measureText(s).width <= max) return s
  while (s && c.measureText(`${s}..`).width > max) s = s.slice(0, -1)
  return `${s.trimEnd()}..`
}
function text(c: C, s: string, x: number, y: number, size: number, colour = HI, align: CanvasTextAlign = 'center', max = 280, weight = 700) {
  c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'
  c.fillText(fit(c, s, max), x, y)
}
function circle(c: C, x: number, y: number, r: number, colour: string, width: number, from = 0, to = Math.PI * 2) {
  c.beginPath(); c.arc(x, y, r, from, to); c.lineWidth = width; c.strokeStyle = colour; c.stroke()
}
function box(c: C, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, r) }

function speed(c: C, v: View) {
  const from = Math.PI * 0.75, sweep = Math.PI * 1.5, max = v.limit ? v.limit * 1.3 : v.unit === 'mph' ? 90 : 140
  const frac = v.speed === null ? 0 : Math.min(1, v.speed / max)
  if (v.over) { box(c, 8, 2, 272, 140, 22); c.fillStyle = HI; c.fill() }
  const fg = v.over ? '#000' : HI, dim = v.over ? '#444' : LOW
  circle(c, 144, 82, 74, dim, 5, from, from + sweep)
  if (frac) circle(c, 144, 82, 74, fg, 9, from, from + sweep * frac)
  if (v.limit) { const a = from + sweep * (v.limit / max); c.beginPath(); c.moveTo(144 + Math.cos(a) * 62, 82 + Math.sin(a) * 62); c.lineTo(144 + Math.cos(a) * 80, 82 + Math.sin(a) * 80); c.lineWidth = 4; c.strokeStyle = fg; c.stroke() }
  text(c, v.speed === null ? '--' : String(v.speed), 144, 76, v.speed !== null && v.speed > 99 ? 58 : 72, fg, 'center', 110, 800)
  text(c, v.over ? 'SLOW' : v.unit, 144, 126, 20, v.over ? '#000' : MID)
}
function sign(c: C, limit: number | null, estimated: boolean, x: number, y: number, r: number) {
  if (limit === null) { circle(c, x, y, r - 5, LOW, 4); text(c, '?', x, y + 1, r * 0.8, MID); return }
  circle(c, x, y, r - 7, HI, 11)
  text(c, String(limit), x, y + 2, limit > 99 ? r * 0.72 : r * 0.9, HI, 'center', r * 1.45, 800)
  if (estimated) { box(c, x - 26, y + r - 12, 52, 20, 8); c.fillStyle = '#000'; c.fill(); c.lineWidth = 1; c.strokeStyle = MID; c.stroke(); text(c, 'est.', x, y + r - 2, 15, MID) }
}
function cameraIcon(c: C, x: number, y: number) {
  box(c, x, y + 6, 46, 28, 6); c.lineWidth = 4; c.strokeStyle = HI; c.stroke()
  c.fillStyle = HI; c.fillRect(x + 8, y, 16, 7); circle(c, x + 23, y + 20, 8, HI, 4)
}
function compassTape(c: C, heading: number, x: number, y: number) {
  const names: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }
  for (let deg = 0; deg < 360; deg += 15) {
    const off = ((deg - heading + 540) % 360) - 180
    if (Math.abs(off) > 62) continue
    const px = x + off * 1.05
    if (deg in names) text(c, names[deg], px, y, Math.abs(off) < 20 ? 24 : 16, Math.abs(off) < 20 ? HI : MID, 'center', 40)
    else { c.fillStyle = LOW; c.fillRect(px - 1, y - 5, 2, 10) }
  }
  c.fillStyle = HI; c.beginPath(); c.moveTo(x, y + 16); c.lineTo(x - 7, y + 25); c.lineTo(x + 7, y + 25); c.fill()
}
function drive(c: C, v: View) {
  speed(c, v)
  if (v.camera) {
    sign(c, v.camera.limit ?? v.limit, v.camera.limit === null && v.estimated, 356, 66, 62)
    cameraIcon(c, 462, 14)
    text(c, 'CAMERA', 486, 66, 20)
    text(c, v.camera.text, 486, 92, 30, HI, 'center', 130, 800)
    c.fillStyle = LOW; c.fillRect(428, 116, 116, 10); c.fillStyle = HI; c.fillRect(428, 116, Math.round(116 * v.camera.frac), 10)
    return
  }
  if (v.minimal) { sign(c, v.limit, v.estimated, 432, 72, 66); return }
  sign(c, v.limit, v.estimated, 432, 56, 54)
  if (v.heading !== null) compassTape(c, v.heading, 432, 119)
}
function trip(c: C, v: View) {
  const t = v.trip
  if (!t) { text(c, 'No trip yet', 144, 58, 34); text(c, 'Starts when you move', 144, 96, 18, MID) } else {
    text(c, t.distance, 144, 52, 52, HI, 'center', 270, 800); text(c, t.time, 144, 106, 26, MID)
  }
  circle(c, 360, 70, 54, LOW, 9)
  if (t) circle(c, 360, 70, 54, HI, 9, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.max(t.score, 1)) / 100)
  text(c, t ? String(t.score) : '--', 360, 68, 40, HI, 'center', 90, 800); text(c, 'score', 360, 98, 14, MID)
  if (t) {
    text(c, `avg ${t.average}`, 502, 34, 22, HI, 'center', 130); text(c, `top ${t.top}`, 502, 70, 22, HI, 'center', 130)
    text(c, t.events ? `${t.events} harsh` : 'smooth', 502, 106, 22, t.events ? HI : MID, 'center', 130)
  }
}
function car(c: C, v: View) {
  const p = v.car
  circle(c, 144, 72, 62, LOW, 5)
  if (p && p.turn !== null) {
    c.save(); c.translate(144, 72); c.rotate((p.turn * Math.PI) / 180)
    c.fillStyle = HI; c.beginPath(); c.moveTo(0, -48); c.lineTo(30, 34); c.lineTo(0, 17); c.lineTo(-30, 34); c.closePath(); c.fill(); c.restore()
  } else text(c, p ? p.compass : 'P', 144, 74, 46, p ? HI : MID, 'center', 100, 800)
  if (!p) { text(c, 'No parked spot', 420, 58, 30); text(c, 'Tap to save one here', 420, 96, 18, MID); return }
  if (p.here) { text(c, 'You are here', 420, 62, 36, HI, 'center', 270, 800); text(c, p.since, 420, 106, 20, MID); return }
  text(c, p.distance, 420, 52, 50, HI, 'center', 270, 800)
  text(c, p.turn === null ? `${p.compass} of you` : 'to your car', 420, 94, 20); text(c, p.since, 420, 122, 18, MID)
}
function media(c: C, v: View) {
  const m = v.media
  if (!m) return
  circle(c, 72, 72, 56, m.error ? LOW : HI, 6)
  c.fillStyle = m.error ? MID : HI
  if (m.playing) { c.fillRect(52, 46, 14, 52); c.fillRect(78, 46, 14, 52) } else { c.beginPath(); c.moveTo(56, 42); c.lineTo(104, 72); c.lineTo(56, 102); c.closePath(); c.fill() }
  if (m.error) { text(c, 'Media unavailable', 154, 56, 28, HI, 'left', 410); text(c, m.error, 154, 92, 20, MID, 'left', 410); return }
  text(c, m.title || 'Nothing playing', 154, 56, 32, HI, 'left', 410); text(c, m.artist, 154, 98, 24, MID, 'left', 410)
}
/** The lower half: a plate for the main message, detail lines and the page dots. */
function lower(c: C, v: View) {
  if (v.minimal && v.page === 'drive' && !v.demo) { if (v.lines) text(c, v.lines.split('\n')[0], 288, 178, 24, MID, 'center', 540); return }
  const [main = '', ...rest] = v.lines.split('\n')
  if (main) { box(c, 14, 150, 548, 54, 16); c.lineWidth = 2; c.strokeStyle = LOW; c.stroke(); text(c, main, 288, 178, 32, HI, 'center', 524) }
  rest.slice(0, 2).forEach((line, i) => text(c, line, 288, 222 + i * 24, 20, MID, 'center', 540, 600))
  for (let i = 0; i < v.pages; i++) {
    const x = 288 + (i - (v.pages - 1) / 2) * 20
    c.beginPath(); c.arc(x, 263, i === v.index ? 5 : 3, 0, Math.PI * 2); c.fillStyle = i === v.index ? HI : MID; c.fill()
  }
  text(c, v.hint, 288, 279, 15, MID, 'center', 560, 500)
}
export function render(c: C, v: View) {
  c.fillStyle = '#000'; c.fillRect(0, 0, 576, 288)
  ;({ drive, trip, car, media })[v.page](c, v)
  lower(c, v)
}
/** The glasses show 16 grey levels: snap to them so frames are small and stable. */
export function quantise(c: C, w: number, h: number) {
  const img = c.getImageData(0, 0, w, h), d = img.data
  for (let i = 0; i < d.length; i += 4) { const g = Math.round(d[i] / 17) * 17; d[i] = d[i + 1] = d[i + 2] = g; d[i + 3] = 255 }
  c.putImageData(img, 0, 0)
}
