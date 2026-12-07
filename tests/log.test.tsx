import { expect, mock, test } from 'claude-code/testing'

import type { LogEntry } from '../types'
import { callOf, isIssue, type Line, lineOf, logAdd, logFail, logFiltered, logText, pastTense, sentenceOf, stepLines } from '../hooks/log'
import { kindOf, learnFrom, paceOf, stampSteps } from '../hooks/plan'
import { PERSONAS, isTired, mugLevel, officeSvg } from '../hooks/office'

// Subagents come in as someone from the crew.
const CREW = `(?:${PERSONAS.map(p => p.name).join('|')})`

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

// A drawing's Svg by its alt (Svgs carry no key the kit reports).
type Drawing = { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }
const svgBy = async (ui: Drawing, alt: RegExp) => (await ui.findAll({ type: 'Svg' })).find(el => alt.test(String(el.props.alt)))

const fill = (lines: readonly (Line | undefined)[]) =>
  lines.reduce<LogEntry[]>((list, l) => (l === undefined ? list : logAdd(list, l)), [])

test('a run of the same verb folds into one line, newest first', async () => {
  let log = fill([
    callOf('Read', { file_path: '/src/a.ts' }, 1),
    callOf('Read', { file_path: 'C:\\src\\b.ts' }, 2),
    callOf('Read', { file_path: '/src/a.ts' }, 3),
    callOf('Edit', { file_path: '/src/office.ts' }, 4),
    callOf('Bash', { command: 'npm test\nnpm run lint' }, 5),
    callOf('Read', { file_path: '/src/c.ts' }, 6, 'Explore'),
    callOf('Read', { file_path: '/src/d.ts' }, 7),
  ])
  expect(log.map(e => `${e.verb}${e.count > 1 ? ` ×${e.count}` : ''} ${e.targets.join(',')}${e.who ? ` @${e.who}` : ''}`)).toEqual([
    'READ d.ts',
    'READ c.ts @Explore',
    'TEST run npm test',
    'EDIT office.ts',
    'READ ×3 a.ts,b.ts',
  ])
  expect(logText(log[4]!)).toMatch(/^\d\d:\d\d:\d\d Read 3 files: a\.ts, b\.ts$/)
  expect(logText(log[1]!)).toMatch(/Read c\.ts · Explore$/)

  // A failure marks the line it landed in, red, and counts as an issue.
  log = logFail(log, log[2]!.seq)
  expect(isIssue(log[2]!)).toBe(true)
  expect(logText(log[2]!)).toMatch(/✕ Ran npm test \(failed\)$/)

  // Prompts and turn ends never fold; the log keeps its newest 200 lines.
  const prompts = fill(Array.from({ length: 210 }, (_, i) => lineOf(i, 'PROMPT', 'prompt', `"p${i}"`)))
  expect(prompts.length).toBe(200)
  expect(prompts[0]?.targets[0]).toBe('"p209"')

  // The verbs read as Luna asked: what was done, to what.
  expect(callOf('Grep', { pattern: 'tool\\.call' })?.target).toBe('"tool\\.call"')
  expect(callOf('WebFetch', { url: 'https://docs.example.com/a/b?c=1', prompt: '' })?.target).toBe('docs.example.com')
  expect(callOf('Agent', { subagent_type: 'Explore', description: 'Find the auth code', prompt: '' })?.target).toBe('Explore')
  expect(callOf('mcp__ccd_turn__update_plan', { advance: true })).toBeUndefined()
  expect(callOf('AskUserQuestion', { questions: [{ question: 'Which one?' }] })?.tone).toBe('wait')
})

test('lines read as plain sentences', async () => {
  const say = (...lines: (Line | undefined)[]) => sentenceOf(fill(lines)[0]!)
  expect(say(callOf('Bash', { command: 'claude plugin test .', description: 'Run the plugin tests' }))).toBe('Ran the plugin tests')
  expect(say(callOf('Bash', { command: 'x', description: 'Type-check the mod' }))).toBe('Type-checked the mod')
  expect(say(callOf('Bash', { command: 'a', description: 'Copy the preview' }), callOf('Bash', { command: 'b', description: 'Stop the server' }))).toBe('Copied the preview and 1 more command')
  expect(say(callOf('Edit', { file_path: 'a.ts' }), callOf('Edit', { file_path: 'b.ts' }))).toBe('Edited 2 files: a.ts, b.ts')
  expect(say(callOf('Agent', { subagent_type: 'Explore', description: 'Find the auth code', prompt: '' }))).toBe('Asked Explore to find the auth code')
  expect(say(callOf('Grep', { pattern: 'auth' }))).toBe('Searched for "auth"')
  expect(say(callOf('WebFetch', { url: 'https://docs.example.com/x', prompt: '' }))).toBe('Opened a page on docs.example.com')
  expect(say(callOf('ExitPlanMode', {}))).toBe('Asked you to approve the plan')
  expect(say(lineOf(0, 'JOIN', 'agent', 'Explore', { note: 'Find the auth code' }))).toBe('Explore arrived to find the auth code')
  expect(say(lineOf(0, 'TURN', 'turn', '5m 12s, 23 actions'))).toBe('Done in 5m 12s, 23 actions')
  expect(['Stop', 'Edit', 'Apply', 'Fix', 'Listing', 'Checks'].map(a => pastTense(`${a} it`)))
    .toEqual(['Stopped it', 'Edited it', 'Applied it', 'Fixed it', 'Listing it', 'Checks it'])
})

test('the filters pick changes, commands, agents and issues', async () => {
  const log = fill([
    callOf('Edit', { file_path: 'a.ts' }, 1),
    callOf('Bash', { command: 'ls' }, 2),
    lineOf(3, 'JOIN', 'agent', 'Explore'),
    callOf('Read', { file_path: 'b.ts' }, 4),
    lineOf(5, 'PERMIT', 'ask', 'run the deploy', { tone: 'wait' }),
    lineOf(6, 'HALT', 'turn', '3s, 1 action', { tone: 'dim' }),
  ])
  const verbs = (f: Parameters<typeof logFiltered>[1]) => logFiltered(log, f).map(e => e.verb).join(' ')
  expect(verbs('all')).toBe('HALT PERMIT READ JOIN EXEC EDIT')
  expect(verbs('changes')).toBe('EDIT')
  expect(verbs('commands')).toBe('EXEC')
  expect(verbs('agents')).toBe('JOIN')
  expect(verbs('issues')).toBe('HALT PERMIT')
})

const MIN = 60_000
const step = (title: string, status: 'pending' | 'in_progress' | 'completed') => ({ id: title, title, doing: null, status, startedAt: null, doneAt: null })

test('task steps log as they start and finish, and set a pace weighted by kind', async () => {
  const steps = stampSteps([], [step('Look around', 'in_progress'), step('Build it', 'pending'), step('Test it', 'pending')], 0)
  // Nothing finished and nothing learned: no pace, so no ETA.
  expect(paceOf(steps, 2 * MIN).leftMs).toBeNull()
  const next = stampSteps(steps, [step('Look around', 'completed'), step('Build it', 'in_progress'), step('Test it', 'pending')], 4 * MIN)
  expect(stepLines(steps, next, 0).map(l => sentenceOf(fill([l])[0]!))).toEqual(['Finished task 1: Look around', 'Started task 2: Build it'])
  expect(stepLines(next, next, 0)).toEqual([])
  // Looking took 4 min. Building weighs 2.5 lookings (10 min), testing one (4 min):
  // a minute into Build that leaves 9 + 4 = 13 min, not 3 + 4 as if every step were alike.
  const pace = paceOf(next, 5 * MIN)
  expect(pace.leftMs).toBe(13 * MIN)
  expect(pace.frac).toBe(0.1)
  expect(pace.elapsedMs).toBe(5 * MIN)
  expect(next[0]?.doneAt).toBe(4 * MIN)
  // One step to go on: the range runs -30% to +40%.
  expect([pace.lowMs, pace.highMs]).toEqual([Math.round(13 * MIN * 0.7), Math.round(13 * MIN * 1.4)])
})

test('the ETA starts from what past sessions took, and a step running long is not nearly done', async () => {
  expect(['Read the code', 'Implement the pane', 'Run the tests', 'Commit and push', 'Tidy things'].map(kindOf)).toEqual(['look', 'build', 'check', 'ship', 'other'])
  const learned = { look: 2 * MIN, build: 10 * MIN }
  const steps = stampSteps([], [step('Look around', 'in_progress'), step('Build it', 'pending'), step('Test it', 'pending')], 0)
  // A minute in: 1 left of the usual 2 for looking, 10 for building, and testing,
  // never timed, at the past's average pace per unit (2 and 4 per unit: 3).
  expect(paceOf(steps, MIN, learned).leftMs).toBe(14 * MIN)
  // Five minutes into a 2-minute kind of step: another third of five, not 10% of two.
  expect(paceOf(steps, 5 * MIN, learned).leftMs).toBe(Math.round((5 * MIN) / 3) + 13 * MIN)
  // Each finished step moves the average 30% of the way to what it took.
  const done = (title: string, ms: number) => ({ ...step(title, 'completed'), startedAt: 0, doneAt: ms })
  const once = learnFrom({}, [done('Look around', 4 * MIN)])
  expect(once.look).toBe(4 * MIN)
  expect(learnFrom(once, [done('Look again', 2 * MIN)]).look).toBe(Math.round(3.4 * MIN))
  // Ticked off in passing (under 5s): it teaches nothing.
  expect(learnFrom({}, [done('Look around', 1000)])).toEqual({})
})

test('the mug drains as the context fills, and the main worker tires at 50%', async () => {
  expect([-1, 0, 20, 40, 49, 50, 83, 84].map(p => mugLevel(p))).toEqual([4, 4, 3, 2, 2, 1, 1, 0])
  expect(isTired(49)).toBe(false)
  expect(isTired(50)).toBe(true)
  const main = {
    id: 'main', name: 'Luna', detail: '', isMain: true, isResident: true, look: 0, seat: 0, place: 'lounge', from: 'lounge',
    activity: 'idle', tool: null, target: null, doing: '', calls: [] as never[], movedAt: 0, startedAt: 0, since: 0, tools: 0,
    touched: [] as string[], reads: 0, failKey: '', failed: '', failsInRow: 0, failAt: 0, doneAt: 0, lastMs: null,
  } as const
  expect(officeSvg([main], 1000, 400, 49)).not.toMatch(/class="yw"/)
  expect(officeSvg([main], 1000, 400, 50)).toMatch(/class="yw"/)
})

test('the pane logs a session, filters it, and leaves the office alone', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [{ id: 'a1', type: 'Explore', description: 'Find the auth code', status: 'running' } as never] }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', (_, e) => (e.tool === 'Bash' ? { isError: true, result: 'exit 1', text: 'exit 1' } : { result: {} }))
  const clock = mock.clock(on, { now: 1_000_000 })
  mock.store(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'Add a session log\nwith filters', turnId: 't1' })
  // Past the walk to the desk: the office holds still from here.
  await clock.advance(10_000)
  // Each call ends with the main worker back to thinking, as after the Bash below.
  await $.tool.call({ tool: 'Read', file_path: '/src/a.ts' })
  await $.tool.call({ tool: 'Read', file_path: '/src/b.ts' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // Svgs are found by their alt: the office's, the log's.
  const source = async (alt: RegExp) => String((await svgBy(ui, alt))?.props.source ?? '')
  const LOG = /^Session log/
  const OFFICE = /^Pixel office/
  const office = await source(OFFICE)
  expect(office).toMatch(/<svg/)
  const before = await source(LOG)
  const alt = async () => String((await svgBy(ui, LOG))?.props.alt ?? '')
  expect(await alt()).toMatch(/Read 2 files: a\.ts, b\.ts/)

  // A call that fails lands red on the log, and the office shows it: the screen
  // flashes red and smoke puffs up.
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  const after = await source(LOG)
  expect(after).not.toBe(before)
  expect(await alt()).toMatch(/✕ Ran npm test \(failed\)/)
  expect(after).toMatch(/#FF2E63/)
  expect(office).not.toMatch(/animation:flash/)
  expect(await source(OFFICE)).toMatch(/animation:flash/)

  // A second goes by while the main worker works: the clock ticks, the log holds still.
  await clock.advance(3000)
  expect(await source(LOG)).toBe(after)
  await $.tool.call({ tool: 'Edit', file_path: '/src/log.ts', old_string: 'a', new_string: 'b' })

  // A subagent comes and goes, then the turn ends.
  await $.turn.start({ text: 'look', turnId: 's1', agentId: 'a1' })
  await $.tool.call({ tool: 'Grep', pattern: 'auth', agentId: 'a1' })
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 's1', agentId: 'a1', reason: 'answer' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })

  const all = await alt()
  expect(all).toMatch(/Done in 13s, 4 actions/)
  expect(all).toMatch(new RegExp(`${CREW} left after 0s, 1 action`))

  await ui.press({ key: 'log-issues' })
  const issues = await alt()
  expect(issues).toMatch(/✕ Ran npm test \(failed\)/)
  expect(issues).not.toMatch(/Read 2 files/)
  expect((await ui.find({ key: 'log-issues' }))?.text).toBe('▸ Issues')

  await ui.press({ key: 'log-agents' })
  expect(await alt()).toMatch(new RegExp(`(${CREW}) left.*\\1 arrived to find the auth code`))

  // Three more prompts make fourteen lines under All: twelve show until "Show all",
  // which sits with the filters.
  for (const t of ['t2', 't3', 't4']) {
    await $.turn.start({ text: `more ${t}`, turnId: t })
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: t, reason: 'answer' })
  }
  await ui.press({ key: 'log-all' })
  expect((await ui.find({ key: 'log-more' }))?.text).toBe('▾ Show all 14')
  expect(await alt()).not.toMatch(/You asked: "Add a session log/)
  await ui.press({ key: 'log-more' })
  expect((await ui.find({ key: 'log-more' }))?.text).toBe('▴ Show fewer')
  expect(await alt()).toMatch(/You asked: "Add a session log with filters"$/)
  await ui.unmount()
})

test('a full context window asks for a fresh session and makes the main worker yawn', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  let percent = 40
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: percent * 2000, percent }, rateLimits: [] } }))
  mock.clock(on, { now: 1_000_000 })
  // With context insights switched off, the header says it itself.
  mock.store(on, { pinned: 'luna', switches: { context: false } })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })

  let term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await term.find({ type: 'Text', text: /Fresh session/ })).toBeUndefined()
  await term.unmount()

  percent = 74
  await $.turn.start({ text: 'more', turnId: 't2' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })

  term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /Fresh session/ }))?.text).toBe('Fresh session recommended, context 74% full')
  await term.unmount()
  const desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const head = await svgBy(desk, /^Luna/)
  expect(String(head?.props.alt)).toMatch(/Fresh session recommended, context 74% full/)
  expect(String(head?.props.source)).toMatch(/FRESH SESSION RECOMMENDED/)
  expect(String((await svgBy(desk, /^Pixel office/))?.props.source)).toMatch(/class="yw"/)
  await desk.unmount()
})

test('a subagent row opens its transcript, and the pane leads back', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [{ id: 'a1', type: 'Explore', description: 'Find the auth code', status: 'running' } as never] }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  const views: unknown[] = []
  on('ui.view', (_, e) => {
    views.push(e)
    return { value: {} }
  })
  mock.clock(on, { now: 1_000_000 })
  mock.store(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'look', turnId: 's1', agentId: 'a1' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ key: 'open-a1' }))?.text).toMatch(new RegExp(`^Open ${CREW}$`))
  expect(await ui.find({ key: 'open-main' })).toBeUndefined()
  await ui.press({ key: 'open-a1' })
  expect(views).toEqual([{ agentId: 'a1' }])
  await ui.unmount()

  const viewing = await $.ui.mount({ ...PANE, props: { ...PANE.props, view: { agentId: 'a1' } }, surface: 'desktop' })
  expect(await viewing.find({ key: 'open-a1' })).toBeUndefined()
  await viewing.press({ key: 'open-main' })
  expect(views[1]).toEqual({})
  await viewing.unmount()
})

test('the ETA never dips to zero as a step nears its estimate, then jumps back up', async () => {
  const steps = stampSteps([], [step('Look around', 'in_progress')], 0)
  const learned = { look: 4 * MIN }
  const left = [2.9, 3, 3.5, 3.9, 4, 4.1, 6].map(m => paceOf(steps, m * MIN, learned).leftMs!)
  expect(Math.min(...left)).toBeGreaterThanOrEqual(MIN)
})
