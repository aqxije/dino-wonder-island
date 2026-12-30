export type TrialId = 'fossil' | 'rescue' | 'ecology'

export const TRIAL_ROUND_COUNT = 3

export interface TrialDefinition {
  id: TrialId
  title: string
  icon: string
  region: string
  summary: string
  skill: string
  rounds: readonly string[]
}

export interface TrialStats {
  moves: number
  hints: number
}

export interface TrialProgress {
  completedRounds: boolean[]
  completions: number
  hints: number
  lastPlayedAt: string
}

export interface TrialProgressState {
  version: 1
  records: Record<TrialId, TrialProgress>
}

const TRIAL_IDS: readonly TrialId[] = ['fossil', 'rescue', 'ecology']

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

function emptyProgress(): TrialProgress {
  return {
    completedRounds: Array<boolean>(TRIAL_ROUND_COUNT).fill(false),
    completions: 0,
    hints: 0,
    lastPlayedAt: '',
  }
}

export function createTrialProgress(): TrialProgressState {
  return {
    version: 1,
    records: {
      fossil: emptyProgress(),
      rescue: emptyProgress(),
      ecology: emptyProgress(),
    },
  }
}

function isTrialProgress(value: unknown): value is TrialProgress {
  if (!isRecord(value)) return false
  const keys = ['completedRounds', 'completions', 'hints', 'lastPlayedAt']
  if (Object.keys(value).some(key => !keys.includes(key)) || keys.some(key => !(key in value))) {
    return false
  }
  if (
    !Array.isArray(value.completedRounds) ||
    value.completedRounds.length !== TRIAL_ROUND_COUNT ||
    !value.completedRounds.every(item => typeof item === 'boolean') ||
    !isNonNegativeInteger(value.completions) ||
    !isNonNegativeInteger(value.hints) ||
    typeof value.lastPlayedAt !== 'string'
  ) {
    return false
  }
  const allComplete = value.completedRounds.every(Boolean)
  if (allComplete && value.completions !== 1) return false
  if (!allComplete && value.completions !== 0) return false
  if (value.completedRounds.some(Boolean)) {
    if (!value.lastPlayedAt || Number.isNaN(Date.parse(value.lastPlayedAt))) return false
  } else if (value.hints !== 0 || value.lastPlayedAt !== '') {
    return false
  }
  return true
}

export function isTrialProgressState(value: unknown): value is TrialProgressState {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.records)) return false
  const records = value.records
  const keys = Object.keys(records)
  if (keys.length !== TRIAL_IDS.length || keys.some(key => !TRIAL_IDS.includes(key as TrialId))) {
    return false
  }
  return TRIAL_IDS.every(id => isTrialProgress(records[id]))
}

export function recordTrialRoundProgress(
  state: TrialProgressState,
  trialId: TrialId,
  roundIndex: number,
  stats: TrialStats,
  now: string,
): {
  state: TrialProgressState
  firstRound: boolean
  completedTrial: boolean
  error?: string
} {
  const rejected = {
    state,
    firstRound: false,
    completedTrial: false,
  }
  if (!isTrialProgressState(state)) {
    return { ...rejected, error: '群岛试炼进度已损坏。' }
  }
  if (!TRIAL_IDS.includes(trialId)) {
    return { ...rejected, error: '没有找到这项试炼。' }
  }
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= TRIAL_ROUND_COUNT) {
    return { ...rejected, error: '试炼轮次不存在。' }
  }
  if (
    !stats ||
    !isNonNegativeInteger(stats.moves) ||
    !isNonNegativeInteger(stats.hints)
  ) {
    return { ...rejected, error: '试炼结果无效。' }
  }
  if (typeof now !== 'string' || Number.isNaN(Date.parse(now))) {
    return { ...rejected, error: '试炼时间无效。' }
  }

  const next = clone(state)
  const record = next.records[trialId]
  const wasAllComplete = record.completedRounds.every(Boolean)
  const firstRound = !record.completedRounds[roundIndex]
  record.completedRounds[roundIndex] = true
  record.hints += stats.hints
  record.lastPlayedAt = now
  const nowAllComplete = record.completedRounds.every(Boolean)
  const completedTrial = firstRound && !wasAllComplete && nowAllComplete
  if (completedTrial) record.completions += 1
  return { state: next, firstRound, completedTrial }
}

// 化石复原

export interface FossilPieceDefinition {
  label: string
  icon: string
}

export interface FossilRoundDefinition {
  title: string
  intro: string
  clue: string
  pieceIds: readonly string[]
}

export type FossilTurn = 0 | 1

export interface FossilState {
  trialId: 'fossil'
  roundIndex: number
  seed: number
  pieceIds: string[]
  order: string[]
  turns: Record<string, FossilTurn>
  moves: number
  hints: number
  completed: boolean
  message: string
}

export const FOSSIL_PIECES: Record<string, FossilPieceDefinition> = {
  skull: { label: '头骨', icon: '🦴' },
  jaw: { label: '下颌骨', icon: '🦷' },
  neck: { label: '颈骨', icon: '🦴' },
  spine: { label: '脊柱', icon: '🦴' },
  hips: { label: '髋骨', icon: '🦴' },
  tail: { label: '尾骨', icon: '➰' },
}

export const FOSSIL_ROUNDS: readonly FossilRoundDefinition[] = [
  {
    title: '四块骨骼',
    intro: '四块大骨头散落在红岩上，先把它们排成一副小骨架。',
    clue: '从头到尾连起来，所有箭头的方向要一致。',
    pieceIds: ['skull', 'spine', 'hips', 'tail'],
  },
  {
    title: '连接颈骨',
    intro: '颈骨也找到了。看看它应该接在头骨和脊柱之间的哪一边。',
    clue: '可以头朝右，也可以整副反过来头朝左。',
    pieceIds: ['skull', 'neck', 'spine', 'hips', 'tail'],
  },
  {
    title: '完整骨架',
    intro: '下颌骨加入了队伍，六块骨骼等着一一归位。',
    clue: '先找两端的头骨和尾骨，再顺着连接处补齐中间。',
    pieceIds: ['skull', 'jaw', 'neck', 'spine', 'hips', 'tail'],
  },
]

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

function fossilRound(roundIndex: number): FossilRoundDefinition {
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= FOSSIL_ROUNDS.length) {
    throw new RangeError('化石复原轮次不存在。')
  }
  return FOSSIL_ROUNDS[roundIndex]
}

function fossilSolved(order: readonly string[], turns: Record<string, FossilTurn>, canonical: readonly string[]) {
  const directions = canonical.map(id => turns[id])
  const allRight = directions.every(turn => turn === 0)
  const allLeft = directions.every(turn => turn === 1)
  const forward = canonical.every((id, index) => order[index] === id)
  const reversed = [...canonical].reverse().every((id, index) => order[index] === id)
  return (forward && allRight) || (reversed && allLeft)
}

function copyFossil(state: FossilState): FossilState {
  return {
    ...state,
    pieceIds: [...state.pieceIds],
    order: [...state.order],
    turns: { ...state.turns },
  }
}

export function startFossilRound(roundIndex: number, seed: number): FossilState {
  const round = fossilRound(roundIndex)
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    throw new RangeError('化石复原种子无效。')
  }
  const normalizedSeed = Math.trunc(seed) >>> 0
  const random = seededRandom(normalizedSeed)
  const order = [...round.pieceIds]
  for (let index = order.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[order[index], order[swapIndex]] = [order[swapIndex], order[index]]
  }
  const turns = Object.fromEntries(
    round.pieceIds.map(id => [id, random() < 0.5 ? 0 : 1]),
  ) as Record<string, FossilTurn>
  if (fossilSolved(order, turns, round.pieceIds)) {
    const first = order[0]
    turns[first] = turns[first] === 0 ? 1 : 0
  }
  return {
    trialId: 'fossil',
    roundIndex,
    seed: normalizedSeed,
    pieceIds: [...round.pieceIds],
    order,
    turns,
    moves: 0,
    hints: 0,
    completed: false,
    message: '点一块骨头选中，再点另一块交换；每块骨头都可以单独翻转。',
  }
}

export function rotateFossilPiece(state: FossilState, pieceId: string): FossilState {
  const next = copyFossil(state)
  if (next.completed) {
    return next
  }
  if (!Object.prototype.hasOwnProperty.call(next.turns, pieceId)) {
    next.message = '没有找到这块骨头。'
    return next
  }
  const currentTurn: FossilTurn = next.turns[pieceId]
  next.turns[pieceId] = currentTurn === 0 ? 1 : 0
  next.moves += 1
  next.completed = fossilSolved(next.order, next.turns, next.pieceIds)
  next.message = next.completed
    ? '骨架连起来了！每一块骨头都接得很稳。'
    : `翻过了${FOSSIL_PIECES[pieceId].label}，看看箭头方向。`
  return next
}

export function swapFossilPieces(
  state: FossilState,
  firstId: string,
  secondId: string,
): FossilState {
  const next = copyFossil(state)
  if (next.completed) {
    return next
  }
  const firstIndex = next.order.indexOf(firstId)
  const secondIndex = next.order.indexOf(secondId)
  if (firstIndex < 0 || secondIndex < 0) {
    next.message = '没有找到要交换的骨头。'
    return next
  }
  if (firstIndex === secondIndex) {
    next.message = '点另一块不同的骨头来交换。'
    return next
  }
  ;[next.order[firstIndex], next.order[secondIndex]] = [
    next.order[secondIndex],
    next.order[firstIndex],
  ]
  next.moves += 1
  next.completed = fossilSolved(next.order, next.turns, next.pieceIds)
  next.message = next.completed
    ? '骨架连起来了！每一块骨头都接得很稳。'
    : `交换了${FOSSIL_PIECES[firstId].label}和${FOSSIL_PIECES[secondId].label}，看看连接处。`
  return next
}

export function resetFossilRound(state: FossilState): FossilState {
  const next = startFossilRound(state.roundIndex, state.seed)
  next.hints = state.hints
  next.message = '骨骼已经重新散开，可以再试一次。'
  return next
}

export function hintFossil(state: FossilState): { state: FossilState; text: string } {
  const next = copyFossil(state)
  if (next.completed) {
    return { state: next, text: '已经复原啦，可以重新开始，换一个朝向再试。' }
  }
  const turns = next.pieceIds.map(id => next.turns[id])
  const sameDirection = turns.every(turn => turn === turns[0])
  const first = next.order[0]
  const last = next.order[next.order.length - 1]
  const endsMatch =
    (first === 'skull' && last === 'tail') || (first === 'tail' && last === 'skull')
  const forward = next.pieceIds.every((id, index) => next.order[index] === id)
  const reversed = [...next.pieceIds].reverse().every((id, index) => next.order[index] === id)
  let text: string
  if (!sameDirection) {
    text = '每块骨头上的箭头要朝同一个方向，先把箭头调齐。'
  } else if (!endsMatch) {
    text = '头骨和尾骨应该站在队伍两端，先把它们找出来。'
  } else if (
    (forward && turns.some(turn => turn !== 0)) ||
    (reversed && turns.some(turn => turn !== 1))
  ) {
    text = '顺序已经排对了，但整副骨架朝向相反，把每块箭头统一翻过来。'
  } else {
    text = '两端已经找对了，再看看连接处，把中间的骨头按顺序换好。'
  }
  next.hints += 1
  next.message = text
  return { state: next, text }
}

// 恐龙救援

export interface RescueAction {
  id: string
  label: string
  icon: string
  detail: string
  cost: number
  requires: readonly string[]
  sets: readonly string[]
  goal?: string
  blocked?: string
  success?: string
}

export interface RescueRoundDefinition {
  id: string
  title: string
  intro: string
  clue: string
  energy: number
  actions: readonly RescueAction[]
  hints: readonly string[]
}

export interface RescueState {
  trialId: 'rescue'
  roundIndex: number
  energy: number
  flags: Record<string, boolean>
  taken: string[]
  moves: number
  hints: number
  completed: boolean
  strategy: string | null
  message: string
}

export const RESCUE_ROUNDS: readonly RescueRoundDefinition[] = [
  {
    id: 'fallen-log',
    title: '落木挡路',
    intro: '小三角龙被倒木挡在溪谷另一侧，看起来有点害怕。',
    clue: '先确认位置并让它安静下来，再选一种开路办法。',
    energy: 4,
    actions: [
      {
        id: 'inspect',
        label: '观察足迹',
        icon: '🔍',
        detail: '找出小溪哪一边能安全靠近。',
        cost: 0,
        requires: [],
        sets: ['seen'],
        blocked: '先看看地面痕迹，确认小恐龙在哪里。',
        success: '你找到了通往溪谷的脚印。',
      },
      {
        id: 'comfort',
        label: '轻声安抚',
        icon: '🌿',
        detail: '让受惊的小恐龙愿意跟着我们。',
        cost: 1,
        requires: ['seen'],
        sets: ['calm'],
        blocked: '先观察它在哪儿，再靠近安抚。',
        success: '小恐龙安静下来了，愿意听你说话。',
      },
      {
        id: 'dodo-branch',
        label: '请豆豆移木',
        icon: '🦕',
        detail: '用头顶开挡路的倒木，走正路过去。',
        cost: 2,
        requires: ['seen', 'calm'],
        sets: ['branch'],
        blocked: '先找到它并让它安静下来，豆豆才好帮忙。',
        success: '豆豆把倒木推开，正路通了。',
      },
      {
        id: 'mili-bypass',
        label: '请米粒挖旁路',
        icon: '🛡️',
        detail: '在溪边挖一条平缓的小旁路。',
        cost: 2,
        requires: ['seen', 'calm'],
        sets: ['bypass'],
        blocked: '先找到它并让它安静下来，米粒才好挖路。',
        success: '米粒挖出一条平稳的旁路。',
      },
      {
        id: 'guide-branch',
        label: '沿正路引它过来',
        icon: '👣',
        detail: '从豆豆推开的倒木旁引小恐龙过来。',
        cost: 0,
        requires: ['calm', 'branch'],
        sets: [],
        goal: 'branch',
        blocked: '先安抚它，并让豆豆把正路打开。',
        success: '小恐龙跟着脚印走过正路，安全回到你身边。',
      },
      {
        id: 'guide-bypass',
        label: '沿旁路带它回来',
        icon: '👣',
        detail: '从米粒挖好的平缓旁路带它回来。',
        cost: 0,
        requires: ['calm', 'bypass'],
        sets: [],
        goal: 'bypass',
        blocked: '先安抚它，并让米粒把旁路挖好。',
        success: '小恐龙沿着平缓旁路安全回到你身边。',
      },
    ],
    hints: [
      '先用脚印确认小恐龙在哪里。',
      '靠近前先让它安静下来。',
      '豆豆能推开倒木，米粒能挖旁路，两条路都能安全救出它。',
    ],
  },
  {
    id: 'rainy-slope',
    title: '雨后的泥坡',
    intro: '雨水把河岸冲得又滑又陡，一只小恐龙停在坡下不敢动。',
    clue: '处理脚下的湿泥，可以让豆豆和米粒接力，也可以搭一座短桥。',
    energy: 5,
    actions: [
      {
        id: 'listen',
        label: '听声定位',
        icon: '👂',
        detail: '听清回应声传来的方向。',
        cost: 0,
        requires: [],
        sets: ['found'],
        blocked: '先安静听一听，找到声音来的地方。',
        success: '你在泥坡下听到了清楚的回应。',
      },
      {
        id: 'leaves',
        label: '铺上防滑落叶',
        icon: '🍃',
        detail: '盖住湿滑的泥面，让脚爪有地方踩。',
        cost: 1,
        requires: ['found'],
        sets: ['leaves'],
        blocked: '先听声找到它，才能把落叶铺对位置。',
        success: '陡坡上铺出了几块不滑的落脚点。',
      },
      {
        id: 'calm',
        label: '陪它慢慢呼吸',
        icon: '💚',
        detail: '等小恐龙不再发抖，再开始移动。',
        cost: 1,
        requires: ['found'],
        sets: ['calm'],
        blocked: '先听声找到它，再靠近陪伴。',
        success: '小恐龙慢慢平静下来。',
      },
      {
        id: 'bridge',
        label: '搭一座短桥',
        icon: '🌉',
        detail: '把短木板架在陡坡上，避开湿泥。',
        cost: 2,
        requires: ['leaves'],
        sets: ['bridge'],
        blocked: '先用落叶标出安全的坡面。',
        success: '短桥稳稳架好了。',
      },
      {
        id: 'dodo-ready',
        label: '请豆豆在前引路',
        icon: '🦕',
        detail: '让豆豆稳稳走在前面，给小恐龙信心。',
        cost: 1,
        requires: ['calm'],
        sets: ['dodo'],
        blocked: '小恐龙平静下来后，豆豆才能靠近引路。',
        success: '豆豆站在坡顶，朝小恐龙轻轻点头。',
      },
      {
        id: 'mili-ready',
        label: '请米粒在旁护送',
        icon: '🛡️',
        detail: '让米粒用宽宽的背甲护住坡边。',
        cost: 1,
        requires: ['calm'],
        sets: ['mili'],
        blocked: '小恐龙平静下来后，米粒才好护住坡边。',
        success: '米粒守在了容易打滑的坡边。',
      },
      {
        id: 'guide-bridge',
        label: '走短桥带它上来',
        icon: '👣',
        detail: '沿着铺好的短桥，一步一步向上走。',
        cost: 0,
        requires: ['calm', 'bridge'],
        sets: [],
        goal: 'bridge',
        blocked: '先让它平静下来，并搭好短桥。',
        success: '大家一起走过短桥，小恐龙安全上了坡。',
      },
      {
        id: 'guide-relay',
        label: '让两位伙伴接力护送',
        icon: '🤝',
        detail: '豆豆引路、米粒护边，沿落叶坡慢慢上来。',
        cost: 0,
        requires: ['calm', 'leaves', 'dodo', 'mili'],
        sets: [],
        goal: 'relay',
        blocked: '先铺好落叶、安抚它，再请豆豆和米粒都到位。',
        success: '豆豆引路，米粒护边，小恐龙安全爬上了泥坡。',
      },
    ],
    hints: [
      '先用声音找到坡下的小恐龙。',
      '湿泥需要落叶帮忙，出发前也要让它安静下来。',
      '短桥更省行动力；也可以请豆豆和米粒一起接力护送。',
    ],
  },
  {
    id: 'lost-triceratops',
    title: '迷路的小三角龙',
    intro: '黄昏快到了，小三角龙在岔路口找不到家人，也找不到回营地的路。',
    clue: '先确认痕迹和声音，再决定去家人那里还是回营地。',
    energy: 4,
    actions: [
      {
        id: 'tracks',
        label: '辨认地面痕迹',
        icon: '👣',
        detail: '分辨两边路边留下的脚印和草叶方向。',
        cost: 0,
        requires: [],
        sets: ['tracks'],
        blocked: '先蹲下看看两边路上的痕迹。',
        success: '两边路上的痕迹都看清楚了。',
      },
      {
        id: 'call',
        label: '回应远处叫声',
        icon: '📣',
        detail: '沿着脚印方向回应，家人也许正在附近。',
        cost: 1,
        requires: ['tracks'],
        sets: ['call'],
        blocked: '先辨认痕迹，才能判断叫声来自哪一边。',
        success: '远处传来了清楚的回应。',
      },
      {
        id: 'lamp',
        label: '点亮引路灯',
        icon: '🏮',
        detail: '在树杈上挂一盏小灯，让家人看见这里。',
        cost: 1,
        requires: ['tracks'],
        sets: ['lamp'],
        blocked: '先看清岔路方向，再把灯挂对位置。',
        success: '暖黄色的小灯亮起来了。',
      },
      {
        id: 'scent',
        label: '留下熟悉的气味',
        icon: '🍃',
        detail: '沿安全的小路留下豆豆熟悉的草叶气味。',
        cost: 1,
        requires: ['tracks'],
        sets: ['scent'],
        blocked: '先确认安全的小路，再留下气味标记。',
        success: '回营地的路上留下了一串清楚的气味标记。',
      },
      {
        id: 'fire',
        label: '点起营地营火',
        icon: '🔥',
        detail: '让远处能看到营地的暖光和烟。',
        cost: 2,
        requires: ['tracks'],
        sets: ['warm'],
        blocked: '先判断回营地的方向，再点起营火。',
        success: '营火亮起来了，回营路线也变得清楚。',
      },
      {
        id: 'guide-family',
        label: '循着回应去找家人',
        icon: '🦕',
        detail: '带着已经准备好的灯，沿回应声走到家人身边。',
        cost: 0,
        requires: ['call', 'lamp'],
        sets: [],
        goal: 'family',
        blocked: '先得到家人回应，并点好引路灯。',
        success: '小三角龙顺着灯光和回应声，找到了家人。',
      },
      {
        id: 'guide-camp',
        label: '沿气味和营火标记回营地',
        icon: '⛺',
        detail: '让气味标记和营火一起指出回家的路。',
        cost: 0,
        requires: ['scent', 'warm'],
        sets: [],
        goal: 'camp',
        blocked: '先留下气味标记，再点起营地营火。',
        success: '小三角龙沿气味和火光，安全回到了萌芽营地。',
      },
    ],
    hints: [
      '先用脚印和草叶辨认岔路。',
      '找家人要靠回应和灯；回营地要靠气味和营火。',
      '两条路线都能成功，选一条行动力足够的路线一步步准备。',
    ],
  },
]

function rescueRound(roundIndex: number): RescueRoundDefinition {
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= RESCUE_ROUNDS.length) {
    throw new RangeError('恐龙救援轮次不存在。')
  }
  return RESCUE_ROUNDS[roundIndex]
}

function copyRescue(state: RescueState): RescueState {
  return {
    ...state,
    flags: { ...state.flags },
    taken: [...state.taken],
  }
}

export function startRescueRound(roundIndex: number): RescueState {
  const round = rescueRound(roundIndex)
  const flags: Record<string, boolean> = {}
  for (const action of round.actions) {
    for (const flag of action.sets) flags[flag] = false
  }
  return {
    trialId: 'rescue',
    roundIndex,
    energy: round.energy,
    flags,
    taken: [],
    moves: 0,
    hints: 0,
    completed: false,
    strategy: null,
    message: '看看线索，再决定先做什么。错了可以退回一步。',
  }
}

export function applyRescueAction(
  state: RescueState,
  actionId: string,
): { state: RescueState; ok: boolean; message: string } {
  const next = copyRescue(state)
  const round = rescueRound(state.roundIndex)
  if (next.completed) {
    return { state: next, ok: false, message: next.message }
  }
  const action = round.actions.find(item => item.id === actionId)
  if (!action) {
    next.message = '这个动作现在还没有准备好。'
    return { state: next, ok: false, message: next.message }
  }
  if (next.taken.includes(actionId)) {
    next.message = `“${action.label}”已经做过了。`
    return { state: next, ok: false, message: next.message }
  }
  if (!action.requires.every(flag => next.flags[flag])) {
    next.message = action.blocked ?? `还缺少前面的线索，暂时不能“${action.label}”。`
    return { state: next, ok: false, message: next.message }
  }
  if (action.cost > next.energy) {
    next.message = '行动力不够了，退回一步或重新开始，再换一种安排。'
    return { state: next, ok: false, message: next.message }
  }
  next.energy -= action.cost
  next.taken.push(action.id)
  next.moves += 1
  for (const flag of action.sets) next.flags[flag] = true
  if (action.goal) {
    next.completed = true
    next.strategy = action.goal
    next.message =
      action.success ?? `完成“${action.label}”，小恐龙安全啦！`
    return { state: next, ok: true, message: next.message }
  }
  const success = action.success ?? `完成“${action.label}”。`
  next.message =
    next.energy === 0
      ? `${success} 行动力用完了，可以退回一步或重新开始。`
      : success
  return { state: next, ok: true, message: next.message }
}

export function undoRescue(state: RescueState): RescueState {
  if (state.taken.length === 0) {
    const next = copyRescue(state)
    next.message = '还没有可以退回的步骤。'
    return next
  }
  const previous = state.taken.slice(0, -1)
  let next = startRescueRound(state.roundIndex)
  for (const actionId of previous) next = applyRescueAction(next, actionId).state
  next.hints = state.hints
  next.moves = previous.length
  next.message = '退回了上一步，看看还有什么线索。'
  return next
}

export function resetRescueRound(state: RescueState): RescueState {
  const next = startRescueRound(state.roundIndex)
  next.hints = state.hints
  next.message = '行动力已经恢复，可以重新安排。'
  return next
}

export function hintRescue(state: RescueState): { state: RescueState; text: string } {
  const next = copyRescue(state)
  const round = rescueRound(state.roundIndex)
  if (next.completed) {
    return { state: next, text: '已经成功救援啦，可以重新开始，试试另一条办法。' }
  }
  const index = Math.min(next.hints, round.hints.length - 1)
  const text = round.hints[index]
  next.hints += 1
  next.message = text
  return { state: next, text }
}

// 生态管理

export interface EcologyOption {
  id: string
  label: string
  icon: string
  capacity: number
}

export interface EcologyDinoDefinition {
  id: string
  label: string
  icon: string
  habitats: readonly string[]
  foods: readonly string[]
}

export interface EcologyRoundDefinition {
  id: string
  title: string
  intro: string
  clue: string
  habitats: readonly EcologyOption[]
  foods: readonly EcologyOption[]
  dinos: readonly EcologyDinoDefinition[]
}

export interface EcologyAssignment {
  habitat: string | null
  food: string | null
}

export interface EcologyState {
  trialId: 'ecology'
  roundIndex: number
  assignments: Record<string, EcologyAssignment>
  moves: number
  hints: number
  checked: boolean
  completed: boolean
  message: string
}

export const ECOLOGY_ROUNDS: readonly EcologyRoundDefinition[] = [
  {
    id: 'tidal-morning',
    title: '潮汐浅湾的早晨',
    intro: '三只恐龙来到浅湾，请给它们各找一个住得舒服的地方和一份合适的食物。',
    clue: '每个栖息地和每份食物都只有一份，先看看谁只能住在哪里。',
    habitats: [
      { id: 'warm', label: '暖石坡', icon: '🪨', capacity: 1 },
      { id: 'shallow', label: '浅水湾', icon: '💧', capacity: 1 },
      { id: 'grove', label: '林荫地', icon: '🌿', capacity: 1 },
    ],
    foods: [
      { id: 'leaves', label: '树叶', icon: '🍃', capacity: 1 },
      { id: 'fern', label: '蕨叶', icon: '🌱', capacity: 1 },
      { id: 'fish', label: '小鱼', icon: '🐟', capacity: 1 },
    ],
    dinos: [
      {
        id: 'stegosaurus',
        label: '剑龙',
        icon: '🦕',
        habitats: ['warm', 'grove'],
        foods: ['leaves', 'fern'],
      },
      {
        id: 'spinosaurus',
        label: '棘龙',
        icon: '🐊',
        habitats: ['shallow'],
        foods: ['fish'],
      },
      {
        id: 'parasaurolophus',
        label: '副栉龙',
        icon: '🎺',
        habitats: ['grove', 'warm'],
        foods: ['leaves', 'fern'],
      },
    ],
  },
  {
    id: 'windy-lunch',
    title: '风语高地的午餐',
    intro: '高地上的风声很大，三只恐龙需要适合自己的避风处和午餐。',
    clue: '剑龙不怕暖石，甲龙喜欢低矮的蕨叶谷，副栉龙能适应高处。',
    habitats: [
      { id: 'highland', label: '高地草坡', icon: '🌬️', capacity: 1 },
      { id: 'warm', label: '暖石台', icon: '🌞', capacity: 1 },
      { id: 'grove', label: '蕨叶谷', icon: '🌿', capacity: 1 },
    ],
    foods: [
      { id: 'leaves', label: '树叶', icon: '🍃', capacity: 1 },
      { id: 'fern', label: '蕨叶', icon: '🌱', capacity: 1 },
      { id: 'berries', label: '浆果', icon: '🍒', capacity: 1 },
    ],
    dinos: [
      {
        id: 'parasaurolophus',
        label: '副栉龙',
        icon: '🎺',
        habitats: ['highland', 'grove'],
        foods: ['leaves', 'fern', 'berries'],
      },
      {
        id: 'stegosaurus',
        label: '剑龙',
        icon: '🌞',
        habitats: ['warm', 'highland'],
        foods: ['leaves', 'fern'],
      },
      {
        id: 'ankylosaurus',
        label: '米粒 · 甲龙',
        icon: '🛡️',
        habitats: ['grove', 'warm'],
        foods: ['leaves', 'fern', 'berries'],
      },
    ],
  },
  {
    id: 'coral-dusk',
    title: '珊瑚浅滩的黄昏',
    intro: '潮水慢慢退下，黄昏前的滩涂能安排出不同的生态角落。',
    clue: '棘龙需要水边，甲龙和副栉龙可以分住灌丛与沙洲，灌丛能容纳两只。',
    habitats: [
      { id: 'lagoon', label: '潮水浅湾', icon: '🌊', capacity: 1 },
      { id: 'shore', label: '珊瑚沙洲', icon: '🏖️', capacity: 1 },
      { id: 'grove', label: '海岸灌丛', icon: '🌿', capacity: 2 },
    ],
    foods: [
      { id: 'fish', label: '小鱼', icon: '🐟', capacity: 1 },
      { id: 'leaves', label: '树叶', icon: '🍃', capacity: 1 },
      { id: 'fern', label: '蕨叶', icon: '🌱', capacity: 1 },
    ],
    dinos: [
      {
        id: 'spinosaurus',
        label: '棘龙',
        icon: '🐊',
        habitats: ['lagoon', 'shore'],
        foods: ['fish'],
      },
      {
        id: 'ankylosaurus',
        label: '米粒 · 甲龙',
        icon: '🛡️',
        habitats: ['grove', 'shore'],
        foods: ['leaves', 'fern'],
      },
      {
        id: 'parasaurolophus',
        label: '副栉龙',
        icon: '🎺',
        habitats: ['grove', 'shore'],
        foods: ['leaves', 'fern'],
      },
    ],
  },
]

function ecologyRound(roundIndex: number): EcologyRoundDefinition {
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= ECOLOGY_ROUNDS.length) {
    throw new RangeError('生态管理轮次不存在。')
  }
  return ECOLOGY_ROUNDS[roundIndex]
}

function copyEcology(state: EcologyState): EcologyState {
  return {
    ...state,
    assignments: Object.fromEntries(
      Object.entries(state.assignments).map(([id, assignment]) => [id, { ...assignment }]),
    ),
  }
}

export function startEcologyRound(roundIndex: number): EcologyState {
  const round = ecologyRound(roundIndex)
  return {
    trialId: 'ecology',
    roundIndex,
    assignments: Object.fromEntries(
      round.dinos.map(dino => [dino.id, { habitat: null, food: null }]),
    ),
    moves: 0,
    hints: 0,
    checked: false,
    completed: false,
    message: '给每只恐龙选一个栖息地和一份食物，再检查是否合适。',
  }
}

function habitatById(round: EcologyRoundDefinition, id: string) {
  return round.habitats.find(item => item.id === id)
}

function foodById(round: EcologyRoundDefinition, id: string) {
  return round.foods.find(item => item.id === id)
}

function ecologyIssue(state: EcologyState): { kind: 'missing' | 'habitat' | 'capacity' | 'food' | 'supply' | null; message: string } {
  const round = ecologyRound(state.roundIndex)
  for (const dino of round.dinos) {
    const assignment = state.assignments[dino.id]
    if (!assignment?.habitat) {
      return { kind: 'missing', message: `${dino.label}还没有选好住处。` }
    }
  }
  for (const dino of round.dinos) {
    const assignment = state.assignments[dino.id]
    if (!dino.habitats.includes(assignment.habitat!)) {
      return { kind: 'habitat', message: `${dino.label}不适合住在${habitatById(round, assignment.habitat!)?.label ?? '这里'}。` }
    }
  }
  for (const habitat of round.habitats) {
    const count = round.dinos.filter(dino => state.assignments[dino.id]?.habitat === habitat.id).length
    if (count > habitat.capacity) {
      return { kind: 'capacity', message: `${habitat.label}只能安排 ${habitat.capacity} 只恐龙，请再分一分。` }
    }
  }
  for (const dino of round.dinos) {
    const assignment = state.assignments[dino.id]
    if (!assignment?.food) {
      return { kind: 'missing', message: `${dino.label}还没有选好食物。` }
    }
  }
  for (const dino of round.dinos) {
    const assignment = state.assignments[dino.id]
    if (!dino.foods.includes(assignment.food!)) {
      return { kind: 'food', message: `${dino.label}不吃${foodById(round, assignment.food!)?.label ?? '这种食物'}。` }
    }
  }
  for (const food of round.foods) {
    const count = round.dinos.filter(dino => state.assignments[dino.id]?.food === food.id).length
    if (count > food.capacity) {
      return { kind: 'supply', message: `${food.label}准备得不够，请换一种食物。` }
    }
  }
  return { kind: null, message: '安排很合适，每种恐龙都能安心生活。' }
}

function changeEcologyAssignment(
  state: EcologyState,
  dinoId: string,
  field: 'habitat' | 'food',
  optionId: string | null,
): EcologyState {
  const next = copyEcology(state)
  const round = ecologyRound(state.roundIndex)
  if (next.completed) {
    return next
  }
  const dino = round.dinos.find(item => item.id === dinoId)
  if (!dino) {
    next.message = '没有找到这只恐龙。'
    return next
  }
  if (optionId !== null) {
    const exists =
      field === 'habitat'
        ? round.habitats.some(item => item.id === optionId)
        : round.foods.some(item => item.id === optionId)
    if (!exists) {
      next.message = field === 'habitat' ? '没有找到这个栖息地。' : '没有找到这种食物。'
      return next
    }
  }
  const current = next.assignments[dinoId][field]
  const replacement = current === optionId ? null : optionId
  if (replacement === current) {
    next.message = field === 'habitat' ? '这里还没有选栖息地。' : '这里还没有选食物。'
    return next
  }
  next.assignments[dinoId][field] = replacement
  next.moves += 1
  next.checked = false
  next.message = '已经调整好，记得点“检查生态”。'
  return next
}

export function setEcologyHabitat(
  state: EcologyState,
  dinoId: string,
  habitatId: string | null,
): EcologyState {
  return changeEcologyAssignment(state, dinoId, 'habitat', habitatId)
}

export function setEcologyFood(
  state: EcologyState,
  dinoId: string,
  foodId: string | null,
): EcologyState {
  return changeEcologyAssignment(state, dinoId, 'food', foodId)
}

export function checkEcology(
  state: EcologyState,
): { state: EcologyState; ok: boolean; message: string } {
  const next = copyEcology(state)
  if (next.completed) {
    return { state: next, ok: true, message: next.message }
  }
  next.moves += 1
  next.checked = true
  const issue = ecologyIssue(next)
  if (issue.kind) {
    next.completed = false
    next.message = issue.message
    return { state: next, ok: false, message: issue.message }
  }
  next.completed = true
  next.message = '生态安排很合适，已经通过啦！每种恐龙都有合适的食物和住处。'
  return { state: next, ok: true, message: next.message }
}

export function resetEcologyRound(state: EcologyState): EcologyState {
  const next = startEcologyRound(state.roundIndex)
  next.hints = state.hints
  next.message = '安排已经清空，可以重新试试。'
  return next
}

export function hintEcology(state: EcologyState): { state: EcologyState; text: string } {
  const next = copyEcology(state)
  const round = ecologyRound(state.roundIndex)
  if (next.completed) {
    return { state: next, text: '这个生态安排已经通过啦，可以重新开始试试另一种搭配。' }
  }
  const issue = ecologyIssue(next)
  const emptyDino = round.dinos.find(
    dino => !next.assignments[dino.id]?.habitat || !next.assignments[dino.id]?.food,
  )
  let text: string
  if (emptyDino) {
    text = `先看看${emptyDino.label}喜欢哪种栖息地，再给它准备合适的食物。`
  } else if (issue.kind === 'capacity') {
    text = '同一个地方住不下太多恐龙，把其中一只分到它也喜欢的地方。'
  } else if (issue.kind === 'supply') {
    text = '一种食物准备得不够，可以换一种也能吃的食物。'
  } else if (issue.kind === 'habitat') {
    text = '有恐龙住进了不适合的地方，再想一想它喜欢暖石、水边还是树荫。'
  } else if (issue.kind === 'food') {
    text = '有恐龙分到了不能吃的食物，看看谁的午餐需要换一换。'
  } else {
    text = '安排看起来已经合适，点“检查生态”确认一下。'
  }
  next.hints += 1
  next.message = text
  return { state: next, text }
}

export const TRIALS: readonly TrialDefinition[] = [
  {
    id: 'fossil',
    title: '化石复原',
    icon: '🦴',
    region: '红岩台地',
    summary: '交换并翻转散落的骨骼，连成完整的恐龙骨架。',
    skill: '空间与关系推理',
    rounds: FOSSIL_ROUNDS.map(round => round.title),
  },
  {
    id: 'rescue',
    title: '恐龙救援',
    icon: '🛟',
    region: '翡翠河谷',
    summary: '组合伙伴、环境线索和行动顺序，安全救出小恐龙。',
    skill: '规划与决策',
    rounds: RESCUE_ROUNDS.map(round => round.title),
  },
  {
    id: 'ecology',
    title: '生态管理',
    icon: '🌿',
    region: '潮汐浅湾',
    summary: '为三只恐龙分配合适的栖息地和有限食物。',
    skill: '资源与系统思维',
    rounds: ECOLOGY_ROUNDS.map(round => round.title),
  },
]
