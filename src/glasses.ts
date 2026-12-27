// Puts the view on the glasses as four image tiles, with a system menu. One hidden text box takes input
// and shows plain text if the images cannot be sent.
// Only what changed is sent, one awaited call at a time, with no timers in the path so a locked phone
// (where timers are throttled) still updates as fast as location fixes arrive.
import { StartUpPageCreateResult, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { quantise, render, type View } from './render.ts'
import { timeout } from './store.ts'

export const stats = { images: 0, texts: 0, failed: 0 }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function createGlasses(bridge: EvenAppBridge, get: () => { view: View; menu: string[] }) {
  const stage = document.createElement('canvas'); stage.width = 576; stage.height = 288
  const tile = document.createElement('canvas'); tile.width = 288; tile.height = 144
  const sc = stage.getContext('2d', { willReadFrequently: true })!, tc = tile.getContext('2d', { willReadFrequently: true })!
  let ready = false, busy = false, dirty = false, creating = false, stopped = false, menuSig = '', sentImg = ['', '', '', ''], sentText = '\u0000', holdUntil = 0, streak = 0

  const forget = () => { sentImg = ['', '', '', '']; sentText = '\u0000' }
  const words = (v: View) => (streak >= 3 ? `${v.speed ?? '--'} ${v.unit}${v.limit ? `   limit ${v.limit}` : ''}\n${v.lines}` : ' ')
  const AT = [[0, 0], [288, 0], [0, 144], [288, 144]]
  function page() {
    const { view, menu } = get()
    return {
      containerTotalNum: 5,
      imageObject: AT.map(([x, y], i) => ({ containerID: i + 1, containerName: `tile${i}`, xPosition: x, yPosition: y, width: 288, height: 144, zOrderIndex: i + 1 })),
      textObject: [{ containerID: 5, containerName: 'main', xPosition: 0, yPosition: 0, width: 576, height: 288, content: words(view), paddingLength: 6, borderWidth: 0, isEventCapture: 1, zOrderIndex: 0 }],
      menuObject: { menuItems: menu.map((itemName, i) => ({ itemName, itemID: i + 1 })) },
    }
  }
  async function create() {
    if (creating || ready || stopped) return
    creating = true
    for (let i = 0; i < 4 && !ready && !stopped; i++) {
      const p = page() as never
      ready = (await timeout(bridge.createStartUpPageContainer(p) as Promise<unknown>, 3000, -1)) === StartUpPageCreateResult.success
      if (!ready) ready = (await timeout(bridge.rebuildPageContainer(p), 3000, false)) === true
      if (!ready) await sleep(1500)
    }
    creating = false; menuSig = JSON.stringify(get().menu); forget(); void flush()
  }
  async function send() {
    const { view, menu } = get()
    const sig = JSON.stringify(menu)
    if (sig !== menuSig) {
      if (await timeout(bridge.rebuildPageContainer(page() as never), 4000, false)) { menuSig = sig; forget() } else stats.failed++
    }
    const w = words(view)
    if (w !== sentText) {
      if (await timeout(bridge.textContainerUpgrade({ containerID: 5, containerName: 'main', content: w } as never), 4000, false)) { sentText = w; stats.texts++ } else stats.failed++
    }
    render(sc, view); quantise(sc, 576, 288)
    for (let i = 0; i < 4; i++) {
      tc.drawImage(stage, AT[i][0], AT[i][1], 288, 144, 0, 0, 288, 144)
      const url = tile.toDataURL('image/png')
      if (url === sentImg[i]) continue
      const bytes = Uint8Array.from(atob(url.split(',')[1]), (ch) => ch.charCodeAt(0))
      const result = String(await timeout(bridge.updateImageRawData({ containerID: i + 1, containerName: `tile${i}`, imageData: bytes } as never) as Promise<unknown>, 8000, 'timeout'))
      if (result === 'success') { sentImg[i] = url; stats.images++; streak = 0 } else { stats.failed++; streak++; holdUntil = Date.now() + 2000; console.warn('tile failed', i, result) }
    }
  }
  async function flush() {
    dirty = true
    if (busy || !ready || stopped || Date.now() < holdUntil) return
    busy = true
    try { while (dirty && !stopped) { dirty = false; await send() } }
    catch (e) { stats.failed++; holdUntil = Date.now() + 2000; console.warn('send failed', String(e)) }
    finally { busy = false }
  }
  return { create, flush: () => void flush(), stop: () => { stopped = true; ready = false }, again: () => { forget(); void flush() } }
}
