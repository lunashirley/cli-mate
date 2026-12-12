// Draws the README's pictures with the mod's own drawing code and made-up data,
// then has headless Edge or Chrome photograph them at 2x.
// Run from the repo root: bun docs/render.ts [stills] [gif] [social]
// (all three by default). The GIF and the social preview also need ffmpeg on PATH.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import type { Agent, Allowance, LogEntry, Step } from '../types'
import { headerHeight, headerSvg, logHeight, logShown, logSvg, rosterHeight, rosterSvg, vitalsHeight, vitalsSvg } from '../hooks/hud'
import { lineOf, logAdd } from '../hooks/log'
import { isPresent, officeSvg, SCENE_H, SCENE_W } from '../hooks/office'
import { allowanceView, contextView } from '../hooks/usage'

const W = 460
const OFFICE_H = Math.round((W * SCENE_H) / SCENE_W)
const SEC = 1000
const MIN = 60_000
const NOW = new Date(2026, 11, 7, 15, 30).getTime()
const OUT = resolve(import.meta.dir)
const BG = '#101014'

const agent = (patch: Partial<Agent>): Agent => ({
  id: 'main', name: 'Amara', detail: '', isMain: true, isResident: true, look: 0, seat: 0, place: 'desk', from: 'desk',
  activity: 'typing', tool: 'Edit', target: 'office.ts', doing: 'Editing office.ts', calls: [], movedAt: 0, startedAt: NOW - 4 * MIN,
  since: NOW - 20_000, tools: 14, touched: ['register.tsx', 'office.ts'], reads: 6, failKey: '', failed: '', failsInRow: 0,
  failAt: 0, doneAt: 0, lastMs: null, ...patch,
})

const main = agent({})
const kenji = agent({ id: 'a1', name: 'Kenji', isMain: false, isResident: false, look: 18, seat: 1, activity: 'searching', tool: 'Grep', doing: 'Searching for "sign"', detail: 'Find where the plaque is drawn', reads: 4, touched: [], startedAt: NOW - 9 * MIN })
const petra = agent({ id: 'a2', name: 'Petra', isMain: false, isResident: false, look: 15, seat: 3, activity: 'testing', tool: 'Bash', doing: 'Running the plugin tests', detail: 'Run the tests', touched: [], startedAt: NOW - 2 * MIN - 25_000 })
const crew = [main, kenji, petra]

const steps: Step[] = [
  { id: '1', title: 'Look at how the plaque is drawn', doing: null, status: 'completed', startedAt: NOW - 11 * MIN, doneAt: NOW - 8 * MIN },
  { id: '2', title: 'Add the sign command', doing: null, status: 'in_progress', startedAt: NOW - 8 * MIN, doneAt: null },
  { id: '3', title: 'Test it', doing: null, status: 'pending', startedAt: null, doneAt: null },
  { id: '4', title: 'Commit and push', doing: null, status: 'pending', startedAt: null, doneAt: null },
]
const learned = { look: 3 * MIN, build: 9 * MIN, check: 3 * MIN, ship: MIN }
const sign = { kind: 'text', text: 'YOUR LOGO' } as const

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]
const browser = BROWSERS.find(existsSync)
if (browser === undefined) throw new Error('No Edge or Chrome found to take the pictures.')

const page = (body: string, script = '') =>
  `<!doctype html><html><body style="margin:0;background:${BG}">${body}${script}</body></html>`

// One headless photograph of `html` at 2x. Each gets its own profile, so the
// GIF's frames can be taken a few at a time.
const shoot = (html: string, png: string, width: number, height: number): Promise<void> => {
  const dir = mkdtempSync(join(tmpdir(), 'cli-mate-shot-'))
  const file = join(dir, 'page.html')
  writeFileSync(file, html)
  return new Promise((done, fail) => {
    const p = spawn(browser, [
      '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', '--virtual-time-budget=3000',
      `--user-data-dir=${join(dir, 'profile')}`, `--window-size=${width},${height}`, `--screenshot=${png}`, `file:///${file.replace(/\\/g, '/')}`,
    ])
    let err = ''
    p.stderr.on('data', d => (err += d))
    p.on('close', code => {
      rmSync(dir, { recursive: true, force: true })
      if (code === 0) done()
      else fail(new Error(`${png}: ${err}`))
    })
  })
}

const ffmpeg = (args: string[]) => {
  const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
  if (run.status !== 0) throw new Error(`ffmpeg: ${run.stderr ?? 'not found on PATH'}`)
}

const stills = async () => {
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
    ['office', officeSvg(crew, NOW, W, 42, { steps, kind: 'code', hour: 15, sofa: true, sign }), OFFICE_H],
    ['crew', rosterSvg(W, crew.map(a => ({ agent: a })), NOW), rosterHeight(crew.length)],
    ['log', logSvg(W, log, 'all', false), logHeight(logShown(log, 'all', false).shown.length)],
  ]
  for (const [name, svg, height] of pictures) {
    await shoot(page(svg), join(OUT, `${name}.png`), W, height)
    console.log(`docs/${name}.png ${W}x${height}`)
  }
}

// Twelve seconds in the office: Kenji walks in and starts searching, Petra's
// test run fails and then passes, step 2 is ticked off and Amara runs the
// tests, then Petra heads out of the door.
const STORY_S = 12
const FPS = 10
const GAP = 8

const sceneAt = (t: number) => {
  const at = (s: number) => NOW + s * SEC
  const isStepDone = t >= 7
  const plan: Step[] = isStepDone
    ? steps.map(s => (s.id === '2' ? { ...s, status: 'completed', doneAt: at(7) } : s.id === '3' ? { ...s, status: 'in_progress', startedAt: at(7) } : s))
    : steps
  const amara = isStepDone ? agent({ activity: 'testing', tool: 'Bash', target: 'bun test', doing: 'Running the plugin tests', since: at(7) }) : main
  const k = agent({ ...kenji, from: 'door', movedAt: at(0.3), startedAt: at(0.3), since: at(0.3) })
  const p =
    t >= 8.5 ? agent({ ...petra, place: 'door', from: 'desk', movedAt: at(8.5), activity: 'leaving', doing: '', tool: null, target: null, doneAt: at(8.5), lastMs: at(8.5) - petra.startedAt })
    : t >= 6 ? agent({ ...petra, activity: 'reading', doing: 'Tests pass: 39 passed' })
    : t >= 3 ? agent({ ...petra, failKey: 'TEST', failed: '2 tests failed', failsInRow: 1, failAt: at(3) })
    : petra
  const now = at(t)
  return { now, plan, amara, here: [amara, k, p].filter(a => isPresent(a, now)) }
}

const gif = async () => {
  const height = headerHeight(steps, -1) + GAP + OFFICE_H + GAP + rosterHeight(3)
  const dir = mkdtempSync(join(tmpdir(), 'cli-mate-gif-'))
  const queue: (() => Promise<void>)[] = []
  for (let f = 0; f < STORY_S * FPS; f += 1) {
    const t = f / FPS
    // The pane redraws once a second; between redraws only the drawing's own
    // CSS animation moves, so each frame seeks it to its moment.
    const drawnAt = Math.floor(t)
    const { now, plan, amara, here } = sceneAt(drawnAt)
    const body =
      `<div style="display:flex;flex-direction:column;gap:${GAP}px;width:${W}px">` +
      headerSvg(W, plan, amara, -1, now, learned) +
      officeSvg(here, now, W, 42, { steps: plan, kind: 'code', hour: 15, sofa: true, sign }) +
      rosterSvg(W, here.map(a => ({ agent: a })), now) +
      '</div>'
    const seek = `<script>for (const a of document.getAnimations()) { a.pause(); a.currentTime = ${Math.round((t - drawnAt) * SEC)} }</script>`
    queue.push(() => shoot(page(body, seek), join(dir, `f${String(f).padStart(4, '0')}.png`), W, height))
  }
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let job = queue.shift(); job !== undefined; job = queue.shift()) await job()
    }),
  )
  const vf = 'split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle'
  try {
    ffmpeg(['-framerate', String(FPS), '-i', join(dir, 'f%04d.png'), '-vf', vf, '-loop', '0', join(OUT, 'demo.gif')])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  console.log(`docs/demo.gif ${STORY_S * FPS} frames, ${W}x${height} at 2x`)
}

// GitHub's social preview, 1280x640, uploaded by hand under Settings, General.
const social = async () => {
  const SW = 600
  const scene = officeSvg(crew, NOW, SW, 42, { steps, kind: 'code', hour: 15, sofa: true, sign })
  const body =
    `<div style="width:1280px;height:640px;background:#16233F;display:flex;align-items:center;gap:56px;padding:0 64px;box-sizing:border-box;font-family:'Segoe UI',system-ui,sans-serif">` +
    `<div style="flex:1;color:#fff"><div style="font-size:84px;font-weight:700;letter-spacing:-1px">CLI Mate</div>` +
    `<div style="width:72px;height:4px;background:#B0893C;margin:22px 0 26px"></div>` +
    `<div style="font-size:32px;line-height:1.35;color:#E8E4DC">A pixel-art office beside your Claude Code chat. See what your session and its subagents are doing, and roughly when they will be done.</div></div>` +
    `<div style="width:${SW}px;height:${Math.round((SW * SCENE_H) / SCENE_W)}px;outline:3px solid #B0893C">${scene}</div></div>`
  const dir = mkdtempSync(join(tmpdir(), 'cli-mate-social-'))
  try {
    await shoot(page(body), join(dir, 'big.png'), 1280, 640)
    ffmpeg(['-i', join(dir, 'big.png'), '-vf', 'scale=1280:640:flags=lanczos', join(OUT, 'social-preview.png')])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  console.log('docs/social-preview.png 1280x640')
}

const which = process.argv.slice(2)
const wants = (name: string) => which.length === 0 || which.includes(name)
if (wants('stills')) await stills()
if (wants('gif')) await gif()
if (wants('social')) await social()
