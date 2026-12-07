// The numbers behind the vitals under the header: the switches, where
// the fresh-session line sits, how many messages fit before it and before each
// allowance window runs out, and where a window lands at its reset if use goes
// on as it has. Pure, like office.ts: the hooks read the engine, this does sums.
import type { Allowance, Feature, FreshLine, OfficeSettings, Reading } from '../types'
import { plural } from './log'
import { TIRED_AT } from './office'

// The switches, by name, and the one line each says about itself.
export const FEATURES: readonly (readonly [Feature, string, string])[] = [
  ['context', 'Context insights', 'Session fill, messages to a fresh start.'],
  ['allowance', 'Allowance insights', '5 h and weekly use, messages left, resets.'],
  ['sofa', 'Sofa breaks', 'Breaks on the sofa, where a colleague drops by.'],
]

// The version whose news the one-time notice tells, and the notice.
export const NEWS = '0.9.0'
export const NEWS_TEXT =
  'CLI Mate 0.9 (formerly pixel-agents): three new faces in the crew, and the plaque on the wall can carry your own logo or words (/office sign).'

export const DEFAULT_LINE: FreshLine = { unit: 'percent', value: TIRED_AT }
export const DEFAULTS: OfficeSettings = {
  features: { context: true, allowance: true, sofa: true },
  line: DEFAULT_LINE,
}
export const NO_READING: Reading = { percent: -1, tokens: 0, window: 0 }

// The smallest token line taken: anything less is a typo.
const MIN_TOKENS = 10_000

export type Switches = Partial<Record<Feature, boolean>>

// What the person changed, as the store kept it: known switches with a plain true or false.
export const switchesOf = (kept: unknown): Switches => {
  const k = typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {}
  return Object.fromEntries(FEATURES.flatMap(([f]) => (typeof k[f] === 'boolean' ? [[f, k[f]]] : []))) as Switches
}

// The switches in force: the defaults, then what the person changed.
export const featuresOf = (changed: Switches): OfficeSettings['features'] => ({ ...DEFAULTS.features, ...changed })

// The line as the store kept it, or the default for anything else.
export const freshLineOf = (kept: unknown): FreshLine => {
  const k = typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {}
  const value = typeof k.value === 'number' && Number.isFinite(k.value) ? k.value : NaN
  if (k.unit === 'percent' && value >= 1 && value <= 100) return { unit: 'percent', value }
  if (k.unit === 'tokens' && value >= MIN_TOKENS) return { unit: 'tokens', value: Math.round(value) }
  return DEFAULT_LINE
}

// The line as typed after /office features line: "70%", "400k", "1.2m",
// "400000", or "default". Undefined for anything else.
export const parseLine = (arg: string): FreshLine | undefined => {
  const s = arg.trim().toLowerCase()
  if (s === 'default') return DEFAULT_LINE
  const pct = /^(\d{1,3})\s*%$/.exec(s)
  if (pct) {
    const value = Number(pct[1])
    return value >= 1 && value <= 100 ? { unit: 'percent', value } : undefined
  }
  const tok = /^(\d+(?:\.\d+)?)\s*([km])?$/.exec(s)
  if (!tok) return undefined
  const value = Math.round(Number(tok[1]) * (tok[2] === 'k' ? 1e3 : tok[2] === 'm' ? 1e6 : 1))
  return value >= MIN_TOKENS ? { unit: 'tokens', value } : undefined
}

// Tokens as the gauge says them: "850", "352k", "1M", "1.2M".
export const tokensOf = (n: number) =>
  n < 1000 ? String(Math.round(n)) : n < 999_500 ? `${Math.round(n / 1000)}k` : `${Number((n / 1e6).toFixed(1))}M`

export const lineLabel = (line: FreshLine) => (line.unit === 'percent' ? `${line.value}%` : tokensOf(line.value))

// The line in tokens of this window; a token line past the window sits at its end.
export const lineTokens = (line: FreshLine, window: number) =>
  line.unit === 'percent' ? Math.round((window * line.value) / 100) : Math.min(line.value, window)

// The line as a percent of the window, for the mug and the header. A token
// line before the window is known falls back to the default.
export const tiredAtOf = (line: FreshLine, window: number) =>
  line.unit === 'percent' ? line.value : window > 0 ? Math.min(100, (line.value * 100) / window) : TIRED_AT

// How many message ends the estimates average over.
export const ENDS_KEPT = 6

export const pushEnd = (ends: readonly number[], value: number) => [...ends, value].slice(-ENDS_KEPT)

// What one recent message added, on average: the steps between message ends,
// leaving out drops (a compaction, a window's reset). Null before two ends.
export const perMessage = (ends: readonly number[]): number | null => {
  const steps = ends.slice(1).map((v, i) => v - ends[i]!).filter(d => d >= 0)
  return steps.length === 0 ? null : steps.reduce((a, b) => a + b, 0) / steps.length
}

// The gauge's colour by how full the window is, on the same marks as the
// global context guard (~/.claude/scripts/context-guard.py): from half full it
// proposes a fresh session, from three quarters it hands off. Independent of
// the fresh-session line, which stays each person's own.
export const CONTEXT_WARN_AT = 50
export const CONTEXT_BAD_AT = 75
export type Band = 'calm' | 'warn' | 'bad'
export const contextBand = (percent: number): Band =>
  percent >= CONTEXT_BAD_AT ? 'bad' : percent >= CONTEXT_WARN_AT ? 'warn' : 'calm'

export type ContextView = {
  isWaiting: boolean
  reading: Reading
  // The line in tokens, and as the scale labels it.
  at: number
  label: string
  isPast: boolean
  // Messages until the line; null before there is an average to go by.
  left: number | null
  insight: string
}

export const contextView = (reading: Reading, ends: readonly number[], line: FreshLine): ContextView => {
  const at = lineTokens(line, reading.window)
  const label = lineLabel(line)
  if (reading.percent < 0) return { isWaiting: true, reading, at, label, isPast: false, left: null, insight: 'waiting for first reading' }
  const isPast = at > 0 && reading.tokens >= at
  const per = perMessage(ends)
  const left = isPast ? 0 : per !== null && per > 0 ? Math.max(1, Math.ceil((at - reading.tokens) / per)) : null
  const insight = isPast ? 'Time for a fresh session' : left === null ? '' : `Fresh session in ~${plural(left, 'message')}`
  return { isWaiting: false, reading, at, label, isPast, left, insight }
}

const MINUTE = 60_000
const RUNS_OUT_STEP = 10 * MINUTE
const HOUR = 60 * MINUTE

// The windows the panel shows, by the kind the engine reports them under.
export const WINDOWS: readonly (readonly [string, string, number])[] = [
  ['five_hour', '5 h', 5 * HOUR],
  ['seven_day', 'Week', 7 * 24 * HOUR],
]

// A reset time that moved by more than this is a new window, not jitter.
const NEW_WINDOW_MS = 60_000

type RateLimit = { kind: string; percentUsed: number; resetsAt?: string }

// The windows after a reading: a new window starts its message ends over, and
// `isEnd` (a message just finished) adds this reading to them.
export const allowanceAfter = (prev: readonly Allowance[], rateLimits: readonly RateLimit[], isEnd: boolean): Allowance[] =>
  WINDOWS.flatMap(([kind]) => {
    const old = prev.find(a => a.kind === kind)
    const r = rateLimits.find(l => l.kind === kind)
    if (r === undefined) return old === undefined ? [] : [old]
    const resetsAt = Date.parse(r.resetsAt ?? '') || 0
    const isNew = old === undefined || Math.abs(old.resetsAt - resetsAt) > NEW_WINDOW_MS
    const ends = isNew ? [] : old.ends
    return [{ kind, used: r.percentUsed, resetsAt, ends: isEnd ? pushEnd(ends, r.percentUsed) : ends }]
  })

export type Tone = 'ok' | 'warn' | 'bad'

export type WindowView = {
  kind: string
  label: string
  used: number
  // Where use lands at the reset if it goes on as it has; null too early in the window to say.
  lands: number | null
  // When it runs out, if that is before the reset.
  runsOut: number | null
  tone: Tone
  messages: string
  resets: string
}

export type AllowanceView = { isWaiting: boolean; windows: WindowView[]; warning: string }

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const pad2 = (n: number) => String(n).padStart(2, '0')

// A time as the panel says it: "12:53" today, "Mon 14:40" on another day.
export const whenOf = (at: number, now: number) => {
  const d = new Date(at)
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  return d.toDateString() === new Date(now).toDateString() ? hm : `${DAYS[d.getDay()]} ${hm}`
}

// Use goes on as it has: the window's use so far over the time it has run.
// Not said in the window's first tenth, where a few messages would look like a flood.
const EARLY = 0.1

export const windowView = (a: Allowance, label: string, length: number, now: number): WindowView => {
  const used = a.used
  const elapsed = a.resetsAt > 0 ? now - (a.resetsAt - length) : 0
  // Whole percents, and the run-out time to ten minutes (it is an estimate):
  // the panel is redrawn every second while Claude works, and a value that
  // drifts with the clock would change the drawing each time, a visible blink.
  const lands = elapsed >= length * EARLY ? Math.round((used * length) / elapsed) : null
  const rate = elapsed > 0 ? used / elapsed : 0
  const out = lands !== null && used < 100 && rate > 0 ? Math.round((now + (100 - used) / rate) / RUNS_OUT_STEP) * RUNS_OUT_STEP : null
  const runsOut = out !== null && out < a.resetsAt ? out : null
  const tone: Tone = used >= 100 || (lands !== null && lands > 100) ? 'bad' : lands !== null && lands > 90 ? 'warn' : 'ok'
  const per = perMessage(a.ends)
  const left = per === null ? null : per <= 0 ? Infinity : Math.floor((100 - used) / per)
  const messages = used >= 100 ? 'used up' : left === null ? '' : left > 99 ? '99+ messages' : `~${plural(left, 'message')}`
  return { kind: a.kind, label, used, lands, runsOut, tone, messages, resets: a.resetsAt > 0 ? `resets ${whenOf(a.resetsAt, now)}` : '' }
}

export const allowanceView = (list: readonly Allowance[], now: number): AllowanceView => {
  const windows = WINDOWS.flatMap(([kind, label, length]) => {
    const a = list.find(w => w.kind === kind)
    return a === undefined ? [] : [windowView(a, label, length, now)]
  })
  if (windows.length === 0) return { isWaiting: true, windows, warning: '' }
  // The one that runs out soonest, when any runs out before it resets.
  const first = windows.filter(w => w.runsOut !== null).sort((a, b) => a.runsOut! - b.runsOut!)[0]
  return { isWaiting: false, windows, warning: first === undefined ? '' : `${first.label} runs out ~${whenOf(first.runsOut!, now)}` }
}

type Category = { name: string; tokens: number; kind: string }

// What fills the context, biggest first, as the gauge's hover text.
export const breakdownWords = (categories: readonly Category[]) =>
  categories
    .filter(c => c.kind === 'used' && c.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 5)
    .map(c => `${c.name} ${tokensOf(c.tokens)}`)
    .join(' · ')
