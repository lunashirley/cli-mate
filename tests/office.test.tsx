import { expect, mock, test } from 'claude-code/testing'

import { PERSONAS, ART, BOARD_ART, crewFor } from '../hooks/office'
import { planAfter } from '../hooks/plan'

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
    bodyColumns: 60,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

test('every sprite is a rectangle coloured by its palette', async () => {
  for (const [name, rows, palette] of [...ART, ...BOARD_ART]) {
    const width = rows[0]?.length ?? 0
    for (const row of rows) {
      expect(`${name}: ${row.length}`).toBe(`${name}: ${width}`)
      for (const ch of row) {
        if (ch !== '.') expect(`${name}: ${ch} ${palette[ch] !== undefined}`).toBe(`${name}: ${ch} true`)
      }
    }
  }
})

test('the task list follows update_plan, TodoWrite and the Task tools', async () => {
  const items = [
    { content: 'Look around', status: 'in_progress' },
    { content: 'Build it', status: 'pending' },
    { content: 'Test it', status: 'pending' },
  ]
  let steps = planAfter([], 'mcp__ccd_turn__update_plan', { items }) ?? []
  expect(steps.map(s => s.status).join(' ')).toBe('in_progress pending pending')
  steps = planAfter(steps, 'mcp__ccd_turn__update_plan', { advance: true }) ?? []
  expect(steps.map(s => s.status).join(' ')).toBe('completed in_progress pending')
  steps = planAfter(steps, 'mcp__ccd_turn__update_plan', { done: [2], start: 3 }) ?? []
  expect(steps.map(s => s.status).join(' ')).toBe('completed completed in_progress')
  steps = planAfter(steps, 'mcp__ccd_turn__wrap_up', { recap: 'done' }) ?? []
  expect(steps.every(s => s.status === 'completed')).toBe(true)
  expect(planAfter(steps, 'Bash', { command: 'ls' })).toBeUndefined()

  const todos = planAfter([], 'TodoWrite', { todos: [{ content: 'Run tests', status: 'in_progress', activeForm: 'Running tests' }] }) ?? []
  expect(todos[0]?.doing).toBe('Running tests')

  let tasks = planAfter([], 'TaskCreate', { subject: 'Ship', description: '' }) ?? []
  tasks = planAfter(tasks, 'TaskUpdate', { taskId: '1', status: 'completed' }) ?? []
  expect(tasks[0]?.status).toBe('completed')
})

test('the main worker writes at the desk during a turn, with the task line up in the terminal, then takes a coffee break', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  mock.clock(on, { now: 1_000_000 })
  // A pinned persona runs the office.
  mock.store(on, { pinned: 'luna' })
  // Draw while the Edit runs: the hook beneath holds the call open.
  on('tool.call', async (_, e) => {
    if (e.tool !== 'Edit') return { result: {} }
    for (const surface of ['desktop', 'terminal'] as const) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect((await ui.find({ type: 'Text', text: /Crew|Luna/ }))?.text).toMatch(/Crew|writing/)
      if (surface === 'desktop') expect(await ui.find({ type: 'Svg' })).toBeDefined()
      if (surface === 'terminal') expect((await ui.find({ type: 'Text', text: /Luna: writing/ }))?.text).toMatch(/a\.ts/)
      await ui.unmount()
      // The task line shows in the terminal; the desktop app keeps the list in its sidebar.
      const band = await $.ui.mount({ ...BAND, surface })
      if (surface === 'terminal') expect((await band.find({ type: 'Text', text: /1\/2|0\/2/ }))?.text).toMatch(/Build it/)
      else expect((await band.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
      await band.unmount()
    }
    return { result: {} }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await $.tool.call({
    tool: 'mcp__ccd_turn__update_plan',
    items: [{ content: 'Look around', status: 'completed' }, { content: 'Build it', status: 'in_progress' }],
  })
  await $.tool.call({ tool: 'Edit', file_path: '/src/a.ts', old_string: 'a', new_string: 'b' })
  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'Done.' })
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Luna/ }))?.text).toMatch(/coffee break/)
  await ui.unmount()
  // With the list done and the turn over, the task line steps aside for the engine.
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await band.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await band.unmount()
})

test('a subagent gets a desk while it works, then heads out into the finished list', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [{ id: 'a1', type: 'Explore', description: 'Find the auth code', status: 'running' } as never] }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', () => ({ result: {} }))
  mock.clock(on, { now: 1_000_000 })
  mock.store(on)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'look', turnId: 's1', agentId: 'a1' })

  // In walks someone from the crew, not "Explore", and never the one running the office.
  const working = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const rows = (await working.findAll({ type: 'Text', text: /: / })).map(el => String(el.text))
  const sub = rows.find(r => r.includes('On it: find the auth code')) ?? ''
  const name = PERSONAS.find(p => sub.startsWith(`· ${p.name}: thinking`))?.name
  expect(name).toBeDefined()
  expect(rows.filter(r => r.startsWith(`· ${name}:`)).length).toBe(1)
  await working.unmount()

  // An engine fork no list names gets no desk.
  await $.turn.start({ text: '', turnId: 's2', agentId: 'compaction-fork' })
  await $.tool.call({ tool: 'Grep', pattern: 'auth', agentId: 'a1' })
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 's1', agentId: 'a1', reason: 'answer' })

  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await after.find({ type: 'Text', text: /compaction-fork/ })).toBeUndefined()
  const before = (await after.findAll({ type: 'Svg' })).length
  await after.press({ key: 'done' })
  expect((await after.find({ key: 'done' }))?.text).toBe('▾ Finished · 1')
  // Header, office, crew, and now the finished list.
  expect((await after.findAll({ type: 'Svg' })).length).toBe(before + 1)
  await after.unmount()
})

test('subagents are the crew: someone new each, the same one for the same id, spare looks once all are in', async () => {
  const everyone = PERSONAS.map(p => p.look)
  const first = crewFor('a1', [everyone[0]!])
  expect(first).toBeDefined()
  expect(first!.look).not.toBe(everyone[0])
  expect(crewFor('a1', [everyone[0]!])).toEqual(first)
  const second = crewFor('a2', [everyone[0]!, first!.look])
  expect(second!.look).not.toBe(first!.look)
  expect(crewFor('a3', everyone)).toBeUndefined()
  expect(PERSONAS.map(p => p.name)).toContain('Luna')
})

test('parallel calls: the desk shows the long call still running, not the quick one that ended first', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  mock.clock(on, { now: 1_000_000 })
  mock.store(on, { pinned: 'luna' })
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  on('tool.call', async (_, e) => {
    if (e.tool === 'Bash') await held
    return { result: {} }
  })
  const row = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const text = String((await ui.find({ type: 'Text', text: /Luna:/ }))?.text)
    await ui.unmount()
    return text
  }

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'hi', turnId: 't1' })
  const bash = $.tool.call({ tool: 'Bash', command: 'npm run build', description: 'Build the bundle' })
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', items: [{ content: 'Build it', status: 'in_progress' }] })
  expect(await row()).toMatch(/running a command · Building the bundle/)
  await $.tool.call({ tool: 'Read', file_path: '/src/a.ts' })
  expect(await row()).toMatch(/running a command · Building the bundle/)
  release()
  await bash
  expect(await row()).toMatch(/Luna: thinking/)
})

test('a call waiting on you shows until you answer; one the classifier allows never does', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  const clock = mock.clock(on, { now: 1_000_000 })
  mock.store(on, { pinned: 'luna' })
  // The harness settles a real call itself; the test drives each step by hand
  // against the call it holds open, as the engine would around a person's answer.
  let isDriving = false
  on('tool.check', () => ({ decision: isDriving ? 'ask' : 'allow' }))
  on('tool.judge', () => ({ decision: 'allow' }))
  let release = () => {}
  let heldId = ''
  on('tool.run', async (_, e) => {
    if (isDriving) return { result: {} }
    heldId = e.tool_use_id
    await new Promise<void>(r => (release = r))
    return { result: {} }
  })
  const look = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const row = String((await ui.find({ type: 'Text', text: /Luna:/ }))?.text)
    const asked = (await ui.findAll({ type: 'Text', text: /Asked your OK/ })).length
    await ui.unmount()
    return { row, asked }
  }
  const hold = async (command: string, description: string) => {
    const call = $.tool.call({ tool: 'Bash', command, description })
    while (heldId === '') await Promise.resolve()
    const id = heldId
    heldId = ''
    return { call, step: { tool: 'Bash', input: { command, description }, tool_use_id: id }, id }
  }

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'hi', turnId: 't1' })

  const deploy = await hold('npm run deploy', 'Deploy the site')
  isDriving = true
  await $.tool.check(deploy.step)
  await clock.advance(1000)
  expect(await look()).toEqual({ row: '! Luna: waiting for you · Needs your OK to deploy the site', asked: 1 })
  // You say yes: the call runs, and the desk says so at once.
  await $.tool.run({ tool: 'Bash', command: 'npm run deploy', description: 'Deploy the site', tool_use_id: deploy.id })
  isDriving = false
  expect((await look()).row).toMatch(/Luna: running a command · Deploying the site/)
  release()
  await deploy.call

  const list = await hold('ls', 'List the files')
  isDriving = true
  await $.tool.check(list.step)
  // Auto mode: the classifier takes the ask up at once, and allows it.
  await $.tool.judge(list.step)
  isDriving = false
  await clock.advance(1000)
  expect(await look()).toEqual({ row: '· Luna: running a command · Listing the files', asked: 1 })
  release()
  await list.call
})
