// Build, add the dashboard widget and pack. The widget shows text the app saved on the phone; the endpoint
// it has to poll is a static {} file that receives nothing.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { KEYS } from '../src/widget.ts'

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: 'inherit' })
run('npx', ['vite', 'build'])
const STATIC = 'https://drrobotk.github.io/glass-car-dash/widget.json'
const empty: Record<string, string> = { title: 'Car Dash', trip: 'Open Car Dash\nto record a drive', car: '', asof: '' }
const text = (containerID: number, containerName: string, xPosition: number, yPosition: number, width: number, height: number) => ({ containerID, containerName, xPosition, yPosition, width, height, content: '' })
const view = (t: ReturnType<typeof text>[]) => ({ containerTotalNum: t.length, textObject: t, imageObject: [] })
const layout = {
  card: view([text(1, 'title', 8, 8, 336, 32), text(2, 'trip', 8, 60, 336, 84), text(3, 'car', 8, 170, 336, 40), text(4, 'asof', 8, 250, 336, 32)]),
  expanded: view([text(1, 'title', 16, 8, 544, 32), text(2, 'trip', 16, 64, 544, 84), text(3, 'car', 16, 168, 544, 40), text(4, 'asof', 16, 250, 544, 32)]),
}
const manifest = {
  layout: 'layout.json',
  config: Object.fromEntries(KEYS.map((k) => [k, { type: 'string', source: { localStorage: `cardash.w.${k}` }, required: false }])),
  interval: { seconds: 900 },
  data: { interval: 900, endpoint: STATIC, request: { method: 'GET', url: STATIC }, responseMap: {} },
  defaultData: { config: empty, response: {} },
  bindings: Object.fromEntries(KEYS.map((k) => [k, { from: `config.${k}` }])),
}
fs.mkdirSync('dist/widget', { recursive: true })
fs.writeFileSync('dist/widget/layout.json', JSON.stringify(layout, null, 2))
fs.writeFileSync('dist/widget/manifest.json', JSON.stringify(manifest, null, 2))
const js = fs.readdirSync('dist/assets').filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(`dist/assets/${f}`, 'utf8')).join('')
for (const bad of ['/root/', 'ts.net', 'x-remote-key: ']) if (js.includes(bad)) throw new Error(`release bundle contains ${bad}`)
run('npx', ['evenhub', 'pack', 'app.json', 'dist', '--sdk-ver', '0.0.16', '-o', 'glass-car-dash.ehpk'])
