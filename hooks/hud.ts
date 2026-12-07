// The HUD around the office: the pane's header, the roster,
// the session log and the terminal's task line. Cyberpunk in Claude
// orange: dark panels with cut corners, neon glow, scanlines and a sweep across
// the progress bar. Pure, like office.ts. Each panel is its own Svg, so its ids
// stand alone.
import type { Activity, Agent, Done, Learned, LogEntry, LogFilter, LogTone, Step } from '../types'
import { failNote, FILTERS, hms, LOG_SHOWN, logFiltered, logText, noteOf, sentenceOf, STUCK_AT, took } from './log'
import { bust, esc, isTired, TIRED_AT } from './office'
import { currentStep, isPlanDone, paceOf } from './plan'
import { type AllowanceView, type Band, CONTEXT_BAD_AT, contextBand, type ContextView, type Tone, tokensOf } from './usage'

const NEON = '#FF8A4C'
const HOT = '#FFB38A'
const TEXT = '#F3DCCD'
const SOFT = '#C9A08A'
const DIM = '#9A6A52'
const FAINT = '#4A2C1E'
const VOID = '#0C0A0E'
// Turquoise marks what is done; amber marks what waits on you.
const TEAL = '#3FC1C9'
const ALERT = '#FFD23F'
// A call that failed, in red.
const RED = '#FF2E63'
const MONO = "'Cascadia Mono','JetBrains Mono','SF Mono',Consolas,Menlo,monospace"
// The avatars' backing, a shade lighter than the panels.
const BACKING = '#15100E'

export const ROW_H = 46

const TAG: Readonly<Record<Activity, string>> = {
  thinking: 'PROCESSING',
  typing: 'WRITING',
  reading: 'READING',
  searching: 'SCANNING',
  browsing: 'BROWSING',
  querying: 'QUERYING',
  running: 'EXECUTING',
  testing: 'TESTING',
  delegating: 'DELEGATING',
  messaging: 'TRANSMITTING',
  waiting: 'AWAITING INPUT',
  tidying: 'COMPACTING',
  idle: 'STANDBY',
  leaving: 'SIGNING OFF',
}

const TAG_COLOR: Readonly<Record<Activity, string>> = {
  thinking: SOFT,
  typing: NEON,
  reading: NEON,
  searching: NEON,
  browsing: NEON,
  querying: NEON,
  running: NEON,
  testing: NEON,
  delegating: NEON,
  messaging: NEON,
  waiting: ALERT,
  tidying: SOFT,
  idle: DIM,
  leaving: TEAL,
}

// Periods divide a second: the roster redraws once a second while anyone works,
// which restarts its animations in phase.
const CSS = (extra = '') => `<style>
.p{animation:p 1s ease-in-out infinite}@keyframes p{50%{opacity:.3}}
.bl{animation:bl 1s steps(1) infinite}@keyframes bl{50%{opacity:0}}
.fl{animation:fl 7s steps(1) infinite}@keyframes fl{0%,96%,100%{opacity:1}97%{opacity:.55}98%{opacity:1}99%{opacity:.7}}
${extra}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}
</style>`

const DEFS = `<defs>
<filter id="g" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<pattern id="sl" width="4" height="3" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="${NEON}" fill-opacity=".05"/></pattern>
<linearGradient id="sw" x1="0" x2="1"><stop offset="0" stop-color="${NEON}" stop-opacity="0"/><stop offset=".5" stop-color="${NEON}" stop-opacity=".45"/><stop offset="1" stop-color="${NEON}" stop-opacity="0"/></linearGradient>
</defs>`

const svg = (W: number, H: number, body: string, css = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${CSS(css)}${DEFS}${body}</svg>`

// A Deus Ex panel: corners cut top-left and bottom-right, lit brackets on the others.
const panel = (W: number, H: number, c = 9) => {
  const d = `M${c} .5H${W - 0.5}V${H - c}L${W - c} ${H - 0.5}H.5V${c}Z`
  return `<path d="${d}" fill="${VOID}"/><path d="${d}" fill="url(#sl)"/>` +
    `<path d="${d}" fill="none" stroke="${NEON}" stroke-opacity=".45"/>` +
    `<path d="M${W - 16} 2.5H${W - 2.5}V9M2.5 ${H - 9}V${H - 2.5}H16" fill="none" stroke="${NEON}" stroke-width="1.5" filter="url(#g)"/>`
}

const text = (x: number, y: number, s: string, size: number, fill: string, extra = '') =>
  `<text x="${x}" y="${y}" font-family="${MONO}" font-size="${size}" fill="${fill}" ${extra}>${esc(s)}</text>`

// Cut to what fits `w` pixels of monospace at `size`, letter spacing included.
const fit = (s: string, size: number, w: number, spacing = 0) => {
  const max = Math.max(1, Math.floor(w / (size * 0.6 + spacing)))
  return s.length <= max ? s : `${s.slice(0, Math.max(1, max - 1))}…`
}

const width = (s: string, size: number, spacing = 0) => s.length * (size * 0.6 + spacing)

const pad2 = (n: number) => String(n).padStart(2, '0')

export const clockOf = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  return h > 0 ? `${h}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}` : `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`
}

const progress = (steps: readonly Step[]) => {
  const done = steps.filter(s => s.status === 'completed').length
  return { done, total: steps.length, pct: steps.length === 0 ? 0 : Math.round((done / steps.length) * 100) }
}

// A delay that keeps an animation of `period` ms in step across redraws at `now`.
const phase = (now: number, period: number) => `animation-delay:-${((now % period) / 1000).toFixed(2)}s`

// One parallelogram per step; the step in hand fills by `frac`, how far into
// it the pace says the work is. A sweep runs across while the work is live.
const bar = (x: number, y: number, w: number, steps: readonly Step[], isLive: boolean, frac: number, now: number) => {
  const n = Math.max(1, steps.length)
  const gap = 3
  const sw = (w - gap * (n - 1)) / n
  const h = 6
  const para = (sx: number, sw: number) =>
    `${(sx + 2).toFixed(1)},${y} ${(sx + sw).toFixed(1)},${y} ${(sx + sw - 2).toFixed(1)},${y + h} ${sx.toFixed(1)},${y + h}`
  const segs = (steps.length === 0 ? [undefined] : steps).map((s, i) => {
    const sx = x + i * (sw + gap)
    const pts = para(sx, sw)
    if (s?.status === 'completed') return `<polygon points="${pts}" fill="${NEON}" filter="url(#g)"/>`
    if (s?.status === 'in_progress') {
      const fill = frac > 0 ? `<polygon points="${para(sx, Math.max(4, sw * frac))}" fill="${NEON}" filter="url(#g)"/>` : ''
      return `<polygon class="p" points="${pts}" fill="${NEON}" fill-opacity=".35"/>${fill}`
    }
    return `<polygon points="${pts}" fill="${NEON}" fill-opacity=".07" stroke="${FAINT}"/>`
  })
  const sweep = isLive
    ? `<rect class="sw" style="${phase(now, 2000)}" x="0" y="${y - 2}" width="36" height="${h + 4}" fill="url(#sw)"/>`
    : ''
  return {
    svg: segs.join('') + sweep,
    css: isLive ? `.sw{animation:sw 2s linear infinite}@keyframes sw{from{transform:translateX(${x - 36}px)}to{transform:translateX(${x + w}px)}}` : '',
  }
}

const hm = (at: number) => {
  const d = new Date(at)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

// Minutes as the header says them: "<1", "6".
const mins = (ms: number) => {
  const m = Math.round(ms / 60_000)
  return m < 1 ? '<1' : String(m)
}

// The pace in words: time so far, and what is left once there is a pace to go
// by, as a range when the steps so far varied ("4-9 MIN LEFT").
export const paceWords = (steps: readonly Step[], now: number, learned: Learned = {}) => {
  const p = paceOf(steps, now, learned)
  const left = `ELAPSED ${took(p.elapsedMs).toUpperCase()}`
  if (isPlanDone(steps)) return { left: `ALL DONE IN ${took(p.elapsedMs).toUpperCase()}`, right: '', frac: p.frac }
  if (p.leftMs === null || p.lowMs === null || p.highMs === null) return { left, right: 'ETA AFTER THE FIRST STEP', frac: p.frac }
  const [lo, hi] = [mins(p.lowMs), mins(p.highMs)]
  const span = lo === hi ? `~${mins(p.leftMs)}` : `${lo}-${hi}`
  return { left, right: `${span} MIN LEFT · ETA ${hm(now + p.leftMs)}`, frac: p.frac }
}

const stepWords = (s: Step) => (s.status === 'in_progress' && s.doing ? s.doing : s.title)

const MAX_STEPS = 7

// The line a nearly full context window adds under the main worker's state.
const WARN_H = 18

export const headerHeight = (steps: readonly Step[], context = -1, tiredAt = TIRED_AT) =>
  (steps.length === 0 ? 34 : 40 + Math.min(MAX_STEPS, steps.length) * 16 + 38) + (isTired(context, tiredAt) ? WARN_H : 0)

export const FRESH = 'FRESH SESSION RECOMMENDED'

// The pane's header: the main worker's state, a fresh-session hint once the
// context window passes the line (`tiredAt`, in percent), then the task list with each step's time, the bar,
// and the pace: time so far, time left, ETA. With a list it draws from `now`,
// so it redraws with the clock; its animations keep their phase through that.
export const headerSvg = (W: number, steps: readonly Step[], main: Agent | undefined, context = -1, now = 0, learned: Learned = {}, tiredAt = TIRED_AT): string => {
  const H = headerHeight(steps, context, tiredAt)
  const dy = isTired(context, tiredAt) ? WARN_H : 0
  const ctx = `CONTEXT ${context}%`
  const warn = dy === 0
    ? ''
    : text(14, 39, fit(FRESH, 10, W - 28 - width(ctx, 9.5, 1) - 10, 1), 10, ALERT, `class="fl" style="${phase(now, 7000)}" letter-spacing="1" font-weight="700" filter="url(#g)"`) +
      text(W - 14, 39, ctx, 9.5, ALERT, 'text-anchor="end" letter-spacing="1"')
  const activity = main?.activity ?? 'idle'
  const isLive = main?.place === 'desk'
  const { pct } = progress(steps)
  const isDone = steps.length > 0 && isPlanDone(steps)
  const status = `// ${TAG[activity]}`
  const what = main?.doing || main?.target || main?.tool || ''
  const right = steps.length > 0 ? `SYNC ${pct}%` : what ? '' : 'NO ACTIVE TASKS'
  // The persona's name, then their state after it.
  const who = fit((main?.name ?? 'Office').toUpperCase(), 13, 110, 2)
  const sx = 14 + width(who, 13, 2) + 6
  const head =
    text(14, 21, who, 13, NEON, 'font-weight="700" letter-spacing="2" filter="url(#g)"') +
    text(sx, 21, status, 10, TAG_COLOR[activity], `letter-spacing="1"${activity === 'waiting' ? ' class="bl"' : ''}`) +
    (what && steps.length === 0
      ? text(sx + width(status, 10, 1) + 10, 21, fit(what, 10, W - sx - width(status, 10, 1) - 30), 10, DIM)
      : '') +
    (right ? text(W - 14, 21, right, 10, isDone ? TEAL : steps.length ? NEON : DIM, 'text-anchor="end" letter-spacing="1"') : '')
  if (steps.length === 0) return svg(W, H, panel(W, H) + head + warn)

  const cur = currentStep(steps)?.index ?? steps.length - 1
  const start = Math.max(0, Math.min(cur - 2, steps.length - MAX_STEPS))
  const shown = steps.slice(start, start + MAX_STEPS)
  const rows = shown.map((s, i) => {
    const y = 48 + dy + i * 16
    const n = pad2(start + i + 1)
    const isNow = s.status === 'in_progress'
    const mark = s.status === 'completed'
      ? text(14, y, '✓', 10, TEAL)
      : isNow
        ? text(14, y, '▶', 9, NEON, 'class="p" filter="url(#g)"')
        : text(14, y, '◇', 9, FAINT)
    // A finished step's time, or the time so far on the one in hand.
    const time = s.status === 'completed' && s.startedAt !== null && s.doneAt !== null
      ? text(W - 14, y, took(s.doneAt - s.startedAt), 9.5, DIM, 'text-anchor="end"')
      : isNow && s.startedAt !== null
        ? text(W - 14, y, took(now - s.startedAt), 9.5, HOT, 'text-anchor="end" font-weight="700"')
        : ''
    const words = fit(stepWords(s), 11, W - 52 - 14 - (time ? 52 : 0))
    const line = isNow
      ? text(50, y, words, 11, HOT, 'filter="url(#g)"')
      : text(50, y, words, 11, s.status === 'completed' ? DIM : SOFT, s.status === 'completed' ? 'text-decoration="line-through"' : '')
    return mark + text(28, y, n, 9, DIM) + line + time
  })
  const pace = paceWords(steps, now, learned)
  const b = bar(14, H - 32, W - 28, steps, isLive && !isDone, pace.frac, now)
  const paceRow =
    text(14, H - 12, pace.left, 9.5, isDone ? TEAL : SOFT, 'letter-spacing="1"') +
    (pace.right ? text(W - 14, H - 12, fit(pace.right, 9.5, W - 28 - width(pace.left, 9.5, 1) - 12, 1), 9.5, pace.right.startsWith('ETA AFTER') ? DIM : HOT, 'text-anchor="end" letter-spacing="1"') : '')
  return svg(
    W,
    H,
    panel(W, H) + head + warn + `<path d="M14 ${30.5 + dy}H${W - 14}" stroke="${FAINT}"/>` + rows.join('') + b.svg + paceRow,
    b.css,
  )
}

type Row = { agent?: Agent; done?: Done }

const avatar = (look: number, x: number, y: number, edge: string, isDim = false) =>
  `<path d="M${x + 6} ${y}H${x + 34}V${y + 28}L${x + 28} ${y + 34}H${x}V${y + 6}Z" fill="${BACKING}" stroke="${edge}" stroke-opacity=".7"/>` +
  `<g transform="translate(${x + 2} ${y + 3}) scale(3)" shape-rendering="crispEdges"${isDim ? ' opacity=".5"' : ''}>${bust(look, 0, 1)}</g>`

const pip = (x: number, y: number, activity: Activity | 'done') => {
  if (activity === 'waiting') return text(x, y + 4, '!', 13, ALERT, 'text-anchor="middle" font-weight="700" class="bl" filter="url(#g)"')
  if (activity === 'done') return text(x, y + 4, '✓', 11, TEAL, 'text-anchor="middle"')
  const d = `M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z`
  if (activity === 'idle') return `<path d="${d}" fill="none" stroke="${DIM}"/>`
  return `<path class="p" d="${d}" fill="${TAG_COLOR[activity]}" filter="url(#g)"/>`
}

const agentRow = (W: number, y: number, a: Agent, now: number) => {
  const color = TAG_COLOR[a.activity]
  const isIdle = a.activity === 'idle'
  const clock = isIdle ? clockOf(now - a.since) : clockOf(now - a.startedAt)
  // The plain-words note on what they are up to; amber once it looks stuck.
  const tail = noteOf(a, now)
  const tailColor = a.failsInRow >= STUCK_AT ? ALERT : a.failsInRow > 0 && a.activity === 'thinking' ? RED : DIM
  const tag = TAG[a.activity]
  const textW = W - 54 - 70
  return avatar(a.look, 10, y + 6, color) +
    text(54, y + 20, fit(a.name.toUpperCase(), 12, textW, 1), 12, a.isMain ? NEON : TEXT, `font-weight="700" letter-spacing="1"${a.isMain ? ' filter="url(#g)"' : ''}`) +
    text(54, y + 36, tag, 9.5, color, 'letter-spacing="1"') +
    text(54 + width(tag, 9.5, 1) + 8, y + 36, fit(tail, 10, W - 36 - 62 - width(tag, 9.5, 1)), 10, tailColor) +
    text(W - 14, y + 20, isIdle ? `IDLE ${clock}` : clock, 11, isIdle ? DIM : HOT, 'text-anchor="end" font-weight="700"') +
    pip(W - 22, y + 32, a.activity)
}

const doneRow = (W: number, y: number, d: Done) => {
  const textW = W - 54 - 70
  return avatar(d.look, 10, y + 6, TEAL, true) +
    text(54, y + 20, fit(d.name.toUpperCase(), 12, textW, 1), 12, SOFT, 'font-weight="700" letter-spacing="1"') +
    text(54, y + 36, 'COMPLETE', 9.5, TEAL, 'letter-spacing="1"') +
    text(54 + width('COMPLETE', 9.5, 1) + 8, y + 36, fit(`${d.tools} CALLS${d.detail ? ` · ${d.detail}` : ''}`, 10, W - 36 - 62 - width('COMPLETE', 9.5, 1)), 10, DIM) +
    text(W - 14, y + 20, clockOf(d.ms), 11, SOFT, 'text-anchor="end"') +
    pip(W - 22, y + 32, 'done')
}

// The crew, one row each: who, what they are on, for how long.
export const rosterSvg = (W: number, rows: readonly Row[], now: number): string => {
  const H = Math.max(1, rows.length) * ROW_H + 4
  const body = rows.map((r, i) => {
    const y = 2 + i * ROW_H
    const line = i > 0 ? `<path d="M10 ${y + 0.5}H${W - 10}" stroke="${FAINT}"/>` : ''
    return line + (r.agent ? agentRow(W, y, r.agent, now) : r.done ? doneRow(W, y, r.done) : '')
  })
  return svg(W, H, panel(W, H) + body.join(''))
}

export const rosterHeight = (n: number) => Math.max(1, n) * ROW_H + 4

// The task line's words, for the terminal above the prompt and the header's alt text.
export const bandText = (steps: readonly Step[]): string => {
  const { done, total } = progress(steps)
  const cur = currentStep(steps)
  const cells = steps.map(s => (s.status === 'completed' ? '▰' : s.status === 'in_progress' ? '▶' : '▱')).join('')
  const words = isPlanDone(steps) ? 'all tasks complete' : cur ? stepWords(cur.step) : ''
  return `${cells} ${done}/${total} ${words}`
}

export const tagOf = (a: Activity) => TAG[a]

const LOG_ROW = 16
const LOG_TOP = 30

const TONE: Readonly<Record<LogTone, { color: string; mark: string }>> = {
  plain: { color: NEON, mark: '▸' },
  done: { color: TEAL, mark: '✓' },
  wait: { color: ALERT, mark: '!' },
  dim: { color: DIM, mark: '·' },
}

// The lines a log view shows: the newest few, or all of them once opened.
export const logShown = (list: readonly LogEntry[], filter: LogFilter, isOpen: boolean) => {
  const all = logFiltered(list, filter)
  return { all, shown: isOpen ? all : all.slice(0, LOG_SHOWN) }
}

export const logHeight = (n: number) => LOG_TOP + Math.max(1, n) * LOG_ROW + 8

const logRow = (W: number, y: number, e: LogEntry, isNewest: boolean) => {
  const isFailed = e.fails > 0
  const { color, mark } = isFailed ? { color: RED, mark: '✕' } : e.verb === 'PROMPT' ? { color: HOT, mark: '›' } : TONE[e.tone]
  const who = e.who ? fit(e.who.toUpperCase(), 9, 90, 0.5) : ''
  const bodyX = 76
  const failed = failNote(e)
  const bodyW = W - bodyX - 14 - (who ? width(who, 9, 0.5) + 10 : 0) - width(failed, 10)
  // The sentence's first word carries the line's colour; the rest reads plain.
  const body = fit(sentenceOf(e), 10, bodyW)
  const cut = body.indexOf(' ')
  const head = cut < 0 ? body : body.slice(0, cut)
  const rest = cut < 0 ? '' : body.slice(cut)
  return `<g${isNewest ? ' class="nw"' : ''}>` +
    text(14, y, hms(e.at), 9.5, DIM) +
    text(68, y, mark, 9.5, color, 'text-anchor="middle"') +
    `<text x="${bodyX}" y="${y}" font-family="${MONO}" font-size="10" fill="${isNewest ? TEXT : SOFT}">` +
    `<tspan fill="${color}" font-weight="700">${esc(head)}</tspan>${esc(rest)}` +
    (failed ? `<tspan fill="${RED}">${esc(failed)}</tspan>` : '') +
    `</text>` +
    (who ? text(W - 14, y, who, 9, DIM, 'text-anchor="end" letter-spacing=".5"') : '') +
    `</g>`
}

// The session log, newest first. It draws from the log alone, never the clock,
// so it changes only when an event lands or the person picks a filter.
export const logSvg = (W: number, list: readonly LogEntry[], filter: LogFilter, isOpen: boolean): string => {
  const { all, shown } = logShown(list, filter, isOpen)
  const H = logHeight(shown.length)
  const label = FILTERS.find(([f]) => f === filter)?.[1].toUpperCase() ?? 'ALL'
  const count = shown.length < all.length ? `${shown.length}/${all.length}` : `${all.length}`
  const labelX = 14 + width('SESSION LOG', 11, 2) + 10
  // A narrow pane drops the word, keeping the number clear of the filter's name.
  const room = W - 14 - labelX - width(`// ${label}`, 9.5, 1) - 8
  const right = width(`${count} EVENTS`, 9.5, 1) <= room ? `${count} EVENTS` : count
  const head =
    text(14, 19, 'SESSION LOG', 11, NEON, 'letter-spacing="2"') +
    text(labelX, 19, `// ${label}`, 9.5, SOFT, 'letter-spacing="1"') +
    text(W - 14, 19, right, 9.5, DIM, 'text-anchor="end" letter-spacing="1"') +
    `<path d="M14 ${LOG_TOP - 3.5}H${W - 14}" stroke="${FAINT}"/>`
  const rows = shown.length === 0
    ? text(14, LOG_TOP + 13, list.length === 0 ? 'NO EVENTS YET' : `NOTHING UNDER ${label}`, 9.5, DIM, 'letter-spacing="1"')
    : shown.map((e, i) => logRow(W, LOG_TOP + 13 + i * LOG_ROW, e, i === 0)).join('')
  return svg(W, H, panel(W, H) + head + rows, '.nw{animation:nw .9s ease-out}@keyframes nw{from{opacity:.25}}')
}

export const logAlt = (shown: readonly LogEntry[]) =>
  shown.length === 0 ? 'Session log: no events yet' : `Session log: ${shown.map(logText).join('; ')}`

// --- Vitals: context and allowance, attached under the header ---------------

const TONE_COLOR: Readonly<Record<Tone, string>> = { ok: TEAL, warn: ALERT, bad: RED }
// The context gauge's pips: orange, yellow from half full, red from three quarters.
const BAND_COLOR: Readonly<Record<Band, string>> = { calm: NEON, warn: ALERT, bad: RED }

// A gauge of 6px cells: the part used, a shaded part up to `shade`, the rest faint.
// Drawn as dashed strokes, which take no glow: a filter on a flat line has no height to draw in.
const gauge = (x: number, y: number, w: number, h: number, frac: number, color: string, shade = frac) => {
  const at = (f: number) => x + w * Math.max(0, Math.min(1, f))
  const cells = (from: number, to: number, fill: string, opacity: number) =>
    to > from ? `<path d="M${from.toFixed(1)} ${y + h / 2}H${to.toFixed(1)}" stroke="${fill}" stroke-opacity="${opacity}" stroke-width="${h}" stroke-dasharray="6 2"/>` : ''
  return cells(x, x + w, FAINT, 0.85) + cells(at(frac), at(shade), color, 0.32) + cells(x, at(frac), color, 1)
}

// A flat tint of its own colour behind a line that asks for action.
const tint = (x: number, y: number, w: number, h: number, color: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" fill-opacity=".1"/>`

const CTX_H = 56
const INSIGHT_H = 16
const ALLOW_ROW = 30
const WAITING_H = 38

const ctxHeight = (c: ContextView) => (c.isWaiting ? WAITING_H : CTX_H + (c.insight ? INSIGHT_H : 0))
const allowHeight = (a: AllowanceView) => (a.isWaiting ? WAITING_H : 28 + a.windows.length * ALLOW_ROW + (a.warning ? INSIGHT_H + 2 : 0))

export const vitalsHeight = (c: ContextView | undefined, a: AllowanceView | undefined) =>
  (c ? ctxHeight(c) : 0) + (a ? allowHeight(a) : 0) + 6

// Context: tokens and percent, the gauge with the line marked (its hover text
// says what fills it), and messages to the line.
const ctxPanel = (W: number, y: number, c: ContextView, breakdown: string) => {
  const title = text(14, y + 17, 'CONTEXT', 10.5, NEON, 'font-weight="700" letter-spacing="2"')
  if (c.isWaiting) return title + text(14, y + 32, c.insight, 10, DIM)
  const { tokens, percent, window } = c.reading
  const pct = ` ${percent}%`
  const bold = 'text-anchor="end" font-weight="700"'
  const head = title +
    text(W - 14 - width(pct, 11), y + 17, tokensOf(tokens), 11, TEXT, bold) +
    text(W - 14, y + 17, pct, 11, c.isPast ? ALERT : HOT, bold)
  const gx = 18
  const gw = W - 36
  const frac = window > 0 ? tokens / window : 0
  const mark = window > 0 ? gx + gw * Math.min(1, c.at / window) : gx + gw
  // The handoff mark in red, fixed at three quarters; the person's line in yellow.
  const bad = gx + (gw * CONTEXT_BAD_AT) / 100
  const hover = breakdown ? `<title>${esc(breakdown)}</title>` : ''
  const bar = `<g>${hover}<rect x="${gx}" y="${y + 22}" width="${gw}" height="16" fill-opacity="0"/>` +
    gauge(gx, y + 26, gw, 8, frac, BAND_COLOR[contextBand(percent)]) +
    `<path d="M${bad.toFixed(1)} ${y + 22}V${y + 38}" stroke="${RED}" stroke-width="2"/>` +
    `<path d="M${mark.toFixed(1)} ${y + 22}V${y + 38}" stroke="${ALERT}" stroke-width="2"/></g>`
  // Each label sits under its mark, kept clear of the scale's ends; the red one
  // gives way when the line sits too close to share the space.
  const clear = (x: number) => Math.max(gx + 22, Math.min(gx + gw - 26, x))
  const labelX = clear(mark)
  const badX = clear(bad)
  const scale =
    text(gx, y + 49, '0', 9, DIM) +
    text(labelX, y + 49, c.label, 9, ALERT, 'text-anchor="middle"') +
    (Math.abs(badX - labelX) >= 30 ? text(badX, y + 49, `${CONTEXT_BAD_AT}%`, 9, RED, 'text-anchor="middle"') : '') +
    text(gx + gw, y + 49, tokensOf(window), 9, DIM, 'text-anchor="end"')
  const insight = !c.insight
    ? ''
    : c.isPast
      ? tint(10, y + CTX_H, W - 20, INSIGHT_H - 2, ALERT) + text(16, y + CTX_H + 11, c.insight, 10.5, ALERT, 'font-weight="700"')
      : text(16, y + CTX_H + 11, c.insight, 10.5, HOT)
  return head + bar + scale + insight
}

// Allowance: per window its use, the shade where it lands at reset, messages left and the reset.
const allowPanel = (W: number, y: number, a: AllowanceView) => {
  const title = text(14, y + 17, 'ALLOWANCE', 10.5, NEON, 'font-weight="700" letter-spacing="2"')
  if (a.isWaiting) return title + text(14, y + 32, 'waiting for first reading', 10, DIM)
  const legend = `<g><title>Shaded: where you land at reset if you keep going like this</title>${text(W - 14, y + 17, '▒ at reset', 9.5, DIM, 'text-anchor="end"')}</g>`
  const rows = a.windows.map((w, i) => {
    const ry = y + 26 + i * ALLOW_ROW
    const color = TONE_COLOR[w.tone]
    const gx = 54
    const gw = W - gx - 52
    const used = `${Math.round(w.used)}%`
    const bold = 'text-anchor="end" font-weight="700"'
    return text(14, ry + 8, w.label.toUpperCase(), 9.5, DIM, 'letter-spacing="1"') +
      gauge(gx, ry + 2, gw, 7, w.used / 100, color, Math.max(w.used, w.lands ?? 0) / 100) +
      text(W - 14, ry + 9, used, 11, color, bold) +
      (w.messages ? text(gx, ry + 22, w.messages, 10, color, w.tone === 'bad' ? 'font-weight="700"' : '') : '') +
      (w.resets ? text(W - 14, ry + 22, w.resets, 10, DIM, 'text-anchor="end"') : '')
  })
  const wy = y + 26 + a.windows.length * ALLOW_ROW
  const warning = a.warning
    ? tint(10, wy - 2, W - 20, INSIGHT_H, RED) + text(16, wy + 9, fit(a.warning, 10.5, W - 32), 10.5, RED, 'font-weight="700"')
    : ''
  return title + legend + rows.join('') + warning
}

// Attached under the header: context, allowance, or both, whichever are on.
export const vitalsSvg = (W: number, c: ContextView | undefined, a: AllowanceView | undefined, breakdown = ''): string => {
  const H = vitalsHeight(c, a)
  const ch = c ? ctxHeight(c) : 0
  const rule = c && a ? `<path d="M14 ${ch + 2.5}H${W - 14}" stroke="${FAINT}"/>` : ''
  return svg(W, H, panel(W, H) + (c ? ctxPanel(W, 2, c, breakdown) : '') + rule + (a ? allowPanel(W, ch + 2, a) : ''))
}

// The same in words, for the alt text and the terminal.
export const contextWords = (c: ContextView) =>
  c.isWaiting ? 'Context: waiting for first reading' : `Context ${tokensOf(c.reading.tokens)} ${c.reading.percent}%${c.insight ? ` · ${c.insight}` : ''}`

export const allowanceWords = (a: AllowanceView): string[] =>
  a.isWaiting
    ? ['Allowance: waiting for first reading']
    : [...a.windows.map(w => [`${w.label} ${Math.round(w.used)}%`, w.messages, w.resets].filter(Boolean).join(' · ')), ...(a.warning ? [a.warning] : [])]

export const vitalsAlt = (c: ContextView | undefined, a: AllowanceView | undefined) =>
  [...(c ? [contextWords(c)] : []), ...(a ? allowanceWords(a) : [])].join('. ')
