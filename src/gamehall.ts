export const GAMEHALL_ROUND_COUNT = 6

export const GAMEHALL_GAMES = [
  {
    id: 'detective',
    title: '恐龙侦探社',
    icon: '🔎',
    skill: '观察推理',
    summary: '读一读外形和生活线索，从恐龙卡里找出真正的主角。',
    rounds: ['雾林脚印', '骨板主人', '水边的帆', '神秘来信', '雨夜访客', '最后一枚'],
  },
  {
    id: 'memory',
    title: '远古记忆牌',
    icon: '🥚',
    skill: '工作记忆',
    summary: '翻开两张牌找相同图案，记住刚才的位置再继续。',
    rounds: ['三对小牌', '四对探险牌', '五对远古牌', '早餐接龙', '逆流寻宝', '星夜长队'],
  },
  {
    id: 'maze',
    title: '迁徙迷宫',
    icon: '🧭',
    skill: '空间规划',
    summary: '绕过深水、收齐月叶，再带豆豆走到新的休息地。',
    rounds: ['溪边近路', '两片月叶', '绕开石墙', '月叶开门', '双岸接力', '三重山口'],
  },
  {
    id: 'guess',
    title: '轮流猜猜看',
    icon: '💬',
    skill: '表达倾听',
    summary: '出题人记住两条恐龙特点，猜题人听清楚再选出答案。',
    rounds: ['第一次描述', '换人再猜', '水边的大谜题', '星月舞会', '花纹小队', '彩虹巡游'],
  },
] as const

export type GamehallGameId = (typeof GAMEHALL_GAMES)[number]['id']

export interface GamehallGameRecord {
  completedRounds: boolean[]
  lastPlayedAt: string
}

export interface GamehallProgressState {
  version: 2
  records: Record<GamehallGameId, GamehallGameRecord>
}

const GAMEHALL_GAME_IDS: readonly GamehallGameId[] = GAMEHALL_GAMES.map(game => game.id)

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function emptyGameRecord(): GamehallGameRecord {
  return {
    completedRounds: Array<boolean>(GAMEHALL_ROUND_COUNT).fill(false),
    lastPlayedAt: '',
  }
}

export function createGamehallProgress(): GamehallProgressState {
  return {
    version: 2,
    records: {
      detective: emptyGameRecord(),
      memory: emptyGameRecord(),
      maze: emptyGameRecord(),
      guess: emptyGameRecord(),
    },
  }
}

function validPlayTime(value: string) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return false
  const day = value.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}T/i.test(value) && new Date(day).toISOString().startsWith(day)
}

function isGamehallGameRecord(value: unknown, count: number): value is GamehallGameRecord {
  if (!isRecord(value)) return false
  const keys = ['completedRounds', 'lastPlayedAt']
  if (Object.keys(value).some(key => !keys.includes(key)) || keys.some(key => !(key in value))) {
    return false
  }
  if (
    !Array.isArray(value.completedRounds) ||
    value.completedRounds.length !== count ||
    !Array.from(value.completedRounds).every(item => typeof item === 'boolean') ||
    typeof value.lastPlayedAt !== 'string'
  ) {
    return false
  }
  if (value.completedRounds.some(Boolean)) {
    return validPlayTime(value.lastPlayedAt)
  }
  return value.lastPlayedAt === ''
}

function validRecords(records: unknown, count: number): records is GamehallProgressState['records'] {
  if (!isRecord(records)) return false
  const keys = Object.keys(records)
  if (
    keys.length !== GAMEHALL_GAME_IDS.length ||
    keys.some(key => !GAMEHALL_GAME_IDS.includes(key as GamehallGameId))
  ) {
    return false
  }
  return GAMEHALL_GAME_IDS.every(id => isGamehallGameRecord(records[id], count))
}

export function isGamehallProgressState(value: unknown): value is GamehallProgressState {
  return isRecord(value) && value.version === 2 && validRecords(value.records, GAMEHALL_ROUND_COUNT)
}

export function readGamehallProgress(value: unknown): GamehallProgressState | null {
  if (value === undefined) return createGamehallProgress()
  if (isGamehallProgressState(value)) return clone(value)
  if (!isRecord(value) || value.version !== 1 || !validRecords(value.records, 3)) return null
  const upgraded = createGamehallProgress()
  for (const id of GAMEHALL_GAME_IDS) {
    const old = value.records[id]
    upgraded.records[id].completedRounds.splice(0, 3, ...old.completedRounds)
    upgraded.records[id].lastPlayedAt = old.lastPlayedAt
  }
  return upgraded
}

export function recordGamehallRoundProgress(
  state: GamehallProgressState,
  gameId: GamehallGameId,
  roundIndex: number,
  now: string,
): {
  state: GamehallProgressState
  firstRound: boolean
  completedGame: boolean
  error?: string
} {
  const rejected = {
    state,
    firstRound: false,
    completedGame: false,
  }
  if (!isGamehallProgressState(state)) {
    return { ...rejected, error: '家庭游戏厅进度已损坏。' }
  }
  if (!GAMEHALL_GAME_IDS.includes(gameId)) {
    return { ...rejected, error: '没有找到这组家庭游戏。' }
  }
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= GAMEHALL_ROUND_COUNT) {
    return { ...rejected, error: '游戏关卡编号无效。' }
  }
  if (!validPlayTime(now)) {
    return { ...rejected, error: '游戏记录时间无效。' }
  }
  const next = clone(state)
  const record = next.records[gameId]
  const wasAllComplete = record.completedRounds.every(Boolean)
  const firstRound = !record.completedRounds[roundIndex]
  record.completedRounds[roundIndex] = true
  record.lastPlayedAt = now
  return {
    state: next,
    firstRound,
    completedGame: firstRound && !wasAllComplete && record.completedRounds.every(Boolean),
  }
}

export function totalGamehallRounds(state: GamehallProgressState): number {
  if (!isGamehallProgressState(state)) return 0
  return GAMEHALL_GAME_IDS.reduce(
    (total, id) => total + state.records[id].completedRounds.filter(Boolean).length,
    0,
  )
}

export interface ParadeOutfit {
  pattern: 'dots' | 'stripes' | 'triangles'
  badge: 'star' | 'moon' | 'heart'
}

export interface DinoCard {
  outfit?: ParadeOutfit
  id: string
  icon: string
  name: string
  traits: readonly [string, string]
}

export const DINO_CARDS: Record<string, DinoCard> = {
  triceratops: {
    id: 'triceratops',
    icon: '🌿',
    name: '三角龙',
    traits: ['三只角和大头盾', '爱吃植物'],
  },
  stegosaurus: {
    id: 'stegosaurus',
    icon: '🌳',
    name: '剑龙',
    traits: ['背上竖着一排骨板', '爱吃植物'],
  },
  ankylosaurus: {
    id: 'ankylosaurus',
    icon: '🛡️',
    name: '甲龙',
    traits: ['尾巴末端像骨锤', '爱吃植物'],
  },
  parasaurolophus: {
    id: 'parasaurolophus',
    icon: '📯',
    name: '副栉龙',
    traits: ['头顶有长长的头冠', '常在浅水边活动'],
  },
  spinosaurus: {
    id: 'spinosaurus',
    icon: '🐊',
    name: '棘龙',
    traits: ['背上有高高的帆', '常在浅水边捕鱼'],
  },
  velociraptor: {
    id: 'velociraptor',
    icon: '🪶',
    name: '迅猛龙',
    traits: ['轻快的双足', '爱吃肉'],
  },
}

function card(id: string): DinoCard {
  const found = DINO_CARDS[id]
  if (!found) throw new RangeError(`未知恐龙卡：${id}`)
  return found
}

// 巡游队员的花纹与徽记是岛上的装扮，两条图线索分别描述一个特征。
function paradeCard(id: string, name: string, pattern: ParadeOutfit['pattern'], badge: ParadeOutfit['badge']): DinoCard {
  const patterns = { dots: '圆点花纹', stripes: '竖条花纹', triangles: '三角花纹' }
  const badges = { star: '星星徽记', moon: '月亮徽记', heart: '爱心徽记' }
  return { id, name, icon: '🦕', outfit: { pattern, badge }, traits: [patterns[pattern], badges[badge]] }
}

const pip = paradeCard('pip', '泡泡', 'dots', 'star')
const dew = paradeCard('dew', '露露', 'dots', 'moon')
const plum = paradeCard('plum', '小梅', 'dots', 'heart')
const ray = paradeCard('ray', '阳阳', 'stripes', 'star')
const tide = paradeCard('tide', '小浪', 'stripes', 'moon')
const berry = paradeCard('berry', '莓莓', 'stripes', 'heart')
const peak = paradeCard('peak', '山山', 'triangles', 'star')
const mist = paradeCard('mist', '小雾', 'triangles', 'moon')
const bud = paradeCard('bud', '芽芽', 'triangles', 'heart')

// 恐龙侦探社

export interface DetectiveRoundDefinition {
  title: string
  intro: string
  clues: readonly [string, string]
  suspects: readonly DinoCard[]
  targetId: string
  clueMatches: Record<string, readonly [boolean, boolean]>
}

function paradeCase(title: string, intro: string, suspects: DinoCard[], clues: [string, string],
  match: (outfit: ParadeOutfit) => [boolean, boolean]): DetectiveRoundDefinition {
  const clueMatches = Object.fromEntries(suspects.map(dino => [dino.id, match(dino.outfit!)]))
  const answers = suspects.filter(dino => clueMatches[dino.id].every(Boolean))
  if (answers.length !== 1) throw new Error(title + '需要唯一答案')
  return { title, intro, suspects, clues, clueMatches, targetId: answers[0].id }
}

export const DETECTIVE_ROUNDS: readonly DetectiveRoundDefinition[] = [
  {
    title: '雾林脚印',
    intro: '雾里闪过一只恐龙，留下两条观察记录。看看哪张卡最符合。',
    clues: ['它头上有三只角，还有圆圆的大头盾。', '它是植食恐龙，喜欢和家人一起活动。'],
    suspects: [card('triceratops'), card('stegosaurus'), card('ankylosaurus')],
    targetId: 'triceratops',
    clueMatches: {
      triceratops: [true, true],
      stegosaurus: [false, true],
      ankylosaurus: [false, true],
    },
  },
  {
    title: '骨板主人',
    intro: '树林边的骨板挡出了一条弯道。第一条线索还不够，再看第二条。',
    clues: ['它是植食恐龙，只吃植物。', '它背上竖着两排高高的骨板。'],
    suspects: [
      card('triceratops'),
      card('stegosaurus'),
      card('ankylosaurus'),
      card('parasaurolophus'),
    ],
    targetId: 'stegosaurus',
    clueMatches: {
      triceratops: [true, false],
      stegosaurus: [true, true],
      ankylosaurus: [true, false],
      parasaurolophus: [true, false],
    },
  },
  {
    title: '水边的帆',
    intro: '浅水里有一串很大的足迹。把外形和生活地合起来，才不会被长头冠骗到。',
    clues: ['它常在浅水或岸边活动。', '它背上有高高的帆状结构。'],
    suspects: [
      card('parasaurolophus'),
      card('spinosaurus'),
      card('stegosaurus'),
      card('velociraptor'),
      card('triceratops'),
    ],
    targetId: 'spinosaurus',
    clueMatches: {
      parasaurolophus: [true, false],
      spinosaurus: [true, true],
      stegosaurus: [false, false],
      velociraptor: [false, false],
      triceratops: [false, false],
    },
  },
  paradeCase('神秘来信', '谁送来了这封信？找出两条线索都符合的小恐龙。', [dew, ray, pip, tide],
    ['送信员头上有圆点。', '胸前的徽记是一颗星星。'],
    outfit => [outfit.pattern === 'dots', outfit.badge === 'star']),
  paradeCase('雨夜访客', '是谁在雨夜送来了伞？先排除不符合的花纹。', [peak, plum, dew, mist, berry],
    ['来客头上没有圆点。', '雨中闪着一枚月亮徽记。'],
    outfit => [outfit.pattern !== 'dots', outfit.badge === 'moon']),
  paradeCase('最后一枚', '最后一枚邀请函该送给谁？两条线索都在说要排除谁。', [ray, plum, tide, berry, bud, pip],
    ['收信的小恐龙没有竖条花纹。', '它戴的也不是爱心徽记。'],
    outfit => [outfit.pattern !== 'stripes', outfit.badge !== 'heart']),
]

export interface DetectiveState {
  gameId: 'detective'
  roundIndex: number
  cluesShown: 1 | 2
  tried: string[]
  moves: number
  completed: boolean
  message: string
}

function checkedRoundIndex(roundIndex: number): void {
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= GAMEHALL_ROUND_COUNT) {
    throw new RangeError('游戏关卡不存在。')
  }
}

export function startDetectiveRound(roundIndex: number): DetectiveState {
  checkedRoundIndex(roundIndex)
  return {
    gameId: 'detective',
    roundIndex,
    cluesShown: 1,
    tried: [],
    moves: 0,
    completed: false,
    message: '先读第一条线索。需要时还可以展开第二条。',
  }
}

export function revealDetectiveClue(state: DetectiveState): DetectiveState {
  if (state.completed || state.cluesShown === 2) return state
  const round = DETECTIVE_ROUNDS[state.roundIndex]
  return {
    ...state,
    cluesShown: 2,
    message: `新线索：${round.clues[1]}`,
  }
}

export function chooseDetective(
  state: DetectiveState,
  suspectId: string,
): { state: DetectiveState; outcome: 'possible' | 'correct' | 'wrong' | 'invalid' | 'complete'; message: string } {
  if (state.completed) return { state, outcome: 'complete', message: '已经找到这只恐龙啦，可以进入下一关。' }
  const round = DETECTIVE_ROUNDS[state.roundIndex]
  const found = round.suspects.find(suspect => suspect.id === suspectId)
  if (!found) {
    return { state, outcome: 'invalid', message: '请从这一关的恐龙卡里选择。' }
  }
  if (found.outfit && state.cluesShown === 1 && round.clueMatches[suspectId][0]) {
    const message = '这张卡符合第一条线索！再看一条，才能确定是谁。'
    return { state: { ...state, message }, outcome: 'possible', message }
  }
  if (suspectId === round.targetId) {
    return {
      state: {
        ...state,
        tried: state.tried.includes(suspectId) ? state.tried : [...state.tried, suspectId],
        moves: state.moves + 1,
        completed: true,
        message: `找到啦，是${found.name}！${found.traits[0]}，${found.traits[1]}。`,
      },
      outcome: 'correct',
      message: `找到啦，是${found.name}！`,
    }
  }
  const fit = round.clueMatches[suspectId]
  const fitsShownClues = fit?.slice(0, state.cluesShown).every(Boolean) ?? false
  const message = fitsShownClues && state.cluesShown === 1
    ? '它也符合这条线索，但还有其他候选。再展开一条线索，才能排除它。'
    : '它和已经展开的线索不相符，已经排除。'
  return {
    state: {
      ...state,
      tried: !fitsShownClues && !state.tried.includes(suspectId)
        ? [...state.tried, suspectId]
        : state.tried,
      moves: state.moves + 1,
      message,
    },
    outcome: 'wrong',
    message,
  }
}

// 远古记忆牌

export interface MemoryPairDefinition {
  id: string
  icon: string
  label: string
}

export interface MemoryRoundDefinition {
  ordered?: boolean
  title: string
  intro: string
  pairs: readonly MemoryPairDefinition[]
  hint: string
}

const EGG_PAIR = { id: 'egg', icon: '🥚', label: '三角龙蛋' }
const TRACK_PAIR = { id: 'track', icon: '👣', label: '足迹石' }
const LEAF_PAIR = { id: 'leaf', icon: '🍃', label: '月桂叶' }
const STONE_PAIR = { id: 'stone', icon: '🪨', label: '平滑石' }
const SUN_PAIR = { id: 'sun', icon: '☀️', label: '太阳徽章' }

export const MEMORY_ROUNDS: readonly MemoryRoundDefinition[] = [
  {
    title: '三对小牌',
    intro: '六张牌里有三对图案。每次翻开两张，找出完全相同的一对。',
    pairs: [EGG_PAIR, TRACK_PAIR, LEAF_PAIR],
    hint: '先翻开没见过的牌，把位置和图案一起记下来。',
  },
  {
    title: '四对探险牌',
    intro: '八张牌里多了一块平滑石。不一样也可以先记住位置。',
    pairs: [EGG_PAIR, TRACK_PAIR, LEAF_PAIR, STONE_PAIR],
    hint: '刚才翻错的两张牌，往往就是下一对相遇的线索。',
  },
  {
    title: '五对远古牌',
    intro: '十张牌里有五对图案。慢慢想，不需要抢时间。',
    pairs: [EGG_PAIR, TRACK_PAIR, LEAF_PAIR, STONE_PAIR, SUN_PAIR],
    hint: '把牌面分成角落和中间两部分，会更容易记住。',
  },
  {
    title: '早餐接龙', ordered: true,
    intro: '看图排队，先找两片叶子，再找两颗蛋，最后找脚印。',
    pairs: [LEAF_PAIR, EGG_PAIR, TRACK_PAIR],
    hint: '翻到后面才需要的牌，先记住它在哪里。',
  },
  {
    title: '逆流寻宝', ordered: true,
    intro: '按小河边的路标顺序配对，留意石头和龙蛋的位置。',
    pairs: [STONE_PAIR, TRACK_PAIR, EGG_PAIR, LEAF_PAIR],
    hint: '轮到家人时，说一说你记住的牌在第几排。',
  },
  {
    title: '星夜长队', ordered: true,
    intro: '从太阳出发，按图案顺序找齐五对牌。',
    pairs: [SUN_PAIR, LEAF_PAIR, STONE_PAIR, TRACK_PAIR, EGG_PAIR],
    hint: '从左往右找，先记两张牌的位置，再试下一对。',
  },
]

export function memoryTarget(state: MemoryState) {
  const round = MEMORY_ROUNDS[state.roundIndex]
  return round.ordered ? round.pairs[state.matched.length / 2] : undefined
}

export interface MemoryCard {
  id: string
  pairId: string
  icon: string
  label: string
}

export interface MemoryState {
  gameId: 'memory'
  roundIndex: number
  deck: MemoryCard[]
  selected: string[]
  mismatch: string[]
  matched: string[]
  moves: number
  completed: boolean
  message: string
  hint: string
}

function seededRandom(seed: number) {
  let value = Math.trunc(seed) >>> 0
  return () => {
    value = (value + 0x6d2b79f5) >>> 0
    let t = value
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createMemoryDeck(roundIndex: number, seed = 7403 + roundIndex * 37): MemoryCard[] {
  checkedRoundIndex(roundIndex)
  const deck = MEMORY_ROUNDS[roundIndex].pairs.flatMap(pair => [
    { id: `${pair.id}-a`, pairId: pair.id, icon: pair.icon, label: pair.label },
    { id: `${pair.id}-b`, pairId: pair.id, icon: pair.icon, label: pair.label },
  ])
  const random = seededRandom(seed)
  for (let index = deck.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1))
    ;[deck[index], deck[swap]] = [deck[swap], deck[index]]
  }
  return deck
}

export function startMemoryRound(roundIndex: number, seed?: number): MemoryState {
  checkedRoundIndex(roundIndex)
  return {
    gameId: 'memory',
    roundIndex,
    deck: createMemoryDeck(roundIndex, seed),
    selected: [],
    mismatch: [],
    matched: [],
    moves: 0,
    completed: false,
    message: MEMORY_ROUNDS[roundIndex].ordered ? '从左到右，按亮起的图案配对。' : '先翻开一张牌，再找和它相同的另一张。',
    hint: '',
  }
}

export function flipMemoryCard(
  state: MemoryState,
  cardId: string,
): {
  state: MemoryState
  outcome: 'flip' | 'match' | 'mismatch' | 'complete' | 'invalid'
  message: string
} {
  if (state.completed) return { state, outcome: 'complete', message: '这一关的牌都配对啦。' }
  if (state.mismatch.length) {
    return { state, outcome: 'invalid', message: '先记住刚才翻错的两张牌，再继续。' }
  }
  const chosen = state.deck.find(card => card.id === cardId)
  if (!chosen) return { state, outcome: 'invalid', message: '这张牌不存在。' }
  if (state.matched.includes(cardId) || state.selected.includes(cardId)) {
    return { state, outcome: 'invalid', message: '这张牌已经翻开了，换一张吧。' }
  }
  const target = memoryTarget(state)
  if (state.selected.length === 0) {
    const message = target && chosen.pairId !== target.id
      ? `先记住${chosen.label}的位置，再翻一张。这轮要找${target.label}。`
      : `翻开了${chosen.label}，再找一张相同图案。`
    return {
      state: { ...state, selected: [cardId], message },
      outcome: 'flip',
      message,
    }
  }
  const first = state.deck.find(card => card.id === state.selected[0])!
  const same = first.pairId === chosen.pairId
  if (same && (!target || target.id === chosen.pairId)) {
    const matched = [...state.matched, first.id, chosen.id]
    const completed = matched.length === state.deck.length
    const message = completed
      ? `全部配对成功！一共尝试了 ${state.moves + 1} 次。`
      : `${first.icon} ${first.label}是一对，继续找下一对。`
    return {
      state: {
        ...state,
        selected: [],
        matched,
        moves: state.moves + 1,
        completed,
        message,
      },
      outcome: completed ? 'complete' : 'match',
      message,
    }
  }
  const message = same && target
    ? `找对了一对！先记住位置，这次要先找${target.label}。`
    : `不是一对。记住${first.label}和${chosen.label}的位置，再翻回去继续。`
  return {
    state: {
      ...state,
      selected: [],
      mismatch: [first.id, chosen.id],
      moves: state.moves + 1,
      message,
    },
    outcome: 'mismatch',
    message,
  }
}

export function clearMemoryMismatch(state: MemoryState): MemoryState {
  if (!state.mismatch.length) return state
  return {
    ...state,
    mismatch: [],
    message: '牌翻回去了。继续找相同的一对。',
  }
}

export function revealMemoryHint(state: MemoryState): MemoryState {
  if (state.hint) return state
  return {
    ...state,
    hint: MEMORY_ROUNDS[state.roundIndex].hint,
    message: '已展开记忆小提示，按自己的节奏继续。',
  }
}

// 迁徙迷宫

export interface MazeRoundDefinition {
  title: string
  intro: string
  grid: readonly string[]
  hint: string
}

export const MAZE_ROUNDS: readonly MazeRoundDefinition[] = [
  {
    title: '溪边近路',
    intro: '先找唯一的一片月叶，再走到草地上的休息点。',
    grid: ['S#..', '..*.', '.#..', '...G'],
    hint: '起点右边是深水，先向下绕，再沿着月叶的方向走。',
  },
  {
    title: '两片月叶',
    intro: '两片月叶都收齐后才能休息。走到小旗时还差叶子，就得先绕回去。',
    grid: ['S...#', '.#.#.', '..*..', '.#*#.', '....G'],
    hint: '中间竖着一片月叶。先绕到它，再向下找第二片。',
  },
  {
    title: '绕开石墙',
    intro: '最右边的月叶在岔路尽头。收齐三片再回头，才不会漏掉它。',
    grid: ['S.#..', '.*...', '.#.#.', '..*.*', 'G....'],
    hint: '最右边的月叶要先走到尽头，再沿原路回来，从下方去休息点。',
  },
  {
    title: '月叶开门',
    intro: '捡到一片月叶就能开门。过门后继续找，收齐再去小旗。',
    grid: ['S.1.*', '..#..', '*.#..', '.##.#', '..#.G'],
    hint: '先在左岸往下找月叶。回到起点附近，沿上方的路穿过门。',
  },
  {
    title: '双岸接力',
    intro: '两片月叶打开中间的门，过门时月叶会留在背包里。',
    grid: ['S*#.*', '.##..', '..2..', '.##.#', '*.#.G'],
    hint: '先收齐左岸上下两片月叶。过门后往右上方绕一圈。',
  },
  {
    title: '三重山口',
    intro: '按数字开三道门，每次穿过山口都要找一片新月叶。',
    grid: ['S.1..', '*.#.*', '###2#', '.3...', 'G##.*'],
    hint: '先去左边拿第一片，再穿过上方的门。下山后往右下角绕一圈。',
  },
]

export function gateCost(cell: string): number {
  return /^[123]$/.test(cell) ? Number(cell) : 0
}

export interface MazePosition {
  row: number
  col: number
}

export interface MazeState {
  gameId: 'maze'
  roundIndex: number
  path: MazePosition[]
  collected: string[]
  moves: number
  completed: boolean
  message: string
  hint: string
}

export type MazeDirection = 'up' | 'down' | 'left' | 'right'

export function mazePositionKey(position: MazePosition): string {
  return `${position.row},${position.col}`
}

export function mazeRoundCells(roundIndex: number): readonly string[] {
  checkedRoundIndex(roundIndex)
  return MAZE_ROUNDS[roundIndex].grid.flatMap(row => [...row])
}

function mazeMeta(roundIndex: number) {
  const grid = MAZE_ROUNDS[roundIndex].grid
  const rows = grid.length
  const cols = grid[0]?.length ?? 0
  if (!rows || !cols || grid.some(row => row.length !== cols)) throw new RangeError('迷宫地图尺寸不一致。')
  let start: MazePosition | null = null
  let goal: MazePosition | null = null
  const leaves: MazePosition[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = grid[row][col]
      if (cell === 'S') start = { row, col }
      else if (cell === 'G') goal = { row, col }
      else if (cell === '*') leaves.push({ row, col })
      else if (cell !== '.' && cell !== '#' && !gateCost(cell)) throw new RangeError('迷宫地图含有未知格子。')
    }
  }
  if (!start || !goal) throw new RangeError('迷宫地图缺少起点或终点。')
  return { grid, rows, cols, start, goal, leaves }
}

export function startMazeRound(roundIndex: number): MazeState {
  checkedRoundIndex(roundIndex)
  const meta = mazeMeta(roundIndex)
  return {
    gameId: 'maze',
    roundIndex,
    path: [meta.start],
    collected: [],
    moves: 0,
    completed: false,
    message: '上下左右一次走一格，深水格不能进入。',
    hint: '',
  }
}

const MAZE_DELTAS: Record<MazeDirection, MazePosition> = {
  up: { row: -1, col: 0 },
  down: { row: 1, col: 0 },
  left: { row: 0, col: -1 },
  right: { row: 0, col: 1 },
}

export function currentMazePosition(state: MazeState): MazePosition {
  return state.path[state.path.length - 1]
}

export function moveMaze(
  state: MazeState,
  direction: MazeDirection,
): { state: MazeState; outcome: 'move' | 'leaf' | 'complete' | 'blocked' | 'need-leaves' | 'done'; message: string } {
  if (state.completed) return { state, outcome: 'done', message: '已经到休息点啦。' }
  const meta = mazeMeta(state.roundIndex)
  const current = currentMazePosition(state)
  const delta = MAZE_DELTAS[direction]
  const next = { row: current.row + delta.row, col: current.col + delta.col }
  if (next.row < 0 || next.row >= meta.rows || next.col < 0 || next.col >= meta.cols) {
    return { state, outcome: 'blocked', message: '那边超出了地图，换一个方向。' }
  }
  const cell = meta.grid[next.row][next.col]
  if (cell === '#') return { state, outcome: 'blocked', message: '前面是深水，换一条路。' }
  const cost = gateCost(cell)
  if (cost > state.collected.length) {
    return { state, outcome: 'blocked', message: `这道门需要 ${cost} 片月叶，还差 ${cost - state.collected.length} 片。` }
  }
  const nextKey = mazePositionKey(next)
  const goalKey = mazePositionKey(meta.goal)
  const leafKeys = new Set(meta.leaves.map(mazePositionKey))
  const collected = new Set(state.collected)
  const picked = leafKeys.has(nextKey) && !collected.has(nextKey)
  if (picked) collected.add(nextKey)
  if (nextKey === goalKey && collected.size < leafKeys.size) {
    const left = leafKeys.size - collected.size
    return { state, outcome: 'need-leaves', message: `还差 ${left} 片月叶，先继续探索。` }
  }
  const path = [...state.path, next]
  const completed = nextKey === goalKey && collected.size === leafKeys.size
  const message = completed
    ? `收齐 ${leafKeys.size} 片月叶，安全到达休息点！`
    : picked
      ? `捡到一片月叶，还差 ${leafKeys.size - collected.size} 片。`
      : nextKey === goalKey
        ? '安全到达休息点。'
        : '向前走了一格，也可以随时退一步。'
  return {
    state: {
      ...state,
      path,
      collected: [...collected],
      moves: state.moves + 1,
      completed,
      message,
    },
    outcome: completed ? 'complete' : picked ? 'leaf' : 'move',
    message,
  }
}

export function undoMaze(state: MazeState): { state: MazeState; outcome: 'undo' | 'invalid'; message: string } {
  if (state.completed) return { state, outcome: 'invalid', message: '已经到休息点啦。' }
  if (state.path.length <= 1) return { state, outcome: 'invalid', message: '已经在起点，不能再退。' }
  const meta = mazeMeta(state.roundIndex)
  const leafKeys = new Set(meta.leaves.map(mazePositionKey))
  const path = state.path.slice(0, -1)
  const collected = [...new Set(path.map(mazePositionKey).filter(key => leafKeys.has(key)))]
  const message = collected.length < state.collected.length ? '退了一步，月叶也回到了原处。' : '退回上一步，可以换条路走。'
  return {
    state: { ...state, path, collected, message },
    outcome: 'undo',
    message,
  }
}

export function revealMazeHint(state: MazeState): MazeState {
  if (state.hint) return state
  return {
    ...state,
    hint: MAZE_ROUNDS[state.roundIndex].hint,
    message: '已展开方向提示，可以照着试，也可以自己找另一条路。',
  }
}

// 轮流猜猜看

export type GuessMode = 'solo' | 'duo'
export type GuessPhase = 'give' | 'handoff' | 'guess' | 'done'

export interface GuessRoundDefinition {
  title: string
  intro: string
  candidates: readonly DinoCard[]
  soloTargetId: string
}

export const GUESS_ROUNDS: readonly GuessRoundDefinition[] = [
  {
    title: '第一次描述',
    intro: '先读两条外观和生活线索，猜猜卡里是哪位恐龙朋友。',
    candidates: [card('triceratops'), card('stegosaurus'), card('ankylosaurus')],
    soloTargetId: 'triceratops',
  },
  {
    title: '换人再猜',
    intro: '新的轮次换一种恐龙。出题人记住特点后，把设备交给猜题人。',
    candidates: [
      card('triceratops'),
      card('stegosaurus'),
      card('ankylosaurus'),
      card('parasaurolophus'),
    ],
    soloTargetId: 'parasaurolophus',
  },
  {
    title: '水边的大谜题',
    intro: '候选卡更多了，先说清外形，再补充它常在哪里活动。',
    candidates: [
      card('parasaurolophus'),
      card('spinosaurus'),
      card('stegosaurus'),
      card('velociraptor'),
      card('triceratops'),
    ],
    soloTargetId: 'spinosaurus',
  },
  {
    title: '星月舞会', intro: '看看头上的花纹和胸前的徽记，找出舞伴。',
    candidates: [pip, tide, ray, dew], soloTargetId: 'tide',
  },
  {
    title: '花纹小队', intro: '同样的花纹有两只！再用徽记认出队友。',
    candidates: [bud, ray, plum, peak, berry, pip], soloTargetId: 'plum',
  },
  {
    title: '彩虹巡游', intro: '在九只小恐龙中，用两条线索找到领队。',
    candidates: [dew, berry, peak, ray, bud, plum, mist, pip, tide], soloTargetId: 'peak',
  },
]

export interface GuessState {
  gameId: 'guess'
  roundIndex: number
  mode: GuessMode
  phase: GuessPhase
  secretId: string | null
  tried: string[]
  attempts: number
  completed: boolean
  message: string
}

export function startGuessRound(roundIndex: number, mode: GuessMode = 'solo'): GuessState {
  checkedRoundIndex(roundIndex)
  const round = GUESS_ROUNDS[roundIndex]
  return mode === 'solo'
    ? {
        gameId: 'guess',
        roundIndex,
        mode,
        phase: 'guess',
        secretId: round.soloTargetId,
        tried: [],
        attempts: 0,
        completed: false,
        message: '读一读两条图线索，再选出对应的恐龙。',
      }
    : {
        gameId: 'guess',
        roundIndex,
        mode,
        phase: 'give',
        secretId: null,
        tried: [],
        attempts: 0,
        completed: false,
        message: '出题人先选一张秘密恐龙卡，不要直接说出答案。',
      }
}

export function guessClues(state: GuessState): readonly [string, string] | null {
  if (!state.secretId) return null
  const round = GUESS_ROUNDS[state.roundIndex]
  return round.candidates.find(candidate => candidate.id === state.secretId)?.traits ?? null
}

export function chooseGuessSecret(
  state: GuessState,
  cardId: string,
): { state: GuessState; outcome: 'selected' | 'invalid'; message: string } {
  if (state.mode !== 'duo' || state.phase !== 'give') {
    return { state, outcome: 'invalid', message: '现在不需要选择秘密卡。' }
  }
  const round = GUESS_ROUNDS[state.roundIndex]
  if (!round.candidates.some(candidate => candidate.id === cardId)) {
    return { state, outcome: 'invalid', message: '请从这一轮的恐龙卡里选择。' }
  }
  const message = '记住这两条特点，先把设备交给猜题人。'
  return {
    state: { ...state, secretId: cardId, phase: 'handoff', message },
    outcome: 'selected',
    message,
  }
}

export function handoffGuess(state: GuessState): { state: GuessState; outcome: 'ready' | 'invalid'; message: string } {
  if (state.phase !== 'handoff') {
    return { state, outcome: 'invalid', message: '还没有需要交接的秘密卡。' }
  }
  const message = '现在请猜题人听清描述，也可以一起看图线索。'
  return {
    state: { ...state, phase: 'guess', message },
    outcome: 'ready',
    message,
  }
}

export function submitGuess(
  state: GuessState,
  cardId: string,
): { state: GuessState; outcome: 'correct' | 'wrong' | 'invalid' | 'complete'; message: string } {
  if (state.completed) return { state, outcome: 'complete', message: '这一轮已经猜对啦。' }
  if (state.phase !== 'guess' || !state.secretId) {
    return { state, outcome: 'invalid', message: '先由出题人选好秘密卡，再把设备交过来。' }
  }
  const round = GUESS_ROUNDS[state.roundIndex]
  const found = round.candidates.find(candidate => candidate.id === cardId)
  if (!found) {
    return { state, outcome: 'invalid', message: '请选择这一轮出现的恐龙卡。' }
  }
  if (cardId === state.secretId) {
    const message = `猜对啦，是${found.name}！${found.traits[0]}，${found.traits[1]}。`
    return {
      state: {
        ...state,
        phase: 'done',
        completed: true,
        attempts: state.attempts + 1,
        message,
      },
      outcome: 'correct',
      message,
    }
  }
  const message = '还不是它。再听一遍特点，或者请出题人补充一条线索。'
  return {
    state: {
      ...state,
      tried: state.tried.includes(cardId) ? state.tried : [...state.tried, cardId],
      attempts: state.attempts + 1,
      message,
    },
    outcome: 'wrong',
    message,
  }
}

export type GamehallState =
  | DetectiveState
  | MemoryState
  | MazeState
  | GuessState
