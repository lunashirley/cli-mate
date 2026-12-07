import { expect, mock, test } from 'claude-code/testing'

import type { Agent } from '../types'
import { doingOf, callOf, noteOf, progressive, testSummary } from '../hooks/log'
import { activityOf, isTestRun, mixAfter, NO_MIX, officeSvg, sessionKindOf, skyOf } from '../hooks/office'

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

const agent = (patch: Partial<Agent> = {}): Agent => ({
  id: 'main', name: 'Luna', detail: '', isMain: true, isResident: true, look: 0, seat: 0, place: 'desk', from: 'desk',
  activity: 'thinking', tool: null, target: null, doing: '', calls: [], movedAt: 0, startedAt: 0, since: 0, tools: 0,
  touched: [], reads: 0, failKey: '', failed: '', failsInRow: 0, failAt: 0, doneAt: 0, lastMs: null, ...patch,
})

test('each kind of call gets its own activity', async () => {
  const of = (tool: string, input: Record<string, unknown> = {}) => activityOf(tool, input)
  expect([
    of('Grep'), of('Read'), of('WebSearch'), of('mcp__x__hubspot_get_crm_objects'), of('mcp__x__slack_send_message'),
    of('Bash', { command: 'npx vitest run' }), of('Bash', { command: 'ls', description: 'Run the plugin tests' }),
    of('Bash', { command: 'git commit', description: 'Commit the new tests' }), of('Agent'), of('SendMessage'), of('Edit'),
  ]).toEqual(['searching', 'reading', 'browsing', 'querying', 'messaging', 'testing', 'testing', 'running', 'delegating', 'messaging', 'typing'])
  expect(isTestRun('Bash', { command: 'claude plugin test .' })).toBe(true)
  expect(callOf('Bash', { command: 'pytest -q' })?.verb).toBe('TEST')
})

test('a test run says what it found, in a few words', async () => {
  expect(testSummary('Tests: 2 failed, 12 passed, 14 total', true)).toEqual({ isPassed: false, summary: '2 failed, 12 passed' })
  expect(testSummary('14 passed in 0.31s', false)).toEqual({ isPassed: true, summary: '14 passed' })
  expect(testSummary('==== 1 failed, 3 passed ====', false).isPassed).toBe(false)
  expect(testSummary('exit 1', true)).toEqual({ isPassed: false, summary: '' })
})

test('the crew rows say what each one is up to, in plain words', async () => {
  expect(['Run the plugin tests', 'Type-check the mod', 'Make the zip', 'Stop the server', 'Copy it', 'Checks it'].map(progressive))
    .toEqual(['Running the plugin tests', 'Type-checking the mod', 'Making the zip', 'Stopping the server', 'Copying it', 'Checks it'])
  const doing = (tool: string, input: Record<string, unknown>) => doingOf(callOf(tool, input)!)
  expect(doing('Edit', { file_path: '/a/log.ts' })).toBe('Editing log.ts')
  expect(doing('Agent', { subagent_type: 'Explore', description: 'Find the auth code' })).toBe('Handing "Find the auth code" to Explore')
  expect(doing('AskUserQuestion', { questions: [{ question: 'Which one?' }] })).toBe('Asking you: "Which one?"')

  expect(noteOf(agent({ activity: 'typing', doing: 'Editing hud.ts', touched: ['a.ts', 'b.ts', 'hud.ts'] }), 0)).toBe('Editing hud.ts, file 3 this turn')
  expect(noteOf(agent({ activity: 'reading', doing: 'Reading a.ts', reads: 6 }), 0)).toBe('Reading a.ts, 6 looked at so far')
  expect(noteOf(agent({ activity: 'thinking', failed: 'Tests failing (2 failed)', failsInRow: 1 }), 0)).toBe('Tests failing (2 failed), working out a fix')
  expect(noteOf(agent({ activity: 'thinking', failed: 'Tests failing', failsInRow: 3 }), 0)).toBe('Tests failing, 3 tries in a row. May be stuck')
  expect(noteOf(agent({ activity: 'thinking', since: 0 }), 12_000)).toBe('Thinking it through, 12s')
  expect(noteOf(agent({ activity: 'idle', lastMs: 312_000, tools: 23, touched: ['a.ts'] }), 0)).toBe('Last turn 5m 12s, 23 actions, 1 file changed')
})

test('the window follows the clock, and the whiteboard follows the session', async () => {
  expect([5, 7, 12, 19, 23].map(h => skyOf(h).isNight)).toEqual([true, false, false, false, true])
  const main = agent({ activity: 'idle', place: 'lounge', from: 'lounge' })
  const night = officeSvg([main], 1000, 400, 10, { hour: 23 })
  const noon = officeSvg([main], 1000, 400, 10, { hour: 12 })
  // Stars twinkle only at night, and night dims the room.
  expect(night).toMatch(/class="tw"/)
  expect(noon).not.toMatch(/class="tw"/)
  expect(night).toMatch(/fill="#0A1024"/)

  let mix = NO_MIX
  expect(sessionKindOf(mix)).toBe('chat')
  mix = mixAfter(mix, 'WebSearch', { query: 'pixel art' })
  expect(sessionKindOf(mix)).toBe('research')
  mix = mixAfter(mixAfter(mix, 'Edit', { file_path: 'a.ts' }), 'Bash', { command: 'npm test' })
  expect(sessionKindOf(mix)).toBe('code')
  expect(sessionKindOf(mixAfter(NO_MIX, 'Write', { file_path: 'notes.md' }))).toBe('writing')
  expect(sessionKindOf(mixAfter(NO_MIX, 'mcp__x__chartmogul_mrr_metrics', {}))).toBe('code')
  expect(sessionKindOf(mixAfter(NO_MIX, 'mcp__x__chartmogul_get_mrr', {}))).toBe('data')
  // Different pictures for different kinds.
  expect(officeSvg([main], 1000, 400, 10, { kind: 'research' })).not.toBe(officeSvg([main], 1000, 400, 10, { kind: 'data' }))
})

test('effects run for a few seconds after what set them off, then stop', async () => {
  const failed = agent({ activity: 'thinking', failAt: 10_000, since: 10_000 })
  expect(officeSvg([failed], 11_000, 400)).toMatch(/animation:flash 4\.0s linear -1\.00s both/)
  expect(officeSvg([failed], 15_000, 400)).not.toMatch(/animation:flash/)
  const done = agent({ activity: 'idle', place: 'lounge', from: 'desk', movedAt: 20_000, doneAt: 20_000 })
  expect(officeSvg([done], 21_000, 400)).toMatch(/animation:cheer/)
  expect(officeSvg([done], 30_000, 400)).not.toMatch(/animation:cheer/)
  // Long thinking shows a cloud; a paper plane flies while delegating; the paper stack grows.
  expect(officeSvg([agent({ since: 0 })], 5000, 400)).toMatch(/fill="#FFF7E6" d="M24 31h7/)
  expect(officeSvg([agent({ activity: 'delegating' })], 0, 400)).toMatch(/class="pl"/)
  const stack = (n: number) => (officeSvg([agent({ activity: 'typing', touched: Array.from({ length: n }, (_, i) => `f${i}`) })], 0, 400).match(/fill="#E2DED3"/g) ?? []).length
  expect(stack(4)).toBeGreaterThan(stack(1))
})

test('a failing test run, a fix and a pass read as a story in the crew row and the log', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  let failing = 4
  on('tool.call', (_, e) => {
    if (e.tool !== 'Bash') return { result: {} }
    failing -= 1
    return failing > 0 ? { isError: true, result: 'x', text: `Tests: ${failing} failed, 10 passed` } : { result: {}, text: '14 passed' }
  })
  mock.clock(on, { now: 1_000_000 })
  mock.store(on, { pinned: 'luna' })

  const row = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const text = (await ui.find({ type: 'Text', text: /^. Luna/ }))?.text ?? ''
    await ui.unmount()
    return text
  }
  const log = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const all = (await ui.findAll({ type: 'Svg' })).map(el => String(el.props.alt)).find(a => a.startsWith('Session log')) ?? ''
    await ui.unmount()
    return all
  }

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'fix the tests', turnId: 't1' })
  const runTests = () => $.tool.call({ tool: 'Bash', command: 'npm test', description: 'Run the tests' })
  await runTests()
  expect(await row()).toBe('· Luna: thinking · Tests failing (3 failed, 10 passed), working out a fix')
  await $.tool.call({ tool: 'Edit', file_path: '/src/log.ts', old_string: 'a', new_string: 'b' })
  await runTests()
  await runTests()
  expect(await row()).toMatch(/Tests failing \(1 failed, 10 passed\), 3 tries in a row\. May be stuck$/)
  expect(await log()).toMatch(/Tests failed 3 times in a row \(may be stuck\)/)
  await runTests()
  expect(await row()).toBe('· Luna: thinking · Deciding the next move')
  expect(await log()).toMatch(/^Session log: \d\d:\d\d:\d\d Tests pass again \(14 passed, after 3 failed runs\)/)
  expect(await log()).toMatch(/Ran tests 2 times: 1 failed, 10 passed/)
})

test('a compaction sends the main worker to wipe the whiteboard, then back', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  let percent = 82
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: percent * 2000, percent }, rateLimits: [] } }))
  const clock = mock.clock(on, { now: 1_000_000 })
  mock.store(on, { pinned: 'luna' })
  const row = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const text = (await ui.find({ type: 'Text', text: /^. Luna/ }))?.text ?? ''
    await ui.unmount()
    return text
  }
  const turn = async (id: string) => {
    await $.turn.start({ text: 'go', turnId: id })
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: id, reason: 'answer' })
  }

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await turn('t1')
  expect(await row()).toMatch(/^· Luna: on a coffee break/)
  // The meter drops from 82% to 30%: the conversation was compacted.
  percent = 30
  await turn('t2')
  expect(await row()).toBe('· Luna: tidying up notes · Tidying up notes to free up memory')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const alts = (await ui.findAll({ type: 'Svg' })).map(el => String(el.props.alt))
  await ui.unmount()
  expect(alts.find(a => a.startsWith('Session log'))).toMatch(/Tidied up notes to free up memory \(context 82% to 30%\)/)
  // Ten seconds later, back to the lounge.
  await clock.advance(11_000)
  expect(await row()).toMatch(/^· Luna: on a coffee break/)
})
