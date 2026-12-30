export const ACTION_GAME_ROUND_COUNT = 3
export const ACTION_LANE_COUNT = 3
export const ACTION_ACTION_WINDOW = 0.72
export const ACTION_SLOW_DURATION = 0.68
export const ACTION_SLOW_FACTOR = 0.42

export const ACTION_GAMES = [
  {
    id: 'ski',
    title: '恐龙滑雪',
    icon: '⛷️',
    skill: '反应切换',
    summary: '上下换道躲开圆石，抓住时机跃过倒木，收集沿途星片。',
    rounds: ['松林热身', '雪坡弯道', '极光冲刺'],
  },
  {
    id: 'flight',
    title: '翼龙飞行',
    icon: '🪽',
    skill: '高度控制',
    summary: '调整飞行高度避开石柱，在风暴云靠近时拍翅穿过，收集小鱼。',
    rounds: ['云海启航', '峡谷气流', '落日航线'],
  },
  {
    id: 'egg',
    title: '恐龙蛋运输',
    icon: '🥚',
    skill: '平稳协作',
    summary: '换道绕开石头，遇到颠簸坡及时稳住蛋篮，沿途收集羽毛。',
    rounds: ['草坡慢行', '花谷接力', '星夜归巢'],
  },
] as const

export type ActionGameId = (typeof ACTION_GAMES)[number]['id']
export type ActionLane = 0 | 1 | 2
export type ActionDirection = 'up' | 'down'
export type ActionItemKind = 'avoid' | 'action' | 'collectible'

export interface ActionCourseItem {
  id: string
  at: number
  lane: ActionLane
  kind: ActionItemKind
  label: string
}

export interface ActionRoundDefinition {
  title: string
  intro: string
  /** Total course distance. */
  duration: number
  /** Distance covered per second when moving at full speed. */
  speed: number
  actionLabel: string
  actionHint: string
  kindCopy?: string
  items: readonly ActionCourseItem[]
}

export interface ActionState {
  gameId: ActionGameId
  roundIndex: number
  lane: ActionLane
  distance: number
  duration: number
  speed: number
  actionRemaining: number
  slowRemaining: number
  completed: boolean
  bumped: number
  collected: number
  resolved: string[]
}

export type ActionEventType = 'bump' | 'collect' | 'complete'

export interface ActionEvent {
  type: ActionEventType
  itemId: string
  label: string
  kind?: ActionItemKind
}

export interface ActionStepResult {
  state: ActionState
  events: ActionEvent[]
}

export interface ActionGameRecord {
  completedRounds: boolean[]
  lastPlayedAt: string
}

export interface ActionProgressState {
  version: 1
  records: Record<ActionGameId, ActionGameRecord>
}

const ACTION_GAME_IDS: readonly ActionGameId[] = ACTION_GAMES.map(game => game.id)
const STEP_SECONDS = 0.02
const MIN_LANE: ActionLane = 0
const MAX_LANE: ActionLane = 2

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function makeItems(
  gameId: ActionGameId,
  roundIndex: number,
  entities: readonly (readonly [
    at: number,
    lane: ActionLane,
    kind: ActionItemKind,
    label: string,
  ])[],
): ActionCourseItem[] {
  return entities.map(([at, lane, kind, label], index) => ({
    id: `${gameId}-${roundIndex + 1}-${index + 1}`,
    at,
    lane,
    kind,
    label,
  }))
}

const SKI_ITEMS: readonly (readonly [
  at: number,
  lane: ActionLane,
  kind: ActionItemKind,
  label: string,
])[][] = [
  [
    [9, 1, 'collectible', '星片'],
    [17, 1, 'avoid', '圆石'],
    [25, 0, 'collectible', '星片'],
    [33, 0, 'action', '倒木'],
    [43, 2, 'collectible', '星片'],
    [51, 2, 'avoid', '圆石'],
    [61, 1, 'action', '倒木'],
    [66, 1, 'collectible', '星片'],
  ],
  [
    [8, 0, 'collectible', '星片'],
    [15, 0, 'avoid', '圆石'],
    [22, 2, 'collectible', '星片'],
    [30, 2, 'action', '倒木'],
    [37, 1, 'collectible', '星片'],
    [44, 1, 'avoid', '圆石'],
    [53, 0, 'action', '倒木'],
    [60, 2, 'collectible', '星片'],
    [69, 1, 'avoid', '圆石'],
    [76, 1, 'collectible', '星片'],
  ],
  [
    [8, 2, 'collectible', '星片'],
    [14, 2, 'avoid', '圆石'],
    [20, 1, 'action', '倒木'],
    [27, 0, 'collectible', '星片'],
    [34, 0, 'avoid', '圆石'],
    [41, 2, 'action', '倒木'],
    [48, 2, 'collectible', '星片'],
    [55, 1, 'avoid', '圆石'],
    [63, 0, 'action', '倒木'],
    [70, 1, 'collectible', '星片'],
    [78, 2, 'avoid', '圆石'],
    [84, 0, 'collectible', '星片'],
  ],
]

const FLIGHT_ITEMS: readonly (readonly [
  at: number,
  lane: ActionLane,
  kind: ActionItemKind,
  label: string,
])[][] = [
  [
    [10, 0, 'collectible', '小鱼'],
    [18, 0, 'avoid', '石柱'],
    [27, 2, 'collectible', '小鱼'],
    [35, 2, 'action', '风暴云'],
    [45, 1, 'collectible', '小鱼'],
    [53, 1, 'avoid', '石柱'],
    [62, 0, 'action', '风暴云'],
    [67, 0, 'collectible', '小鱼'],
  ],
  [
    [8, 2, 'collectible', '小鱼'],
    [16, 2, 'avoid', '石柱'],
    [24, 0, 'action', '风暴云'],
    [31, 0, 'collectible', '小鱼'],
    [39, 1, 'avoid', '石柱'],
    [47, 2, 'action', '风暴云'],
    [55, 2, 'collectible', '小鱼'],
    [63, 1, 'avoid', '石柱'],
    [71, 0, 'action', '风暴云'],
    [77, 1, 'collectible', '小鱼'],
  ],
  [
    [8, 1, 'collectible', '小鱼'],
    [15, 1, 'avoid', '石柱'],
    [22, 0, 'action', '风暴云'],
    [29, 2, 'collectible', '小鱼'],
    [36, 2, 'avoid', '石柱'],
    [43, 1, 'action', '风暴云'],
    [50, 0, 'collectible', '小鱼'],
    [57, 0, 'avoid', '石柱'],
    [65, 2, 'action', '风暴云'],
    [72, 1, 'collectible', '小鱼'],
    [80, 2, 'avoid', '石柱'],
    [86, 0, 'collectible', '小鱼'],
  ],
]

const EGG_ITEMS: readonly (readonly [
  at: number,
  lane: ActionLane,
  kind: ActionItemKind,
  label: string,
])[][] = [
  [
    [9, 2, 'collectible', '羽毛'],
    [17, 2, 'avoid', '石头'],
    [26, 1, 'action', '颠簸坡'],
    [36, 0, 'collectible', '羽毛'],
    [44, 0, 'avoid', '石头'],
    [54, 1, 'action', '颠簸坡'],
    [62, 2, 'collectible', '羽毛'],
    [69, 2, 'avoid', '石头'],
  ],
  [
    [8, 0, 'collectible', '羽毛'],
    [15, 0, 'avoid', '石头'],
    [23, 2, 'action', '颠簸坡'],
    [30, 2, 'collectible', '羽毛'],
    [38, 1, 'avoid', '石头'],
    [46, 0, 'action', '颠簸坡'],
    [54, 1, 'collectible', '羽毛'],
    [62, 1, 'avoid', '石头'],
    [70, 2, 'action', '颠簸坡'],
    [76, 0, 'collectible', '羽毛'],
  ],
  [
    [8, 1, 'collectible', '羽毛'],
    [15, 1, 'avoid', '石头'],
    [22, 2, 'action', '颠簸坡'],
    [29, 0, 'collectible', '羽毛'],
    [36, 0, 'avoid', '石头'],
    [43, 1, 'action', '颠簸坡'],
    [50, 2, 'collectible', '羽毛'],
    [57, 2, 'avoid', '石头'],
    [65, 0, 'action', '颠簸坡'],
    [72, 1, 'collectible', '羽毛'],
    [80, 1, 'avoid', '石头'],
    [86, 2, 'collectible', '羽毛'],
  ],
]

export const ACTION_ROUNDS: Record<ActionGameId, readonly ActionRoundDefinition[]> = {
  ski: [
    {
      title: '松林热身',
      intro: '先熟悉换道和跳跃。圆石要绕开，倒木靠近时按动作键。',
      duration: 72,
      speed: 9,
      actionLabel: '跃过',
      actionHint: '倒木来到你这一道时按空格、Enter 或动作键；换道也能避开。',
      kindCopy: '换到安全雪道绕开圆石',
      items: makeItems('ski', 0, SKI_ITEMS[0]),
    },
    {
      title: '雪坡弯道',
      intro: '雪道变快了，看清前后顺序，再决定什么时候换道。',
      duration: 80,
      speed: 9,
      actionLabel: '跃过',
      actionHint: '倒木来到当前雪道时再跳；换到其他雪道也能绕开。',
      kindCopy: '换到安全雪道绕开圆石',
      items: makeItems('ski', 1, SKI_ITEMS[1]),
    },
    {
      title: '极光冲刺',
      intro: '星片和障碍会连续出现，保持节奏，不用追求一次都不碰。',
      duration: 88,
      speed: 9,
      actionLabel: '跃过',
      actionHint: '倒木来到当前雪道时再跳，一次动作只跃过一处。',
      kindCopy: '换到安全雪道绕开圆石',
      items: makeItems('ski', 2, SKI_ITEMS[2]),
    },
  ],
  flight: [
    {
      title: '云海启航',
      intro: '用上下键调整高度。石柱要绕开，风暴云靠近时拍翅穿过。',
      duration: 72,
      speed: 9,
      actionLabel: '拍翅',
      actionHint: '风暴云来到你这一高度时按动作键拍翅；换高度也能避开。',
      kindCopy: '上下移动高度绕开石柱',
      items: makeItems('flight', 0, FLIGHT_ITEMS[0]),
    },
    {
      title: '峡谷气流',
      intro: '小鱼会引导方向，记得先判断前方是石柱还是风暴云。',
      duration: 80,
      speed: 9,
      actionLabel: '拍翅',
      actionHint: '风暴云来到当前高度时再拍翅，石柱只挡一条高度。',
      kindCopy: '上下移动高度绕开石柱',
      items: makeItems('flight', 1, FLIGHT_ITEMS[1]),
    },
    {
      title: '落日航线',
      intro: '三条高度交替变化，按自己的节奏通过，碰撞后仍能继续。',
      duration: 88,
      speed: 9,
      actionLabel: '拍翅',
      actionHint: '风暴云来到当前高度时再拍翅，不必连续按。',
      kindCopy: '上下移动高度绕开石柱',
      items: makeItems('flight', 2, FLIGHT_ITEMS[2]),
    },
  ],
  egg: [
    {
      title: '草坡慢行',
      intro: '运输蛋篮要平稳。石头要绕开，颠簸坡靠近时稳住蛋篮。',
      duration: 72,
      speed: 9,
      actionLabel: '稳住',
      actionHint: '颠簸坡来到你这一道时按动作键稳住；换道也能避开。',
      kindCopy: '换到平坦车道绕开石头',
      items: makeItems('egg', 0, EGG_ITEMS[0]),
    },
    {
      title: '花谷接力',
      intro: '换道和稳住交替出现，先看前方，再决定下一步。',
      duration: 80,
      speed: 9,
      actionLabel: '稳住',
      actionHint: '颠簸坡来到当前车道时稳住蛋篮，石头只挡一条路。',
      kindCopy: '换到平坦车道绕开石头',
      items: makeItems('egg', 1, EGG_ITEMS[1]),
    },
    {
      title: '星夜归巢',
      intro: '沿途收集羽毛，安全把蛋送到营地。晃一下也能继续前进。',
      duration: 88,
      speed: 9,
      actionLabel: '稳住',
      actionHint: '颠簸坡来到当前车道时再稳住蛋篮，不必追求零碰撞。',
      kindCopy: '换到平坦车道绕开石头',
      items: makeItems('egg', 2, EGG_ITEMS[2]),
    },
  ],
}

export function actionRoundDefinition(gameId: ActionGameId, roundIndex: number): ActionRoundDefinition {
  if (!ACTION_GAME_IDS.includes(gameId)) throw new RangeError('没有找到这款恐龙运动游戏。')
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= ACTION_GAME_ROUND_COUNT) {
    throw new RangeError('动作游戏关卡编号无效。')
  }
  return ACTION_ROUNDS[gameId][roundIndex]
}

export function startActionRound(gameId: ActionGameId, roundIndex: number): ActionState {
  const round = actionRoundDefinition(gameId, roundIndex)
  return {
    gameId,
    roundIndex,
    lane: 1,
    distance: 0,
    duration: round.duration,
    speed: round.speed,
    actionRemaining: 0,
    slowRemaining: 0,
    completed: false,
    bumped: 0,
    collected: 0,
    resolved: [],
  }
}

export function moveAction(state: ActionState, direction: ActionDirection): ActionState {
  if (state.completed || (direction !== 'up' && direction !== 'down')) return state
  const nextLane = Math.max(MIN_LANE, Math.min(MAX_LANE, state.lane + (direction === 'up' ? -1 : 1))) as ActionLane
  return nextLane === state.lane ? state : { ...state, lane: nextLane }
}

export function pressAction(state: ActionState): ActionState {
  if (state.completed) return state
  return { ...state, actionRemaining: Math.max(state.actionRemaining, ACTION_ACTION_WINDOW) }
}

export function stepAction(state: ActionState, seconds: number): ActionStepResult {
  if (state.completed || !Number.isFinite(seconds) || seconds <= 0) {
    return { state, events: [] }
  }
  const round = actionRoundDefinition(state.gameId, state.roundIndex)
  const resolved = [...state.resolved]
  const resolvedSet = new Set(resolved)
  const events: ActionEvent[] = []
  let distance = state.distance
  let actionRemaining = state.actionRemaining
  let slowRemaining = state.slowRemaining
  let bumped = state.bumped
  let collected = state.collected
  let completed = false
  let remaining = seconds

  while (remaining > 1e-9 && !completed) {
    const dt = Math.min(STEP_SECONDS, remaining)
    remaining -= dt
    const slowActive = slowRemaining > 0
    const nextDistance = Math.min(
      round.duration,
      distance + round.speed * dt * (slowActive ? ACTION_SLOW_FACTOR : 1),
    )
    const crossed = round.items
      .map((item, order) => ({ item, order }))
      .filter(({ item }) => (
        !resolvedSet.has(item.id) && item.at > distance + 1e-9 && item.at <= nextDistance + 1e-9
      ))
      .sort((left, right) => left.item.at - right.item.at || left.order - right.order)

    for (const { item } of crossed) {
      resolved.push(item.id)
      resolvedSet.add(item.id)
      if (item.kind === 'collectible') {
        if (item.lane === state.lane) {
          collected++
          events.push({ type: 'collect', itemId: item.id, label: item.label, kind: item.kind })
        }
        continue
      }
      if (item.kind === 'avoid') {
        if (item.lane === state.lane) {
          bumped++
          slowRemaining = Math.max(slowRemaining, ACTION_SLOW_DURATION)
          events.push({ type: 'bump', itemId: item.id, label: item.label, kind: item.kind })
        }
        continue
      }
      if (item.lane === state.lane) {
        if (actionRemaining > 0) {
          actionRemaining = 0
        } else {
          bumped++
          slowRemaining = Math.max(slowRemaining, ACTION_SLOW_DURATION)
          events.push({ type: 'bump', itemId: item.id, label: item.label, kind: item.kind })
        }
      }
    }

    actionRemaining = Math.max(0, actionRemaining - dt)
    slowRemaining = Math.max(0, slowRemaining - dt)
    distance = nextDistance
    if (distance >= round.duration - 1e-9) {
      distance = round.duration
      completed = true
      events.push({ type: 'complete', itemId: 'finish', label: round.title })
    }
  }

  return {
    state: {
      ...state,
      lane: state.lane,
      distance,
      actionRemaining: completed ? 0 : actionRemaining,
      slowRemaining: completed ? 0 : slowRemaining,
      completed,
      bumped,
      collected,
      resolved,
    },
    events,
  }
}

function emptyGameRecord(): ActionGameRecord {
  return {
    completedRounds: Array<boolean>(ACTION_GAME_ROUND_COUNT).fill(false),
    lastPlayedAt: '',
  }
}

export function createActionProgress(): ActionProgressState {
  return {
    version: 1,
    records: {
      ski: emptyGameRecord(),
      flight: emptyGameRecord(),
      egg: emptyGameRecord(),
    },
  }
}

function validPlayTime(value: string) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return false
  const day = value.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}T/i.test(value) && new Date(day).toISOString().startsWith(day)
}

function isActionGameRecord(value: unknown): value is ActionGameRecord {
  if (!isRecord(value)) return false
  const keys = ['completedRounds', 'lastPlayedAt']
  if (Object.keys(value).some(key => !keys.includes(key)) || keys.some(key => !(key in value))) {
    return false
  }
  if (
    !Array.isArray(value.completedRounds) ||
    value.completedRounds.length !== ACTION_GAME_ROUND_COUNT ||
    !Array.from(value.completedRounds).every(item => typeof item === 'boolean') ||
    typeof value.lastPlayedAt !== 'string'
  ) {
    return false
  }
  return value.completedRounds.some(Boolean)
    ? validPlayTime(value.lastPlayedAt)
    : value.lastPlayedAt === ''
}

function validActionRecords(records: unknown): records is ActionProgressState['records'] {
  if (!isRecord(records)) return false
  const keys = Object.keys(records)
  if (
    keys.length !== ACTION_GAME_IDS.length ||
    keys.some(key => !ACTION_GAME_IDS.includes(key as ActionGameId))
  ) {
    return false
  }
  return ACTION_GAME_IDS.every(id => isActionGameRecord(records[id]))
}

export function isActionProgressState(value: unknown): value is ActionProgressState {
  return isRecord(value) && value.version === 1 && validActionRecords(value.records)
}

export function readActionProgress(value: unknown): ActionProgressState | null {
  if (value === undefined) return createActionProgress()
  return isActionProgressState(value) ? clone(value) : null
}

export function mergeActionProgress(
  stored: ActionProgressState,
  incoming: ActionProgressState,
): ActionProgressState {
  if (!isActionProgressState(stored)) return clone(incoming)
  if (!isActionProgressState(incoming)) return clone(stored)
  const merged = createActionProgress()
  for (const gameId of ACTION_GAME_IDS) {
    const left = stored.records[gameId]
    const right = incoming.records[gameId]
    merged.records[gameId].completedRounds = left.completedRounds.map(
      (complete, index) => complete || right.completedRounds[index],
    )
    const times = [left.lastPlayedAt, right.lastPlayedAt]
      .filter(validPlayTime)
      .sort((a, b) => Date.parse(b) - Date.parse(a))
    merged.records[gameId].lastPlayedAt = times[0] ?? ''
  }
  return merged
}

export function recordActionRoundProgress(
  state: ActionProgressState,
  gameId: ActionGameId,
  roundIndex: number,
  now: string,
): {
  state: ActionProgressState
  firstRound: boolean
  completedGame: boolean
  error?: string
} {
  const rejected = {
    state,
    firstRound: false,
    completedGame: false,
  }
  if (!isActionProgressState(state)) {
    return { ...rejected, error: '恐龙运动场进度已损坏。' }
  }
  if (!ACTION_GAME_IDS.includes(gameId)) {
    return { ...rejected, error: '没有找到这款恐龙运动游戏。' }
  }
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= ACTION_GAME_ROUND_COUNT) {
    return { ...rejected, error: '动作游戏关卡编号无效。' }
  }
  if (!validPlayTime(now)) {
    return { ...rejected, error: '运动记录时间无效。' }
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

export function totalActionRounds(state: ActionProgressState): number {
  if (!isActionProgressState(state)) return 0
  return ACTION_GAME_IDS.reduce(
    (total, id) => total + state.records[id].completedRounds.filter(Boolean).length,
    0,
  )
}
