// The pixel office: sprites, layout and the SVG the pane draws. Pure (no `$`),
// so a preview script can import it outside the engine. All motion is CSS the
// surface runs on its own; the hooks only redraw when an agent's state changes.
import type { Activity, Agent, Mix, Place, Sign, Step } from '../types'

type Input = Readonly<Record<string, unknown>>

export const SCENE_W = 192
export const SCENE_H = 128
export const SEATS = 6

const WALK_PX_PER_S = 40
const SPRITE_H = 18
// Gone agents are dropped from state this long after they started walking out.
const FORGET_MS = 60_000

export type Sprite = readonly string[]
export type Palette = Readonly<Record<string, string>>
type Pt = readonly [number, number]

const C = {
  navy: '#16233F',
  navyDeep: '#0E1730',
  gold: '#B0893C',
  oxblood: '#4A0404',
  ink: '#1A1A22',
  cream: '#FFF7E6',
  clay: '#D97757',
} as const

// The one thing a persona always wears.
type Gear = 'headphones' | 'glasses' | 'beanie' | 'bun' | 'cap' | 'beard' | 'scarf' | 'lanyard' | 'bowtie' | 'ponytail' | 'headband' | 'pendant'

type Look = {
  hair: string
  skin: string
  shirt: string
  shade: string
  pants: string
  isLong: boolean
  gear?: Gear
  // The gear's main colour (g) and its accent (a).
  gearColor?: string
  gearAccent?: string
}

// The house colours, for the personas' clothes.
const BRAND = { purple: '#3D1259', purpleDeep: '#2C0842', coral: '#FF9292', coralShade: '#D97070' } as const

// Looks 1 to CREW_LOOKS go to subagents once the whole crew is in; the rest
// are the personas, who run the office and come in as subagents.
const LOOKS: readonly Look[] = [
  // Amara: long black hair, rust top, gold headphones with navy cups.
  { hair: '#1B1B1B', skin: '#8D5524', shirt: '#B5523B', shade: '#8E3F2D', pants: '#16233F', isLong: true, gear: 'headphones', gearColor: C.gold, gearAccent: C.navy },
  { hair: '#1B1B1B', skin: '#8D5524', shirt: '#2E7D6B', shade: '#23604F', pants: '#3A3A44', isLong: true },
  { hair: '#D9A441', skin: '#F5D0B0', shirt: '#4A6FA5', shade: '#3A5785', pants: '#2B2B33', isLong: false },
  { hair: '#5A3825', skin: '#C68642', shirt: '#7B2D3B', shade: '#5E2230', pants: '#16233F', isLong: true },
  { hair: '#A0522D', skin: '#FFDBAC', shirt: '#6B4E9B', shade: '#533C79', pants: '#3A3A44', isLong: false },
  { hair: '#0F0F0F', skin: '#5C3A21', shirt: '#B0893C', shade: '#8E6E2F', pants: '#2B2B33', isLong: true },
  // Boris: full beard, purple hoodie.
  { hair: '#4A3222', skin: '#F2CBB0', shirt: BRAND.purple, shade: BRAND.purpleDeep, pants: '#2B2B33', isLong: false, gear: 'beard', gearColor: '#4A3222' },
  // Fanda: coral cap, white tee.
  { hair: '#8A5A3B', skin: '#F6D7C3', shirt: '#EEF1F7', shade: '#B9C3D9', pants: BRAND.purpleDeep, isLong: false, gear: 'cap', gearColor: BRAND.coral, gearAccent: BRAND.purple },
  // Pavel: dark-rimmed glasses, coral sweater.
  { hair: '#2B2420', skin: '#EFC9A8', shirt: BRAND.coral, shade: BRAND.coralShade, pants: '#2B2B33', isLong: false, gear: 'glasses', gearColor: C.ink },
  // Zuzka: blond top bun with a coral tie, plum top.
  { hair: '#E2B85C', skin: '#FBE0CC', shirt: '#7A3684', shade: '#5E2868', pants: '#16233F', isLong: false, gear: 'bun', gearAccent: BRAND.coral },
  // Eliška: long chestnut hair, silver headphones with coral cups.
  { hair: '#7B3F22', skin: '#F6D7C3', shirt: BRAND.purple, shade: BRAND.purpleDeep, pants: '#2B2B33', isLong: true, gear: 'headphones', gearColor: '#C9CED6', gearAccent: BRAND.coral },
  // Filip: ginger hair, striped beanie, grey shirt.
  { hair: '#C1652F', skin: '#FBE0CC', shirt: '#9AA0AA', shade: '#7A808A', pants: BRAND.purpleDeep, isLong: false, gear: 'beanie', gearColor: BRAND.purple, gearAccent: BRAND.coral },
  // Honza: blond hair, coral scarf, deep purple jacket.
  { hair: '#D9B26A', skin: '#F2CBB0', shirt: BRAND.purpleDeep, shade: '#1E052E', pants: '#2B2B33', isLong: false, gear: 'scarf', gearColor: BRAND.coral },
  // Petr: dark brown hair, blue shirt, a gold lanyard with his badge.
  { hair: '#3B2A20', skin: '#F2CBB0', shirt: '#3A6EA5', shade: '#2C5585', pants: '#2B2B33', isLong: false, gear: 'lanyard', gearColor: C.gold, gearAccent: '#F5F5F0' },
  // David: black hair, white shirt, purple bow tie with a coral knot.
  { hair: '#1E1A18', skin: '#D9A27A', shirt: '#EEF1F7', shade: '#B9C3D9', pants: '#16233F', isLong: false, gear: 'bowtie', gearColor: BRAND.purple, gearAccent: BRAND.coral },
  // Petra: dark ponytail tied in coral, teal top.
  { hair: '#2A1E1A', skin: '#FBE0CC', shirt: '#2F8F86', shade: '#236C65', pants: '#16233F', isLong: false, gear: 'ponytail', gearAccent: BRAND.coral },
  // Ondřej: brown hair, coral headband, slate tee.
  { hair: '#6B4A2E', skin: '#EFC9A8', shirt: '#4B5563', shade: '#374151', pants: BRAND.purpleDeep, isLong: false, gear: 'headband', gearColor: BRAND.coral },
  // Luna: long red hair, navy top, an antique-gold pendant.
  { hair: '#C8442A', skin: '#FBE0CC', shirt: C.navy, shade: C.navyDeep, pants: '#2B2B33', isLong: true, gear: 'pendant', gearColor: C.gold },
  // Kenji: short black hair, olive jacket, dark-rimmed glasses.
  { hair: '#141414', skin: '#F1C27D', shirt: '#5B6B3A', shade: '#46532C', pants: '#2B2B33', isLong: false, gear: 'glasses', gearColor: C.ink },
  // Marta: chestnut top bun with a navy tie, mustard top.
  { hair: '#7B3F22', skin: '#F6D7C3', shirt: '#D9A441', shade: '#B38630', pants: '#16233F', isLong: false, gear: 'bun', gearAccent: C.navy },
]

export const LOOK_COUNT = LOOKS.length
// Looks 1-5: subagents who come in once every persona is already in the office.
export const CREW_LOOKS = 5

const lookOf = (look: number): Look => LOOKS[look % LOOKS.length] ?? LOOKS[0]!

const personPalette = (look: number): Palette => {
  const l = lookOf(look)
  return {
    h: l.hair, s: l.skin, t: l.shirt, T: l.shade, p: l.pants, b: '#2B1D16', e: C.ink, m: '#B5584A', r: l.shade, o: '#3A1414',
    g: l.gearColor ?? C.ink, a: l.gearAccent ?? l.gearColor ?? C.ink,
  }
}

// --- Personas ------------------------------------------------------------------

// Who runs the office: one of the crew, drawn at random each session or kept
// with /office persona. Subagents are the rest of the crew. The names are only
// a seed: anyone's crew can be called anything.
export type Persona = { id: string; name: string; look: number }

export const PERSONAS: readonly Persona[] = [
  { id: 'amara', name: 'Amara', look: 0 },
  { id: 'boris', name: 'Boris', look: 6 },
  { id: 'fanda', name: 'Fanda', look: 7 },
  { id: 'pavel', name: 'Pavel', look: 8 },
  { id: 'zuzka', name: 'Zuzka', look: 9 },
  { id: 'eliska', name: 'Eliška', look: 10 },
  { id: 'filip', name: 'Filip', look: 11 },
  { id: 'honza', name: 'Honza', look: 12 },
  { id: 'petr', name: 'Petr', look: 13 },
  { id: 'david', name: 'David', look: 14 },
  { id: 'petra', name: 'Petra', look: 15 },
  { id: 'ondrej', name: 'Ondřej', look: 16 },
  { id: 'luna', name: 'Luna', look: 17 },
  { id: 'kenji', name: 'Kenji', look: 18 },
  { id: 'marta', name: 'Marta', look: 19 },
]

// A typed name to an id: any case, with or without its accents ("Eliška", "eliska").
const plain = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export const personaById = (id: unknown): Persona | undefined =>
  typeof id === 'string' ? PERSONAS.find(p => p.id === plain(id)) : undefined

// One of the crew, never `not` when there is another to pick; `roll` is in [0, 1).
export const randomPersona = (roll: number, not?: string): Persona => {
  const pool = PERSONAS.filter(p => p.id !== not)
  return pool[Math.floor(roll * pool.length) % pool.length] ?? PERSONAS[0]!
}

// A string to a stable number, for picking by id.
export const hashOf = (id: string) => {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

// Who comes through the door for a subagent: someone from the crew who is not
// in the office yet (`taken`: the looks already in), the same one for the same
// id. Undefined once the whole crew is in.
export const crewFor = (id: string, taken: readonly number[]): Persona | undefined => {
  const free = PERSONAS.filter(p => !taken.includes(p.look))
  return free[hashOf(id) % free.length]
}

// --- The main worker's coffee: the context window ------------------------------

// Past the fresh-session line the main worker's coffee runs low: they yawn and
// the header suggests a fresh session. 50% unless the person moved the line:
// where the global context guard (~/.claude/scripts/context-guard.py) first
// proposes one. `at` is the line as a percent of the window.
export const TIRED_AT = 50
export const isTired = (percent: number, at = TIRED_AT) => percent >= 0 && percent >= at

// Coffee left in the main worker's desk mug, 0-4 rows: it drains as the context
// window fills, one row left past the line, none two thirds of the way from the
// line to full (18%, 36%, 50% and 84% for the 50% line). Full until measured.
export const MUG_ROWS = 4
export const mugLevel = (percent: number, at = TIRED_AT) => {
  const q = (percent * 14) / at
  return q < 5 ? 4 : q < 10 ? 3 : percent < at ? 2 : percent < at + ((100 - at) * 2) / 3 ? 1 : 0
}

// Front view, 10 wide: head (8 rows), body (6), legs (4).
const HEAD_FRONT_SHORT: Sprite = ['..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', '.hssssssh.', '.ssessess.', '.ssssssss.', '..ssmmss..', '....ss....']
const HEAD_FRONT_LONG: Sprite = ['..hhhhhh..', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhsssssshh', 'hssessessh', 'hssssssssh', 'hhssmmsshh', 'hh..ss..hh']
const BODY_FRONT: Sprite = ['.tttttttt.', 'tttttttttT', 'tttttttttT', 'tttttttttT', 'stttttttTs', '.pppppppp.']
const LEGS_STAND: Sprite = ['.ppp..ppp.', '..pp..pp..', '..pp..pp..', '.bbb..bbb.']
const LEGS_WALK_A: Sprite = ['.ppp..ppp.', '..pp..pp..', '..pp..bb..', '.bbb......']
const LEGS_WALK_B: Sprite = ['.ppp..ppp.', '..pp..pp..', '..bb..pp..', '......bbb.']
// Seated, front view: knees toward us, shoes on the floor.
const LEGS_SIT: Sprite = ['.pppppppp.', '.pp....pp.', '.bb....bb.']
const EYES_SHUT: Sprite = ['...s..s...']
// A yawn over the front head (from its eye row): eyes shut, mouth wide open.
const YAWN_FACE: Sprite = ['...s..s...', '..........', '....oo....', '....oo....']
// A stretch seen from behind: both arms up past the head.
const ARMS_UP: Sprite = ['.s........s.', ...Array.from({ length: 11 }, () => '.t........t.')]
// Back view, 12 wide, seated at a desk facing the monitor.
const HEAD_BACK_SHORT: Sprite = ['...hhhhhh...', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhhhhh..', '..shhhhhhs..', '...hhhhhh...', '....ssss....']
const HEAD_BACK_LONG: Sprite = ['...hhhhhh...', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhhhhh..', '...hhhhhh...']
const BODY_BACK: Sprite = ['..tttttttt..', '.tttttttttT.', '.tttttttttT.', '.tttttttttT.', '.tttttttttT.', '.tttttttttT.']
const HAIR_TAIL: Sprite = ['....hhhh....', '....hhhh....']
const ARMS_A: Sprite = ['t...........', 't..........t', '...........t']
const ARMS_B: Sprite = ['...........t', 't..........t', 't...........']

// Each persona's gear, front (10 wide) and back (12 wide), with the row it
// starts at relative to the top of the head. g: the gear, a: its accent.
const GEAR: Readonly<Record<Gear, { front: Sprite; frontY: number; back: Sprite; backY: number }>> = {
  headphones: {
    front: ['..gggggg..', '.g......g.', 'g........g', 'g........g', 'aa......aa', 'aa......aa', 'aa......aa'],
    frontY: -1,
    back: ['...gggggg...', '..g......g..', '.g........g.', '.g........g.', '.aa......aa.', '.aa......aa.', '.aa......aa.'],
    backY: -1,
  },
  glasses: { front: ['..geggeg..'], frontY: 4, back: [], backY: 0 },
  beanie: {
    front: ['...gggg...', '..gggggg..', '.gggggggg.', '.aaaaaaaa.'],
    frontY: -2,
    back: ['....gggg....', '...gggggg...', '..gggggggg..', '..aaaaaaaa..'],
    backY: -2,
  },
  bun: {
    front: ['....hh....', '...hhhh...', '....aa....'],
    frontY: -3,
    back: ['.....hh.....', '....hhhh....', '.....aa.....'],
    backY: -3,
  },
  cap: {
    front: ['...gggg...', '..ggaagg..', '.gggggggg.', '.aaaaaaaa.'],
    frontY: -1,
    back: ['....gggg....', '...gggggg...', '..gggggggg..', '..g.aaaa.g..'],
    backY: -1,
  },
  // Sideburns into a full beard, the mouth left clear.
  beard: { front: ['.g......g.', '.ggg..ggg.', '..gggggg..'], frontY: 5, back: [], backY: 0 },
  // Wound round the neck, one end hanging.
  scarf: { front: ['.gggggggg.', '...gg.....', '...gg.....'], frontY: 8, back: ['..gggggggg..'], backY: 8 },
  // A cord round the neck down to a badge; from behind, just the cord.
  lanyard: { front: ['..g....g..', '...g..g...', '....aa....'], frontY: 8, back: ['...g....g...'], backY: 8 },
  bowtie: { front: ['...g..g...', '...gaag...', '...g..g...'], frontY: 8, back: [], backY: 0 },
  // Tied high: the tail peeks out at the side, and hangs down the back.
  ponytail: {
    front: ['.........a', '.........h', '.........h', '.........h'],
    frontY: 1,
    back: ['.....aa.....', '.....hh.....', '....hhhh....', '....hhhh....', '.....hh.....'],
    backY: 6,
  },
  pendant: { front: ['...g..g...', '....gg....'], frontY: 8, back: [], backY: 0 },
  headband: { front: ['.gggggggg.'], frontY: 2, back: ['..gggggggg..', '..........g.'], backY: 2 },
}

const gearFront = (look: number, x: number, y: number) => {
  const l = lookOf(look)
  return l.gear ? paint(GEAR[l.gear].front, personPalette(look), x, y + GEAR[l.gear].frontY) : ''
}

const gearBack = (look: number, x: number, y: number) => {
  const l = lookOf(look)
  return l.gear ? paint(GEAR[l.gear].back, personPalette(look), x, y + GEAR[l.gear].backY) : ''
}

const CHAIR: Sprite = ['..cccccccccc..', '.cCCCCCCCCCCc.', '.cCCCCCCCCCCc.', '..cccccccccc..', '......cc......', '....cccccc....']
const MUG: Sprite = ['ww.', 'ggw', 'ww.']
// The main worker's desk mug with `level` rows of coffee left (c), the rest empty (e).
const cup = (level: number): Sprite => [
  'wwwww.',
  ...Array.from({ length: MUG_ROWS }, (_, i) => `w${MUG_ROWS - i <= level ? 'ccc' : 'eee'}w${i === 1 || i === 2 ? 'w' : '.'}`),
  '.ggg..',
]
const STEAM_A: Sprite = ['.v', 'v.']
const STEAM_B: Sprite = ['v.', '.v']
const BUBBLE: Sprite = ['.kkkkkkkkk.', 'kwwwwwwwwwk', 'kwwwwwwwwwk', 'kwwwwwwwwwk', 'kwwwwwwwwwk', 'kwwwwwwwwwk', '.kkwkkkkkk.', '..kk.......']
const THOUGHT: Sprite = ['.kkkkkkk.', 'kwwwwwwwk', 'kwwwwwwwk', '.kkkkkkk.']
const BANG: Sprite = ['x', 'x', 'x', '.', 'x']
const QUESTION: Sprite = ['xxx', '..x', '.x.', '...', '.x.']
const CLOCK: Sprite = ['..ggg..', '.gwwwg.', 'gwwkwwg', 'gwwkkwg', 'gwwwwwg', '.gwwwg.', '..ggg..']
// What the screens and desks show for each kind of work.
const MAGNIFIER: Sprite = ['.ggg..', 'g...g.', 'g...g.', '.ggg..', '....h.', '.....h']
const GLOBE: Sprite = ['.bbb.', 'bgbgb', 'bbgbb', 'bgbgb', '.bbb.']
const ENVELOPE: Sprite = ['wwwww', 'kwwwk', 'wkwkw', 'wwkww']
const PLANE: Sprite = ['...ww', 'wwwws', '...ww']
const SPARKLE: Sprite = ['.y.', 'yyy', '.y.']
const CHECK: Sprite = ['......t', '.....t.', 't...t..', '.t.t...', '..t....']
const SMOKE: Sprite = ['.ss.', 'ssss', '.ss.']
const DROP: Sprite = ['.d', 'dd', 'dd']
const ERASER: Sprite = ['eee', 'kkk']
// One arm up and waving, seen from behind (12 wide, over the seated body).
const WAVE_A: Sprite = ['...........s', '...........t', '...........t', '...........t']
const WAVE_B: Sprite = ['..........s.', '..........t.', '...........t', '...........t']
// Legs from behind, for standing at the whiteboard.
const LEGS_BACK: Sprite = ['..pppppppp..', '...pp..pp...', '...pp..pp...', '..bbb..bbb..']
const PLANT: Sprite = ['...l....', '.l.ll.l.', '.llLll..', '..lLLll.', '.lllLl.l', 'l.lLLll.', '..llLl..', '...ll...', '..pppp..', '..pPPp..', '..pppp..', '...pp...']
const COFFEE: Sprite = ['mmmmmmmm', 'mMMMMMMm', 'mMrrMMMm', 'mMMMMMMm', 'mmmmmmmm', '.m....m.', '.m.ww.m.', '.m.ww.m.', 'mmmmmmmm', 'kkkkkkkk', 'k......k', 'k......k']

// The ABUGO wordmark in pixels: white letters, the coral U under its arc, as
// the brand's light variant draws it on a dark ground. 43 x 10.
const LETTERS: Readonly<Record<string, Sprite>> = {
  A: ['...w...', '..w.w..', '..w.w..', '.w...w.', '.wwwww.', 'w.....w', 'w.....w'],
  B: ['wwwww.', 'w....w', 'w....w', 'wwwww.', 'w....w', 'w....w', 'wwwww.'],
  U: ['c....c', 'c....c', 'c....c', 'c....c', 'c....c', 'c....c', '.cccc.'],
  G: ['.wwww.', 'w....w', 'w.....', 'w..www', 'w....w', 'w....w', '.wwww.'],
  O: ['.wwww.', 'w....w', 'w....w', 'w....w', 'w....w', 'w....w', '.wwww.'],
}
const ABUGO: Sprite = [
  `${'.'.repeat(19)}.cccc.${'.'.repeat(18)}`,
  `${'.'.repeat(19)}c....c${'.'.repeat(18)}`,
  '.'.repeat(43),
  ...[0, 1, 2, 3, 4, 5, 6].map(r => ['A', 'B', 'U', 'G', 'O'].map(l => LETTERS[l]![r]).join('...')),
]

const P_CHAIR: Palette = { c: '#2A2D3A', C: '#3A3F52' }
const P_MUG: Palette = { w: '#F1EDE4', g: C.gold }
const P_CUP: Palette = { ...P_MUG, c: '#6B3E22', e: '#1E1612' }
const P_STEAM: Palette = { v: '#D8D8D8' }
const P_BUBBLE: Palette = { k: C.ink, w: C.cream }
const P_GLYPH: Palette = { x: C.oxblood }
const P_GLYPH_SCREEN: Palette = { x: C.gold }
const P_CLOCK: Palette = { g: C.gold, w: C.cream, k: C.ink }
const P_PLANT: Palette = { l: '#3E8E41', L: '#2E6B30', p: '#A0522D', P: '#7A3E22' }
const P_COFFEE: Palette = { m: '#3A3F52', M: '#4A5068', r: C.clay, w: '#F1EDE4', k: '#6B4226' }
// ABUGO brand: white letters, Coral U (#FF9292).
const P_ABUGO: Palette = { w: '#FFFFFF', c: '#FF9292' }
const P_MAGNIFIER: Palette = { g: '#C9CED6', h: '#B0893C' }
const P_GLOBE: Palette = { b: '#4A6FA5', g: '#3E8E41' }
const P_ENVELOPE: Palette = { w: '#F1EDE4', k: C.gold }
const P_PLANE: Palette = { w: '#F5F5F0', s: '#C9CED6' }
const P_SPARKLE: Palette = { y: '#FFD23F' }
const P_CHECK: Palette = { t: '#3FC1C9' }
const P_SMOKE: Palette = { s: '#9AA0AA' }
const P_DROP: Palette = { d: '#7EC8E3' }
const P_ERASER: Palette = { e: '#E8E4D8', k: '#2A2D3A' }

// Every sprite with a palette that colours it, for the well-formedness test.
export const ART: readonly (readonly [string, Sprite, Palette])[] = [
  ['HEAD_FRONT_SHORT', HEAD_FRONT_SHORT, personPalette(0)],
  ['HEAD_FRONT_LONG', HEAD_FRONT_LONG, personPalette(0)],
  ['BODY_FRONT', BODY_FRONT, personPalette(0)],
  ['LEGS_STAND', LEGS_STAND, personPalette(0)],
  ['LEGS_WALK_A', LEGS_WALK_A, personPalette(0)],
  ['LEGS_WALK_B', LEGS_WALK_B, personPalette(0)],
  ['LEGS_SIT', LEGS_SIT, personPalette(0)],
  ['EYES_SHUT', EYES_SHUT, personPalette(0)],
  ['YAWN_FACE', YAWN_FACE, personPalette(0)],
  ['ARMS_UP', ARMS_UP, personPalette(0)],
  ['HEAD_BACK_SHORT', HEAD_BACK_SHORT, personPalette(0)],
  ['HEAD_BACK_LONG', HEAD_BACK_LONG, personPalette(0)],
  ['BODY_BACK', BODY_BACK, personPalette(0)],
  ['HAIR_TAIL', HAIR_TAIL, personPalette(0)],
  ['ARMS_A', ARMS_A, personPalette(0)],
  ['ARMS_B', ARMS_B, personPalette(0)],
  ...Object.entries(GEAR).flatMap(([name, gear]) => [
    [`GEAR_${name}_FRONT`, gear.front, personPalette(0)] as const,
    [`GEAR_${name}_BACK`, gear.back.length ? gear.back : ['.'], personPalette(0)] as const,
  ]),
  ['CHAIR', CHAIR, P_CHAIR],
  ['MUG', MUG, P_MUG],
  ...[0, 1, 2, 3, 4].map(n => [`CUP_${n}`, cup(n), P_CUP] as const),
  ['STEAM_A', STEAM_A, P_STEAM],
  ['STEAM_B', STEAM_B, P_STEAM],
  ['BUBBLE', BUBBLE, P_BUBBLE],
  ['THOUGHT', THOUGHT, P_BUBBLE],
  ['BANG', BANG, P_GLYPH],
  ['QUESTION', QUESTION, P_GLYPH],
  ['CLOCK', CLOCK, P_CLOCK],
  ['PLANT', PLANT, P_PLANT],
  ['COFFEE', COFFEE, P_COFFEE],
  ['ABUGO', ABUGO, P_ABUGO],
  ['MAGNIFIER', MAGNIFIER, P_MAGNIFIER],
  ['GLOBE', GLOBE, P_GLOBE],
  ['ENVELOPE', ENVELOPE, P_ENVELOPE],
  ['PLANE', PLANE, P_PLANE],
  ['SPARKLE', SPARKLE, P_SPARKLE],
  ['CHECK', CHECK, P_CHECK],
  ['SMOKE', SMOKE, P_SMOKE],
  ['DROP', DROP, P_DROP],
  ['ERASER', ERASER, P_ERASER],
  ['WAVE_A', WAVE_A, personPalette(0)],
  ['WAVE_B', WAVE_B, personPalette(0)],
  ['LEGS_BACK', LEGS_BACK, personPalette(0)],
]

// One <path> per colour, one subpath per horizontal run: small enough that a
// full office stays far under the Svg's 131072-character bound.
export const paint = (rows: Sprite, pal: Palette, x: number, y: number): string => {
  const runs = new Map<string, string>()
  rows.forEach((row, j) => {
    let i = 0
    while (i < row.length) {
      const ch = row[i]!
      let k = i + 1
      while (k < row.length && row[k] === ch) k += 1
      const fill = pal[ch]
      if (ch !== '.' && fill !== undefined) {
        runs.set(fill, `${runs.get(fill) ?? ''}M${x + i} ${y + j}h${k - i}v1h${i - k}z`)
      }
      i = k
    }
  })
  return [...runs].map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('')
}

const rect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)

const CSS = `<style>
.a2{animation:o2 .5s steps(1) infinite}.b2{animation:o2 .5s steps(1) infinite -.25s}
.s1{animation:o2 2s steps(1) infinite}.s2{animation:o2 2s steps(1) infinite -1s}
.wa{animation:o2 .3s steps(1) infinite}.wb{animation:o2 .3s steps(1) infinite -.15s}
@keyframes o2{50%{opacity:0}}
.a3{animation:o3 1.2s steps(1) infinite}.b3{animation:o3 1.2s steps(1) infinite -.8s}.c3{animation:o3 1.2s steps(1) infinite -.4s}
@keyframes o3{33.33%{opacity:0}}
.bk{opacity:0;animation:bk 4.3s steps(1) infinite}@keyframes bk{95%{opacity:1}}
.bob{animation:bob .8s steps(1) infinite}@keyframes bob{50%{transform:translateY(-1px)}}
.sip{animation:sip 6s steps(1) infinite}@keyframes sip{80%{transform:translate(-3px,-3px)}93%{transform:none}}
.hum{animation:hum 3s ease-in-out infinite}@keyframes hum{50%{opacity:.55}}
.yw{opacity:0;animation:yw 7s steps(1) infinite}@keyframes yw{40%{opacity:1}52%{opacity:0}}
@keyframes away{from,to{opacity:0}}
@keyframes here{from,to{visibility:visible}}
.mg{animation:mg 1.6s steps(4) infinite alternate}@keyframes mg{to{transform:translateX(7px)}}
.er{animation:mg .5s steps(2) infinite alternate}
.up{animation:up 1.5s linear infinite}@keyframes up{from{transform:none;opacity:1}to{transform:translateY(-9px);opacity:0}}
.ld{animation:ld 1.8s steps(6) infinite}@keyframes ld{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.wp{animation:wp 2.4s ease-in-out infinite}@keyframes wp{50%{opacity:.15}}
.tw{animation:hum 2.2s steps(2) infinite}
.pl{animation:pl 2.4s ease-in infinite}@keyframes pl{0%{transform:none;opacity:0}10%,80%{opacity:1}100%{transform:translate(var(--dx),var(--dy));opacity:0}}
@keyframes puff{from{opacity:1;transform:none}to{opacity:0;transform:translateY(-10px)}}
@keyframes flash{0%,20%,40%{opacity:.75}10%,30%,50%,100%{opacity:0}}
@keyframes cheer{0%{opacity:0;transform:none}15%{opacity:1}100%{opacity:0;transform:translateY(-12px)}}
@keyframes spark{0%,100%{opacity:0}20%,60%{opacity:1}40%,80%{opacity:.2}}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}
</style>`

// --- Layout ----------------------------------------------------------------

const deskX = (seat: number) => 24 + (seat % 3) * 44
const deskY = (seat: number) => 44 + Math.floor(seat / 3) * 44
// Feet rows of the two walking lanes: below each row of desks.
const laneTop = (seat: number) => (seat < 3 ? 77 : 124) - (SPRITE_H - 1)
const DOOR: Pt = [6, 13]
const deskSpot = (seat: number): Pt => [deskX(seat) + 10, deskY(seat) - 4]
const loungeSpot = (seat: number): Pt => [152 + (seat % 3) * 13, seat < 3 ? 49 : 79]
// In front of the whiteboard, between the first two desks' columns on the way up.
const BOARD: Pt = [57, 11]

// On the sofa, seated: the main worker's place and a visitor's beside them.
const SOFA_MAIN: Pt = [163, 27]
const SOFA_GUEST: Pt = [177, 27]

// `isSofa`: the main worker (seat 0) takes their break on the sofa.
const anchor = (place: Place, seat: number, isSofa = false): Pt[] => {
  const lane = laneTop(seat)
  const lounge = isSofa && seat === 0 ? SOFA_MAIN : loungeSpot(seat)
  const [x, y] = place === 'desk' ? deskSpot(seat) : place === 'lounge' ? lounge : place === 'board' ? BOARD : DOOR
  return [[x, y], [x, lane]]
}

// Walks keep to the lanes: out of one place to its lane, along it, into the next.
const route = (from: Place, to: Place, seat: number, isSofa = false): Pt[] => {
  if (from === to) return []
  const pts = [...anchor(from, seat, isSofa), ...anchor(to, seat, isSofa).reverse()]
  return pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1]![0] || p[1] !== pts[i - 1]![1])
}

const lengthOf = (pts: Pt[]) =>
  pts.slice(1).reduce((sum, p, i) => sum + Math.abs(p[0] - pts[i]![0]) + Math.abs(p[1] - pts[i]![1]), 0)

type Motion = { pts: Pt[]; dur: number; elapsed: number; isWalking: boolean; rem: number }

const motionOf = (a: Agent, now: number, isSofa = false): Motion => {
  const pts = route(a.from, a.place, Math.max(0, a.seat), isSofa && a.isMain)
  const dur = lengthOf(pts) / WALK_PX_PER_S
  const elapsed = Math.max(0, (now - a.movedAt) / 1000)
  const isWalking = pts.length > 1 && elapsed < dur
  return { pts, dur, elapsed, isWalking, rem: isWalking ? dur - elapsed : 0 }
}

// Still in the room: anyone not out the door yet. Overflow agents (seat -1) count, undrawn.
export const isPresent = (a: Agent, now: number) => a.place !== 'door' || motionOf(a, now).isWalking

export const tidy = (list: readonly Agent[], now: number): Agent[] =>
  list.filter(a => a.place !== 'door' || now - a.movedAt < FORGET_MS)

// --- Tools to activities -----------------------------------------------------

const TEST_RUNNER = /\b(pytest|jest|vitest|mocha|rspec|phpunit|tox|ctest|unittest)\b|\b(npm|pnpm|yarn|bun|deno)( run)? test\b|\b(go|cargo|dotnet|mvn|gradle|plugin) test\b/i

// A shell call that runs tests: a known test runner, or a description that says so.
export const isTestRun = (tool: string, input: Input) => {
  if (!/^(Bash|PowerShell)$/.test(tool)) return false
  const command = typeof input.command === 'string' ? input.command : ''
  const said = typeof input.description === 'string' ? input.description.trim() : ''
  return TEST_RUNNER.test(command) || (/\btests?\b/i.test(said) && !/^(write|add|create|update|edit|commit|stage|delete|remove)\b/i.test(said))
}

// An MCP tool's own name, after its server's: "slack_send_message".
export const mcpName = (tool: string) => /^mcp__.+?__(.+)$/.exec(tool)?.[1]
// MCP tools that look things up, and those that send something somewhere.
export const MCP_READ = /(^|_)(get|list|search|read|query|fetch|find|lookup)/i
const MCP_SEND = /(send|post|reply|draft|forward|notify|comment|message|schedule)/i

export const activityOf = (tool: string, input: Input = {}): Activity => {
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return 'typing'
  if (/^(Read|NotebookRead)$/.test(tool)) return 'reading'
  if (/^(Grep|Glob|LS|ToolSearch)$/.test(tool)) return 'searching'
  if (/^(WebFetch|WebSearch)$/.test(tool)) return 'browsing'
  if (/^(Agent|Task)$/.test(tool)) return 'delegating'
  if (tool === 'SendMessage') return 'messaging'
  if (/^(AskUserQuestion|ExitPlanMode)$/.test(tool)) return 'waiting'
  if (isTestRun(tool, input)) return 'testing'
  const mcp = mcpName(tool)
  if (mcp !== undefined) return MCP_READ.test(mcp) ? 'querying' : MCP_SEND.test(mcp) ? 'messaging' : 'running'
  return 'running'
}

// A few words on what the call works on: a file's name, a command's first line.
export const targetOf = (input: Readonly<Record<string, unknown>>): string | null => {
  const str = (k: string) => (typeof input[k] === 'string' && (input[k] as string).trim() ? (input[k] as string).trim() : undefined)
  const path = str('file_path') ?? str('notebook_path')
  if (path !== undefined) return path.split(/[\\/]/).pop() || path
  const said = str('command') ?? str('pattern') ?? str('query') ?? str('url') ?? str('description') ?? str('subject')
  return said === undefined ? null : said.split('\n')[0]!.slice(0, 80)
}

export const ACTIVITY_LABEL: Readonly<Record<Activity, string>> = {
  thinking: 'thinking',
  typing: 'writing',
  reading: 'reading',
  searching: 'searching',
  browsing: 'browsing the web',
  querying: 'looking things up',
  running: 'running a command',
  testing: 'running tests',
  delegating: 'delegating',
  messaging: 'sending a message',
  waiting: 'waiting for you',
  tidying: 'tidying up notes',
  idle: 'on a coffee break',
  leaving: 'heading out',
}

export const describe = (a: Agent) => `${a.name} is ${ACTIVITY_LABEL[a.activity]}${a.doing ? ` (${a.doing})` : a.tool ? ` (${a.tool})` : ''}`

// --- Drawing ---------------------------------------------------------------

export const ABUGO_SIGN: Sign = { kind: 'abugo' }
// The plaque's face, inside its frame: anything put on it fits in here.
export const SIGN_W = 47
export const SIGN_H = 14
export const SIGN_TEXT_MAX = 16

// The plaque on the wall: by default a Purple Deep one with the ABUGO wordmark,
// its coral lit a little; or a dark one with a few words or a small image.
const sign = (s: Sign): string => {
  const x = 140
  const y = 4
  if (s.kind === 'abugo') {
    return rect(x, y, 51, 17, '#150124') + rect(x, y, 51, 16, '#2C0842') + rect(x, y, 51, 1, '#3D1259') +
      rect(x + 2, y + 1, 1, 1, '#7A3684') + rect(x + 48, y + 1, 1, 1, '#7A3684') +
      `<g filter="url(#lit)" opacity=".7">${paint(ABUGO, { c: '#FF9292' }, x + 4, y + 3)}</g>` +
      paint(ABUGO, P_ABUGO, x + 4, y + 3)
  }
  const plate = rect(x, y, 51, 17, '#0B1226') + rect(x, y, 51, 16, C.navyDeep) + rect(x, y, 51, 1, C.navy)
  const fx = x + 2
  const fy = y + 1.5
  if (s.kind === 'image') {
    return plate + `<image href="${esc(s.href)}" x="${fx}" y="${fy}" width="${SIGN_W}" height="${SIGN_H - 1}" preserveAspectRatio="xMidYMid meet"/>`
  }
  const words = s.text.slice(0, SIGN_TEXT_MAX)
  // Monospace glyphs run about 0.6 of their size wide: the largest size that fits.
  const size = Math.min(9, SIGN_W / (Math.max(1, words.length) * 0.6))
  return plate + `<text x="${x + 25.5}" y="${y + 8.5}" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="${size.toFixed(2)}" font-weight="700" ` +
    `fill="${C.cream}" text-anchor="middle" dominant-baseline="central">${esc(words)}</text>`
}

// The window by the hour on the person's clock: dawn, day, dusk, night.
type Sky = { sky: string; light: string; lightOpacity: number; isNight: boolean }
export const skyOf = (hour: number): Sky =>
  hour >= 6 && hour < 8 ? { sky: '#F4B183', light: '#FFD9B0', lightOpacity: 0.1, isNight: false }
    : hour >= 8 && hour < 18 ? { sky: '#7EC8E3', light: C.cream, lightOpacity: 0.1, isNight: false }
      : hour >= 18 && hour < 21 ? { sky: '#B85C7A', light: '#FFB38A', lightOpacity: 0.08, isNight: false }
        : { sky: '#14203A', light: '#7EC8E3', lightOpacity: 0.05, isNight: true }

const windowPane = (hour: number): string => {
  const s = skyOf(hour)
  const out = [rect(96, 4, 40, 17, C.navyDeep), rect(97, 5, 38, 15, s.sky)]
  if (hour >= 8 && hour < 18) {
    out.push(rect(100, 8, 6, 2, '#FFFFFF'), rect(102, 7, 3, 1, '#FFFFFF'), rect(121, 12, 8, 2, '#FFFFFF'), rect(123, 11, 4, 1, '#FFFFFF'))
  } else if (hour >= 6 && hour < 8) {
    // The sun just up over the rooftops.
    out.push(rect(97, 14, 38, 6, '#F7C59F'), rect(103, 13, 6, 3, '#FFD23F'), rect(104, 12, 4, 1, '#FFD23F'), rect(97, 17, 38, 3, '#6B4E9B'))
  } else if (hour >= 18 && hour < 21) {
    // Low orange sun, the sky purpling from the top.
    out.push(rect(97, 5, 38, 4, '#6B4E9B'), rect(123, 13, 6, 4, '#FF9F43'), rect(124, 12, 4, 1, '#FF9F43'), rect(97, 17, 38, 3, '#3D1259'))
  } else {
    // A crescent moon and stars that twinkle.
    out.push(rect(125, 7, 5, 5, '#F1EDE4'), rect(127, 7, 3, 3, s.sky), rect(126, 12, 3, 1, '#F1EDE4'))
    const stars: Pt[] = [[100, 7], [106, 12], [111, 6], [118, 9], [120, 16], [103, 17], [132, 15]]
    stars.forEach(([x, y], i) => out.push(`<rect class="tw" style="animation-delay:-${(i * 0.37).toFixed(2)}s" x="${x}" y="${y}" width="1" height="1" fill="#FFF7E6"/>`))
  }
  out.push(rect(115, 5, 1, 15, C.navyDeep), rect(95, 21, 42, 1, C.gold))
  out.push(`<path d="M97 28h38l14 22h-38z" fill="${s.light}" fill-opacity="${s.lightOpacity}"/>`)
  return out.join('')
}

// --- What kind of session it is: the whiteboard's picture -------------------

// Points per call: code work, writing, web research, data lookups. Plain chat
// is a session with none yet.
export const NO_MIX: Mix = { code: 0, writing: 0, research: 0, data: 0 }
export type SessionKind = keyof Mix | 'chat'

const PROSE = /\.(md|mdx|txt|rtf|docx?|odt|pages)$/i

export const mixAfter = (mix: Mix, tool: string, input: Input): Mix => {
  const path = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : ''
  const add = (k: keyof Mix, n: number) => ({ ...mix, [k]: mix[k] + n })
  switch (activityOf(tool, input)) {
    case 'typing': return add(PROSE.test(path) ? 'writing' : 'code', 2)
    case 'reading': return add(PROSE.test(path) ? 'writing' : 'code', 1)
    case 'searching':
    case 'running': return add('code', 1)
    case 'testing': return add('code', 2)
    case 'browsing': return add('research', 2)
    case 'querying': return add('data', 2)
    case 'messaging': return add('writing', 2)
    default: return mix
  }
}

export const sessionKindOf = (mix: Mix): SessionKind => {
  const [kind, points] = (Object.entries(mix) as [keyof Mix, number][]).reduce((best, e) => (e[1] > best[1] ? e : best), ['code', 0] as [keyof Mix, number])
  return points === 0 ? 'chat' : kind
}

// 16 x 12 pictures for the board's right side.
const ART_OF: Readonly<Record<SessionKind, Sprite>> = {
  // A flowchart: two boxes feeding a third.
  code: [
    'bbbbb.....ccccc.', 'b...b.....c...c.', 'bbbbb.....ccccc.', '..s.........s...', '..sssssssssss...', '.......s........',
    '.......s........', '.....ggggg......', '.....g...g......', '.....ggggg......', '................', '................',
  ],
  // A map with two pins.
  research: [
    'llllllllllllllll', 'lllggllllllgglll', 'llggggllllggggll', 'lllgggrlllgggggl', 'llllggrrlllggggl', 'lllllggllllgggll',
    'llllllllllllggll', 'llgglllllllllrll', 'lggggllllllllrrl', 'llggllllllllllll', 'llllllllllllllll', '................',
  ],
  // A bar chart.
  data: [
    '................', '............yy..', '............yy..', '........gg..yy..', '........gg..yy..', '....cc..gg..yy..',
    '....cc..gg..yy..', 'bb..cc..gg..yy..', 'bb..cc..gg..yy..', 'bb..cc..gg..yy..', 'ssssssssssssssss', '................',
  ],
  // A page of text and a pen.
  writing: [
    '.ssssssssss.....', '.s........s.....', '.s.cccccc.s.....', '.s........s...y.', '.s.bbbbbb.s..yy.', '.s.bbbbb..s.yy..',
    '.s.bbbbbb.s.y...', '.s.bbbb...sk....', '.s........s.....', '.ssssssssss.....', '................', '................',
  ],
  // Two speech bubbles, one with a heart.
  chat: [
    '.bbbbbbbb.......', 'b........b......', 'b.k.k.k..b......', 'b........b......', '.bbbbbbbb.......', '..b.............',
    '.........cccccc.', '........c......c', '........c.rr...c', '........c.rr...c', '.........cccccc.', '..............c.',
  ],
}
const P_ART: Palette = { b: '#4A6FA5', c: C.clay, g: '#2E7D6B', y: C.gold, k: C.ink, r: '#FF2E63', l: '#BFE3F0', s: '#9AA0AA' }

// The board's pictures, for the well-formedness test beside ART.
export const BOARD_ART: readonly (readonly [string, Sprite, Palette])[] = Object.entries(ART_OF).map(([k, s]) => [`BOARD_${k}`, s, P_ART] as const)

const ROWS_ON_BOARD = 6

// The whiteboard: on the left the task list once there is one, a row a step
// (done teal, the one in hand clay and blinking, the rest blue); on the right
// a picture of what the session is mostly about. It sparkles for a moment when
// a step finishes, and fades in and out while the main worker wipes it.
const board = (steps: readonly Step[], now: number, isWiping: boolean, kind: SessionKind): string => {
  const out: string[] = [rect(40, 5, 44, 16, '#C9CED6'), rect(41, 6, 42, 14, '#F5F5F0')]
  const marks: string[] = []
  if (steps.length === 0) {
    marks.push(rect(43, 8, 14, 1, C.clay), rect(43, 10, 10, 1, '#4A6FA5'), rect(43, 12, 16, 1, '#4A6FA5'), rect(43, 14, 8, 1, '#2E7D6B'), rect(43, 16, 12, 1, '#4A6FA5'))
  } else {
    const cur = Math.max(0, steps.findIndex(s => s.status !== 'completed'))
    const start = Math.max(0, Math.min(cur - 2, steps.length - ROWS_ON_BOARD))
    steps.slice(start, start + ROWS_ON_BOARD).forEach((s, i) => {
      const y = 7 + i * 2
      const len = Math.max(6, Math.min(17, 4 + Math.round(s.title.length / 3)))
      const color = s.status === 'completed' ? '#7FCFD4' : s.status === 'in_progress' ? C.clay : '#4A6FA5'
      const tick = rect(43, y, 1, 1, s.status === 'completed' ? '#3FC1C9' : s.status === 'in_progress' ? C.clay : '#9AA0AA')
      marks.push(s.status === 'in_progress' ? g('a2', tick) : tick, rect(45, y, len, 1, color))
    })
  }
  marks.push(paint(ART_OF[kind], P_ART, 66, 7))
  out.push(isWiping ? g('wp', marks.join('')) : marks.join(''))
  out.push(rect(40, 21, 44, 1, '#9AA0AA'))
  const lastDone = Math.max(0, ...steps.map(s => s.doneAt ?? 0))
  if (after(now, lastDone, SPARK_MS)) {
    const at = once('spark', SPARK_MS, now, lastDone)
    out.push(`<g ${at}>${paint(SPARKLE, P_SPARKLE, 37, 3)}${paint(SPARKLE, P_SPARKLE, 82, 2)}${paint(SPARKLE, P_SPARKLE, 61, 1)}</g>`)
  }
  return out.join('')
}

// Effects that follow an event for a few seconds. `at` is when it happened; the
// negative delay picks the animation up where it is at `now`, so a redraw
// mid-way neither restarts nor freezes it, and it ends by itself.
const FX_MS = 4000
const SPARK_MS = 2500
const after = (now: number, at: number, ms: number) => at > 0 && now >= at && now - at < ms
const once = (name: string, ms: number, now: number, at: number) =>
  `style="animation:${name} ${(ms / 1000).toFixed(1)}s linear -${((now - at) / 1000).toFixed(2)}s both"`

const NIGHT = `<rect x="0" y="0" width="${SCENE_W}" height="${SCENE_H}" fill="#0A1024" fill-opacity=".28"/>`

// The Brno office's colours, matched to photos of the floor: pale oak
// panelling, the painted terracotta ceiling, light oak floor and desks with
// black legs, cognac leather, cream boucle.
const B = {
  ceiling: '#C46B4B', ceilingShade: '#A9553A', pipe: '#D07E5D',
  wall: '#E3D3B8', wallLine: '#D6C3A4', skirting: '#C9A57A',
  carpet: '#C8C3BB', carpetLine: '#BCB6AD', floor: '#E2D9CC', floorLine: '#D5CABB',
  boucle: '#ECE6DC', boucleShade: '#D9D0C2', leather: '#C0834A', rug: '#8C9DAE', rugInner: '#9DADBD',
  frame: '#2B2D31', door: '#EEEDEA', doorPanel: '#E2E0DB', handle: '#6E6A62',
  planter: '#F4F1EB', plant: '#5FA052', plantShade: '#3F7A3A',
} as const

// Light oak desks on black metal legs, as in the Brno office.
const OAK: Wood = { edge: '#E6C694', top: '#D9A867', front: '#C08F55', legs: '#2B2B2E' }

// Where the quiet zone's carpet gives way to the Community Square's oak floor.
const SQUARE_X = 146

// The office, after a Brno one. Quiet-zone desks on grey carpet behind a
// row of white planters, the Community Square on a light oak floor with the
// cream boucle sofa and the round grey-blue rug, oak panelling under the
// terracotta ceiling, the window, the plaque, the clock and the whiteboard.
const room = (hour: number, steps: readonly Step[], now: number, isWiping: boolean, kind: SessionKind, plaque: Sign): string => {
  const out: string[] = []
  out.push(`<defs><filter id="lit" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="1.2"/></filter>` +
    `<clipPath id="frame"><path d="M5 0H${SCENE_W}V${SCENE_H - 5}L${SCENE_W - 5} ${SCENE_H}H0V5Z"/></clipPath></defs>`)
  // Pale oak panelling, the terracotta ceiling with a pipe along it, oak skirting.
  out.push(rect(0, 0, SCENE_W, 26, B.wall))
  for (let x = 16; x < SCENE_W; x += 16) out.push(rect(x, 5, 1, 21, B.wallLine))
  out.push(rect(0, 0, SCENE_W, 4, B.ceiling), rect(0, 2, SCENE_W, 1, B.pipe), rect(0, 4, SCENE_W, 1, B.ceilingShade))
  out.push(rect(0, 25, SCENE_W, 2, B.skirting), `<rect x="0" y="27" width="${SCENE_W}" height="1" fill="#000" fill-opacity=".25"/>`)
  out.push(paint(CLOCK, P_CLOCK, 25, 8))
  // A white door in a black glass-wall frame.
  out.push(rect(4, 5, 14, 23, B.frame), rect(5, 6, 12, 22, B.door), rect(7, 8, 8, 8, B.doorPanel), rect(7, 18, 8, 8, B.doorPanel), rect(15, 17, 1, 1, B.handle))
  out.push(board(steps, now, isWiping, kind))
  out.push(windowPane(hour))
  out.push(sign(plaque))
  // Carpet under the desks, oak planks under the Square.
  out.push(rect(0, 28, SQUARE_X, SCENE_H - 28, B.carpet))
  for (let y = 34; y < SCENE_H; y += 12) out.push(rect(0, y, SQUARE_X, 1, B.carpetLine))
  out.push(rect(SQUARE_X, 28, SCENE_W - SQUARE_X, SCENE_H - 28, B.floor))
  for (let y = 33; y < SCENE_H; y += 6) out.push(rect(SQUARE_X, y, SCENE_W - SQUARE_X, 1, B.floorLine))
  for (let y = 28, i = 0; y < SCENE_H; y += 6, i += 1) out.push(rect(SQUARE_X + 10 + (i % 3) * 13, y, 1, 5, B.floorLine))
  out.push(`<rect x="0" y="28" width="${SCENE_W}" height="3" fill="#000" fill-opacity=".1"/>`)
  // The Square: the round rug, the curved sofa with cognac cushions, the coffee machine.
  out.push(`<ellipse cx="170" cy="86" rx="19" ry="12" fill="${B.rug}"/><ellipse cx="170" cy="86" rx="15" ry="9" fill="${B.rugInner}"/>`)
  out.push(`<rect x="158" y="47" width="32" height="2" fill="#000" fill-opacity=".2"/>`)
  out.push(rect(160, 31, 28, 4, B.boucleShade), rect(158, 34, 32, 8, B.boucle), rect(158, 42, 4, 5, B.boucle), rect(186, 42, 4, 5, B.boucle), rect(162, 42, 24, 4, B.boucleShade))
  out.push(rect(163, 35, 6, 4, B.leather), rect(179, 35, 6, 4, B.leather))
  out.push(paint(COFFEE, P_COFFEE, 148, 30))
  // A long white planter between the two rows of desks.
  out.push(`<rect x="20" y="71" width="124" height="1" fill="#000" fill-opacity=".15"/>`, rect(20, 67, 124, 3, B.planter), rect(20, 70, 124, 1, B.boucleShade))
  for (let x = 21; x < 140; x += 6) out.push(rect(x, 64, 4, 3, B.plant), rect(x + 1, 63, 2, 1, B.plantShade), rect(x + 3, 65, 1, 1, B.plantShade))
  out.push(`<rect x="182" y="119" width="8" height="2" fill="#000" fill-opacity=".2"/>`)
  out.push(paint(PLANT, P_PLANT, 182, 108))
  // Night dims the room; the desks and their screens stay lit.
  if (skyOf(hour).isNight) out.push(NIGHT)
  return out.join('')
}

const SCREEN_OFF = '#0B0F1A'
const CODE: readonly (readonly [number, number, string])[] = [
  [1, 6, '#C792EA'], [2, 8, '#82AAFF'], [2, 5, '#C3E88D'], [1, 9, '#89DDFF'], [3, 6, '#F78C6C'], [1, 4, '#C792EA'],
]
// The colour a monitor casts on the desk for each activity.
const SCREEN_LIGHT: Partial<Record<Activity, string>> = {
  typing: '#82AAFF', reading: '#E8E4D8', searching: '#82AAFF', browsing: '#E8E4D8', querying: '#C3E88D', running: '#39D353',
  testing: '#39D353', thinking: '#B0893C', delegating: '#82AAFF', messaging: '#B0893C', waiting: '#FFB000',
}

const g = (cls: string, body: string) => `<g class="${cls}">${body}</g>`

// What a monitor shows for an activity; (x, y) is the screen's top-left, 14x8.
const screen = (activity: Activity, x: number, y: number): string => {
  const line = (i: number) => rect(x + CODE[i]![0], y + 1 + i, CODE[i]![1], 1, CODE[i]![2])
  switch (activity) {
    case 'typing':
      return rect(x, y, 14, 8, '#1E2233') + line(0) + line(1) + line(2) +
        g('a3', line(3)) + g('b3', line(3) + line(4)) + g('c3', line(3) + line(4) + line(5) + rect(x + 6, y + 6, 1, 1, '#FFFFFF'))
    case 'reading':
      return rect(x, y, 14, 8, '#E8E4D8') + rect(x, y, 14, 1, '#4A6FA5') +
        g('s1', rect(x + 1, y + 2, 10, 1, '#9C968A') + rect(x + 1, y + 4, 8, 1, '#9C968A') + rect(x + 1, y + 6, 11, 1, '#9C968A')) +
        g('s2', rect(x + 1, y + 3, 9, 1, '#9C968A') + rect(x + 1, y + 5, 11, 1, '#9C968A') + rect(x + 1, y + 7, 6, 1, '#9C968A'))
    case 'running':
      return rect(x, y, 14, 8, '#0B0F0B') + rect(x + 1, y + 1, 1, 1, '#39D353') + rect(x + 3, y + 1, 6, 1, '#1F7A33') +
        g('a3', rect(x + 1, y + 3, 8, 1, '#1F7A33')) +
        g('b3', rect(x + 1, y + 3, 8, 1, '#1F7A33') + rect(x + 1, y + 5, 5, 1, '#1F7A33')) +
        g('c3', rect(x + 1, y + 3, 8, 1, '#1F7A33') + rect(x + 1, y + 5, 5, 1, '#1F7A33') + rect(x + 1, y + 7, 1, 1, '#39D353'))
    case 'thinking': {
      const dot = (i: number) => rect(x + 3 + i * 3, y + 3, 2, 2, C.gold)
      return rect(x, y, 14, 8, '#1E2233') + g('a3', dot(0)) + g('b3', dot(0) + dot(1)) + g('c3', dot(0) + dot(1) + dot(2))
    }
    case 'delegating':
      return rect(x, y, 14, 8, '#1E2233') + rect(x + 5, y + 1, 4, 2, C.gold) + rect(x + 7, y + 3, 1, 1, '#9C968A') +
        rect(x + 3, y + 4, 9, 1, '#9C968A') + rect(x + 3, y + 5, 1, 1, '#9C968A') + rect(x + 11, y + 5, 1, 1, '#9C968A') +
        rect(x + 1, y + 6, 4, 2, '#82AAFF') + rect(x + 9, y + 6, 4, 2, '#82AAFF') +
        g('s1', rect(x + 1, y + 6, 4, 2, '#C3E88D')) + g('s2', rect(x + 9, y + 6, 4, 2, '#C3E88D'))
    case 'searching':
      // A magnifier sweeping over the code.
      return rect(x, y, 14, 8, '#1E2233') + line(0) + line(1) + line(2) + line(3) + line(4) + line(5) +
        g('mg', paint(MAGNIFIER, P_MAGNIFIER, x + 1, y + 1))
    case 'browsing':
      // A browser tab with a globe, and a page loading.
      return rect(x, y, 14, 8, '#E8E4D8') + rect(x, y, 14, 1, '#4A6FA5') + rect(x + 1, y, 4, 1, '#E8E4D8') +
        paint(GLOBE, P_GLOBE, x + 1, y + 2) + rect(x + 7, y + 2, 6, 1, '#9C968A') + rect(x + 7, y + 4, 5, 1, '#9C968A') +
        rect(x + 1, y + 7, 12, 1, '#C9CED6') + `<g class="ld" style="transform-origin:${x + 1}px ${y + 7}px">${rect(x + 1, y + 7, 12, 1, '#4A6FA5')}</g>`
    case 'querying': {
      // A bar chart building up.
      const bar = (i: number, h: number, c: string) => rect(x + 2 + i * 3, y + 7 - h, 2, h, c)
      return rect(x, y, 14, 8, '#1E2233') + rect(x + 1, y + 7, 12, 1, '#4A5068') +
        g('a3', bar(0, 2, '#82AAFF')) + g('b3', bar(0, 2, '#82AAFF') + bar(1, 4, '#C3E88D')) +
        g('c3', bar(0, 2, '#82AAFF') + bar(1, 4, '#C3E88D') + bar(2, 3, '#F78C6C') + bar(3, 6, C.gold))
    }
    case 'testing': {
      // Test dots going green, then the all-clear line.
      const row = (n: number) => [0, 1, 2, 3, 4].map(i => rect(x + 2 + i * 2, y + 3, 1, 1, i < n ? '#39D353' : '#2F3A2F')).join('')
      return rect(x, y, 14, 8, '#0B0F0B') + rect(x + 1, y + 1, 6, 1, '#1F7A33') +
        g('a3', row(1)) + g('b3', row(3)) + g('c3', row(5) + rect(x + 2, y + 5, 9, 1, '#39D353'))
    }
    case 'messaging':
      return rect(x, y, 14, 8, '#1E2233') + paint(ENVELOPE, P_ENVELOPE, x + 4, y + 2) +
        g('s1', rect(x + 10, y + 3, 2, 1, C.gold)) + g('s2', rect(x + 10, y + 5, 2, 1, C.gold))
    case 'waiting':
      return rect(x, y, 14, 8, '#2A1F0A') + g('a2', paint(QUESTION, P_GLYPH_SCREEN, x + 5, y + 1))
    default:
      return rect(x, y, 14, 8, SCREEN_OFF)
  }
}

// A desk as it stands empty: desk, monitor (off), keyboard, a prop, the chair.
// The main worker's (seat 0) holds their mug with `coffee` rows left, steaming while it is fresh.
// A desk's wood: its top edge, top, front and legs.
type Wood = { edge: string; top: string; front: string; legs: string }

const station = (seat: number, coffee: number, wood: Wood = OAK): string => {
  const x = deskX(seat)
  const y = deskY(seat)
  const out = [
    `<rect x="${x}" y="${y + 13}" width="30" height="2" fill="#000" fill-opacity=".18"/>`,
    rect(x + 1, y + 9, 2, 4, wood.legs), rect(x + 27, y + 9, 2, 4, wood.legs),
    rect(x, y, 30, 1, wood.edge), rect(x, y + 1, 30, 4, wood.top), rect(x, y + 5, 30, 4, wood.front),
    rect(x + 7, y - 12, 16, 10, '#1E1E24'), rect(x + 8, y - 11, 14, 8, SCREEN_OFF),
    rect(x + 14, y - 2, 2, 1, '#1E1E24'), rect(x + 12, y - 1, 6, 1, '#1E1E24'),
    rect(x + 11, y + 2, 8, 2, '#C9CED6'),
  ]
  if (seat === 0) {
    out.push(paint(cup(coffee), P_CUP, x + 24, y - 4))
    if (coffee >= 3) out.push(g('a2', paint(STEAM_A, P_STEAM, x + 25, y - 7)), g('b2', paint(STEAM_B, P_STEAM, x + 25, y - 7)))
  } else if (seat % 3 === 0) out.push(paint(MUG, P_MUG, x + 24, y + 1))
  if (seat % 3 === 1) out.push(rect(x + 2, y + 1, 6, 3, '#F5F5F0'), rect(x + 3, y + 2, 4, 1, '#9C968A'))
  if (seat % 3 === 2) out.push(rect(x + 24, y + 1, 3, 3, '#A0522D'), rect(x + 23, y - 2, 2, 3, '#3E8E41'), rect(x + 26, y - 3, 2, 4, '#2E6B30'))
  out.push(`<rect x="${x + 9}" y="${y + 13}" width="12" height="1" fill="#000" fill-opacity=".2"/>`)
  out.push(paint(CHAIR, P_CHAIR, x + 8, y + 7))
  return out.join('')
}

const blinkDelay = (look: number) => `style="animation-delay:-${(look * 0.7).toFixed(1)}s"`

// Head and shoulders, front view, as a 10x10 sprite at (x, y): the pane's avatar.
export const bust = (look: number, x: number, y: number): string => {
  const pal = personPalette(look)
  const l = lookOf(look)
  return paint(l.isLong ? HEAD_FRONT_LONG : HEAD_FRONT_SHORT, pal, x, y) +
    paint(BODY_FRONT.slice(0, 2), pal, x, y + 8) +
    gearFront(look, x, y)
}

const shadow = (x: number, y: number) => `<rect x="${x + 1}" y="${y + 17}" width="8" height="1" fill="#000" fill-opacity=".25"/>`

type Pose = 'stand' | 'walk' | 'sit'

const standing = (look: number, x: number, y: number, pose: Pose = 'stand'): string => {
  const pal = personPalette(look)
  const l = lookOf(look)
  const head = l.isLong ? HEAD_FRONT_LONG : HEAD_FRONT_SHORT
  const legs = pose === 'walk'
    ? g('wa', paint(LEGS_WALK_A, pal, x, y + 14)) + g('wb', paint(LEGS_WALK_B, pal, x, y + 14))
    : paint(pose === 'sit' ? LEGS_SIT : LEGS_STAND, pal, x, y + 14)
  // Seated on the sofa, the sofa takes the shadow.
  return (pose === 'sit' ? '' : shadow(x, y)) + paint(head, pal, x, y) + paint(BODY_FRONT, pal, x, y + 8) + legs +
    gearFront(look, x, y) +
    `<g class="bk" ${blinkDelay(look)}>${paint(EYES_SHUT, pal, x, y + 4)}</g>`
}

// Shown once the walk there ends (at once when there was none). Held out of
// sight while the animation runs, so with motion off it simply stands there.
const arriving = (rem: number, body: string) =>
  rem > 0 ? `<g style="animation:away ${rem.toFixed(2)}s linear">${body}</g>` : body

// Thinking this long shows a thought cloud over the head.
const THINK_MS = 3000
const MAX_SHEETS = 5

const atDesk = (a: Agent, isSleepy: boolean, now: number): string => {
  const x = deskX(a.seat)
  const y = deskY(a.seat)
  const pal = personPalette(a.look)
  const l = lookOf(a.look)
  const sx = x + 9
  const sy = y - 4
  const light = SCREEN_LIGHT[a.activity]
  // The paper stack: one sheet a file changed this turn.
  const sheets = Array.from({ length: Math.min(MAX_SHEETS, a.touched.length) }, (_, i) => rect(x + 1, y - i, 6, 1, i % 2 ? '#E2DED3' : '#F5F5F0'))
  const out = [
    light ? `<rect class="hum" x="${x + 5}" y="${y}" width="20" height="3" fill="${light}" fill-opacity=".22"/>` : '',
    screen(a.activity, x + 8, y - 11),
    rect(x + 21, y - 4, 1, 1, '#39D353'),
    ...sheets,
    paint(l.isLong ? HEAD_BACK_LONG : HEAD_BACK_SHORT, pal, sx, sy),
    paint(BODY_BACK, pal, sx, sy + 8),
    l.isLong ? paint(HAIR_TAIL, pal, sx, sy + 8) : '',
    gearBack(a.look, sx, sy),
  ]
  if (a.activity === 'typing') out.push(g('a2', paint(ARMS_A, pal, sx, sy + 9)), g('b2', paint(ARMS_B, pal, sx, sy + 9)))
  // Waiting on the person: a hand up, waving.
  if (a.activity === 'waiting') out.push(g('a2', paint(WAVE_A, pal, sx, sy + 4)), g('b2', paint(WAVE_B, pal, sx, sy + 4)))
  if (isSleepy) out.push(g('yw', paint(ARMS_UP, pal, sx, sy - 3)))
  out.push(paint(CHAIR, P_CHAIR, x + 8, y + 7))
  if (a.activity === 'waiting') out.push(g('bob', paint(BUBBLE, P_BUBBLE, x + 20, y - 21) + paint(BANG, P_GLYPH, x + 25, y - 20)))
  // Up and to the left, over the floor: higher, it ran into the whiteboard.
  if (a.activity === 'thinking' && now - a.since >= THINK_MS) {
    const dot = (i: number) => rect(x + 1 + i * 2, y - 13, 1, 1, C.ink)
    out.push(rect(x + 7, y - 7, 1, 1, C.cream), rect(x + 5, y - 9, 2, 1, C.cream),
      paint(THOUGHT, P_BUBBLE, x - 1, y - 14), g('a3', dot(0)), g('b3', dot(0) + dot(1)), g('c3', dot(0) + dot(1) + dot(2)))
  }
  // Handing work out: a paper plane flies off toward the door.
  if (a.activity === 'delegating') {
    const [px, py] = [x + 4, y - 9]
    out.push(`<g class="pl" style="--dx:${DOOR[0] + 6 - px}px;--dy:${DOOR[1] + 4 - py}px">${paint(PLANE, P_PLANE, px, py)}</g>`)
  }
  // Sending a message: envelopes float up from the desk.
  if (a.activity === 'messaging') out.push(g('up', paint(ENVELOPE, P_ENVELOPE, x + 24, y - 6)))
  // A call failed: the screen flashes red, smoke puffs up, a bead of sweat.
  if (after(now, a.failAt, FX_MS)) {
    out.push(`<g ${once('flash', FX_MS, now, a.failAt)}>${rect(x + 8, y - 11, 14, 8, '#FF2E63')}</g>`)
    out.push(`<g ${once('puff', FX_MS, now, a.failAt)}>${paint(SMOKE, P_SMOKE, x + 10, y - 16)}${paint(SMOKE, P_SMOKE, x + 16, y - 18)}${paint(DROP, P_DROP, sx + 12, sy + 1)}</g>`)
  }
  return out.join('')
}

// At the whiteboard, back to the room, wiping it while the conversation is compacted.
const atBoard = (a: Agent): string => {
  const [x, y] = BOARD
  const pal = personPalette(a.look)
  const l = lookOf(a.look)
  const bx = x - 1
  return shadow(x, y) +
    paint(l.isLong ? HEAD_BACK_LONG : HEAD_BACK_SHORT, pal, bx, y) + paint(BODY_BACK, pal, bx, y + 8) + paint(LEGS_BACK, pal, bx, y + 14) +
    (l.isLong ? paint(HAIR_TAIL, pal, bx, y + 8) : '') +
    gearBack(a.look, bx, y) +
    g('er', paint(WAVE_A, pal, bx, y + 4) + paint(ERASER, P_ERASER, bx + 10, y + 2))
}

// A turn just finished: a teal check rises from the desk.
const cheer = (a: Agent, now: number) =>
  `<g ${once('cheer', SPARK_MS, now, a.doneAt)}>${paint(CHECK, P_CHECK, deskX(Math.max(0, a.seat)) + 12, deskY(Math.max(0, a.seat)) - 22)}</g>`

// `isSofa`: the main worker sits on the sofa for their break instead of standing by it.
const inLounge = (a: Agent, isSleepy: boolean, isSofa = false): string => {
  const isSitting = isSofa && a.seat === 0
  const [x, y] = isSitting ? SOFA_MAIN : loungeSpot(a.seat)
  return standing(a.look, x, y, isSitting ? 'sit' : 'stand') +
    (isSleepy ? g('yw', paint(YAWN_FACE, personPalette(a.look), x, y + 4)) : '') +
    `<g class="sip">${paint(MUG, P_MUG, x + 8, y + 10)}${g('a2', paint(STEAM_A, P_STEAM, x + 8, y + 8))}${g('b2', paint(STEAM_B, P_STEAM, x + 8, y + 8))}</g>`
}

// Someone walking `pts` over `dur` seconds, `elapsed` into it; a negative
// `elapsed` is a walk that starts that far from now, held out of sight till then.
const walker = (look: number, id: string, pts: readonly Pt[], dur: number, elapsed: number): { css: string; svg: string } => {
  const total = lengthOf([...pts])
  let walked = 0
  const frames = pts.map((p, k) => {
    if (k > 0) walked += Math.abs(p[0] - pts[k - 1]![0]) + Math.abs(p[1] - pts[k - 1]![1])
    return `${((walked / total) * 100).toFixed(2)}%{transform:translate(${p[0]}px,${p[1]}px)}`
  })
  const [x0, y0] = pts[pts.length - 1]!
  const shown = `${(dur - Math.max(0, elapsed)).toFixed(2)}s linear${elapsed < 0 ? ` ${(-elapsed).toFixed(2)}s` : ''}`
  const delay = elapsed < 0 ? (-elapsed).toFixed(2) : `-${elapsed.toFixed(2)}`
  return {
    css: `@keyframes w${id}{${frames.join('')}}`,
    svg: `<g visibility="hidden" style="animation:here ${shown}">` +
      `<g transform="translate(${x0} ${y0})" style="animation:w${id} ${dur.toFixed(2)}s linear ${delay}s both">` +
      `${standing(look, 0, 0, 'walk')}</g></g>`,
  }
}

// A colleague drops by: once the main worker has sat on the sofa this long,
// someone from the crew walks in and sits beside them, and heads back out when
// the main worker goes back to work. Timed in CSS, so it comes with no redraw.
export const VISIT_AFTER_MS = 20_000

const visit = (main: Agent, now: number): { css: string; svg: string } | undefined => {
  if (main.doneAt <= 0) return undefined
  const pool = PERSONAS.filter(p => p.look !== main.look)
  const guest = pool[hashOf(String(main.doneAt)) % pool.length]!
  const lane = laneTop(0)
  const pts: Pt[] = [DOOR, [DOOR[0], lane], [SOFA_GUEST[0], lane], SOFA_GUEST]
  const dur = lengthOf(pts) / WALK_PX_PER_S
  const at = main.doneAt + VISIT_AFTER_MS
  if (main.place === 'lounge') {
    const elapsed = (now - at) / 1000
    const sat = arriving(Math.max(0, dur - elapsed), standing(guest.look, SOFA_GUEST[0], SOFA_GUEST[1], 'sit'))
    if (elapsed >= dur) return { css: '', svg: sat }
    const w = walker(guest.look, 'v', pts, dur, elapsed)
    return { css: w.css, svg: w.svg + sat }
  }
  // Out again, but only if they had sat down before the main worker got up.
  if (main.from !== 'lounge' || main.movedAt - at < dur * 1000) return undefined
  const elapsed = (now - main.movedAt) / 1000
  return elapsed < dur ? walker(guest.look, 'v', [...pts].reverse(), dur, elapsed) : undefined
}

const nameplate = (a: Agent): string => {
  const name = a.name.length > 9 ? `${a.name.slice(0, 8)}…` : a.name
  const w = name.length * 3 + 4
  const x = deskX(a.seat) + 15 - Math.round(w / 2)
  const y = deskY(a.seat) + 14
  return rect(x, y, w, 6, C.navy) + rect(x, y + 5, w, 1, a.isMain ? C.clay : C.gold) +
    `<text x="${x + w / 2}" y="${y + 4.2}" font-size="5" text-anchor="middle" fill="${C.cream}" font-family="ui-monospace,Menlo,Consolas,monospace">${esc(name)}</text>`
}

// What the room shows beyond the people: the task list on the whiteboard, what
// the session is mostly about, and the hour on the person's clock for the window.
// `tiredAt` is the fresh-session line as a percent of the window. `sofa`:
// breaks on the sofa, where a colleague drops by.
export type Scene = {
  sign?: Sign
  steps?: readonly Step[]
  kind?: SessionKind
  hour?: number
  tiredAt?: number
  sofa?: boolean
}

// The whole office for these agents at `now`, `width` CSS pixels wide, with the
// context window `context`% full (-1 unknown). Only the mug's level and whether
// the main worker is tired come from it, so the scene redraws rarely as it fills.
export const officeSvg = (list: readonly Agent[], now: number, width: number, context = -1, scene: Scene = {}): string => {
  const height = Math.round((width * SCENE_H) / SCENE_W)
  const coffee = mugLevel(context, scene.tiredAt)
  const isSleepy = (a: Agent) => a.isMain && isTired(context, scene.tiredAt)
  const css: string[] = []
  const floor: string[] = []
  const lounge: string[] = []
  const plates: string[] = []
  const walkers: string[] = []
  const effects: string[] = []
  const seated = new Map<number, string>()
  const isWiping = list.some(a => a.place === 'board' && isPresent(a, now))

  const isSofa = scene.sofa === true
  list.forEach((a, i) => {
    if (a.seat < 0 || !isPresent(a, now)) return
    const m = motionOf(a, now, isSofa)
    if (a.place === 'desk') seated.set(a.seat, arriving(m.rem, atDesk(a, isSleepy(a), now)))
    if (a.place === 'lounge') lounge.push(arriving(m.rem, inLounge(a, isSleepy(a), isSofa)))
    if (a.place === 'board') lounge.push(arriving(m.rem, atBoard(a)))
    if (a.place !== 'door') plates.push(nameplate(a))
    if (a.isMain && after(now, a.doneAt, SPARK_MS)) effects.push(cheer(a, now))
    if (m.isWalking) {
      const w = walker(a.look, String(i), m.pts, m.dur, m.elapsed)
      css.push(w.css)
      walkers.push(w.svg)
    }
    const guest = isSofa && a.isMain ? visit(a, now) : undefined
    if (guest !== undefined) {
      css.push(guest.css)
      lounge.push(guest.svg)
    }
  })
  for (let seat = 0; seat < SEATS; seat += 1) floor.push(station(seat, coffee), seated.get(seat) ?? '')
  const hour = scene.hour ?? new Date(now).getHours()
  const steps = scene.steps ?? []
  const kind = scene.kind ?? 'chat'

  const overflow = list.filter(a => a.seat < 0 && isPresent(a, now)).length
  const extra = overflow > 0
    ? `<text x="20" y="24" font-size="5" fill="${C.gold}" font-family="ui-monospace,Menlo,Consolas,monospace">+${overflow}</text>`
    : ''

  // Clipped to the HUD's cut corners and edged in Claude orange, like the panels around it.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${SCENE_W} ${SCENE_H}" shape-rendering="crispEdges">` +
    `${CSS}${css.length ? `<style>${css.join('')}</style>` : ''}` +
    `<g clip-path="url(#frame)">${room(hour, steps, now, isWiping, kind, scene.sign ?? ABUGO_SIGN)}${floor.join('')}${lounge.join('')}${plates.join('')}${walkers.join('')}${effects.join('')}${extra}</g>` +
    `<path d="M5 .3H${SCENE_W - 0.3}V${SCENE_H - 5}L${SCENE_W - 5} ${SCENE_H - 0.3}H.3V5Z" fill="none" stroke="#FF8A4C" stroke-opacity=".55" stroke-width=".6" shape-rendering="geometricPrecision"/></svg>`
}

export const officeAlt = (list: readonly Agent[], now: number): string => {
  const here = list.filter(a => isPresent(a, now))
  return here.length === 0 ? 'Pixel office, empty' : `Pixel office: ${here.map(describe).join('; ')}`
}
