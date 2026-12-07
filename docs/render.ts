// Draws the README's pictures with the mod's own drawing code and made-up data,
// then has a headless browser photograph each one at 2x.
// Run from the repo root: bun docs/render.ts
import { spawnSync } from 'node:child_process'
import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import type { Agent, Allowance, LogEntry, Step } from '../types'
import { headerHeight, headerSvg, logHeight, logShown, logSvg, rosterHeight, rosterSvg, vitalsHeight, vitalsSvg } from '../hooks/hud'
import { lineOf, logAdd } from '../hooks/log'
import { officeSvg, SCENE_H, SCENE_W } from '../hooks/office'
import { allowanceView, contextView } from '../hooks/usage'

const W = 460
const MIN = 60_000
const NOW = new Date(2026, 11, 7, 15, 30).getTime()
const OUT = resolve(import.meta.dir)

const agent = (patch: Partial<Agent>): Agent => ({
  id: 'main', name: 'Amara', detail: '', isMain: true, isResident: true, look: 0, seat: 0, place: 'desk', from: 'desk',
  activity: 'typing', tool: 'Edit', target: 'office.ts', doing: 'Editing office.ts', calls: [], movedAt: 0, startedAt: NOW - 4 * MIN,
  since: NOW - 20_000, tools: 14, touched: ['register.tsx', 'office.ts'], reads: 6, failKey: '', failed: '', failsInRow: 0,
  failAt: 0, doneAt: 0, lastMs: null, ...patch,
})

const main = agent({})
const crew = [
  main,
  agent({ id: 'a1', name: 'Kenji', isMain: false, isResident: false, look: 18, seat: 1, activity: 'searching', tool: 'Grep', doing: 'Searching for "sign"', detail: 'Find where the plaque is drawn', reads: 4, touched: [], startedAt: NOW - 9 * MIN }),
  agent({ id: 'a2', name: 'Petra', isMain: false, isResident: false, look: 15, seat: 3, activity: 'testing', tool: 'Bash', doing: 'Running the plugin tests', detail: 'Run the tests', touched: [], startedAt: NOW - 2 * MIN - 25_000 }),
]

const steps: Step[] = [
  { id: '1', title: 'Look at how the plaque is drawn', doing: null, status: 'completed', startedAt: NOW - 11 * MIN, doneAt: NOW - 8 * MIN },
  { id: '2', title: 'Add the sign command', doing: null, status: 'in_progress', startedAt: NOW - 8 * MIN, doneAt: null },
  { id: '3', title: 'Test it', doing: null, status: 'pending', startedAt: null, doneAt: null },
  { id: '4', title: 'Commit and push', doing: null, status: 'pending', startedAt: null, doneAt: null },
]
const learned = { look: 3 * MIN, build: 9 * MIN, check: 3 * MIN, ship: MIN }

const reading = { percent: 42, tokens: 420_000, window: 1_000_000 }
const ctx = contextView(reading, [360_000, 390_000, 420_000], { unit: 'percent', value: 50 })
const limits: Allowance[] = [
  { kind: 'five_hour', used: 37, resetsAt: NOW + 128 * MIN, ends: [31, 34, 37] },
  { kind: 'seven_day', used: 21, resetsAt: NOW + 3 * 24 * 60 * MIN, ends: [20, 20.5, 21] },
]
const allow = allowanceView(limits, NOW)

let log: LogEntry[] = []
const add = (minsAgo: number, ...args: Parameters<typeof lineOf> extends [number, ...infer R] ? R : never) => {
  log = logAdd(log, lineOf(NOW - minsAgo * MIN, ...args))
}
add(12, 'PROMPT', 'prompt', '"Let us put our own logo on the wall"')
add(11, 'READ', 'read', 'office.ts')
add(11, 'READ', 'read', 'register.tsx')
add(10, 'READ', 'read', 'usage.ts')
add(9, 'JOIN', 'agent', 'Kenji', { note: 'Find where the plaque is drawn' })
add(8.5, 'JOIN', 'agent', 'Zuzka', { note: 'Check the README wording' })
add(8, 'EDIT', 'change', 'office.ts')
add(6, 'TEST', 'command', 'Run the plugin tests', { note: '2 failed, 37 passed' })
log = log.map((l, i) => (i === 0 ? { ...l, fails: 1 } : l))
add(5, 'EDIT', 'change', 'register.tsx')
add(4, 'PERMIT', 'ask', 'run npm publish', { tone: 'wait' })
add(2.5, 'JOIN', 'agent', 'Petra', { note: 'Run the tests' })
add(2.2, 'TEST', 'command', 'Run the plugin tests', { who: 'Petra', note: '39 passed' })
add(2, 'NOTE', 'other', 'Tests pass again', { tone: 'done', note: '39 passed, after 1 failed run' })
add(1, 'EXIT', 'agent', 'Zuzka', { tone: 'done', note: '7m 30s, 9 actions' })

const pictures: [string, string, number][] = [
  ['header', headerSvg(W, steps, main, -1, NOW, learned), headerHeight(steps, -1)],
  ['vitals', vitalsSvg(W, ctx, allow, ''), vitalsHeight(ctx, allow)],
  ['office', officeSvg(crew, NOW, W, 42, { steps, kind: 'code', hour: 15, sofa: true, sign: { kind: 'text', text: 'YOUR LOGO' } }), Math.round((W * SCENE_H) / SCENE_W)],
  ['crew', rosterSvg(W, crew.map(a => ({ agent: a })), NOW), rosterHeight(crew.length)],
  ['log', logSvg(W, log, 'all', false), logHeight(logShown(log, 'all', false).shown.length)],
]

const BROWSERS = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe']
const browser = BROWSERS.find(existsSync)
if (browser === undefined) throw new Error('No Edge or Chrome found to take the pictures.')

for (const [name, svg, height] of pictures) {
  const html = join(OUT, `${name}.html`)
  writeFileSync(html, `<!doctype html><html><body style="margin:0;background:#101014">${svg}</body></html>`)
  const shot = spawnSync(browser, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', '--virtual-time-budget=3000',
    `--window-size=${W},${height}`, `--screenshot=${join(OUT, `${name}.png`)}`, `file:///${html.replace(/\\/g, '/')}`,
  ])
  unlinkSync(html)
  if (shot.status !== 0) throw new Error(`${name}: ${shot.stderr}`)
  console.log(`docs/${name}.png ${W}x${height}`)
}
