import { expect, mock, test } from 'claude-code/testing'

import { PERSONAS, ART, randomPersona } from '../hooks/office'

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

const CREW = new Set(PERSONAS.map(p => p.name))

test('the random draw covers the whole crew of 15, and rerolls to someone new', async () => {
  expect(PERSONAS.length).toBe(15)
  const drawn = new Set(PERSONAS.map((_, i) => randomPersona((i + 0.5) / PERSONAS.length).name))
  expect([...drawn].sort()).toEqual([...CREW].sort())
  for (const p of PERSONAS) expect(randomPersona(0.5, p.id).id === p.id).toBe(false)
  expect(ART.some(([name]) => name.startsWith('GEAR_'))).toBe(true)
})

test('each session draws a new face; /office persona pins one, random unpins', async ($, on) => {
  on('command.register', () => ({ value: { command: 'office' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  mock.clock(on, { now: 1_000_000 })
  // Last session had Honza.
  const kept: Record<string, unknown> = { last: 'honza' }
  on('store.get', (_, e) => ({ value: kept[e.key] }))
  on('store.set', (_, e) => {
    kept[e.key] = e.value
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    delete kept[e.key]
    return { value: undefined }
  })

  const office = async (args: string) =>
    (await $.command.run({ command: 'office', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })).text

  const term = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const row = (await ui.find({ type: 'Text', text: /: on a coffee break/ }))?.text ?? ''
    await ui.unmount()
    return row
  }

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // Someone new: never last session's face.
  const first = String(kept.last)
  const name = PERSONAS.find(p => p.id === first)?.name ?? ''
  expect(CREW.has(name)).toBe(true)
  expect(first).not.toBe('honza')
  expect(await term()).toMatch(new RegExp(`^· ${name}: on a coffee break`))

  // A reload within the session keeps the same face.
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await term()).toMatch(new RegExp(`^· ${name}: on a coffee break`))

  expect(await office('persona')).toMatch(new RegExp(`^${name} runs the office\\. Keep one in every session`))
  expect(await office('persona Pavel')).toBe('Pavel runs the office now, in every session.')
  expect(kept.pinned).toBe('pavel')
  expect(await term()).toMatch(/^· Pavel: on a coffee break/)
  // Accents optional: "eliska" finds Eliška.
  expect(await office('persona eliska')).toBe('Eliška runs the office now, in every session.')

  const unpinned = await office('persona random')
  expect(unpinned).toMatch(/A new face every session from here on\.$/)
  expect(kept.pinned).toBeUndefined()
  expect(await office('persona bob')).toMatch(/^No persona called "bob"/)
})
