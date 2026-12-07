import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { expect, mock, test } from 'claude-code/testing'

import type { Agent } from '../types'
import { vitalsSvg } from '../hooks/hud'
import { officeSvg } from '../hooks/office'
import {
  contextView,
  DEFAULTS,
  FEATURES,
  featuresOf,
  switchesOf,
  NEWS,
  NEWS_TEXT,
} from '../hooks/usage'

const PANE = {
  plugin: 'cli-mate',
  component: 'Pane',
  requestId: 'cli-mate',
  props: {
    title: 'Office',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const BAND = {
  plugin: 'cli-mate',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

type Drawing = { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }
const svgBy = async (ui: Drawing, alt: RegExp) => (await ui.findAll({ type: 'Svg' })).find(el => alt.test(String(el.props.alt)))

const NOW = Date.UTC(2026, 10, 2, 10, 0)

const agent = (patch: Partial<Agent> = {}): Agent => ({
  id: 'main', name: 'Luna', detail: '', isMain: true, isResident: true, look: 0, seat: 0, place: 'desk', from: 'desk',
  activity: 'thinking', tool: null, target: null, doing: '', calls: [], movedAt: 0, startedAt: 0, since: 0, tools: 0,
  touched: [], reads: 0, failKey: '', failed: '', failsInRow: 0, failAt: 0, doneAt: 0, lastMs: null, ...patch,
})

// The engine beneath the mod: a store and the usage.
const setUp = (on: On, kept: Record<string, unknown>) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1_000_000 }, rateLimits: [] } }))
  on('tool.call', () => ({ result: {} }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  on('store.get', (_, e) => ({ value: kept[e.key] }))
  on('store.set', (_, e) => {
    kept[e.key] = e.value
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    delete kept[e.key]
    return { value: undefined }
  })
}

const office = async ($: Engine, args: string) =>
  (await $.command.run({ command: 'office', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })).text

test('everything is on by default, and the store keeps only what a person changed', async () => {
  expect(FEATURES.map(([f]) => f)).toEqual(['context', 'allowance', 'sofa'])
  expect(DEFAULTS.features).toEqual({ context: true, allowance: true, sofa: true })
  expect(featuresOf(switchesOf({ sofa: false, unknown: true, context: 'yes' }))).toEqual({ ...DEFAULTS.features, sofa: false })
  expect(featuresOf(switchesOf('yes'))).toEqual(DEFAULTS.features)
  expect(NEWS).toBe('0.9.0')
})

test('nothing sits above the prompt on the desktop; the terminal keeps its task line', async ($, on) => {
  const kept: Record<string, unknown> = { pinned: 'luna', news: NEWS }
  setUp(on, kept)
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', items: [{ content: 'Build it', status: 'in_progress' }] })
  const desk = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await desk.findAll({ type: 'Svg' })).toEqual([])
  expect((await desk.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await desk.unmount()
  const term = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /^▶ 0\/1/ }))?.text).toMatch(/Build it$/)
  await term.unmount()
})

test('the office is drawn as one room, by day and by night', async () => {
  const scene = (hour = 10) =>
    officeSvg([agent()], NOW, 344, -1, { steps: [{ id: '1', title: 'Build', doing: null, status: 'in_progress', startedAt: 0, doneAt: null }], hour })
  const room = scene()
  // Terracotta ceiling, oak panelling, grey carpet, oak floor in the Square, boucle sofa with cognac
  // cushions, grey-blue rug, white planters, light oak desks.
  for (const color of ['#C46B4B', '#E3D3B8', '#C8C3BB', '#E2D9CC', '#ECE6DC', '#C0834A', '#8C9DAE', '#F4F1EB', '#D9A867']) expect(room).toContain(color)
  // The plaque, the window's sky, the task on the whiteboard, the desk and its worker.
  for (const keep of ['#2C0842', '#7EC8E3', '#D97757', '#1E1E24', '#B5523B']) expect(room).toContain(keep)
  // Night still dims it.
  expect(scene(23)).toMatch(/fill="#0A1024" fill-opacity=".28"/)
})

test('sofa breaks: the main worker sits, a colleague drops by and leaves when work starts', async ($, on) => {
  const done = NOW - 1000
  const resting = agent({ place: 'lounge', from: 'desk', movedAt: done, doneAt: done, activity: 'idle', since: done })
  const scene = (a: Agent, at: number, sofa?: boolean) => officeSvg([a], at, 344, -1, { hour: 10, sofa })
  // Off: the break looks as it always did, and nobody drops by.
  expect(scene(resting, NOW)).toBe(scene(resting, NOW, false))
  expect(scene(resting, NOW)).not.toMatch(/@keyframes wv/)
  // On: the visit is timed in CSS, 20 s into the break; later the guest just sits there.
  expect(scene(resting, NOW, true)).toMatch(/animation:here [\d.]+s linear 19\.00s/)
  expect(scene(resting, done + 60_000, true)).not.toMatch(/@keyframes wv/)
  expect(scene(resting, done + 60_000, true).length).toBeGreaterThan(scene(resting, done + 60_000).length)
  // Back to work: the guest walks out, then is gone.
  const back = agent({ place: 'desk', from: 'lounge', movedAt: done + 60_000, doneAt: done, activity: 'thinking' })
  expect(scene(back, done + 61_000, true)).toMatch(/@keyframes wv/)
  expect(scene(back, done + 120_000, true)).not.toMatch(/@keyframes wv/)
  // Called back before the guest arrived: nobody walks out.
  const early = agent({ place: 'desk', from: 'lounge', movedAt: done + 5000, doneAt: done, activity: 'thinking' })
  expect(scene(early, done + 6000, true)).not.toMatch(/@keyframes wv/)

  const kept: Record<string, unknown> = { pinned: 'luna', news: NEWS }
  setUp(on, kept)
  mock.clock(on, { now: NOW })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await office($, 'features sofa on')).toBe('Sofa breaks on.')
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  const desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(String((await svgBy(desk, /^Pixel office/))?.props.source)).toMatch(/@keyframes wv/)
  await desk.unmount()
})

test('the plaque takes your words or your logo, keeps them across sessions, and goes back to ABUGO', async ($, on) => {
  const kept: Record<string, unknown> = { pinned: 'luna', news: NEWS }
  setUp(on, kept)
  mock.clock(on, { now: NOW })
  const PNG = 'iVBORw0KGgo='
  const BIG = 'A'.repeat(50_000)
  on('fs.read', (_, e) => {
    if (String(e.path).endsWith('logo.png')) return { value: { base64: PNG } }
    if (String(e.path).endsWith('huge.png')) return { value: { base64: BIG } }
    throw new Error('ENOENT')
  })
  const plaque = async () => {
    const desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const source = String((await svgBy(desk, /^Pixel office/))?.props.source)
    await desk.unmount()
    return source
  }
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await plaque()).toContain('#2C0842')

  expect(await office($, 'sign "Acme & Co"')).toBe('The plaque says "Acme & Co" now, in every session.')
  expect(await plaque()).toMatch(/<text[^>]*>Acme &amp; Co<\/text>/)
  expect(await office($, 'sign A very long company name indeed')).toMatch(/Cut to 16 characters/)

  expect(await office($, 'sign assets/logo.png')).toBe('Your image is on the plaque now, in every session.')
  expect(await plaque()).toContain(`href="data:image/png;base64,${PNG}"`)
  expect(kept.sign).toEqual({ kind: 'image', href: `data:image/png;base64,${PNG}` })
  // A new session reads it back from the store.
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await plaque()).toContain(`base64,${PNG}`)

  expect(await office($, 'sign huge.png')).toMatch(/is over 32 KB/)
  expect(await office($, 'sign missing.svg')).toMatch(/^Could not read missing\.svg/)
  expect(await office($, 'sign')).toMatch(/^The plaque shows your image\./)
  expect(await office($, 'sign default')).toBe('The plaque shows the ABUGO wordmark again.')
  expect(kept.sign).toBeUndefined()
  expect(await plaque()).toContain('#2C0842')
})
