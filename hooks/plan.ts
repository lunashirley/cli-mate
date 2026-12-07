// The main loop's task list, read off the calls that keep it: the desktop
// app's update_plan and wrap_up, the CLI's TodoWrite, TaskCreate and TaskUpdate.
import type { Learned, Step, StepStatus } from '../types'

type Input = Readonly<Record<string, unknown>>

const STATUSES: readonly string[] = ['pending', 'in_progress', 'completed']

const statusOf = (v: unknown): StepStatus => (STATUSES.includes(v as string) ? (v as StepStatus) : 'pending')

const textOf = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

const field = (v: unknown, k: string): unknown =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[k] : undefined

const UNTIMED = { startedAt: null, doneAt: null } as const

const mark = (steps: Step[], i: number, status: StepStatus) => {
  const s = steps[i]
  if (s !== undefined) steps[i] = { ...s, status }
}

// The list after the call, or undefined when the call keeps no task list.
export const planAfter = (steps: readonly Step[], tool: string, input: Input): Step[] | undefined => {
  if (/(^|__)update_plan$/.test(tool)) {
    let next = [...steps]
    if (Array.isArray(input.items)) {
      next = input.items
        .map((it, i) => ({ id: String(i + 1), title: textOf(field(it, 'content')), doing: null, status: statusOf(field(it, 'status')), ...UNTIMED }))
        .filter(s => s.title !== '')
    }
    if (input.advance === true) {
      mark(next, next.findIndex(s => s.status === 'in_progress'), 'completed')
      mark(next, next.findIndex(s => s.status === 'pending'), 'in_progress')
    }
    if (Array.isArray(input.done)) for (const n of input.done) if (typeof n === 'number') mark(next, n - 1, 'completed')
    if (typeof input.start === 'number') mark(next, input.start - 1, 'in_progress')
    return next
  }
  if (/(^|__)wrap_up$/.test(tool)) return steps.map(s => ({ ...s, status: 'completed' }))
  if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
    return input.todos
      .map((it, i) => ({
        id: String(i + 1),
        title: textOf(field(it, 'content')),
        doing: textOf(field(it, 'activeForm')) || null,
        status: statusOf(field(it, 'status')),
        ...UNTIMED,
      }))
      .filter(s => s.title !== '')
  }
  if (tool === 'TaskCreate' && textOf(input.subject) !== '') {
    return [...steps, { id: String(steps.length + 1), title: textOf(input.subject), doing: textOf(input.activeForm) || null, status: 'pending', ...UNTIMED }]
  }
  if (tool === 'TaskUpdate' && typeof input.taskId === 'string') {
    if (input.status === 'deleted') return steps.filter(s => s.id !== input.taskId)
    return steps.map(s =>
      s.id !== input.taskId
        ? s
        : {
            ...s,
            title: textOf(input.subject) || s.title,
            doing: textOf(input.activeForm) || s.doing,
            status: input.status === undefined ? s.status : statusOf(input.status),
          },
    )
  }
  return undefined
}

export const isPlanDone = (steps: readonly Step[]) => steps.every(s => s.status === 'completed')

// The list after a call, with each step's times carried over by title and the
// moment it started or finished stamped `now`.
export const stampSteps = (before: readonly Step[], after: readonly Step[], now: number): Step[] => {
  const was = new Map(before.map(s => [s.title, s]))
  return after.map(s => {
    const prev = was.get(s.title)
    const startedAt = s.status === 'pending' ? null : (prev?.startedAt ?? (s.status === 'in_progress' ? now : null))
    const doneAt = s.status === 'completed' ? (prev?.status === 'completed' ? prev.doneAt : now) : null
    return { ...s, startedAt, doneAt }
  })
}

// --- The ETA -----------------------------------------------------------------

// Steps are not all the same size: looking around and checking are quick,
// building takes longest, wrapping up is quickest. A step's kind comes from its
// first word; the weights only matter relative to each other.
export type StepKind = keyof Learned

const KINDS: readonly (readonly [StepKind, RegExp])[] = [
  ['ship', /^(commit|push|submit|resubmit|publish|release|report|wrap|summari[sz]e|share|send|post|deploy|hand|close|clean)/i],
  ['check', /^(run|rerun|test|verify|validate|check|confirm|lint|type-?check|preview|review|qa|smoke|measure|benchmark)/i],
  ['look', /^(look|read|explore|find|investigate|inspect|understand|research|study|audit|scan|locate|survey|gather|collect|search|diagnose|reproduce|map|learn)/i],
  ['build', /^(implement|build|write|add|create|design|refactor|fix|migrate|rewrite|port|redesign|rework|extend|draft|make|integrate|wire|replace|convert|upgrade)/i],
]

export const WEIGHT: Readonly<Record<StepKind, number>> = { look: 1, build: 2.5, check: 1, ship: 0.5, other: 1.5 }

export const kindOf = (title: string): StepKind => KINDS.find(([, re]) => re.test(title.trim()))?.[0] ?? 'other'

// Steps shorter than this were ticked off, not worked: they teach the pace nothing.
const MIN_STEP_MS = 5000

const tookOf = (s: Step) => (s.status === 'completed' && s.startedAt !== null && s.doneAt !== null ? s.doneAt - s.startedAt : null)

// What the session's finished steps teach `learned`, the running average per kind
// kept across sessions: each new step counts for 30%.
export const learnFrom = (learned: Learned, finished: readonly Step[]): Learned => {
  const out = { ...learned }
  for (const s of finished) {
    const ms = tookOf(s)
    if (ms === null || ms < MIN_STEP_MS) continue
    const k = kindOf(s.title)
    out[k] = Math.round(out[k] === undefined ? ms : out[k]! * 0.7 + ms * 0.3)
  }
  return out
}

// How the list is going at `now`: time since its first step started, the step
// in hand's time so far, and the time left with a low-high range around it.
// Each step's time is its weight times this session's pace (time per unit of
// weight over the steps it finished), blended with what past sessions took for
// that kind; before any step finishes, the past alone sets it, else no ETA.
// The step in hand needs at least another third of what it has taken so far:
// one running long is never nearly done.
export type Pace = { elapsedMs: number; stepMs: number | null; leftMs: number | null; lowMs: number | null; highMs: number | null; frac: number }

export const paceOf = (steps: readonly Step[], now: number, learned: Learned = {}): Pace => {
  const starts = steps.flatMap(s => (s.startedAt === null ? [] : [s.startedAt]))
  const ends = steps.flatMap(s => (s.doneAt === null ? [] : [s.doneAt]))
  const isDone = steps.length > 0 && isPlanDone(steps)
  const end = isDone && ends.length > 0 ? Math.max(...ends) : now
  const elapsedMs = starts.length === 0 ? 0 : Math.max(0, end - Math.min(...starts))
  const cur = steps.find(s => s.status === 'in_progress')
  const stepMs = cur?.startedAt == null ? null : Math.max(0, now - cur.startedAt)
  if (isDone) return { elapsedMs, stepMs, leftMs: 0, lowMs: 0, highMs: 0, frac: 0 }

  // This session's time per unit of weight, from the steps it finished.
  const rates = steps.flatMap(s => {
    const ms = tookOf(s)
    return ms === null || ms < MIN_STEP_MS ? [] : [ms / WEIGHT[kindOf(s.title)]]
  })
  const sessionRate = rates.length === 0 ? null : rates.reduce((a, b) => a + b, 0) / rates.length
  // The past's time per unit, for a kind it has not seen.
  const known = (Object.keys(learned) as StepKind[]).filter(k => learned[k] !== undefined)
  const pastRate = known.length === 0 ? null : known.reduce((sum, k) => sum + learned[k]! / WEIGHT[k], 0) / known.length
  const trust = rates.length / (rates.length + 2)
  const estimate = (s: Step): number | null => {
    const k = kindOf(s.title)
    const past = learned[k] ?? (pastRate === null ? null : pastRate * WEIGHT[k])
    const here = sessionRate === null ? null : sessionRate * WEIGHT[k]
    if (here === null) return past
    return past === null ? here : here * trust + past * (1 - trust)
  }

  const pending = steps.filter(s => s.status === 'pending')
  const curEst = cur === undefined ? 0 : estimate(cur)
  const pendingEst = pending.map(estimate)
  if (curEst === null || pendingEst.some(e => e === null)) return { elapsedMs, stepMs, leftMs: null, lowMs: null, highMs: null, frac: 0 }
  const spent = stepMs ?? 0
  // The larger of the two, so time left never dips to zero and jumps back up.
  const curLeft = cur === undefined ? 0 : Math.max(curEst - spent, spent / 3)
  const leftMs = Math.round(curLeft + (pendingEst as number[]).reduce((a, b) => a + b, 0))
  // The range: as wide as this session's steps disagreed with each other, never
  // narrower than -30%/+40% (one step to go on, or none), never wider than half to double.
  const spread = sessionRate === null || rates.length < 2 ? 1 : Math.max(...rates) / Math.min(...rates)
  const lowF = Math.max(0.5, Math.min(0.7, 1 / Math.sqrt(spread)))
  const highF = Math.min(2, Math.max(1.4, Math.sqrt(spread)))
  const frac = cur !== undefined && curEst > 0 ? Math.min(0.9, spent / curEst) : 0
  return { elapsedMs, stepMs, leftMs, lowMs: Math.round(leftMs * lowF), highMs: Math.round(leftMs * highF), frac }
}

// The step being worked on, else the next one due.
export const currentStep = (steps: readonly Step[]): { step: Step; index: number } | undefined => {
  const at = steps.findIndex(s => s.status === 'in_progress')
  const index = at >= 0 ? at : steps.findIndex(s => s.status === 'pending')
  const step = steps[index]
  return step === undefined ? undefined : { step, index }
}
