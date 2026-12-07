import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Agent, Allowance, Call, Done, Sign, Feature, FreshLine, Learned, LogEntry, Mix, OfficeSettings, Place, Step, View } from '../types'
import {
  allowanceWords,
  bandText,
  clockOf,
  contextWords,
  headerHeight,
  headerSvg,
  logAlt,
  logHeight,
  logShown,
  logSvg,
  rosterHeight,
  rosterSvg,
  tagOf,
  vitalsAlt,
  vitalsHeight,
  vitalsSvg,
} from './hud'
import {
  callOf,
  doingOf,
  doOf,
  failedOf,
  FILTERS,
  firstLine,
  isPlumbing,
  type Line,
  lineOf,
  LOG_SHOWN,
  logAdd,
  logFail,
  logNote,
  logText,
  noteOf,
  plural,
  stepLines,
  STUCK_AT,
  testSummary,
  took,
} from './log'
import {
  PERSONAS,
  ABUGO_SIGN,
  ACTIVITY_LABEL,
  activityOf,
  CREW_LOOKS,
  crewFor,
  hashOf,
  isPresent,
  isTestRun,
  isTired,
  mixAfter,
  NO_MIX,
  officeAlt,
  officeSvg,
  type Persona,
  personaById,
  randomPersona,
  SCENE_H,
  SCENE_W,
  SEATS,
  SIGN_TEXT_MAX,
  sessionKindOf,
  targetOf,
  tidy,
} from './office'
import { isPlanDone, learnFrom, planAfter, stampSteps } from './plan'
import {
  allowanceAfter,
  allowanceView,
  breakdownWords,
  contextView,
  DEFAULTS,
  FEATURES,
  featuresOf,
  freshLineOf,
  lineLabel,
  NEWS,
  NEWS_TEXT,
  NO_READING,
  parseLine,
  pushEnd,
  switchesOf,
  tiredAtOf,
} from './usage'

const PANE = 'cli-mate'
const MAIN = 'main'
// Change a tag when its value's fields change: it declines what an earlier
// version stored, which outlives a reload.
const agents = atom({ plugin: 'cli-mate', key: 'agents' } as const, [] as Agent[], { shape: 'agents-6' })
const history = atom({ plugin: 'cli-mate', key: 'history' } as const, [] as Done[], { shape: 'history-1' })
const plan = atom({ plugin: 'cli-mate', key: 'plan' } as const, [] as Step[], { shape: 'plan-2' })
const view = atom(
  { plugin: 'cli-mate', key: 'view' } as const,
  { isDoneOpen: false, logFilter: 'all', isLogOpen: false } as View,
  { shape: 'view-4' },
)
const log = atom({ plugin: 'cli-mate', key: 'log' } as const, [] as LogEntry[], { shape: 'log-2' })
const tick = atom({ plugin: 'cli-mate', key: 'tick' } as const, 0)
const contextFill = atom({ plugin: 'cli-mate', key: 'context' } as const, NO_READING, { shape: 'reading-1' })
const ends = atom({ plugin: 'cli-mate', key: 'ends' } as const, [] as number[], { shape: 'ends-1' })
const breakdown = atom({ plugin: 'cli-mate', key: 'breakdown' } as const, '')
const limits = atom({ plugin: 'cli-mate', key: 'limits' } as const, [] as Allowance[], { shape: 'limits-1' })
const settings = atom({ plugin: 'cli-mate', key: 'settings' } as const, DEFAULTS, { shape: 'settings-6' })
const autoOpened = atom({ plugin: 'cli-mate', key: 'autoOpened' } as const, false)
const sessionPersona = atom({ plugin: 'cli-mate', key: 'persona' } as const, '')
const mix = atom({ plugin: 'cli-mate', key: 'mix' } as const, NO_MIX, { shape: 'mix-1' })
const plaque = atom({ plugin: 'cli-mate', key: 'sign' } as const, ABUGO_SIGN as Sign, { shape: 'sign-1' })
const learned = atom({ plugin: 'cli-mate', key: 'learned' } as const, {} as Learned, { shape: 'learned-1' })

const NEON = '#FF8A4C'
const RED = '#FF2E63'
const TEAL = '#3FC1C9'
const ALERT = '#FFD23F'

const HISTORY_MAX = 12

type Patch = (a: Agent, others: readonly Agent[]) => Agent

// A stable spare look per subagent id, for when the whole crew is already in.
const lookFor = (id: string) => 1 + (hashOf(id) % CREW_LOOKS)

// A number in [0, 1) from the engine's crypto, which the sandbox provides.
const roll = () => {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32
  } catch {
    return Math.random()
  }
}

// This session's persona: the one the person pinned with /office persona <name>,
// else a new face from the crew each session, never last session's. Drawn once at the
// session's start and kept in its state, so a reload keeps it too.
const personaOf = async ($: EngineInterface): Promise<Persona> => {
  const current = personaById(await read($, sessionPersona))
  if (current !== undefined) return current
  const pinned = personaById(await $.store.get('pinned'))
  const drawn = pinned ?? randomPersona(roll(), String((await $.store.get('last')) ?? ''))
  if (pinned === undefined) await $.store.set('last', drawn.id)
  await update($, sessionPersona, () => drawn.id)
  return drawn
}

const usePersona = async ($: EngineInterface, p: Persona) => {
  await update($, sessionPersona, () => p.id)
  await wearPersona($, p)
}

const wearPersona = async ($: EngineInterface, p: Persona) =>
  change($, MAIN, await $.clock.now(), a => ({ ...a, name: p.name, look: p.look }), true)

const PERSONA_HELP = `Keep one in every session: /office persona <${PERSONAS.map(p => p.id).join('|')}>. Back to a new face each session: /office persona random.`

const freeSeat = (others: readonly Agent[]) => {
  for (let seat = 1; seat < SEATS; seat += 1) {
    if (!others.some(a => a.seat === seat && a.place !== 'door')) return seat
  }
  return -1
}

const walkTo = (a: Agent, place: Place, now: number): Agent =>
  a.place === place ? a : { ...a, from: a.place, place, movedAt: now }

// The desk shows the newest call waiting on the person, else the newest still
// running, else thinking. Parallel calls end in any order, so the one that ends
// is taken out, not assumed last.
const showing = (a: Agent, calls: readonly Call[], now: number): Agent => {
  const top = [...calls].reverse().find(c => c.isWaiting) ?? calls[calls.length - 1]
  if (top === undefined) return { ...a, calls: [], activity: 'thinking', tool: null, target: null, doing: '', since: now }
  const shown = { ...a, calls: [...calls], tool: top.tool, target: top.target, since: top.since }
  return top.isWaiting ? { ...shown, activity: 'waiting', doing: top.ask } : { ...shown, activity: top.activity, doing: top.doing }
}

// A call's words for when it waits on the person. A question or a plan to
// approve says itself what it waits on, and is on the log as ASK already.
const asksOf = (tool: string, input: Readonly<Record<string, unknown>>) => {
  const call = callOf(tool, input)
  const what = call === undefined ? `use ${tool}` : doOf(call)
  return call?.verb === 'ASK' ? { ask: doingOf(call), permit: '' } : { ask: `Needs your OK to ${what}`, permit: what }
}

const heldCall = async ($: EngineInterface, id: string, callId: string | undefined) =>
  (await read($, agents)).find(a => a.id === id)?.calls.find(c => c.id === callId)

// Whether a running call waits on the person.
const askFor = async ($: EngineInterface, agentId: string | undefined, callId: string | undefined, isWaiting: boolean) => {
  const id = agentId ?? MAIN
  const held = await heldCall($, id, callId)
  if (held === undefined || held.isWaiting === isWaiting) return
  const now = await $.clock.now()
  await change($, id, now, a => showing(a, a.calls.map(c => (c.id === callId ? { ...c, isWaiting } : c)), now), false)
}

// The log hears of an ask once, and only while the call still waits on the person.
const logAsk = async ($: EngineInterface, agentId: string | undefined, callId: string | undefined) => {
  const id = agentId ?? MAIN
  const held = await heldCall($, id, callId)
  if (held === undefined || !held.isWaiting || held.isAsked) return
  const now = await $.clock.now()
  await change($, id, now, a => ({ ...a, calls: a.calls.map(c => (c.id === callId ? { ...c, isAsked: true } : c)) }), false)
  if (held.permit !== '') await addLog($, lineOf(now, 'PERMIT', 'ask', held.permit, { tone: 'wait', who: await nameOf($, id) }))
}

// How long an ask waits before the log hears of it: in auto mode the classifier
// takes it up within that, and only an ask of its own reaches the person.
const ASK_LOG_MS = 500

// To the agent's desk, finding one first when it has none (or gave it up leaving).
const toDesk = (a: Agent, others: readonly Agent[], now: number): Agent => {
  const seat = a.isMain ? 0 : a.seat >= 0 && a.place !== 'door' ? a.seat : freeSeat(others)
  return walkTo({ ...a, seat }, 'desk', now)
}

const newAgent = async ($: EngineInterface, id: string): Promise<Agent | undefined> => {
  const base = {
    activity: 'idle', tool: null, target: null, doing: '', calls: [] as Call[], movedAt: 0, startedAt: 0, since: 0,
    tools: 0, touched: [] as string[], reads: 0, failKey: '', failed: '', failsInRow: 0, failAt: 0, doneAt: 0, lastMs: null,
  } as const
  if (id === MAIN) {
    const p = await personaOf($)
    return { ...base, id, name: p.name, detail: '', isMain: true, isResident: true, look: p.look, seat: 0, place: 'lounge', from: 'lounge' }
  }
  // Engine forks (compaction, memory) carry ids no list names: they get no desk.
  const info = (await $.agent.list()).find(one => one.id === id)
  if (info === undefined) return undefined
  // Someone from the crew walks in: never the main worker or anyone already here.
  const taken = [(await personaOf($)).look, ...(await read($, agents)).map(a => a.look)]
  const crew = crewFor(id, taken)
  return {
    ...base,
    id,
    name: crew?.name ?? info.name ?? info.type,
    detail: info.description,
    isMain: false,
    isResident: info.teammateId !== undefined,
    look: crew?.look ?? lookFor(id),
    seat: -1,
    place: 'door',
    from: 'door',
  }
}

// Applies `patch` to the agent, creating it first when `isCreating` and it is new.
const change = async ($: EngineInterface, id: string, now: number, patch: Patch, isCreating: boolean) => {
  const known = (await read($, agents)).some(a => a.id === id)
  const fresh = known || !isCreating ? undefined : await newAgent($, id)
  if (!known && fresh === undefined) return
  await update($, agents, prev => {
    const list = tidy(prev, now)
    const current = list.find(a => a.id === id) ?? fresh
    if (current === undefined) return list
    const others = list.filter(a => a.id !== id)
    return [...others, patch(current, others)]
  })
}

const openPane = ($: EngineInterface) => $.ui.open({ id: PANE, title: 'Office' })

const setView = ($: EngineInterface, fn: (v: View) => View) => update($, view, fn)

// Puts a line on the log; resolves the seq of the line it landed in.
const addLog = async ($: EngineInterface, line: Line) => {
  let seq = 0
  await update($, log, prev => {
    const next = logAdd(prev, line)
    seq = next[0]?.seq ?? 0
    return next
  })
  return seq
}

const nameOf = async ($: EngineInterface, id: string) => (id === MAIN ? '' : (await read($, agents)).find(a => a.id === id)?.name ?? '')


// A fill this much lower than the last reading means the conversation was just
// compacted. Read off the meter, not the compaction event: that event passes
// over installed plugins where an organization manages Claude Code.
const COMPACT_DROP = 20
// How long the main worker stays at the whiteboard, walk there included.
const TIDY_MS = 10_000

// The main worker goes to wipe the whiteboard, and the log says why.
const tidyUp = async ($: EngineInterface, was: number, pct: number) => {
  const now = await $.clock.now()
  await change($, MAIN, now, a => (a.place === 'door' ? a : { ...walkTo(a, 'board', now), activity: 'tidying', tool: null, target: null, doing: '', since: now }), false)
  await addLog($, lineOf(now, 'NOTE', 'other', 'Tidied up notes to free up memory', { tone: 'dim', note: `context ${was}% to ${pct}%` }))
}

// Back from the whiteboard to wherever they came from, once done wiping.
const backFromBoard = async ($: EngineInterface, now: number) => {
  if (!(await read($, agents)).some(a => a.isMain && a.activity === 'tidying')) return
  await change($, MAIN, now, a => {
    if (a.activity !== 'tidying' || now - a.since < TIDY_MS) return a
    const back = a.from === 'desk' ? 'desk' : 'lounge'
    return { ...walkTo(a, back, now), activity: back === 'desk' ? 'thinking' : 'idle', since: now }
  }, false)
}

// The context window's fill and the allowance windows, each written only when
// it moved: the pane redraws on them. `isEnd`: a message just finished, so its
// figures join the ones the messages-left estimates average over.
const readContext = async ($: EngineInterface, isEnd = false) => {
  try {
    const { context, rateLimits } = await $.session.usage()
    const pct = context.percent ?? (context.tokens !== undefined && context.window > 0 ? Math.round((context.tokens / context.window) * 100) : -1)
    const was = await read($, contextFill)
    const now = { percent: pct, tokens: context.tokens ?? 0, window: context.window }
    if (now.percent !== was.percent || now.tokens !== was.tokens || now.window !== was.window) await update($, contextFill, () => now)
    if (was.percent >= 0 && pct >= 0 && was.percent - pct >= COMPACT_DROP) await tidyUp($, was.percent, pct)
    if (isEnd && pct >= 0) await update($, ends, list => pushEnd(list, now.tokens))
    const before = await read($, limits)
    const after = allowanceAfter(before, rateLimits, isEnd)
    if (JSON.stringify(after) !== JSON.stringify(before)) await update($, limits, () => after)
  } catch {
    // A host that keeps no usage: the mug stays as it was.
  }
}

// What fills the context, for the gauge's hover text: a free local estimate,
// read once a message ends and only while the gauge is on.
const readBreakdown = async ($: EngineInterface) => {
  try {
    const words = breakdownWords((await $.session.usage({ breakdown: 'summary' })).context.breakdown?.categories ?? [])
    await update($, breakdown, () => words)
  } catch {
    // No breakdown: the gauge has no hover text.
  }
}

// A switch flipped: in the session's state for the pane, and in the store as
// a change from the default, so a later version's new default still reaches
// everyone who never touched that switch.
const setFeature = async ($: EngineInterface, f: Feature, isOn: boolean) => {
  await update($, settings, s => ({ ...s, features: { ...s.features, [f]: isOn } }))
  await $.store.set('switches', { ...switchesOf(await $.store.get('switches')), [f]: isOn })
}

// "default" clears the kept line rather than keeping today's default value, so
// the line follows the default when it moves.
const setLine = async ($: EngineInterface, line: FreshLine, isDefault: boolean) => {
  await update($, settings, s => ({ ...s, line }))
  if (isDefault) await $.store.delete('line')
  else await $.store.set('line', line)
}

// The plaque as the store kept it, or the default for anything else.
const signOf = (kept: unknown): Sign => {
  const k = typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {}
  if (k.kind === 'text' && typeof k.text === 'string' && k.text.trim() !== '') return { kind: 'text', text: k.text.slice(0, SIGN_TEXT_MAX) }
  if (k.kind === 'image' && typeof k.href === 'string' && k.href.startsWith('data:image/')) return { kind: 'image', href: k.href }
  return ABUGO_SIGN
}

const IMAGE_TYPES: Readonly<Record<string, string>> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }
// The whole office drawing may hold 128k characters, so a logo stays small.
const SIGN_MAX_BYTES = 32 * 1024
const SIGN_HELP = `Put your own on the plaque: /office sign path/to/logo.png (or .svg, .jpg; up to ${SIGN_MAX_BYTES / 1024} KB), /office sign Your words (up to ${SIGN_TEXT_MAX} characters). Back to the ABUGO one: /office sign default.`

const setSign = async ($: EngineInterface, s: Sign) => {
  await update($, plaque, () => s)
  if (s.kind === 'abugo') await $.store.delete('sign')
  else await $.store.set('sign', s)
}

// /office sign [default | <image path> | <words>]
const signCommand = async ($: EngineInterface, raw: string) => {
  const arg = raw.trim().replace(/^(["'])(.*)\1$/, '$2').trim()
  if (arg === '') {
    const s = await read($, plaque)
    const now = s.kind === 'abugo' ? 'the ABUGO wordmark' : s.kind === 'text' ? `"${s.text}"` : 'your image'
    return `The plaque shows ${now}. ${SIGN_HELP}`
  }
  if (/^(default|abugo|reset)$/i.test(arg)) {
    await setSign($, ABUGO_SIGN)
    return 'The plaque shows the ABUGO wordmark again.'
  }
  const ext = /\.([a-z]+)$/i.exec(arg)?.[1]?.toLowerCase()
  const mime = ext === undefined ? undefined : IMAGE_TYPES[ext]
  if (mime !== undefined) {
    let base64: string
    try {
      base64 = (await $.fs.read(arg, { as: 'bytes', length: SIGN_MAX_BYTES + 1 })).base64
    } catch {
      return `Could not read ${arg}. ${SIGN_HELP}`
    }
    if (Math.floor((base64.length * 3) / 4) > SIGN_MAX_BYTES) return `${arg} is over ${SIGN_MAX_BYTES / 1024} KB. A small PNG or SVG fits.`
    await setSign($, { kind: 'image', href: `data:${mime};base64,${base64}` })
    return 'Your image is on the plaque now, in every session.'
  }
  const text = arg.slice(0, SIGN_TEXT_MAX)
  await setSign($, { kind: 'text', text })
  return `The plaque says "${text}" now, in every session.${arg.length > SIGN_TEXT_MAX ? ` (Cut to ${SIGN_TEXT_MAX} characters.)` : ''}`
}

const FEATURES_HELP = 'Switch one: /office features sofa off (or on). Move the fresh-session line: /office features line 400k (or 60%, or default).'

const featuresText = (s: OfficeSettings) =>
  `${FEATURES.map(([f, name]) => `${name}: ${s.features[f] ? 'on' : 'off'}`).join('. ')}. Fresh-session line: ${lineLabel(s.line)}. ${FEATURES_HELP}`

// /office features [name] [on|off], or /office features line <70%|400k|default>.
const featuresCommand = async ($: EngineInterface, name: string | undefined, value: string | undefined) => {
  const s = await read($, settings)
  if (name === undefined || name === '') return featuresText(s)
  if (name === 'line') {
    if (value === undefined || value === '') return `Fresh-session line: ${lineLabel(s.line)}. ${FEATURES_HELP}`
    const line = parseLine(value)
    if (line === undefined) return `"${value}" is not a line. Try 60%, 400k or default.`
    await setLine($, line, value.trim().toLowerCase() === 'default')
    return `Fresh-session line set to ${lineLabel(line)}. The mug, the header and the context gauge follow it.`
  }
  const feature = FEATURES.find(([f]) => f === name)
  if (feature === undefined) return `No feature called "${name}". ${featuresText(s)}`
  const [f, label] = feature
  if (value === undefined || value === '') return `${label}: ${s.features[f] ? 'on' : 'off'}.`
  if (value !== 'on' && value !== 'off') return `Say on or off: /office features ${f} on.`
  await setFeature($, f, value === 'on')
  return `${label} ${value}.`
}

// The task line shows while a task list is open, or done but the turn still runs.
const isBandUp = (steps: readonly Step[], main: Agent | undefined) =>
  steps.length > 0 && (!isPlanDone(steps) || main?.place === 'desk')

const paneWidth = (columns: number | undefined) => Math.max(240, Math.min(900, (columns || 40) * 8 - 8))

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const persona = await personaOf($)
    await $.command.register({
      name: 'office',
      description: `Show or hide the pixel office where ${persona.name} and the subagents work; "persona" picks who runs it`,
      argumentHint: '[features [<name> on|off]|persona <name>|random|sign <image|words|default>]',
    })
    await wearPersona($, persona)
    const keptSign = signOf(await $.store.get('sign'))
    await update($, plaque, () => keptSign)
    const switches = switchesOf(await $.store.get('switches'))
    const keptLine = await $.store.get('line')
    await update($, settings, () => ({ features: featuresOf(switches), line: freshLineOf(keptLine) }))
    const pace = await $.store.get('pace')
    if (typeof pace === 'object' && pace !== null) await update($, learned, () => pace as Learned)
    // Elapsed times move once a second while anyone works; nothing ticks at rest.
    // The context fill is read on the same beat while busy, every 10s at rest.
    $.clock.every(1000, () => {
      void (async () => {
        const at = await $.clock.now()
        await backFromBoard($, at)
        const busy = (await read($, agents)).some(a => a.activity !== 'idle' && isPresent(a, at))
        if (busy) await update($, tick, () => at)
        if (busy || Math.floor(at / 1000) % 10 === 0) await readContext($)
      })()
    })
    return started
  })

  on('command.run', { command: 'office' }, async ($, e) => {
    const [verb, name, value] = e.args.trim().split(/\s+/)
    if (verb === 'sign') return { text: await signCommand($, e.args.trim().slice(verb.length)) }
    if (verb === 'features') return { text: await featuresCommand($, name?.toLowerCase(), value?.toLowerCase()) }
    if (verb === 'persona') {
      const current = await personaOf($)
      if (name === undefined || name === '') return { text: `${current.name} runs the office. ${PERSONA_HELP}` }
      if (name.toLowerCase() === 'random') {
        const next = randomPersona(roll(), current.id)
        await $.store.delete('pinned')
        await $.store.set('last', next.id)
        await usePersona($, next)
        return { text: `${next.name} runs the office now. A new face every session from here on.` }
      }
      const next = personaById(name)
      if (next === undefined) return { text: `No persona called "${name}". ${PERSONA_HELP}` }
      await $.store.set('pinned', next.id)
      await usePersona($, next)
      return { text: `${next.name} runs the office now, in every session.` }
    }
    if ((await $.ui.panes()).some(p => p.id === PANE)) {
      await $.ui.close({ id: PANE })
      return { text: 'Office closed.' }
    }
    await openPane($)
    return { text: 'Office opened.' }
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      await update($, agents, prev => prev.filter(a => a.isMain).map((a): Agent => ({ ...a, activity: 'idle', tool: null, target: null, doing: '', calls: [], place: 'lounge', from: 'lounge', movedAt: 0 })))
      await update($, plan, () => [])
      await update($, history, () => [])
      await update($, log, () => [])
      await update($, mix, () => NO_MIX)
      await update($, contextFill, () => NO_READING)
      await update($, ends, () => [])
      await update($, breakdown, () => '')
    }
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    const started = await next(e)
    const now = await $.clock.now()
    const id = e.agentId ?? MAIN
    const before = (await read($, agents)).find(a => a.id === id)
    await change($, id, now, (a, others) => ({
      ...toDesk(a, others, now),
      activity: 'thinking',
      tool: null,
      target: null,
      doing: '',
      calls: [],
      startedAt: now,
      since: now,
      tools: 0,
      touched: [],
      reads: 0,
      failKey: '',
      failed: '',
      failsInRow: 0,
    }), true)
    if (e.agentId !== undefined && (before === undefined || before.place === 'door')) {
      // Logged once the agent has a desk: engine forks get neither.
      const joined = (await read($, agents)).find(a => a.id === id)
      if (joined !== undefined) await addLog($, lineOf(now, 'JOIN', 'agent', joined.name, { note: firstLine(joined.detail, 50) }))
    }
    if (e.agentId === undefined) {
      if (e.text.trim() !== '') await addLog($, lineOf(now, 'PROMPT', 'prompt', `"${firstLine(e.text.replace(/\s+/g, ' '), 60)}"`))
      // A finished list makes way for the next one.
      await update($, plan, steps => (isPlanDone(steps) ? [] : steps))
      // The office opens by itself once per session, at the first prompt.
      if (!(await read($, autoOpened))) {
        await update($, autoOpened, () => true)
        void openPane($)
        // Once after an update: what is new, and how to switch it.
        if ((await $.store.get('news')) !== NEWS) {
          await $.store.set('news', NEWS)
          $.ui.toast(NEWS_TEXT)
        }
      }
    }
    return started
  })

  on('tool.call', async ($, e, next) => {
    const id = e.agentId ?? MAIN
    const tool = String(e.tool)
    const input = e as unknown as Readonly<Record<string, unknown>>
    const now = await $.clock.now()
    if (e.agentId === undefined) {
      const before = await read($, plan)
      const after = planAfter(before, tool, input)
      if (after !== undefined) {
        const steps = stampSteps(before, after, now)
        await update($, plan, () => steps)
        for (const line of stepLines(before, steps, now)) await addLog($, line)
        // Steps that just finished teach the ETA how long such steps take, for later sessions too.
        const finished = steps.filter(s => s.status === 'completed' && s.doneAt === now)
        if (finished.length > 0) {
          await update($, learned, prev => learnFrom(prev, finished))
          await $.store.set('pace', await read($, learned))
        }
      }
    }
    if (isPlumbing(tool)) return next(e)
    const line = callOf(tool, input, now, await nameOf($, id))
    // What counts as the same call when it fails again: any test run, else the verb and target.
    const key = line === undefined ? '' : line.verb === 'TEST' ? 'TEST' : `${line.verb} ${line.target}`
    const call: Call = {
      id: e.tool_use_id, activity: activityOf(tool, input), tool, target: targetOf(input), doing: line === undefined ? '' : doingOf(line), since: now,
      ...asksOf(tool, input), isWaiting: false, isAsked: false,
    }
    await change($, id, now, (a, others) => ({
      ...showing(toDesk(a, others, now), [...a.calls.filter(c => c.id !== call.id), call], now),
      tools: a.tools + 1,
      touched: line?.kind === 'change' && line.target !== '' && !a.touched.includes(line.target) ? [...a.touched, line.target].slice(-20) : a.touched,
      reads: line?.kind === 'read' ? a.reads + 1 : a.reads,
    }), true)
    await update($, mix, m => mixAfter(m, tool, input))
    const seq = line === undefined ? 0 : await addLog($, line)
    const ran = await next(e)
    const end = await $.clock.now()
    // A test run fails on an error, or on output that counts failures.
    const test = isTestRun(tool, input) ? testSummary(ran.text ?? '', ran.isError === true) : undefined
    const hasFailed = ran.isError === true || test?.isPassed === false
    if (seq > 0 && hasFailed) await update($, log, list => logFail(list, seq))
    if (seq > 0 && test?.summary) await update($, log, list => logNote(list, seq, test.summary))
    const was = (await read($, agents)).find(a => a.id === id)
    await change($, id, end, a => {
      const back = a.calls.some(c => c.id === e.tool_use_id) ? showing(a, a.calls.filter(c => c.id !== e.tool_use_id), end) : a
      if (line === undefined) return back
      if (hasFailed) return { ...back, failKey: key, failed: failedOf(line, test?.summary), failsInRow: a.failKey === key ? a.failsInRow + 1 : 1, failAt: end }
      return a.failKey === key ? { ...back, failKey: '', failed: '', failsInRow: 0 } : back
    }, false)
    // How trouble goes, on the log: stuck on one thing, or past it.
    if (line !== undefined && was !== undefined && was.failKey === key) {
      const who = await nameOf($, id)
      if (hasFailed && was.failsInRow + 1 === STUCK_AT) {
        const what = line.verb === 'TEST' ? 'Tests failed' : `"${firstLine(doOf(line), 40)}" failed`
        await addLog($, lineOf(end, 'NOTE', 'other', `${what} ${STUCK_AT} times in a row`, { tone: 'wait', who, note: 'may be stuck' }))
      }
      if (!hasFailed && test !== undefined && was.failsInRow > 0) {
        await addLog($, lineOf(end, 'NOTE', 'other', 'Tests pass again', { tone: 'done', who, note: `${test.summary || 'all green'}, after ${plural(was.failsInRow, 'failed run')}` }))
      }
    }
    return ran
  }).catch(($, e, next) => next(e))

  // Whether a call waits on the person, read off the permission decision rather
  // than the PermissionRequest event, which a managed plugin may keep to itself.
  // An ask goes to the mode's decider: in auto mode the classifier (tool.judge)
  // settles it first, and only its own ask reaches the person.
  on('tool.check', async ($, e, next) => {
    const verdict = await next(e)
    if (verdict.decision === 'ask') {
      await askFor($, e.agentId, e.tool_use_id, true)
      void $.clock.sleep(ASK_LOG_MS).then(() => logAsk($, e.agentId, e.tool_use_id)).catch(() => {})
    }
    return verdict
  }).catch(($, e, next) => next(e))

  on('tool.judge', async ($, e, next) => {
    await askFor($, e.agentId, e.tool_use_id, false)
    const verdict = await next(e)
    if (verdict.decision === 'ask') {
      await askFor($, e.agentId, e.tool_use_id, true)
      await logAsk($, e.agentId, e.tool_use_id)
    }
    return verdict
  }).catch(($, e, next) => next(e))

  // Allowed and about to run: an approved ask stops showing now, not when the call ends.
  on('tool.run', async ($, e, next) => {
    await askFor($, e.agentId, e.tool_use_id, false)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    const now = await $.clock.now()
    const id = e.agentId ?? MAIN
    const before = (await read($, agents)).find(a => a.id === id)
    await change($, id, now, a => ({
      ...walkTo(a, a.isResident ? 'lounge' : 'door', now),
      activity: a.isResident ? 'idle' : 'leaving',
      tool: null,
      target: null,
      doing: '',
      calls: [],
      since: now,
      doneAt: now,
      lastMs: now - a.startedAt,
    }), false)
    if (before !== undefined && !before.isResident) {
      const record: Done = { id, name: before.name, detail: before.detail, look: before.look, ms: now - before.startedAt, tools: before.tools, endedAt: now }
      await update($, history, list => [record, ...list.filter(d => d.id !== id)].slice(0, HISTORY_MAX))
      await addLog($, lineOf(now, 'EXIT', 'agent', before.name, { tone: 'done', note: `${took(record.ms)}, ${plural(record.tools, 'action')}` }))
    }
    if (before !== undefined && before.isMain) {
      const files = before.touched.length > 0 ? `, ${plural(before.touched.length, 'file')} changed` : ''
      const spent = `${took(now - before.startedAt)}, ${plural(before.tools, 'action')}${files}`
      await addLog($, e.isAborted ? lineOf(now, 'HALT', 'turn', spent, { tone: 'dim' }) : lineOf(now, 'TURN', 'turn', spent, { tone: 'done' }))
      await readContext($, true)
      const { features } = await read($, settings)
      if (features.context) await readBreakdown($)
    }
    return done
  })

  // A line of the task list above the prompt, in the terminal only: the desktop
  // app keeps the list in its own sidebar.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.hasSurvey) return next(e)
    const steps = await read($, plan)
    const main = (await read($, agents)).find(a => a.isMain)
    if (!isBandUp(steps, main)) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const below = await next(e)
    return (
      <Box flexDirection="column">
        <Text color={NEON} wrap="truncate-end">
          {bandText(steps)}
        </Text>
        {below}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    await read($, tick)
    const now = await $.clock.now()
    const list = (await read($, agents)).filter(a => isPresent(a, now))
    const main = list.find(a => a.isMain)
    const crew = [...list].sort((a, b) => (a.isMain ? -1 : b.isMain ? 1 : a.seat - b.seat))
    const steps = await read($, plan)
    const done = await read($, history)
    const v = await read($, view)
    const entries = await read($, log)
    const reading = await read($, contextFill)
    const ctx = reading.percent
    const opted = await read($, settings)
    const tiredAt = tiredAtOf(opted.line, reading.window)
    const ctxView = opted.features.context ? contextView(reading, await read($, ends), opted.line) : undefined
    const allowView = opted.features.allowance ? allowanceView(await read($, limits), now) : undefined
    // The context panel says it when on, so the header leaves it out.
    const isTiredHere = ctxView === undefined && isTired(ctx, tiredAt)
    const kind = sessionKindOf(await read($, mix))
    const pace = await read($, learned)
    const { all, shown } = logShown(entries, v.logFilter, v.isLogOpen)

    const toggleDone = (
      <Button key="done" plain label={`${v.isDoneOpen ? '▾' : '▸'} Finished · ${done.length}`} onPress={() => setView($, prev => ({ ...prev, isDoneOpen: !prev.isDoneOpen }))} />
    )
    // A subagent's transcript in the main view; works only from the person's own press.
    const show = (agentId?: string) => () =>
      void $.ui.view(agentId === undefined ? {} : { agentId }).then(r => (r.deny ? $.ui.toast(r.deny) : undefined))
    const viewed = e.props.view?.agentId
    const opens = [
      ...(viewed !== undefined ? [<Button key="open-main" plain dimColor label={`Back to ${main?.name ?? 'main'}`} onPress={show()} />] : []),
      ...crew.filter(a => !a.isMain && a.id !== viewed).map(a => <Button key={`open-${a.id}`} plain dimColor label={`Open ${a.name}`} onPress={show(a.id)} />),
    ]
    const filters = FILTERS.map(([f, label]) => (
      <Button key={`log-${f}`} plain dimColor={v.logFilter !== f} label={v.logFilter === f ? `▸ ${label}` : label} onPress={() => setView($, prev => ({ ...prev, logFilter: f }))} />
    ))
    // Sits with the filters above the log, where it shows without scrolling.
    if (all.length > LOG_SHOWN) {
      filters.push(
        <Button key="log-more" plain label={v.isLogOpen ? '▴ Show fewer' : `▾ Show all ${all.length}`} onPress={() => setView($, prev => ({ ...prev, isLogOpen: !prev.isLogOpen }))} />,
      )
    }
    const fresh = `Fresh session recommended, context ${ctx}% full`
    if (e.surface !== 'terminal' && 'Svg' in ui) {
      const { Svg } = ui
      const W = paneWidth(e.props.bodyColumns)
      const working = crew.filter(a => a.activity !== 'idle').length
      const who = main?.name ?? 'Main'
      const headAlt = (steps.length ? `${who}'s tasks: ${bandText(steps)}` : `${who}: ${tagOf(main?.activity ?? 'idle')}`) + (isTiredHere ? `. ${fresh}` : '')
      const headCtx = ctxView === undefined ? ctx : -1
      return (
        <Box flexDirection="column" gap={1}>
          <Svg key="head" source={headerSvg(W, steps, main, headCtx, now, pace, tiredAt)} alt={headAlt} width={W} height={headerHeight(steps, headCtx, tiredAt)} />
          {(ctxView !== undefined || allowView !== undefined) && (
            <Svg key="vitals" source={vitalsSvg(W, ctxView, allowView, await read($, breakdown))} alt={vitalsAlt(ctxView, allowView)} width={W} height={vitalsHeight(ctxView, allowView)} isInteractive />
          )}
          <Svg key="office" source={officeSvg(list, now, W, ctx, { steps, kind, tiredAt, sofa: opted.features.sofa, sign: await read($, plaque) })} alt={officeAlt(list, now)} width={W} height={Math.round((W * SCENE_H) / SCENE_W)} />
          <Text dimColor>
            Crew · {crew.length}
            {working > 0 ? ` · ${working} working` : ''}
          </Text>
          <Svg key="crew" source={rosterSvg(W, crew.map(agent => ({ agent })), now)} alt={officeAlt(list, now)} width={W} height={rosterHeight(crew.length)} />
          {opens.length > 0 && (
            <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
              {opens}
            </Box>
          )}
          {done.length > 0 && toggleDone}
          {v.isDoneOpen && done.length > 0 && (
            <Svg key="finished" source={rosterSvg(W, done.map(d => ({ done: d })), now)} alt={`Finished: ${done.map(d => `${d.name} in ${clockOf(d.ms)}`).join(', ')}`} width={W} height={rosterHeight(done.length)} />
          )}
          <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
            {filters}
          </Box>
          <Svg key="log" source={logSvg(W, entries, v.logFilter, v.isLogOpen)} alt={logAlt(shown)} width={W} height={logHeight(shown.length)} />
        </Box>
      )
    }
    return (
      <Box flexDirection="column">
        {steps.length > 0 && <Text color={NEON}>{bandText(steps)}</Text>}
        {isTiredHere && <Text color={ALERT}>{fresh}</Text>}
        {ctxView !== undefined && <Text color={ctxView.isPast ? ALERT : undefined}>{contextWords(ctxView)}</Text>}
        {allowView !== undefined && allowanceWords(allowView).map(line => <Text wrap="truncate-end">{line}</Text>)}
        {crew.map(a => (
          <Text dimColor={a.activity === 'idle'} wrap="truncate-end">
            {a.activity === 'waiting' ? '! ' : '· '}
            {a.name}: {ACTIVITY_LABEL[a.activity]} · {noteOf(a, now)}
          </Text>
        ))}
        {opens.length > 0 && (
          <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
            {opens}
          </Box>
        )}
        {done.length > 0 && toggleDone}
        {v.isDoneOpen && done.map(d => <Text dimColor>✓ {d.name} · {clockOf(d.ms)} · {d.tools} calls</Text>)}
        {entries.length > 0 && (
          <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
            {filters}
          </Box>
        )}
        {shown.map(l => (
          <Text color={l.fails > 0 ? RED : l.tone === 'wait' ? ALERT : l.tone === 'done' ? TEAL : undefined} dimColor={l.tone === 'dim'} wrap="truncate-end">
            {logText(l)}
          </Text>
        ))}
      </Box>
    )
  })
}
