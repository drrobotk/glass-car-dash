// Optional media remote: the small "Car Dash Media" Android app answers on this phone only.
export const BASE = 'http://127.0.0.1:8797'
export type Media = { title: string; artist: string; playing: boolean; battery: number | null; access: boolean }
export type Action = 'play_pause' | 'next' | 'previous'
async function call(path: string, key: string, init: RequestInit = {}, doFetch: typeof fetch = fetch): Promise<any> {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 4000)
  try {
    const res = await doFetch(BASE + path, { ...init, headers: { 'x-remote-key': key }, signal: abort.signal })
    if (res.status === 401) throw new Error('wrong pairing key')
    if (!res.ok) throw new Error(`media app ${res.status}`)
    return await res.json()
  } catch (e) {
    throw e instanceof Error && /key|media app \d/.test(e.message) ? e : new Error('media app not running')
  } finally { clearTimeout(timer) }
}
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 120) : '')
export async function status(key: string, doFetch?: typeof fetch): Promise<Media> {
  const j = await call('/status', key, {}, doFetch)
  return { title: text(j.title), artist: text(j.artist), playing: j.playing === true, battery: typeof j.battery === 'number' ? j.battery : null, access: j.access === true }
}
export const send = (key: string, action: Action, doFetch?: typeof fetch) => call(`/action?id=${action}`, key, { method: 'POST' }, doFetch)
