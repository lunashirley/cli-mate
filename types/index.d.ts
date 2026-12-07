// What a character is doing; the pane draws its screen and pose from it.
export type Activity =
  | 'thinking'
  | 'typing'
  | 'reading'
  | 'searching'
  | 'browsing'
  | 'querying'
  | 'running'
  | 'testing'
  | 'delegating'
  | 'messaging'
  | 'waiting'
  | 'tidying'
  | 'idle'
  | 'leaving'

// Where a character stands or is walking to. The board is the whiteboard,
// where the main worker tidies up while the conversation is compacted.
export type Place = 'door' | 'desk' | 'lounge' | 'board'

export type Call = {
  id: string
  activity: Activity
  tool: string
  target: string | null
  doing: string
  since: number
  // What it waits for in words, should it wait on the person, and what the
  // log says of it then ('' for a question or a plan, on the log as ASK).
  ask: string
  permit: string
  isWaiting: boolean
  // Whether its ask is on the log already: auto mode can raise one twice.
  isAsked: boolean
}

export type Agent = {
  // 'main' for the session's own loop, else the agent id $.agent.list() names.
  id: string
  name: string
  // The Agent call's task description; empty for main.
  detail: string
  isMain: boolean
  // Main and teammates idle in the lounge between turns; subagents leave.
  isResident: boolean
  // Index into the character looks.
  look: number
  // Desk 0-5, or -1 while every desk is taken.
  seat: number
  activity: Activity
  tool: string | null
  // What the current call works on: a file's name, a command's first line.
  target: string | null
  // The current call in plain words ("Editing log.ts"); empty between calls.
  doing: string
  // Calls still running, oldest first; the fields above show the newest.
  calls: Call[]
  place: Place
  // The walk from `from` to `place` began at `movedAt` ($.clock.now() ms).
  from: Place
  movedAt: number
  // When this turn (or visit) began, and when the current activity began.
  startedAt: number
  since: number
  // Tool calls this turn, the files changed (names; the paper stack on the
  // desk) and how many files were read or searched.
  tools: number
  touched: string[]
  reads: number
  // A call that keeps failing: which (its verb and target), what went wrong in
  // words, and how many tries failed since it last worked.
  failKey: string
  failed: string
  failsInRow: number
  // When a call last failed and when the last turn ended (0: never): the puff
  // of smoke and the cheer each show for a few seconds after.
  failAt: number
  doneAt: number
  // How long the last finished turn took, for the main worker's idle row.
  lastMs: number | null
}

// A subagent that came, worked and left.
export type Done = {
  id: string
  name: string
  detail: string
  look: number
  ms: number
  tools: number
  endedAt: number
}

// How long a step of each kind took, as a running average across sessions:
// the ETA's starting point before this session has finished a step.
export type Learned = Partial<Record<'look' | 'build' | 'check' | 'ship' | 'other', number>>

export type StepStatus = 'pending' | 'in_progress' | 'completed'

// One item of the main loop's task list.
export type Step = {
  id: string
  title: string
  // The present-tense line for it, when the list gives one ("Running tests").
  doing: string | null
  status: StepStatus
  // When it went in progress and when it was finished ($.clock.now() ms), for the pace and ETA.
  startedAt: number | null
  doneAt: number | null
}

// What the session is mostly about, in points per call: the whiteboard's picture.
export type Mix = { code: number; writing: number; research: number; data: number }

// The session log's filters: everything, file changes, commands, subagents, trouble.
export type LogFilter = 'all' | 'changes' | 'commands' | 'agents' | 'issues'

export type View = { isDoneOpen: boolean; logFilter: LogFilter; isLogOpen: boolean }

// The parts a person switches with /office features. Each has a default
// (all on); the store keeps only what the person changed.
export type Feature = 'context' | 'allowance' | 'sofa'

// Where the fresh-session line sits: a share of the context window, or a
// token count. It moves the mug, the header's warning and the context gauge.
export type FreshLine = { unit: 'percent' | 'tokens'; value: number }

// The plaque on the office wall: the built-in ABUGO wordmark, a few words, or
// a small image as a data URI.
export type Sign = { kind: 'abugo' } | { kind: 'text'; text: string } | { kind: 'image'; href: string }

// Kept across sessions in the store, read at each session's start.
export type OfficeSettings = { features: Record<Feature, boolean>; line: FreshLine }

// The context window as last read: `percent` is -1 until a response measures it.
export type Reading = { percent: number; tokens: number; window: number }

// One rate-limit window as last read ($.session.usage().rateLimits): its use
// in percent, when it resets ($.clock.now() ms, 0 unknown), and its use at the
// end of each recent message, for the messages-left estimate.
export type Allowance = { kind: string; used: number; resetsAt: number; ends: number[] }

// When a reading last jumped (5 points or more, a reset included) and when it
// last crossed its line ($.clock.now() ms, 0 never): the flicker and the colour
// split play once from these. Keyed 'context', 'five_hour', 'seven_day'.


// What a log line is about; the filters pick by it.
export type LogKind = 'prompt' | 'turn' | 'step' | 'agent' | 'change' | 'command' | 'read' | 'ask' | 'other'

// How a line is coloured: done in teal, waiting on the person in amber, halted dim.
export type LogTone = 'plain' | 'done' | 'wait' | 'dim'

// One line of the session log. A run of calls with the same verb by the same
// agent folds into one line: `count` calls, the first few `targets`.
export type LogEntry = {
  seq: number
  // When the line began ($.clock.now() ms).
  at: number
  verb: string
  kind: LogKind
  tone: LogTone
  targets: string[]
  count: number
  // Calls in the line whose result was an error; any makes it red.
  fails: number
  // The subagent that did it; empty for the main worker.
  who: string
  // A trailing note: a duration and call count, a task description, a test result.
  note: string
}

declare module 'claude-code' {
  interface PluginState {
    'cli-mate': {
      agents: Shaped<Agent[]>
      history: Shaped<Done[]>
      plan: Shaped<Step[]>
      view: Shaped<View>
      log: Shaped<LogEntry[]>
      // This session's persona id: drawn at its start, kept through reloads.
      persona: string
      mix: Shaped<Mix>
      // What past sessions' steps took, read from the store at the start.
      learned: Shaped<Learned>
      tick: number
      // The context window's fill, percent -1 until a response measures it.
      context: Shaped<Reading>
      // Context tokens at the end of each recent message.
      ends: Shaped<number[]>
      // What fills the context, in words: the gauge's hover text.
      breakdown: string
      limits: Shaped<Allowance[]>
      settings: Shaped<OfficeSettings>
      sign: Shaped<Sign>
      autoOpened: boolean
    }
  }
}
