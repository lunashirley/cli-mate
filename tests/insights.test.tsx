import type { On, SessionContextBreakdown } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { vitalsSvg } from '../hooks/hud'
import { isTired, mugLevel } from '../hooks/office'
import {
  allowanceAfter,
  allowanceView,
  contextBand,
  contextView,
  DEFAULT_LINE,
  freshLineOf,
  NEWS,
  NEWS_TEXT,
  parseLine,
  perMessage,
  tiredAtOf,
  whenOf,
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

type Drawing = { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }
const svgBy = async (ui: Drawing, alt: RegExp) => (await ui.findAll({ type: 'Svg' })).find(el => alt.test(String(el.props.alt)))

const HOUR = 3_600_000
// Sunday 2 November 2026, mid-morning.
const NOW = Date.UTC(2026, 10, 2, 10, 0)
const iso = (ms: number) => new Date(ms).toISOString()
// The week in the examples runs out 72 h / 99 from now, to ten minutes.
const RUNS_OUT = Math.round((NOW + (1 / 99) * 72 * HOUR) / 600_000) * 600_000 - NOW

const BREAKDOWN = {
  categories: [
    { name: 'System prompt', tokens: 21_000, kind: 'used' },
    { name: 'Messages', tokens: 280_000, kind: 'used' },
    { name: 'Free space', tokens: 600_000, kind: 'free' },
  ],
} as unknown as SessionContextBreakdown

// A store the test can look into, and the engine's usage as the test sets it.
const setUp = (on: On, kept: Record<string, unknown>) => {
  const usage = { tokens: -1, window: 1_000_000, rateLimits: [] as { kind: string; percentUsed: number; resetsAt?: string }[] }
  const toasts: string[] = []
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('session.end', () => ({ sessionId: 's1' }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('session.usage', (_, e) => {
    const has = usage.tokens >= 0
    const context = has
      ? { window: usage.window, tokens: usage.tokens, percent: Math.round((usage.tokens / usage.window) * 100), ...(e?.breakdown ? { breakdown: BREAKDOWN } : {}) }
      : { window: usage.window }
    return { value: { startedAt: 0, context, rateLimits: usage.rateLimits } }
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
  return { usage, toasts }
}

test('the fresh-session line: 50% by default, or a token count', async () => {
  expect(freshLineOf(undefined)).toEqual(DEFAULT_LINE)
  expect(freshLineOf({ unit: 'tokens', value: 12 })).toEqual(DEFAULT_LINE)
  expect(freshLineOf({ unit: 'tokens', value: 400_000 })).toEqual({ unit: 'tokens', value: 400_000 })
  expect(parseLine('400k')).toEqual({ unit: 'tokens', value: 400_000 })
  expect(parseLine('1.2M')).toEqual({ unit: 'tokens', value: 1_200_000 })
  expect(parseLine('60%')).toEqual({ unit: 'percent', value: 60 })
  expect(parseLine('default')).toEqual(DEFAULT_LINE)
  expect(parseLine('150%')).toBeUndefined()
  expect(parseLine('lots')).toBeUndefined()
  // 400k sits at 40% of a 1M window, and at the end of a 200k one.
  expect(tiredAtOf({ unit: 'tokens', value: 400_000 }, 1_000_000)).toBe(40)
  expect(tiredAtOf({ unit: 'tokens', value: 400_000 }, 200_000)).toBe(100)
  expect(tiredAtOf(DEFAULT_LINE, 1_000_000)).toBe(50)
  // The mug and the yawn follow the line.
  expect([0, 20, 30, 39, 40, 79, 80].map(p => mugLevel(p, 40))).toEqual([4, 3, 2, 2, 1, 1, 0])
  expect(isTired(39, 40)).toBe(false)
  expect(isTired(40, 40)).toBe(true)
  expect(isTired(-1, 0)).toBe(false)
})

test('context pips: orange, yellow from 50%, red from 75%, whatever the line', async () => {
  expect([0, 49, 50, 74, 75, 100].map(contextBand)).toEqual(['calm', 'calm', 'warn', 'warn', 'bad', 'bad'])
  // Luna's own line sits at 400k, so 45% is past it; the pips still go by the window.
  const line = { unit: 'tokens', value: 400_000 } as const
  const pips = (percent: number) => {
    const c = contextView({ percent, tokens: percent * 10_000, window: 1_000_000 }, [], line)
    return vitalsSvg(360, c, undefined).match(/stroke="(#[0-9A-F]{6})" stroke-opacity="1" stroke-width="8"/)?.[1]
  }
  expect([45, 50, 74, 75, 92].map(pips)).toEqual(['#FF8A4C', '#FFD23F', '#FFD23F', '#FF2E63', '#FF2E63'])
  // A red mark and label at 75%, beside the yellow line; the label gives way to a line right next to it.
  const at = (kept: { unit: 'percent' | 'tokens'; value: number }) =>
    vitalsSvg(360, contextView({ percent: 10, tokens: 100_000, window: 1_000_000 }, [], kept), undefined)
  const drawn = at({ unit: 'percent', value: 50 })
  expect(drawn).toMatch(/stroke="#FF2E63" stroke-width="2"/)
  expect(drawn).toMatch(/fill="#FF2E63" text-anchor="middle">75%</)
  expect(drawn).toMatch(/fill="#FFD23F" text-anchor="middle">50%</)
  expect(at({ unit: 'percent', value: 74 })).not.toMatch(/>75%</)
})

test('messages left: the room over what recent messages added', async () => {
  // Compaction drops leave the average alone.
  expect(perMessage([300, 318, 336, 352])).toBe(52 / 3)
  expect(perMessage([300, 120, 140])).toBe(20)
  expect(perMessage([300])).toBeNull()

  const line = { unit: 'tokens', value: 400_000 } as const
  const reading = { percent: 35, tokens: 352_000, window: 1_000_000 }
  const ends = [300_000, 318_000, 336_000, 352_000]
  expect(contextView(reading, ends, line).insight).toBe('Fresh session in ~3 messages')
  expect(contextView(reading, [352_000], line).insight).toBe('')
  expect(contextView({ ...reading, tokens: 400_000 }, ends, line).insight).toBe('Time for a fresh session')
  expect(contextView({ percent: -1, tokens: 0, window: 0 }, [], line).insight).toBe('waiting for first reading')

  // The 5-hour window: 3 hours in, 41% used, 2% a message. The week: 3 days
  // in, 99% used at half a percent a message, so it runs out before Thursday's reset.
  const limits = [
    { kind: 'five_hour', used: 41, resetsAt: NOW + 2 * HOUR, ends: [35, 37, 39, 41] },
    { kind: 'seven_day', used: 99, resetsAt: NOW + 96 * HOUR, ends: [97.5, 98, 98.5, 99] },
  ]
  const view = allowanceView(limits, NOW)
  const [five, week] = view.windows
  expect(five?.messages).toBe('~29 messages')
  expect(five?.resets).toBe(`resets ${whenOf(NOW + 2 * HOUR, NOW)}`)
  expect(five?.lands).toBe(68)
  expect(five?.tone).toBe('ok')
  expect(week?.messages).toBe('~2 messages')
  expect(week?.tone).toBe('bad')
  expect(view.warning).toBe(`Week runs out ~${whenOf(NOW + RUNS_OUT, NOW)}`)
  expect(week?.resets).toMatch(/^resets (Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d\d:\d\d$/)

  // Early in a window there is too little to say where it lands.
  expect(allowanceView([{ kind: 'five_hour', used: 3, resetsAt: NOW + 4.9 * HOUR, ends: [] }], NOW).windows[0]?.lands).toBeNull()
  expect(allowanceView([], NOW).isWaiting).toBe(true)

  // A new window starts its messages over.
  const after = allowanceAfter(limits, [{ kind: 'five_hour', percentUsed: 1, resetsAt: iso(NOW + 5 * HOUR) }], true)
  expect(after.find(a => a.kind === 'five_hour')?.ends).toEqual([1])
  expect(after.find(a => a.kind === 'seven_day')).toEqual(limits[1])
})

test('the vitals drawing holds still from one second to the next', async () => {
  // The pane redraws every second while Claude works; a drawing that changes
  // with the clock alone shows as a blink.
  const limits = [
    { kind: 'five_hour', used: 41, resetsAt: NOW + 2 * HOUR, ends: [35, 37, 39, 41] },
    { kind: 'seven_day', used: 99, resetsAt: NOW + 96 * HOUR, ends: [97.5, 98, 98.5, 99] },
  ]
  const c = contextView({ percent: 35, tokens: 352_000, window: 1_000_000 }, [300_000, 352_000], DEFAULT_LINE)
  const draw = (t: number) => vitalsSvg(360, c, allowanceView(limits, t), '')
  const says = (t: number) => JSON.stringify(allowanceView(limits, t))
  // Ten minutes of ticks: the drawing changes only when what it says does, a
  // handful of times (it once changed about 110 times).
  const ticks = Array.from({ length: 600 }, (_, s) => NOW + s * 1000)
  const changes = ticks.slice(1).filter((t, i) => draw(t) !== draw(ticks[i]!))
  for (const t of changes) expect(says(t)).not.toBe(says(t - 1000))
  expect(changes.length).toBeLessThanOrEqual(5)
})

test('the vitals are on by default, the pane has no switches, and the news shows once', async ($, on) => {
  const kept: Record<string, unknown> = { pinned: 'luna' }
  const { usage, toasts } = setUp(on, kept)
  mock.clock(on, { now: NOW })
  usage.tokens = 352_000
  usage.rateLimits = [{ kind: 'five_hour', percentUsed: 41, resetsAt: iso(NOW + 2 * HOUR) }]

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(toasts).toEqual([NEWS_TEXT])
  expect(kept.news).toBe(NEWS)

  const desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await desk.findAll({ type: 'Svg' })).map(s => String(s.props.alt).split(/[ :]/)[0])).toEqual(['Luna', 'Context', 'Pixel', 'Pixel', 'Session'])
  expect(String((await svgBy(desk, /^Context/))?.props.alt)).toMatch(/^Context 352k 35%\. 5 h 41%/)
  // Switches live in /office features alone: no Features button, no Hide office.
  for (const key of ['features', 'compact', 'feature-context', 'line-default']) expect(await desk.find({ key })).toBeUndefined()
  await desk.unmount()

  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /^Context \d/ }))?.text).toBe('Context 352k 35%')
  expect(await term.find({ type: 'Text', text: /^5 h 41%/ })).toBeDefined()
  expect(await term.find({ type: 'Text', text: /Features/ })).toBeUndefined()
  await term.unmount()

  // The next session after the update says nothing more.
  await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'again', turnId: 't2' })
  expect(toasts).toEqual([NEWS_TEXT])
})

test('the vitals sit under the header, and a choice made by command outlives the session', async ($, on) => {
  const kept: Record<string, unknown> = { pinned: 'luna', news: NEWS }
  const { usage, toasts } = setUp(on, kept)
  mock.clock(on, { now: NOW })
  const office = async (args: string) =>
    (await $.command.run({ command: 'office', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })).text

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await office('features')).toMatch(/^Context insights: on\. Allowance insights: on\. Sofa breaks: on\. Fresh-session line: 50%\./)
  expect(await office('features allowance off')).toBe('Allowance insights off.')
  expect(await office('features line 400k')).toMatch(/^Fresh-session line set to 400k\./)
  expect(await office('features line lots')).toMatch(/is not a line/)
  expect(await office('features sparkles on')).toMatch(/^No feature called "sparkles"/)
  expect(kept.switches).toEqual({ allowance: false })
  expect(kept.line).toEqual({ unit: 'tokens', value: 400_000 })

  // Before any reply: the panel waits.
  let desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(String((await svgBy(desk, /^Context/))?.props.alt)).toBe('Context: waiting for first reading')
  expect(await office('features allowance on')).toBe('Allowance insights on.')
  expect(String((await svgBy(desk, /^Context/))?.props.alt)).toMatch(/Allowance: waiting for first reading$/)
  await desk.unmount()
  expect(kept.switches).toEqual({ allowance: true })

  // A new session reads the switches back from the store.
  await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  usage.rateLimits = [
    { kind: 'five_hour', percentUsed: 35, resetsAt: iso(NOW + 2 * HOUR) },
    { kind: 'seven_day', percentUsed: 97.5, resetsAt: iso(NOW + 96 * HOUR) },
  ]
  for (const [i, tokens] of [300_000, 318_000, 336_000, 352_000].entries()) {
    usage.tokens = tokens
    usage.rateLimits = usage.rateLimits.map(l => ({ ...l, percentUsed: l.kind === 'five_hour' ? 35 + 2 * i : 97.5 + 0.5 * i }))
    await $.turn.start({ text: `step ${i}`, turnId: `t${i}` })
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: `t${i}`, reason: 'answer' })
  }
  expect(toasts).toEqual([])

  desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const alts = (await desk.findAll({ type: 'Svg' })).map(s => String(s.props.alt))
  expect(alts[1]).toBe(
    `Context 352k 35% · Fresh session in ~3 messages. 5 h 41% · ~29 messages · resets ${whenOf(NOW + 2 * HOUR, NOW)}. ` +
      `Week 99% · ~2 messages · resets ${whenOf(NOW + 96 * HOUR, NOW)}. Week runs out ~${whenOf(NOW + RUNS_OUT, NOW)}`,
  )
  const vitals = await svgBy(desk, /^Context 352k/)
  expect(vitals?.props.isInteractive).toBe(true)
  expect(String(vitals?.props.source)).toMatch(/<title>Messages 280k · System prompt 21k<\/title>/)
  // The line is 400k, so the gauge marks it and the header stays quiet at 35%.
  expect(String(vitals?.props.source)).toMatch(/>400k</)
  expect(String((await svgBy(desk, /^Luna/))?.props.source)).not.toMatch(/FRESH SESSION/)
  await desk.unmount()

  // Past the line: the panel says it, the header leaves it to the panel, the main worker yawns.
  usage.tokens = 420_000
  await $.turn.start({ text: 'more', turnId: 't9' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't9', reason: 'answer' })
  desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(String((await svgBy(desk, /^Context/))?.props.alt)).toMatch(/^Context 420k 42% · Time for a fresh session\./)
  expect(String((await svgBy(desk, /^Luna/))?.props.alt)).not.toMatch(/Fresh session/)
  expect(String((await svgBy(desk, /^Pixel office/))?.props.source)).toMatch(/class="yw"/)
  await desk.unmount()
  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /^Context/ }))?.text).toBe('Context 420k 42% · Time for a fresh session')
  expect((await term.find({ type: 'Text', text: /^Week/ }))?.text).toMatch(/^Week 99% · ~2 messages · resets /)
  await term.unmount()
})

test('with insights off, the moved line still drives the mug and the header warning', async ($, on) => {
  const kept: Record<string, unknown> = { pinned: 'luna', news: NEWS, line: { unit: 'tokens', value: 400_000 }, switches: { context: false, allowance: false } }
  const { usage } = setUp(on, kept)
  mock.clock(on, { now: NOW })
  usage.tokens = 420_000

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })

  const desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(String((await svgBy(desk, /^Luna/))?.props.alt)).toMatch(/Fresh session recommended, context 42% full$/)
  expect(String((await svgBy(desk, /^Pixel office/))?.props.source)).toMatch(/class="yw"/)
  await $.command.run({ command: 'office', args: 'features line default', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  // Nothing kept: the line follows the default, wherever it moves.
  expect(kept.line).toBeUndefined()
  expect(String((await svgBy(desk, /^Luna/))?.props.alt)).not.toMatch(/Fresh session/)
  await desk.unmount()
})
