// The session log: what happened, newest first, one verb and target a line.
// Pure, like plan.ts: register.tsx feeds it events, hud.ts draws it.
import type { Agent, LogEntry, LogFilter, LogKind, LogTone, Step } from '../types'
import { ACTIVITY_LABEL, isTestRun, MCP_READ, mcpName, targetOf } from './office'

export const LOG_MAX = 200
// Lines shown before "Show all".
export const LOG_SHOWN = 12
// Names a folded line keeps; the count goes on past them.
const TARGETS_MAX = 6

type Input = Readonly<Record<string, unknown>>

// A line before it lands in the log, where it may fold into the line on top.
export type Line = { at: number; verb: string; kind: LogKind; tone: LogTone; target: string; who: string; note: string }

export const lineOf = (at: number, verb: string, kind: LogKind, target: string, extra: Partial<Line> = {}): Line =>
  ({ at, verb, kind, tone: 'plain', target, who: '', note: '', ...extra })

const str = (input: Input, k: string) => (typeof input[k] === 'string' ? (input[k] as string).trim() : '')

// The first line of `s`, cut to `max` characters.
export const firstLine = (s: string, max = 60) => {
  const one = (s.trim().split('\n')[0] ?? '').trim()
  return one.length > max ? `${one.slice(0, max - 1)}…` : one
}

const base = (p: string) => p.split(/[\\/]/).pop() || p
const quoted = (s: string) => (s ? `"${firstLine(s, 40)}"` : '')
const hostOf = (url: string) => /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url)?.[1] ?? firstLine(url, 40)

const questionOf = (input: Input) => {
  const first: unknown = Array.isArray(input.questions) ? input.questions[0] : undefined
  const q = typeof first === 'object' && first !== null ? (first as Record<string, unknown>).question : undefined
  return typeof q === 'string' ? q : ''
}

// The task-list tools show up as their steps instead; tool search is plumbing.
const SKIPPED = /(^|__)(update_plan|wrap_up)$|^(TodoWrite|TaskCreate|TaskUpdate|TaskList|TaskGet|ToolSearch)$/

// Bookkeeping calls: no log line, and no say in what the desk shows.
export const isPlumbing = (tool: string) => SKIPPED.test(tool)

// How a tool call reads in the log, or undefined for a call it leaves out.
export const callOf = (tool: string, input: Input, at = 0, who = ''): Line | undefined => {
  if (SKIPPED.test(tool)) return undefined
  const line = (verb: string, kind: LogKind, target: string, extra: Partial<Line> = {}) => lineOf(at, verb, kind, target, { who, ...extra })
  const file = base(str(input, 'file_path') || str(input, 'notebook_path'))
  switch (tool) {
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return line('EDIT', 'change', file)
    case 'Write':
      return line('WRITE', 'change', file)
    case 'Read':
    case 'NotebookRead':
      return line('READ', 'read', file)
    case 'Grep':
    case 'Glob':
      return line('SCAN', 'read', quoted(str(input, 'pattern')))
    case 'LS':
      return line('SCAN', 'read', base(str(input, 'path')))
    case 'WebFetch':
      return line('FETCH', 'read', hostOf(str(input, 'url')))
    case 'WebSearch':
      return line('SEARCH', 'read', quoted(str(input, 'query')))
    case 'Bash':
    case 'PowerShell':
      // The call's own description says it in words ("Run the plugin tests"); else the command.
      return line(isTestRun(tool, input) ? 'TEST' : 'EXEC', 'command', firstLine(str(input, 'description'), 60) || `run ${firstLine(str(input, 'command'), 50)}`)
    case 'Agent':
    case 'Task':
      return line('DELEGATE', 'agent', str(input, 'subagent_type') || 'agent', { note: firstLine(str(input, 'description'), 50) })
    case 'SendMessage':
      return line('MESSAGE', 'agent', str(input, 'to'))
    case 'Skill':
      return line('SKILL', 'command', str(input, 'skill'))
    case 'AskUserQuestion':
      return line('ASK', 'ask', quoted(questionOf(input)), { tone: 'wait' })
    case 'ExitPlanMode':
      return line('ASK', 'ask', 'plan', { tone: 'wait' })
  }
  const mcp = mcpName(tool)
  if (mcp !== undefined) return MCP_READ.test(mcp) ? line('QUERY', 'read', mcp) : line('CALL', 'command', mcp)
  return line('RUN', 'command', tool, { note: targetOf(input) ?? '' })
}

// Lines that always stand alone: a prompt, a turn's end, a subagent's coming
// and going, a note on how the session goes.
const SOLO = new Set(['PROMPT', 'TURN', 'HALT', 'JOIN', 'EXIT', 'NOTE'])

// The log with `l` on top, folded into the top line when it repeats its verb.
export const logAdd = (list: readonly LogEntry[], l: Line): LogEntry[] => {
  const top = list[0]
  if (top !== undefined && !SOLO.has(l.verb) && top.verb === l.verb && top.who === l.who && top.kind === l.kind) {
    const isNew = l.target !== '' && !top.targets.includes(l.target) && top.targets.length < TARGETS_MAX
    return [{ ...top, count: top.count + 1, targets: isNew ? [...top.targets, l.target] : top.targets, note: '' }, ...list.slice(1)]
  }
  const entry: LogEntry = {
    seq: (top?.seq ?? 0) + 1,
    at: l.at,
    verb: l.verb,
    kind: l.kind,
    tone: l.tone,
    targets: l.target === '' ? [] : [l.target],
    count: 1,
    fails: 0,
    who: l.who,
    note: l.note,
  }
  return [entry, ...list].slice(0, LOG_MAX)
}

// Counts a failed call against the line it landed in.
export const logFail = (list: readonly LogEntry[], seq: number): LogEntry[] =>
  list.map(e => (e.seq === seq ? { ...e, fails: e.fails + 1 } : e))

// Puts what a call came back with on its line: a test run's "14 passed".
export const logNote = (list: readonly LogEntry[], seq: number, note: string): LogEntry[] =>
  list.map(e => (e.seq === seq ? { ...e, note } : e))

// What a test run's output says, in a few words: "2 failed, 12 passed".
export const testSummary = (text: string, isError: boolean): { isPassed: boolean; summary: string } => {
  const num = (re: RegExp) => {
    const m = re.exec(text)
    return m === null ? null : Number(m[1])
  }
  const passed = num(/(\d+)\s+(?:tests?\s+)?pass(?:ed|es|ing)?\b/i) ?? num(/\bpass(?:ed)?:?\s+(\d+)/i)
  const failed = num(/(\d+)\s+(?:tests?\s+)?fail(?:ed|s|ing|ures?)?\b/i) ?? num(/\bfail(?:ed)?:?\s+(\d+)/i)
  const isPassed = !isError && (failed ?? 0) === 0
  // Empty when the output counts nothing: the line's colour says pass or fail.
  return { isPassed, summary: [failed ? `${failed} failed` : '', passed !== null ? `${passed} passed` : ''].filter(Boolean).join(', ') }
}

const pad2 = (n: number) => String(n).padStart(2, '0')

// The steps that started or finished between two versions of the task list,
// finished ones first, as the list moves on.
export const stepLines = (before: readonly Step[], after: readonly Step[], at: number): Line[] => {
  const was = new Map(before.map(s => [s.title, s.status]))
  const done: Line[] = []
  const started: Line[] = []
  after.forEach((s, i) => {
    const prev = was.get(s.title) ?? 'pending'
    if (s.status === prev) return
    const target = `${i + 1}: ${s.title}`
    if (s.status === 'completed') done.push(lineOf(at, 'DONE', 'step', target, { tone: 'done' }))
    if (s.status === 'in_progress') started.push(lineOf(at, 'START', 'step', target))
  })
  return [...done, ...started]
}

export const FILTERS: readonly (readonly [LogFilter, string])[] = [
  ['all', 'All'],
  ['changes', 'Changes'],
  ['commands', 'Commands'],
  ['agents', 'Agents'],
  ['issues', 'Issues'],
]

// Trouble: a failed call, anything that waited on the person, a stopped turn.
export const isIssue = (e: LogEntry) => e.fails > 0 || e.tone === 'wait' || e.verb === 'HALT'

export const logFiltered = (list: readonly LogEntry[], filter: LogFilter): LogEntry[] =>
  list.filter(e =>
    filter === 'all' ||
    (filter === 'changes' && e.kind === 'change') ||
    (filter === 'commands' && e.kind === 'command') ||
    (filter === 'agents' && e.kind === 'agent') ||
    (filter === 'issues' && isIssue(e)),
  )

// HH:MM:SS in the machine's time zone.
export const hms = (at: number) => {
  const d = new Date(at)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

// A duration as people say it: 42s, 5m 12s, 1h 05m.
export const took = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${pad2(s % 60)}s`
  return `${Math.floor(s / 3600)}h ${pad2(Math.floor((s % 3600) / 60))}m`
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const words = (name: string) => name.replace(/[_-]+/g, ' ')

const IRREGULAR: Readonly<Record<string, string>> = {
  run: 'ran', rerun: 'reran', read: 'read', reread: 'reread', write: 'wrote', rewrite: 'rewrote', overwrite: 'overwrote',
  find: 'found', make: 'made', get: 'got', take: 'took', build: 'built', rebuild: 'rebuilt', send: 'sent', set: 'set',
  put: 'put', do: 'did', redo: 'redid', undo: 'undid', go: 'went', begin: 'began', see: 'saw', give: 'gave',
  keep: 'kept', let: 'let', cut: 'cut', split: 'split', hold: 'held', leave: 'left', bring: 'brought', think: 'thought',
  draw: 'drew', redraw: 'redrew', know: 'knew', sit: 'sat', stand: 'stood', catch: 'caught', shut: 'shut', quit: 'quit',
  feed: 'fed', lead: 'led', spin: 'spun', seek: 'sought', choose: 'chose', throw: 'threw',
}

// One word of an imperative into the past: "run" to "ran", "type-check" to "type-checked".
const pastWord = (w: string): string => {
  const dash = w.lastIndexOf('-')
  if (dash > 0) return w.slice(0, dash + 1) + pastWord(w.slice(dash + 1))
  const lower = w.toLowerCase()
  const past = IRREGULAR[lower] ?? (
    lower.endsWith('e') ? `${lower}d`
      : /[^aeiou]y$/.test(lower) ? `${lower.slice(0, -1)}ied`
        : lower.length <= 4 && /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(lower) ? `${lower}${lower.slice(-1)}ed`
          : `${lower}ed`
  )
  return w.charAt(0) === w.charAt(0).toUpperCase() ? upperFirst(past) : past
}

// "Run the plugin tests" to "Ran the plugin tests". A phrase not led by a plain
// verb ("Checks…", "Listing…", "Updated…") stays as written.
export const pastTense = (phrase: string) => {
  const [first = '', ...rest] = phrase.split(' ')
  if (!/^[A-Za-z-]+$/.test(first) || /(ed|ing)$/i.test(first) || /[^s]s$/i.test(first)) return upperFirst(phrase)
  return upperFirst([pastWord(first), ...rest].join(' '))
}

// A folded line's names, task numbers stripped.
const names = (e: LogEntry) =>
  e.targets.map(t => t.replace(/^\d+: /, '')).join(', ') + (e.count > e.targets.length && e.targets.length >= TARGETS_MAX ? '…' : '')

// What a call asks to do, as "to …" finishes it: "edit office.ts".
export const doOf = (l: Pick<Line, 'verb' | 'target' | 'note'>): string => {
  const t = l.target
  switch (l.verb) {
    case 'EDIT': return `edit ${t}`
    case 'WRITE': return `write ${t}`
    case 'READ': return `read ${t}`
    case 'SCAN': return `search for ${t}`
    case 'FETCH': return `open a page on ${t}`
    case 'SEARCH': return `search the web for ${t}`
    case 'EXEC':
    case 'TEST': return lowerFirst(t)
    case 'DELEGATE': return l.note ? `have ${t} ${lowerFirst(l.note)}` : `call in ${t}`
    case 'MESSAGE': return `message ${t}`
    case 'SKILL': return `use the ${t} skill`
    case 'QUERY': return `look up ${words(t)}`
    case 'CALL': return `use ${words(t)}`
    default: return `use ${t}`
  }
}

// The line in plain words.
export const sentenceOf = (e: LogEntry): string => {
  const t = e.targets[0] ?? ''
  const n = e.count
  const many = n > 1
  switch (e.verb) {
    case 'PROMPT': return `You asked: ${t}`
    case 'TURN': return `Done in ${t}`
    case 'HALT': return `Stopped after ${t}`
    case 'JOIN': return `${t} arrived${e.note ? ` to ${lowerFirst(e.note)}` : ''}`
    case 'EXIT': return `${t} left after ${e.note}`
    case 'START': return many ? `Started ${n} tasks: ${names(e)}` : `Started task ${t}`
    case 'DONE': return many ? `Finished ${n} tasks: ${names(e)}` : `Finished task ${t}`
    case 'EDIT': return many ? `Edited ${plural(n, 'file')}: ${names(e)}` : `Edited ${t}`
    case 'WRITE': return many ? `Wrote ${plural(n, 'file')}: ${names(e)}` : `Wrote ${t}`
    case 'READ': return many ? `Read ${plural(n, 'file')}: ${names(e)}` : `Read ${t}`
    case 'SCAN': return many ? `Searched ${n} times: ${names(e)}` : `Searched for ${t}`
    case 'FETCH': return many ? `Opened ${plural(n, 'page')}: ${names(e)}` : `Opened a page on ${t}`
    case 'SEARCH': return many ? `Searched the web ${n} times: ${names(e)}` : `Searched the web for ${t}`
    case 'EXEC': return many ? `${pastTense(t)} and ${plural(n - 1, 'more command')}` : pastTense(t)
    case 'TEST': return (many ? `Ran tests ${n} times` : pastTense(t)) + (e.note ? `: ${e.note}` : '')
    case 'NOTE': return `${t}${e.note ? ` (${e.note})` : ''}`
    case 'DELEGATE': return many ? `Called in ${plural(n, 'helper')}: ${names(e)}` : e.note ? `Asked ${t} to ${lowerFirst(e.note)}` : `Called in ${t}`
    case 'MESSAGE': return many ? `Sent ${plural(n, 'message')}: ${names(e)}` : `Messaged ${t}`
    case 'SKILL': return many ? `Used ${plural(n, 'skill')}: ${names(e)}` : `Used the ${t} skill`
    case 'ASK': return t === 'plan' ? 'Asked you to approve the plan' : `Asked you: ${t}`
    case 'PERMIT': return many ? `Asked your OK ${n} times` : `Asked your OK to ${t}`
    case 'QUERY': return many ? `Looked things up ${n} times: ${words(names(e))}` : `Looked up ${words(t)}`
    case 'CALL': return many ? `Used ${plural(n, 'tool')}: ${words(names(e))}` : `Used ${words(t)}`
    default: return many ? `Used ${t} ${n} times` : `Used ${t}${e.note ? `: ${e.note}` : ''}`
  }
}

// How many of the line's calls failed, after the sentence.
export const failNote = (e: LogEntry) => (e.fails === 0 ? '' : e.count > 1 ? ` (${e.fails} failed)` : ' (failed)')

// The line as plain text, for the terminal and the Svg's alt.
export const logText = (e: LogEntry) =>
  `${hms(e.at)} ${e.fails > 0 ? '✕ ' : ''}${sentenceOf(e)}${failNote(e)}${e.who ? ` · ${e.who}` : ''}`

// --- The crew rows' notes: what each one is up to, in plain words -------------

// "Run the plugin tests" to "Running the plugin tests". A phrase not led by a
// plain verb stays as written, as in pastTense.
export const progressive = (phrase: string) => {
  const [first = '', ...rest] = phrase.split(' ')
  if (!/^[A-Za-z-]+$/.test(first) || /(ed|ing)$/i.test(first) || /[^s]s$/i.test(first)) return upperFirst(phrase)
  const ing = (w: string): string => {
    const dash = w.lastIndexOf('-')
    if (dash > 0) return w.slice(0, dash + 1) + ing(w.slice(dash + 1))
    const lower = w.toLowerCase()
    return lower.endsWith('ie') ? `${lower.slice(0, -2)}ying`
      : /[^aeoy]e$/.test(lower) ? `${lower.slice(0, -1)}ing`
        : lower.length <= 4 && /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(lower) ? `${lower}${lower.slice(-1)}ing`
          : `${lower}ing`
  }
  return upperFirst([ing(first), ...rest].join(' '))
}

// The call in hand as a crew row says it: "Editing log.ts".
export const doingOf = (l: Pick<Line, 'verb' | 'target' | 'note'>): string => {
  const t = l.target
  switch (l.verb) {
    case 'EDIT': return `Editing ${t}`
    case 'WRITE': return `Writing ${t}`
    case 'READ': return `Reading ${t}`
    case 'SCAN': return `Searching for ${t}`
    case 'FETCH': return `Reading a page on ${t}`
    case 'SEARCH': return `Searching the web for ${t}`
    case 'EXEC':
    case 'TEST': return progressive(t)
    case 'DELEGATE': return l.note ? `Handing "${l.note}" to ${t}` : `Calling in ${t}`
    case 'MESSAGE': return `Messaging ${t}`
    case 'SKILL': return `Using the ${t} skill`
    case 'ASK': return t === 'plan' ? 'Waiting for you to approve the plan' : `Asking you: ${t}`
    case 'QUERY': return `Looking up ${words(t)}`
    case 'CALL': return `Using ${words(t)}`
    default: return `Using ${t}`
  }
}

// What went wrong, for the row until the next call works: "Tests failing (2
// failed, 12 passed)", "Couldn't edit log.ts".
export const failedOf = (l: Pick<Line, 'verb' | 'target' | 'note'>, testNote = '') =>
  l.verb === 'TEST' ? `Tests failing${testNote ? ` (${testNote})` : ''}` : `Couldn't ${doOf(l)}`

// Thinking this long reads as thinking it through, not just between calls.
const LONG_THINK_MS = 3000
// This many failures in a row reads as stuck.
export const STUCK_AT = 3

// The crew row's note: the call in hand, with how the turn is going around it.
export const noteOf = (a: Agent, now: number): string => {
  switch (a.activity) {
    case 'idle':
      return a.lastMs === null
        ? 'Ready when you are'
        : `Last turn ${took(a.lastMs)}, ${plural(a.tools, 'action')}${a.touched.length > 0 ? `, ${plural(a.touched.length, 'file')} changed` : ''}`
    case 'leaving': return `Done: ${plural(a.tools, 'action')} in ${took(a.lastMs ?? 0)}`
    case 'tidying': return 'Tidying up notes to free up memory'
    case 'waiting': return a.doing || 'Needs your OK to go on'
    case 'thinking':
      if (a.failsInRow >= STUCK_AT) return `${a.failed}, ${a.failsInRow} tries in a row. May be stuck`
      if (a.failsInRow > 0) return `${a.failed}, working out a fix`
      if (now - a.since >= LONG_THINK_MS) return `Thinking it through, ${took(now - a.since)}`
      return a.isMain || !a.detail ? 'Deciding the next move' : `On it: ${lowerFirst(a.detail)}`
    default: {
      const doing = a.doing || upperFirst(ACTIVITY_LABEL[a.activity])
      if (a.activity === 'typing' && a.touched.length > 1) return `${doing}, file ${a.touched.length} this turn`
      if ((a.activity === 'reading' || a.activity === 'searching') && a.reads > 2) return `${doing}, ${a.reads} looked at so far`
      if (a.activity === 'testing' && a.failsInRow > 0) return `${doing}, try ${a.failsInRow + 1}`
      return doing
    }
  }
}
