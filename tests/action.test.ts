import { describe, expect, it } from 'vitest'
import {
  ACTION_ACTION_WINDOW,
  ACTION_GAMES,
  ACTION_GAME_ROUND_COUNT,
  ACTION_LANE_COUNT,
  ACTION_ROUNDS,
  actionRoundDefinition,
  createActionProgress,
  isActionProgressState,
  mergeActionProgress,
  moveAction,
  pressAction,
  readActionProgress,
  recordActionRoundProgress,
  startActionRound,
  stepAction,
  totalActionRounds,
  type ActionGameId,
  type ActionState,
} from '../src/action'

const NOW = '2026-12-30T10:00:00.000Z'

function solveRound(gameId: ActionGameId, roundIndex: number): ActionState {
  const round = actionRoundDefinition(gameId, roundIndex)
  let state = startActionRound(gameId, roundIndex)
  let steps = 0
  while (!state.completed && steps < 2000) {
    const next = round.items.find(item => !state.resolved.includes(item.id))
    if (next) {
      if (next.kind === 'collectible') {
        while (state.lane < next.lane) state = moveAction(state, 'down')
        while (state.lane > next.lane) state = moveAction(state, 'up')
      } else if (next.kind === 'avoid') {
        const safeLane = next.lane === 0 ? 2 : 0
        while (state.lane < safeLane) state = moveAction(state, 'down')
        while (state.lane > safeLane) state = moveAction(state, 'up')
      } else {
        while (state.lane < next.lane) state = moveAction(state, 'down')
        while (state.lane > next.lane) state = moveAction(state, 'up')
        const timeToItem = (next.at - state.distance) / round.speed
        if (timeToItem > 0 && timeToItem <= ACTION_ACTION_WINDOW * 0.7) {
          state = pressAction(state)
        }
      }
    }
    state = stepAction(state, 0.02).state
    steps++
  }
  expect(steps).toBeLessThan(2000)
  return state
}

describe('恐龙运动场课程', () => {
  it('三款游戏各有三关，每关包含三类交互且可在十秒左右通过', () => {
    expect(ACTION_GAME_ROUND_COUNT).toBe(3)
    expect(ACTION_GAMES.map(game => game.id)).toEqual(['ski', 'flight', 'egg'])
    for (const game of ACTION_GAMES) {
      expect(game.rounds).toEqual(ACTION_ROUNDS[game.id].map(round => round.title))
    }
    for (const gameId of ['ski', 'flight', 'egg'] as const) {
      for (const [roundIndex, round] of ACTION_ROUNDS[gameId].entries()) {
        expect(actionRoundDefinition(gameId, roundIndex)).toBe(round)
        expect(round.items.some(item => item.kind === 'avoid')).toBe(true)
        expect(round.items.some(item => item.kind === 'action')).toBe(true)
        expect(round.items.some(item => item.kind === 'collectible')).toBe(true)
        expect(new Set(round.items.map(item => item.id)).size).toBe(round.items.length)
        expect(round.items.map(item => item.at)).toEqual([...round.items.map(item => item.at)].sort((a, b) => a - b))
        expect(round.items.every(item => item.at > 0 && item.at <= round.duration)).toBe(true)
        expect(round.items.every(item => item.lane >= 0 && item.lane < ACTION_LANE_COUNT)).toBe(true)
        const estimate = round.duration / round.speed
        expect(estimate).toBeGreaterThanOrEqual(8)
        expect(estimate).toBeLessThanOrEqual(12)
      }
    }
    expect(() => actionRoundDefinition('unknown' as ActionGameId, 0)).toThrow(RangeError)
    expect(() => actionRoundDefinition('ski', -1)).toThrow(RangeError)
    expect(() => actionRoundDefinition('ski', 3)).toThrow(RangeError)
  })

  it('九关都能在不碰撞的情况下完成并收集每片奖励', () => {
    for (const gameId of ['ski', 'flight', 'egg'] as const) {
      for (let roundIndex = 0; roundIndex < ACTION_GAME_ROUND_COUNT; roundIndex++) {
        const round = actionRoundDefinition(gameId, roundIndex)
        const completed = solveRound(gameId, roundIndex)
        expect(completed.completed).toBe(true)
        expect(completed.bumped).toBe(0)
        expect(completed.collected).toBe(round.items.filter(item => item.kind === 'collectible').length)
        expect(completed.resolved).toHaveLength(round.items.length)
        expect(completed.distance).toBe(round.duration)
      }
    }
  })
})

describe('动作操作与碰撞', () => {
  it('上下移动会在三条赛道边界停住，且不修改旧状态', () => {
    const initial = startActionRound('ski', 0)
    const before = JSON.stringify(initial)
    const up = moveAction(initial, 'up')
    const upTwice = moveAction(up, 'up')
    expect(initial.lane).toBe(1)
    expect(up.lane).toBe(0)
    expect(upTwice.lane).toBe(0)
    expect(moveAction(upTwice, 'up')).toBe(upTwice)
    const down = moveAction(moveAction(upTwice, 'down'), 'down')
    expect(down.lane).toBe(2)
    expect(moveAction(down, 'down')).toBe(down)
    expect(JSON.stringify(initial)).toBe(before)
  })

  it('动作键只覆盖当前一次时机，同车道奖励可收集，异车道奖励不收集', () => {
    const round = actionRoundDefinition('ski', 0)
    let state = startActionRound('ski', 0)
    const firstCollect = round.items.find(item => item.kind === 'collectible')!
    const firstAction = round.items.find(item => item.kind === 'action')!
    state = stepAction(state, firstCollect.at / round.speed).state
    state = moveAction(state, 'up')
    state = stepAction(state, (29 - state.distance) / round.speed).state
    state = pressAction(state)
    expect(state.actionRemaining).toBe(ACTION_ACTION_WINDOW)
    state = stepAction(state, (firstAction.at - state.distance) / round.speed).state
    expect(state.collected).toBe(2)
    expect(state.bumped).toBe(0)
    expect(state.actionRemaining).toBe(0)
    expect(state.resolved).toContain(firstCollect.id)
    expect(state.resolved).toContain(firstAction.id)

    const missed = stepAction(startActionRound('flight', 0), 100)
    expect(missed.state.completed).toBe(true)
    expect(missed.state.bumped).toBeGreaterThan(0)
    expect(missed.events.some(event => event.type === 'bump')).toBe(true)
    expect(missed.events.some(event => event.type === 'complete')).toBe(true)
    expect(missed.state.collected).toBeGreaterThan(0)
  })

  it('动作障碍只作用于当前跑道，按得太早或换到异道都不会消耗错误位置', () => {
    const round = actionRoundDefinition('ski', 0)
    const hazard = round.items.find(item => item.kind === 'action')!

    // 同一跑道但不按动作：碰撞但仍可继续。
    let middle = startActionRound('ski', 0)
    while (middle.lane < hazard.lane) middle = moveAction(middle, 'down')
    while (middle.lane > hazard.lane) middle = moveAction(middle, 'up')
    middle = stepAction(middle, hazard.at / round.speed).state
    expect(middle.bumped).toBeGreaterThan(0)
    expect(middle.completed).toBe(false)

    // 换到异道：不撞、不消耗刚按下的动作。
    let otherLane = startActionRound('ski', 0)
    const safeLane: 0 | 2 = hazard.lane === 0 ? 2 : 0
    while (otherLane.lane < safeLane) otherLane = moveAction(otherLane, 'down')
    while (otherLane.lane > safeLane) otherLane = moveAction(otherLane, 'up')
    otherLane = stepAction(otherLane, (hazard.at - 4) / round.speed).state
    otherLane = pressAction(otherLane)
    const beforeHazard = otherLane.bumped
    otherLane = stepAction(otherLane, 4 / round.speed).state
    expect(otherLane.bumped).toBe(beforeHazard)
    expect(otherLane.actionRemaining).toBeGreaterThan(0)

    // 同一跑道但按得太早：窗口过期后仍会碰撞。
    let early = startActionRound('ski', 0)
    while (early.lane < hazard.lane) early = moveAction(early, 'down')
    while (early.lane > hazard.lane) early = moveAction(early, 'up')
    early = pressAction(early)
    early = stepAction(early, hazard.at / round.speed).state
    expect(early.bumped).toBe(1)
    expect(early.actionRemaining).toBe(0)
  })

  it('碰撞只短暂减速，之后仍可完成，并保留已收集与已克服关卡', () => {
    let before = moveAction(startActionRound('egg', 0), 'down')
    before = stepAction(before, 9 / 9).state
    expect(before.collected).toBe(1)
    before = moveAction(before, 'up')
    const collide = stepAction(before, (30 - before.distance) / 9).state
    expect(collide.bumped).toBeGreaterThanOrEqual(1)
    expect(collide.slowRemaining).toBeGreaterThan(0)
    expect(collide.completed).toBe(false)
    expect(collide.collected).toBe(1)
    const resumed = stepAction(collide, 0.8)
    expect(resumed.state.slowRemaining).toBe(0)
    const finished = stepAction(resumed.state, 30)
    expect(finished.state.completed).toBe(true)
    expect(finished.state.collected).toBe(1)
    expect(finished.state.bumped).toBeGreaterThanOrEqual(collide.bumped)
  })

  it('大步进不会跳过事件，非法时长与完成后输入都会安全返回', () => {
    const initial = startActionRound('ski', 2)
    const frozen = JSON.stringify(initial)
    expect(stepAction(initial, -1)).toEqual({ state: initial, events: [] })
    expect(stepAction(initial, Number.NaN)).toEqual({ state: initial, events: [] })
    expect(stepAction(initial, 0)).toEqual({ state: initial, events: [] })
    expect(JSON.stringify(initial)).toBe(frozen)

    const round = actionRoundDefinition('ski', 2)
    const jumped = stepAction(initial, 500)
    expect(jumped.state.completed).toBe(true)
    expect(jumped.state.resolved).toHaveLength(round.items.length)
    expect(jumped.state.bumped).toBeGreaterThan(0)
    expect(jumped.events.filter(event => event.type === 'complete')).toHaveLength(1)
    expect(jumped.events.filter(event => event.type === 'bump').length).toBe(jumped.state.bumped)
    const after = stepAction(jumped.state, 2)
    expect(after.state).toBe(jumped.state)
    expect(after.events).toEqual([])
    expect(moveAction(jumped.state, 'up')).toBe(jumped.state)
    expect(pressAction(jumped.state)).toBe(jumped.state)

    let nearFinish = startActionRound('ski', 0)
    nearFinish = stepAction(nearFinish, (72 - 2) / 9).state
    nearFinish = pressAction(nearFinish)
    const completed = stepAction(nearFinish, 5).state
    expect(completed.completed).toBe(true)
    expect(completed.actionRemaining).toBe(0)
  })
})

describe('恐龙运动场进度', () => {
  it('首次完成、重复完成和三关全部完成会返回准确事件', () => {
    let progress = createActionProgress()
    expect(isActionProgressState(progress)).toBe(true)
    expect(totalActionRounds(progress)).toBe(0)
    expect(progress.records.ski).toEqual({
      completedRounds: [false, false, false],
      lastPlayedAt: '',
    })

    const first = recordActionRoundProgress(progress, 'ski', 0, NOW)
    expect(first).toMatchObject({ firstRound: true, completedGame: false })
    progress = first.state
    expect(totalActionRounds(progress)).toBe(1)
    const replay = recordActionRoundProgress(progress, 'ski', 0, NOW)
    expect(replay).toMatchObject({ firstRound: false, completedGame: false })
    expect(totalActionRounds(replay.state)).toBe(1)
    const second = recordActionRoundProgress(progress, 'ski', 2, NOW)
    expect(second.completedGame).toBe(false)
    progress = second.state
    const final = recordActionRoundProgress(progress, 'ski', 1, NOW)
    expect(final.completedGame).toBe(true)
    expect(final.state.records.ski.completedRounds).toEqual([true, true, true])
    expect(totalActionRounds(final.state)).toBe(3)
  })

  it('磁盘与行动记录合并时保留双方关卡，并采用各游戏较新的最近时间', () => {
    let stored = createActionProgress()
    stored = recordActionRoundProgress(stored, 'ski', 0, '2026-12-30T10:00:00.000Z').state
    let incoming = createActionProgress()
    incoming = recordActionRoundProgress(incoming, 'flight', 2, '2026-12-30T10:05:00.000Z').state
    incoming = recordActionRoundProgress(incoming, 'ski', 1, '2026-12-30T09:50:00.000Z').state

    const merged = mergeActionProgress(stored, incoming)
    expect(merged.records.ski.completedRounds).toEqual([true, true, false])
    expect(merged.records.flight.completedRounds).toEqual([false, false, true])
    expect(merged.records.ski.lastPlayedAt).toBe('2026-12-30T10:00:00.000Z')
    expect(merged.records.flight.lastPlayedAt).toBe('2026-12-30T10:05:00.000Z')
    expect(stored.records.ski.completedRounds).toEqual([true, false, false])
    expect(incoming.records.flight.completedRounds).toEqual([false, false, true])
  })

  it('支持大小写时间标记，严格拒绝损坏进度与无效记录', () => {
    const progress = createActionProgress()
    const lower = recordActionRoundProgress(progress, 'flight', 0, NOW.toLowerCase())
    expect(lower.error).toBeUndefined()
    expect(lower.state.records.flight.lastPlayedAt).toBe(NOW.toLowerCase())
    expect(recordActionRoundProgress(
      progress,
      'egg',
      0,
      'Wed, 30 Dec 2026 10:00:00 GMT',
    ).error).toBeTruthy()

    expect(readActionProgress(undefined)).toEqual(createActionProgress())
    expect(readActionProgress(progress)).toEqual(progress)
    expect(readActionProgress({ ...progress, version: 2 })).toBeNull()
    expect(readActionProgress({ ...progress, records: {} })).toBeNull()
    expect(readActionProgress({
      ...progress,
      records: {
        ...progress.records,
        ski: { completedRounds: [true], lastPlayedAt: NOW },
      },
    })).toBeNull()
    expect(readActionProgress({
      ...progress,
      records: {
        ...progress.records,
        ski: { completedRounds: [false, false, false], lastPlayedAt: NOW },
      },
    })).toBeNull()
    const sparse = createActionProgress()
    sparse.records.ski.completedRounds = new Array<boolean>(3)
    expect(isActionProgressState(sparse)).toBe(false)
    expect(readActionProgress(sparse)).toBeNull()

    const invalid = [
      recordActionRoundProgress(progress, 'unknown' as ActionGameId, 0, NOW),
      recordActionRoundProgress(progress, 'ski', -1, NOW),
      recordActionRoundProgress(progress, 'ski', 3, NOW),
      recordActionRoundProgress(progress, 'ski', 0, 'not-a-time'),
      recordActionRoundProgress(progress, 'ski', 0, '2026-02-30T10:00:00Z'),
    ]
    for (const result of invalid) {
      expect(result.error).toBeTruthy()
      expect(result.state).toBe(progress)
      expect(result.firstRound).toBe(false)
      expect(result.completedGame).toBe(false)
    }
    expect(totalActionRounds(null as never)).toBe(0)
  })
})
