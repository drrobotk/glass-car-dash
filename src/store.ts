// Safe persistence. Rule: never overwrite a key that could not be read or understood.
export type Host = { get: (key: string) => Promise<string>; set: (key: string, value: string) => Promise<boolean> }
export function timeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => { const t = setTimeout(() => resolve(fallback), ms); p.then((v) => { clearTimeout(t); resolve(v) }, () => { clearTimeout(t); resolve(fallback) }) })
}
export function createStore(host: Host, ms = 2500, onProblem: (text: string) => void = () => {}) {
  const last: Record<string, string> = {}, locked = new Set<string>()
  const FAILED = '\u0000failed'
  const attempt = async (key: string) => timeout(host.get(key).then((v) => v ?? ''), ms, FAILED)
  return {
    locked,
    async read<T>(key: string, fallback: T): Promise<unknown> {
      let raw = FAILED
      for (let i = 0; i < 3 && raw === FAILED; i++) raw = await attempt(key)
      if (raw === FAILED) { locked.add(key); onProblem(`Could not read ${key}. It is left untouched.`); return fallback }
      last[key] = raw
      if (!raw) return fallback
      try { return JSON.parse(raw) } catch {
        const kept = await timeout(host.set(`${key}.bak`, raw), ms, false)
        if (!kept) locked.add(key)
        onProblem(`${key} was damaged.${kept ? ' A copy was kept.' : ' It is left untouched.'}`)
        return fallback
      }
    },
    async write(key: string, value: string) {
      if (locked.has(key) || last[key] === value) return true
      if (await timeout(host.set(key, value), ms, false)) { last[key] = value; return true }
      delete last[key]; onProblem('Saving failed. It will be tried again.')
      return false
    },
    unlock() { locked.clear(); for (const k of Object.keys(last)) delete last[k] }, // only for an explicit reset
  }
}
