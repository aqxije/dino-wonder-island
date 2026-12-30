import { describe, expect, it } from 'vitest'
import {
  ECOLOGY_ROUNDS,
  FOSSIL_PIECES,
  FOSSIL_ROUNDS,
  RESCUE_ROUNDS,
  TRIALS,
  TRIAL_ROUND_COUNT,
  applyRescueAction,
  checkEcology,
  createTrialProgress,
  hintEcology,
  hintFossil,
  hintRescue,
  isTrialProgressState,
  recordTrialRoundProgress,
  resetEcologyRound,
  resetFossilRound,
  resetRescueRound,
  rotateFossilPiece,
  setEcologyFood,
  setEcologyHabitat,
  startEcologyRound,
  startFossilRound,
  startRescueRound,
  swapFossilPieces,
  undoRescue,
  type EcologyRoundDefinition,
  type EcologyState,
  type FossilState,
  type RescueState,
} from '../src/trials'

const NOW = '2026-12-24T09:00:00.000Z'

describe('群岛试炼进度', () => {
  it('初始进度包含三项试炼的固定三关且通过完整性检查', () => {
    const progress = createTrialProgress()
    expect(progress.version).toBe(1)
    expect(Object.keys(progress.records).sort()).toEqual(['ecology', 'fossil', 'rescue'])
    for (const record of Object.values(progress.records)) {
      expect(record).toEqual({
        completedRounds: [false, false, false],
        completions: 0,
        hints: 0,
        lastPlayedAt: '',
      })
    }
    expect(isTrialProgressState(progress)).toBe(true)
    expect(TRIALS.map(trial => trial.id)).toEqual(['fossil', 'rescue', 'ecology'])
    expect(TRIALS.every(trial => trial.rounds.length === TRIAL_ROUND_COUNT)).toBe(true)
  })

  it('三轮数据编号唯一，所有静态说明保持短句且不超过 403 字', () => {
    for (const definition of RESCUE_ROUNDS) {
      expect(new Set(definition.actions.map(action => action.id)).size).toBe(definition.actions.length)
      const texts = [
        definition.intro,
        definition.clue,
        ...definition.hints,
        ...definition.actions.flatMap(action => [
          action.label,
          action.detail,
          action.blocked ?? '',
          action.success ?? '',
        ]),
      ]
      expect(texts.every(text => text.length <= 403)).toBe(true)
    }
    for (const round of [...FOSSIL_ROUNDS, ...ECOLOGY_ROUNDS]) {
      expect(round.intro.length).toBeLessThanOrEqual(403)
      expect(round.clue.length).toBeLessThanOrEqual(403)
    }
    for (const round of ECOLOGY_ROUNDS) {
      expect(new Set(round.habitats.map(item => item.id)).size).toBe(round.habitats.length)
      expect(new Set(round.foods.map(item => item.id)).size).toBe(round.foods.length)
    }
  })

  it('拒绝损坏、缺项和完成次数不一致的进度', () => {
    const progress = createTrialProgress()
    expect(isTrialProgressState({ ...progress, version: 2 })).toBe(false)
    expect(isTrialProgressState({ ...progress, records: { fossil: progress.records.fossil } })).toBe(false)
    expect(isTrialProgressState({
      ...progress,
      records: {
        ...progress.records,
        fossil: {
          ...progress.records.fossil,
          completedRounds: [true, true],
        },
      },
    })).toBe(false)
    expect(isTrialProgressState({
      ...progress,
      records: {
        ...progress.records,
        fossil: {
          ...progress.records.fossil,
          completedRounds: [true, true, true],
          completions: 0,
          lastPlayedAt: NOW,
        },
      },
    })).toBe(false)
    expect(isTrialProgressState({
      ...progress,
      records: {
        ...progress.records,
        fossil: {
          ...progress.records.fossil,
          completions: 1,
        },
      },
    })).toBe(false)
    expect(isTrialProgressState({
      ...progress,
      records: {
        ...progress.records,
        fossil: {
          ...progress.records.fossil,
          completedRounds: [true, true, true],
          completions: 2,
          lastPlayedAt: NOW,
        },
      },
    })).toBe(false)
    expect(isTrialProgressState({
      ...progress,
      records: {
        ...progress.records,
        fossil: {
          ...progress.records.fossil,
          hints: 1,
        },
      },
    })).toBe(false)
    expect(isTrialProgressState({
      ...progress,
      records: {
        ...progress.records,
        fossil: {
          ...progress.records.fossil,
          lastPlayedAt: NOW,
        },
      },
    })).toBe(false)
  })

  it('记录三关时只在首次集齐时增加完成次数，重玩累加提示但不重复领奖', () => {
    const initial = createTrialProgress()
    const first = recordTrialRoundProgress(initial, 'fossil', 0, { moves: 5, hints: 1 }, NOW)
    expect(first).toMatchObject({ firstRound: true, completedTrial: false })
    expect(first.state).not.toBe(initial)
    expect(initial.records.fossil.completedRounds).toEqual([false, false, false])
    expect(first.state.records.fossil).toMatchObject({
      completedRounds: [true, false, false],
      completions: 0,
      hints: 1,
      lastPlayedAt: NOW,
    })

    const second = recordTrialRoundProgress(first.state, 'fossil', 1, { moves: 7, hints: 2 }, NOW)
    const third = recordTrialRoundProgress(second.state, 'fossil', 2, { moves: 9, hints: 0 }, NOW)
    expect(third).toMatchObject({ firstRound: true, completedTrial: true })
    expect(third.state.records.fossil).toMatchObject({
      completedRounds: [true, true, true],
      completions: 1,
      hints: 3,
    })

    const replay = recordTrialRoundProgress(third.state, 'fossil', 2, { moves: 4, hints: 2 }, NOW)
    expect(replay).toMatchObject({ firstRound: false, completedTrial: false })
    expect(replay.state.records.fossil.completions).toBe(1)
    expect(replay.state.records.fossil.hints).toBe(5)
  })

  it('拒绝未知试炼、越界轮次、无效统计与时间，错误时不修改进度', () => {
    const progress = createTrialProgress()
    expect(recordTrialRoundProgress(progress, 'other' as never, 0, { moves: 1, hints: 0 }, NOW)).toMatchObject({
      state: progress,
      firstRound: false,
      completedTrial: false,
      error: expect.any(String),
    })
    expect(recordTrialRoundProgress(progress, 'fossil', 3, { moves: 1, hints: 0 }, NOW).error).toBeTruthy()
    expect(recordTrialRoundProgress(progress, 'fossil', 0, { moves: -1, hints: 0 }, NOW).error).toBeTruthy()
    expect(recordTrialRoundProgress(progress, 'fossil', 0, { moves: 1, hints: 0 }, 'bad-date').error).toBeTruthy()
    expect(isTrialProgressState(progress)).toBe(true)
  })
})

function rotateTo(state: FossilState, turn: 0 | 1) {
  let next = state
  for (const id of next.pieceIds) {
    if (next.turns[id] !== turn) next = rotateFossilPiece(next, id)
  }
  return next
}

function arrangeFossil(state: FossilState, target: string[]) {
  let next = state
  for (let index = 0; index < target.length; index++) {
    if (next.order[index] !== target[index]) {
      next = swapFossilPieces(next, next.order[index], target[index])
    }
  }
  return next
}

describe('化石复原', () => {
  it('三轮骨骼数量递增、由种子决定初始局面且有效种子都不会直接完成', () => {
    expect(FOSSIL_ROUNDS.map(round => round.pieceIds.length)).toEqual([4, 5, 6])
    for (const round of FOSSIL_ROUNDS) {
      expect(round.pieceIds.every(id => !!FOSSIL_PIECES[id])).toBe(true)
    }
    for (let roundIndex = 0; roundIndex < 3; roundIndex++) {
      const first = startFossilRound(roundIndex, 12345)
      const second = startFossilRound(roundIndex, 12345)
      expect(second).toEqual(first)
      expect(first.completed).toBe(false)
      expect([...first.order].sort()).toEqual([...FOSSIL_ROUNDS[roundIndex].pieceIds].sort())
      for (let seed = 1; seed <= 80; seed++) {
        expect(startFossilRound(roundIndex, seed).completed).toBe(false)
      }
    }
    expect(() => startFossilRound(3, 1)).toThrow(/轮次/)
    expect(() => startFossilRound(0, Number.NaN)).toThrow(/种子/)
  })

  it('头朝右正排与头朝左反排都能复原，完成后动作不再改变结果', () => {
    for (let roundIndex = 0; roundIndex < 3; roundIndex++) {
      const initial = startFossilRound(roundIndex, 2026 + roundIndex)
      const canonical = [...initial.pieceIds]
      const forward = arrangeFossil(rotateTo(initial, 0), canonical)
      expect(forward.completed).toBe(true)
      expect(forward.message).toContain('骨架连起来了')

      const reversed = [...canonical].reverse()
      const backward = arrangeFossil(rotateTo(initial, 1), reversed)
      expect(backward.completed).toBe(true)

      const afterRotate = rotateFossilPiece(backward, reversed[0])
      expect(afterRotate.completed).toBe(true)
      expect(afterRotate.order).toEqual(backward.order)
      expect(afterRotate.moves).toBe(backward.moves)
      expect(afterRotate.message).toBe(backward.message)
      const afterSwap = swapFossilPieces(afterRotate, reversed[0], reversed[1])
      expect(afterSwap.order).toEqual(backward.order)
      expect(afterSwap.completed).toBe(true)
    }
  })

  it('无效交换、未知骨骼和提示都不破坏局面，重置保留提示次数', () => {
    const initial = startFossilRound(1, 9)
    const unknown = rotateFossilPiece(initial, 'unknown')
    expect(unknown.turns).toEqual(initial.turns)
    expect(unknown.moves).toBe(0)
    expect(unknown.message).toContain('没有找到')

    const same = swapFossilPieces(initial, initial.order[0], initial.order[0])
    expect(same.order).toEqual(initial.order)
    expect(same.moves).toBe(0)
    expect(same.message).toContain('不同')

    const originalOrder = [...initial.order]
    const swapped = swapFossilPieces(initial, initial.order[0], initial.order[1])
    expect(swapped.moves).toBe(1)
    expect(initial.order).toEqual(originalOrder)
    expect(initial.moves).toBe(0)

    const hinted = hintFossil(swapped)
    expect(hinted.state.hints).toBe(1)
    expect(hinted.state.moves).toBe(1)
    expect(hinted.text.length).toBeGreaterThan(4)
    expect(hinted.state.message).toBe(hinted.text)

    const reset = resetFossilRound(hinted.state)
    expect(reset.hints).toBe(1)
    expect(reset.moves).toBe(0)
    expect(reset.order).toEqual(startFossilRound(1, 9).order)
    expect(reset.completed).toBe(false)

    const backwards = arrangeFossil(
      rotateTo(startFossilRound(0, 7), 1),
      [...FOSSIL_ROUNDS[0].pieceIds],
    )
    expect(backwards.completed).toBe(false)
    expect(hintFossil(backwards).text).toContain('朝向相反')
  })
})

function rescueSolutions(roundIndex: number) {
  const plans: RescueState[] = []
  const visit = (state: RescueState) => {
    if (state.completed) {
      plans.push(state)
      return
    }
    for (const action of RESCUE_ROUNDS[roundIndex].actions) {
      if (state.taken.includes(action.id)) continue
      const result = applyRescueAction(state, action.id)
      if (result.ok) visit(result.state)
    }
  }
  visit(startRescueRound(roundIndex))
  return plans
}

function playRescue(roundIndex: number, actions: string[]) {
  let state = startRescueRound(roundIndex)
  for (const action of actions) {
    const result = applyRescueAction(state, action)
    expect(result.ok, `${action}: ${result.message}`).toBe(true)
    state = result.state
  }
  return state
}

describe('恐龙救援', () => {
  it('三轮都至少给出两条不同有效策略', () => {
    const expected: Array<[string, string]> = [
      ['branch', 'bypass'],
      ['bridge', 'relay'],
      ['family', 'camp'],
    ]
    for (let roundIndex = 0; roundIndex < 3; roundIndex++) {
      const solutions = rescueSolutions(roundIndex)
      const strategies = new Set(solutions.map(state => state.strategy))
      expect(strategies).toEqual(new Set(expected[roundIndex]))
      expect(solutions.length).toBeGreaterThanOrEqual(2)
      expect(solutions.every(state => state.completed)).toBe(true)
      expect(solutions.every(state => state.energy >= 0)).toBe(true)
    }
  })

  it('使用豆豆移木或米粒挖旁路都能完成第一轮', () => {
    const branch = playRescue(0, ['inspect', 'comfort', 'dodo-branch', 'guide-branch'])
    expect(branch).toMatchObject({ completed: true, strategy: 'branch', energy: 1, moves: 4 })
    expect(branch.message).toContain('正路')

    const bypass = playRescue(0, ['inspect', 'comfort', 'mili-bypass', 'guide-bypass'])
    expect(bypass).toMatchObject({ completed: true, strategy: 'bypass', energy: 1, moves: 4 })
    expect(bypass.message).toContain('旁路')
  })

  it('搭短桥与伙伴接力是雨中泥坡的两条不同方案', () => {
    const bridge = playRescue(1, ['listen', 'calm', 'leaves', 'bridge', 'guide-bridge'])
    expect(bridge).toMatchObject({ completed: true, strategy: 'bridge', energy: 1, moves: 5 })

    const relay = playRescue(1, [
      'listen',
      'calm',
      'leaves',
      'dodo-ready',
      'mili-ready',
      'guide-relay',
    ])
    expect(relay).toMatchObject({ completed: true, strategy: 'relay', energy: 1, moves: 6 })
  })

  it('寻回家人与回到营地是第三轮的两条不同方案', () => {
    const family = playRescue(2, ['tracks', 'call', 'lamp', 'guide-family'])
    expect(family).toMatchObject({ completed: true, strategy: 'family', energy: 2, moves: 4 })

    const camp = playRescue(2, ['tracks', 'scent', 'fire', 'guide-camp'])
    expect(camp).toMatchObject({ completed: true, strategy: 'camp', energy: 1, moves: 4 })
  })

  it('前置不足、重复动作与行动力不足都只给出解释，可由撤销和重置恢复', () => {
    let state = startRescueRound(0)
    const early = applyRescueAction(state, 'dodo-branch')
    expect(early.ok).toBe(false)
    expect(early.state.moves).toBe(0)
    expect(early.state.energy).toBe(4)
    expect(early.message).toContain('先找到它')

    state = playRescue(0, ['inspect', 'comfort', 'dodo-branch'])
    expect(state.energy).toBe(1)
    const repeat = applyRescueAction(state, 'dodo-branch')
    expect(repeat.ok).toBe(false)
    expect(repeat.state.moves).toBe(3)
    const noEnergy = applyRescueAction(state, 'mili-bypass')
    expect(noEnergy.ok).toBe(false)
    expect(noEnergy.state.energy).toBe(1)
    expect(noEnergy.message).toContain('行动力不够')

    const hinted = hintRescue(state)
    expect(hinted.state.hints).toBe(1)
    expect(hinted.state.moves).toBe(3)
    expect(hinted.state.message).toBe(hinted.text)

    const undone = undoRescue(hinted.state)
    expect(undone.taken).toEqual(['inspect', 'comfort'])
    expect(undone.energy).toBe(3)
    expect(undone.completed).toBe(false)
    expect(undone.hints).toBe(1)

    const reset = resetRescueRound(undone)
    expect(reset).toMatchObject({ energy: 4, moves: 0, hints: 1, completed: false, taken: [] })
    expect(undoRescue(reset).message).toContain('还没有')
    expect(applyRescueAction(reset, 'missing').ok).toBe(false)
  })

  it('完成后重复操作与重置保持稳定，三轮提示逐层展开', () => {
    const complete = playRescue(0, ['inspect', 'comfort', 'dodo-branch', 'guide-branch'])
    const extra = applyRescueAction(complete, 'inspect')
    expect(extra.ok).toBe(false)
    expect(extra.state).toMatchObject({ completed: true, moves: 4, energy: 1 })

    for (let roundIndex = 0; roundIndex < 3; roundIndex++) {
      let state = startRescueRound(roundIndex)
      const texts = new Set<string>()
      for (let count = 0; count < 3; count++) {
        const hinted = hintRescue(state)
        state = hinted.state
        texts.add(hinted.text)
        expect(hinted.text.length).toBeLessThanOrEqual(403)
      }
      expect(texts.size).toBe(3)
      expect(state.hints).toBe(3)
      expect(state.moves).toBe(0)
    }
  })
})

function ecologyState(
  roundIndex: number,
  habitats: Record<string, string>,
  foods: Record<string, string>,
) {
  let state = startEcologyRound(roundIndex)
  for (const [dinoId, habitat] of Object.entries(habitats)) {
    state = setEcologyHabitat(state, dinoId, habitat)
  }
  for (const [dinoId, food] of Object.entries(foods)) {
    state = setEcologyFood(state, dinoId, food)
  }
  return state
}

function product<T>(values: readonly T[], length: number): T[][] {
  if (length === 0) return [[]]
  return product(values, length - 1).flatMap(prefix =>
    values.map(value => [value, ...prefix]),
  )
}

function enumerateEcology(round: EcologyRoundDefinition, roundIndex: number) {
  const valid: EcologyState[] = []
  const habitatOptions = round.habitats.map(option => option.id)
  const foodOptions = round.foods.map(option => option.id)
  for (const habitats of product(habitatOptions, round.dinos.length)) {
    for (const foods of product(foodOptions, round.dinos.length)) {
      let state = startEcologyRound(roundIndex)
      round.dinos.forEach((dino, index) => {
        state = setEcologyHabitat(state, dino.id, habitats[index])
        state = setEcologyFood(state, dino.id, foods[index])
      })
      const checked = checkEcology(state)
      if (checked.ok) valid.push(checked.state)
    }
  }
  return valid
}

describe('生态管理', () => {
  it('每轮都有多组不同合法配置，并同时存在栖息地与食物的等价选择', () => {
    const expectedCounts = [4, 8, 8]
    for (let roundIndex = 0; roundIndex < 3; roundIndex++) {
      const round = ECOLOGY_ROUNDS[roundIndex]
      expect(round.dinos).toHaveLength(3)
      expect(round.habitats.reduce((sum, item) => sum + item.capacity, 0)).toBeGreaterThanOrEqual(3)
      expect(round.foods.reduce((sum, item) => sum + item.capacity, 0)).toBeGreaterThanOrEqual(3)
      const valid = enumerateEcology(round, roundIndex)
      expect(valid).toHaveLength(expectedCounts[roundIndex])
      const habitatPlans = new Set(valid.map(state =>
        JSON.stringify(Object.values(state.assignments).map(item => item.habitat)),
      ))
      const foodPlans = new Set(valid.map(state =>
        JSON.stringify(Object.values(state.assignments).map(item => item.food)),
      ))
      expect(habitatPlans.size).toBeGreaterThanOrEqual(2)
      expect(foodPlans.size).toBeGreaterThanOrEqual(2)
      expect(valid.every(state => state.completed && state.message.length <= 403)).toBe(true)
    }
  })

  it('按规则完成第一轮的两种住处安排', () => {
    const first = checkEcology(ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'grove' },
      { stegosaurus: 'leaves', spinosaurus: 'fish', parasaurolophus: 'fern' },
    ))
    expect(first.ok).toBe(true)
    expect(first.state.completed).toBe(true)
    expect(first.message).toContain('很合适')

    const second = checkEcology(ecologyState(
      0,
      { stegosaurus: 'grove', spinosaurus: 'shallow', parasaurolophus: 'warm' },
      { stegosaurus: 'fern', spinosaurus: 'fish', parasaurolophus: 'leaves' },
    ))
    expect(second.ok).toBe(true)
  })

  it('依次指出缺项、物种不适、容量不足和食物不足', () => {
    const missing = checkEcology(startEcologyRound(0))
    expect(missing.ok).toBe(false)
    expect(missing.message).toContain('还没有选好住处')
    expect(missing.state).toMatchObject({ checked: true, completed: false, moves: 1 })

    const missingFood = checkEcology(ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'grove' },
      {},
    ))
    expect(missingFood.ok).toBe(false)
    expect(missingFood.message).toContain('还没有选好食物')

    const badHabitat = checkEcology(ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'grove', parasaurolophus: 'shallow' },
      { stegosaurus: 'leaves', spinosaurus: 'fish', parasaurolophus: 'fern' },
    ))
    expect(badHabitat.ok).toBe(false)
    expect(badHabitat.message).toContain('不适合')

    const crowded = checkEcology(ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'warm' },
      { stegosaurus: 'leaves', spinosaurus: 'fish', parasaurolophus: 'fern' },
    ))
    expect(crowded.ok).toBe(false)
    expect(crowded.message).toContain('只能安排 1 只')

    const badFood = checkEcology(ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'grove' },
      { stegosaurus: 'leaves', spinosaurus: 'fern', parasaurolophus: 'fish' },
    ))
    expect(badFood.ok).toBe(false)
    expect(badFood.message).toContain('不吃')

    const shortSupply = checkEcology(ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'grove' },
      { stegosaurus: 'leaves', spinosaurus: 'fish', parasaurolophus: 'leaves' },
    ))
    expect(shortSupply.ok).toBe(false)
    expect(shortSupply.message).toContain('准备得不够')
  })

  it('再次点同一项会取消，无效选项不改状态，完成后锁定直到重置', () => {
    const initial = startEcologyRound(0)
    const selected = setEcologyHabitat(initial, 'stegosaurus', 'warm')
    expect(selected.assignments.stegosaurus.habitat).toBe('warm')
    const toggled = setEcologyHabitat(selected, 'stegosaurus', 'warm')
    expect(toggled.assignments.stegosaurus.habitat).toBeNull()
    expect(initial.moves).toBe(0)
    expect(toggled.moves).toBe(2)
    const cleared = setEcologyHabitat(toggled, 'stegosaurus', null)
    expect(cleared.moves).toBe(toggled.moves)
    expect(cleared.message).toContain('还没有选栖息地')
    const unknownDino = setEcologyFood(toggled, 'ghost', 'leaves')
    expect(unknownDino.moves).toBe(toggled.moves)
    expect(unknownDino.message).toContain('没有找到')
    const unknownFood = setEcologyFood(toggled, 'stegosaurus', 'cake')
    expect(unknownFood.assignments.stegosaurus.food).toBeNull()
    expect(unknownFood.message).toContain('没有找到')

    const completed = checkEcology(ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'grove' },
      { stegosaurus: 'leaves', spinosaurus: 'fish', parasaurolophus: 'fern' },
    )).state
    const locked = setEcologyHabitat(completed, 'stegosaurus', 'grove')
    expect(locked.assignments.stegosaurus.habitat).toBe('warm')
    expect(locked.moves).toBe(completed.moves)
    expect(locked.message).toContain('已经通过')
    const repeated = checkEcology(completed)
    expect(repeated.ok).toBe(true)
    expect(repeated.state.moves).toBe(completed.moves)
  })

  it('提示根据当前缺口变化且不改步数，重置保留提示并恢复全部选项', () => {
    let state = startEcologyRound(0)
    const first = hintEcology(state)
    expect(first.state.hints).toBe(1)
    expect(first.state.moves).toBe(0)
    expect(first.text).toContain('喜欢哪种栖息地')

    state = ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'grove' },
      {},
    )
    const second = hintEcology(state)
    expect(second.text).toContain('食物')
    expect(second.state.hints).toBe(1)

    const ready = ecologyState(
      0,
      { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'grove' },
      { stegosaurus: 'leaves', spinosaurus: 'fish', parasaurolophus: 'fern' },
    )
    const third = hintEcology(ready)
    expect(third.text).toContain('检查生态')
    expect(third.state.moves).toBe(ready.moves)
    expect(third.state.message).toBe(third.text)
    expect(third.text.length).toBeLessThanOrEqual(403)

    const reset = resetEcologyRound(third.state)
    expect(reset.hints).toBe(1)
    expect(reset.moves).toBe(0)
    expect(reset.checked).toBe(false)
    expect(reset.completed).toBe(false)
    expect(reset.assignments.stegosaurus).toEqual({ habitat: null, food: null })
  })
})
