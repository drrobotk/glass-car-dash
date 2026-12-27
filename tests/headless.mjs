// End to end in headless Chromium: the release bundle, a stand-in Even bridge, and faked road and media
// servers. Run with: npm run test:headless   (CHROME=/path/to/chrome, SHOTS=dir for screenshots)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SHOTS = process.env.SHOTS
let chromium
try { ({ chromium } = await import('playwright-core')) } catch { console.log('SKIP headless: playwright-core is not installed'); process.exit(0) }
const findChrome = () => {
  if (process.env.CHROME) return process.env.CHROME
  try { const p = chromium.executablePath(); if (fs.existsSync(p)) return p } catch {}
  const cache = path.join(os.homedir(), '.cache/ms-playwright')
  for (const d of fs.existsSync(cache) ? fs.readdirSync(cache).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse() : [])
    for (const sub of fs.readdirSync(path.join(cache, d))) { const p = path.join(cache, d, sub, 'chrome'); if (fs.existsSync(p)) return p }
}
const chrome = findChrome()
if (!chrome) { console.log('SKIP headless: no Chromium found (set CHROME=)'); process.exit(0) }
const TYPES = { js: 'text/javascript', json: 'application/json', html: 'text/html', css: 'text/css' }
const server = http.createServer((q, r) => { const p = q.url.split('?')[0], f = path.join(ROOT, 'dist', p === '/' ? 'index.html' : p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end() } r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] ?? 'application/octet-stream' }); r.end(fs.readFileSync(f)) })
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const URL_ = `http://127.0.0.1:${server.address().port}/`

const HERE = { lat: 51.5, lon: -0.12 }, east = (m) => ({ lat: HERE.lat, lon: HERE.lon + m / (111320 * Math.cos((HERE.lat * Math.PI) / 180)) })
const roads = { elements: [
  { type: 'way', id: 1, tags: { highway: 'residential', name: 'Test Road', maxspeed: '30 mph' }, geometry: [east(-100), east(3000)] },
  { type: 'node', tags: { highway: 'speed_camera', maxspeed: '30 mph' }, ...east(700) }] }

const bridge = () => {
  window.__images = [{}, {}, {}, {}]; window.__calls = []; window.__main = ''
  const opt = () => JSON.parse(localStorage.getItem('__mock') || '{}')
  window.flutter_inappwebview = { callHandler: async (_n, raw) => {
    const x = typeof raw === 'string' ? JSON.parse(raw) : raw, d = x.data ?? {}, o = opt(), name = x.method
    window.__calls.push(name)
    if (o.hang?.includes(name)) return new Promise(() => {})
    if (name === 'getLocalStorage') return localStorage.getItem(d.key) || ''
    if (name === 'setLocalStorage') { if (o.saveFail) return false; localStorage.setItem(d.key, d.value); return true }
    if (name === 'createStartUpPageContainer') { window.__page = d; return o.refuse ? 1 : 0 }
    if (name === 'rebuildPageContainer') { if (o.refuse) return false; window.__page = d; return true }
    if (name === 'textContainerUpgrade') { window.__main = d.content; return true }
    if (name === 'updateImageRawData') { if (o.imageFail) return 'sendFailed'; const i = d.containerID - 1; window.__images[i] = { n: (window.__images[i].n || 0) + 1, data: d.imageData }; return 'success' }
    if (name === 'getAppLocation') return o.fix ?? null
    return true
  } }
}
const b = await chromium.launch({ executablePath: chrome })
let pass = 0, fail = 0, ctx, pg, errs = [], overpass = 0, roadsDown = false, mediaKey = 'secret', mediaSent = [], outside = []
const check = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : info) }
const wait = (ms) => pg.waitForTimeout(ms)
async function open({ store = {}, mock = {}, hosted = true } = {}) {
  await ctx?.close()
  ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); if (hosted) await ctx.addInitScript(bridge)
  await ctx.route((u) => !u.href.startsWith(URL_), async (route) => {
    const u = new URL(route.request().url())
    if (u.hostname.includes('overpass')) { overpass++; return roadsDown ? route.fulfill({ status: 504, body: '' }) : route.fulfill({ json: roads, headers: { 'access-control-allow-origin': '*' } }) }
    if (u.host === '127.0.0.1:8797') {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'x-remote-key' }
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      if (route.request().headers()['x-remote-key'] !== mediaKey) return route.fulfill({ status: 401, headers: cors, json: {} })
      if (u.pathname === '/action') mediaSent.push(u.searchParams.get('id'))
      return route.fulfill({ headers: cors, json: u.pathname === '/status' ? { title: 'Night Drive', artist: 'The Band', playing: true, access: true, battery: 60 } : { ok: true } })
    }
    outside.push(u.href); return route.abort()
  })
  pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('dialog', (d) => d.accept())
  await pg.addInitScript(([s, m]) => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); localStorage.setItem('__mock', JSON.stringify(m)) }, [store, mock])
  await pg.goto(URL_); await wait(700)
}
const hub = async (type, jsonData, ms = 250) => { await pg.evaluate(([t, j]) => window.EvenAppBridge.handleEvenHubEventChanged({ type: t, jsonData: j }), [type, jsonData]); await wait(ms) }
const [TAP, UP, DOWN, DOUBLE, ENTER, SYSEXIT, LONG] = [0, 1, 2, 3, 4, 7, 9]
const gesture = (t, ms) => hub('sysEvent', { eventType: t }, ms)
const items = () => pg.evaluate(() => (window.__page.menuObject?.menuItems ?? []).map((i) => i.itemName))
const menu = async (label) => { const l = await items(), i = l.indexOf(label); check(`menu offers "${label}"`, i >= 0, l.join(', ')); await hub('menuItemClickEvent', { itemID: i + 1 }) }
let metres = 0
async function drive(mph, seconds) { for (let i = 0; i < seconds; i++) { metres += mph * 0.44704; await pg.evaluate((d) => window.dispatchEvent(new CustomEvent('appLocationChanged', { detail: d })), { latitude: east(metres).lat, longitude: east(metres).lon, speed: mph * 0.44704, heading: 90, accuracy: 5 }); await wait(1000) } }
const status = () => pg.locator('#status').textContent()
const stored = (k) => pg.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), k)
const pixels = () => pg.evaluate(() => document.getElementById('preview').toDataURL())
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }) }

// 1. start-up
await open()
let page = await pg.evaluate(() => window.__page)
check('one input box and four image tiles', page.imageObject.length === 4 && page.textObject.length === 1 && page.textObject[0].isEventCapture === 1, JSON.stringify(page).slice(0, 200))
check('the input box is layered behind the images', page.textObject[0].zOrderIndex === 0 && page.imageObject.every((i) => i.zOrderIndex > 0))
check('tiles are within the SDK limits', page.imageObject.every((i) => i.width === 288 && i.height === 144))
check('all four tiles are drawn', (await pg.evaluate(() => window.__images.filter((i) => i.n).length)) === 4)
check('location updates are requested', (await pg.evaluate(() => window.__calls)).includes('startAppLocationUpdates'))
check('waits for GPS and says so', (await status()) === 'Waiting for GPS', await status())
check('no road request without a position', overpass === 0)

// 2. driving
metres = 0; const before = await pg.evaluate(() => window.__images.map((i) => i.n))
await drive(29, 6)
check('live after fixes', (await status()) === 'Live', await status())
check('one road request for one patch', overpass === 1, String(overpass))
const after = await pg.evaluate(() => window.__images.map((i) => i.n))
check('tiles update while driving', after[0] > before[0], `${before} ${after}`)
await shot('phone-driving')
const calm = await pixels()
await drive(38, 6)
check('the display changes when over the limit', (await pixels()) !== calm)
await shot('phone-over-limit')
await drive(29, 20)
await shot('phone-camera')
await drive(29, 30)

// 3. pages, taps and menus
await gesture(DOWN); await shot('phone-trip')
await gesture(TAP)
check('a tap on the trip page does not end the trip', (await stored('cardash.history.v1'))?.length !== 1)
await gesture(DOWN); await gesture(TAP, 600)
const park = await stored('cardash.park.v1')
check('tap on the car page saves the spot', Math.abs(park?.lat - HERE.lat) < 0.001, JSON.stringify(park))
await gesture(TAP, 600)
check('a second tap does not move it', (await stored('cardash.park.v1')).t === park.t)
await shot('phone-car')
await gesture(DOWN); await menu('End trip').catch(() => {})
await wait(800)
let history = await stored('cardash.history.v1')
check('ending from the menu saves the trip', history?.length === 1 && history[0].metres > 500, JSON.stringify(history))
check('time over the limit was recorded', history?.[0].overMs >= 3000, String(history?.[0]?.overMs))
check('the trip shows on the phone', (await pg.locator('#trips li').count()) === 1)
check('the widget text is saved', /Last: /.test(await pg.evaluate(() => localStorage.getItem('cardash.w.trip'))) && /Parked/.test(await pg.evaluate(() => localStorage.getItem('cardash.w.car'))))
const sig = await items(); check('menus stay within the limits', sig.length <= 10 && sig.every((x) => Buffer.byteLength(x) <= 32), sig.join())

// 4. data survives a relaunch
await pg.reload(); await wait(900)
check('trips and spot survive a relaunch', (await pg.locator('#trips li').count()) === 1 && /Parked/.test(await pg.locator('#parked').textContent()))
check('map link points at the spot', /openstreetmap\.org\/\?mlat=51\.5/.test(await pg.locator('#map').getAttribute('href')))

// 5. phone controls and settings
await pg.selectOption('#unit', 'kmh'); await wait(400)
check('units are saved', (await stored('cardash.settings.v1')).unit === 'kmh')
check('history is shown in the chosen units', /km|m /.test(await pg.locator('#trips li').first().textContent()))
await pg.fill('#tolerance', '999'); await pg.locator('#tolerance').blur(); await wait(400)
check('silly settings are clamped', (await stored('cardash.settings.v1')).tolerance === 20)
await pg.click('#export'); check('export shows the data', JSON.parse(await pg.locator('#exported').inputValue()).history.length === 1)
await pg.click('#erase'); await wait(600)
check('delete all removes trips and spot', (await stored('cardash.history.v1')).length === 0 && !(await stored('cardash.park.v1')))

// 6. exit and resume
await gesture(DOUBLE)
check('double tap asks to exit with the system dialog', (await pg.evaluate(() => window.__calls)).includes('shutDownPageContainer'))
const subs = await pg.evaluate(() => window.__calls.filter((c) => c === 'startAppLocationUpdates').length)
await gesture(ENTER)
check('coming to the foreground re-subscribes to location', (await pg.evaluate(() => window.__calls.filter((c) => c === 'startAppLocationUpdates').length)) > subs)
await gesture(SYSEXIT, 500)
check('system exit stops location', (await pg.evaluate(() => window.__calls)).includes('stopAppLocationUpdates'))

// 7. things going wrong
roadsDown = true; overpass = 0; metres = 0
await open(); await drive(30, 6)
check('road servers down: still live, tries each mirror once', (await status()) === 'Live' && overpass === 3, `${await status()} ${overpass}`)
roadsDown = false
metres = 0; await open({ mock: { imageFail: true } }); await drive(25, 8)
check('image sends failing: plain text fallback on the glasses', /25 mph|2\d mph/.test(await pg.evaluate(() => window.__main)), await pg.evaluate(() => window.__main))
await open({ mock: { refuse: true, hang: ['getAppLocation'] } })
check('a refused page does not blank the phone', /Waiting/.test(await status()))
await open({ store: { 'cardash.settings.v1': 'junk', 'cardash.history.v1': { nope: 1 }, 'cardash.park.v1': [1] } })
check('bad stored data boots to defaults', (await status()) === 'Waiting for GPS' && (await pg.locator('#unit').inputValue()) === 'mph')
metres = 0; await open({ mock: { saveFail: true } }); await drive(20, 3)
check('a failed save is reported', /Saving failed/.test(await status()), await status())
metres = 0; await open({ mock: { fix: { latitude: HERE.lat, longitude: HERE.lon, speed: 0, accuracy: 5 } } }); await wait(7000)
check('no location stream: fixes are asked for directly', (await status()) === 'Live', await status())

// 8. media controls
mediaSent = []
await open({ store: { 'cardash.settings.v1': { mediaKey: 'secret' } } })
await gesture(UP, 900)
await shot('phone-media')
await gesture(TAP, 500); await gesture(LONG, 500)
check('tap plays or pauses, hold skips', mediaSent.join() === 'play_pause,next', mediaSent.join())
await menu('Previous track'); await wait(400)
check('menu goes back a track', mediaSent.at(-1) === 'previous')
mediaKey = 'other'; mediaSent = []; await gesture(TAP, 900)
check('a wrong key sends nothing', mediaSent.length === 0); mediaKey = 'secret'

// 9. demo and the plain browser
await open({ store: { 'cardash.settings.v1': { demo: true }, 'cardash.history.v1': [] } }); overpass = 0
await wait(9000); await shot('phone-demo')
check('demo runs without any road request', overpass === 0 && (await status()) === 'Live')
await open({ hosted: false }); await pg.check('#demo'); await wait(2500)
check('outside the Even app it is a working preview', /Preview only/.test(await status()), await status())
await shot('phone-preview')

check('no page errors', !errs.length, errs.slice(0, 3).join('; '))
check('nothing contacted beyond the declared servers', !outside.length, outside.slice(0, 3).join())
await b.close(); server.close()
console.log(fail ? `FAIL headless ${pass}/${pass + fail}` : `PASS headless ${pass}/${pass + fail}`)
process.exit(fail ? 1 : 0)
