import { describe, expect, it } from 'vitest'
import {
  DETECTIVE_ROUNDS,
  GAMEHALL_GAMES,
  GAMEHALL_ROUND_COUNT,
  GUESS_ROUNDS,
  MAZE_ROUNDS,
  MEMORY_ROUNDS,
  chooseDetective,
  chooseGuessSecret,
  clearMemoryMismatch,
  createGamehallProgress,
  createMemoryDeck,
  flipMemoryCard,
  guessClues,
  handoffGuess,
  isGamehallProgressState,
  mazePositionKey,
  mazeRoundCells,
  moveMaze,
  recordGamehallRoundProgress,
  revealDetectiveClue,
  revealMazeHint,
  readGamehallProgress,
  revealMemoryHint,
  startDetectiveRound,
  startGuessRound,
  startMazeRound,
  startMemoryRound,
  submitGuess,
  totalGamehallRounds,
  undoMaze,
  type GamehallProgressState,
  type MazeDirection,
  type MazePosition,
} from '../src/gamehall'

const NOW = '2026-12-28T10:00:00.000Z'

function assertProgress(state: GamehallProgressState) {
  expect(isGamehallProgressState(state)).toBe(true)
}

describe('家庭游戏厅进度', () => {
  it('四类游戏各有六关，首次全部完成返回完成事件', () => {
    expect(GAMEHALL_GAMES).toHaveLength(4)
    for (const game of GAMEHALL_GAMES) expect(game.rounds).toHaveLength(GAMEHALL_ROUND_COUNT)
    expect(GAMEHALL_ROUND_COUNT).toBe(6)
    for(const [index, rounds] of [DETECTIVE_ROUNDS,MEMORY_ROUNDS,MAZE_ROUNDS,GUESS_ROUNDS].entries()){
      expect(rounds.map(round => round.title)).toEqual(GAMEHALL_GAMES[index].rounds)
    }
    let progress = createGamehallProgress()
    expect(progress.records.detective).toEqual({
      completedRounds: [false, false, false, false, false, false],
      lastPlayedAt: '',
    })
    expect(totalGamehallRounds(progress)).toBe(0)

    const first = recordGamehallRoundProgress(progress, 'detective', 0, NOW)
    expect(first).toMatchObject({ firstRound: true, completedGame: false })
    progress = first.state
    expect(totalGamehallRounds(progress)).toBe(1)

    const second = recordGamehallRoundProgress(progress, 'detective', 1, NOW)
    const third = recordGamehallRoundProgress(second.state, 'detective', 2, NOW)
    expect(third.completedGame).toBe(false)
    progress = third.state
    assertProgress(progress)
    expect(totalGamehallRounds(progress)).toBe(3)

    const replay = recordGamehallRoundProgress(progress, 'detective', 2, NOW)
    expect(replay).toMatchObject({ firstRound: false, completedGame: false })
    expect(totalGamehallRounds(replay.state)).toBe(3)
    for(const i of [5,3,4]){
      const result=recordGamehallRoundProgress(progress,'detective',i,NOW)
      expect(result.completedGame).toBe(i===4)
      progress=result.state
    }
    expect(totalGamehallRounds(progress)).toBe(6)
  })

  it('损坏进度、未知游戏、越界关卡和错误时间都不会改动存档', () => {
    const progress = createGamehallProgress()
    expect(isGamehallProgressState({ ...progress, records: {} })).toBe(false)
    expect(isGamehallProgressState(null)).toBe(false)
    expect(isGamehallProgressState({
      ...progress,
      records: {
        ...progress.records,
        detective: { completedRounds: [true], lastPlayedAt: NOW },
      },
    })).toBe(false)

    const invalid = [
      recordGamehallRoundProgress(progress, 'unknown' as never, 0, NOW),
      recordGamehallRoundProgress(progress, 'detective', -1, NOW),
      recordGamehallRoundProgress(progress, 'detective', 6, NOW),
      recordGamehallRoundProgress(progress, 'detective', 0, 'not-a-time'),
    ]
    for (const result of invalid) {
      expect(result.error).toBeTruthy()
      expect(result.state).toBe(progress)
    }
  })
})

describe('恐龙侦探社', () => {
  it('六关都只有一个答案，错选后可继续展开第二条线索', () => {
    for (const [roundIndex, round] of DETECTIVE_ROUNDS.entries()) {
      expect(round.suspects.filter(suspect => suspect.id === round.targetId)).toHaveLength(1)
      expect(new Set(round.suspects.map(suspect => suspect.id)).size).toBe(round.suspects.length)
      expect(round.clues).toHaveLength(2)
      expect(round.clueMatches[round.targetId]).toEqual([true, true])
      for (const suspect of round.suspects.filter(item => item.id !== round.targetId)) {
        expect(round.clueMatches[suspect.id].every(Boolean)).toBe(false)
      }

      let state = startDetectiveRound(roundIndex)
      expect(state.cluesShown).toBe(1)
      state = revealDetectiveClue(state)
      expect(state.cluesShown).toBe(2)
      expect(revealDetectiveClue(state)).toBe(state)

      const wrong = round.suspects.find(suspect => suspect.id !== round.targetId)!
      const missed = chooseDetective(state, wrong.id)
      expect(missed.outcome).toBe('wrong')
      expect(missed.state.completed).toBe(false)
      expect(missed.state.tried).toContain(wrong.id)

      const found = chooseDetective(missed.state, round.targetId)
      expect(found.outcome).toBe('correct')
      expect(found.state.completed).toBe(true)
      expect(chooseDetective(found.state, round.targetId).outcome).toBe('complete')
    }
  })

  it('第一条线索仍有多个候选时，会准确说明错选也符合当前线索', () => {
    const first = chooseDetective(startDetectiveRound(1), 'parasaurolophus')
    expect(first.outcome).toBe('wrong')
    expect(first.message).toMatch(/也符合这条线索.*还有其他候选/)
    expect(first.state.tried).not.toContain('parasaurolophus')
    const second = chooseDetective(revealDetectiveClue(first.state), 'parasaurolophus')
    expect(second.outcome).toBe('wrong')
    expect(second.message).toMatch(/不相符.*已经排除/)
    expect(second.state.tried).toContain('parasaurolophus')

    const eliminated = chooseDetective(startDetectiveRound(0), 'stegosaurus')
    expect(eliminated.outcome).toBe('wrong')
    expect(eliminated.message).toMatch(/不相符.*已经排除/)
    expect(eliminated.state.tried).toContain('stegosaurus')
  })

  it('不存在的恐龙卡不会改变当前侦探状态', () => {
    const state = startDetectiveRound(0)
    const result = chooseDetective(state, 'unknown')
    expect(result.outcome).toBe('invalid')
    expect(result.state).toBe(state)
    expect(() => startDetectiveRound(6)).toThrow()
  })
})

describe('远古记忆牌', () => {
  it('牌组数量、配对和无重复卡牌正确', () => {
    for (const [roundIndex, round] of MEMORY_ROUNDS.entries()) {
      const deck = createMemoryDeck(roundIndex)
      expect(deck).toHaveLength(round.pairs.length * 2)
      expect(new Set(deck.map(card => card.id)).size).toBe(deck.length)
      for (const pair of round.pairs) {
        expect(deck.filter(card => card.pairId === pair.id)).toHaveLength(2)
      }
    }
    expect(createMemoryDeck(0, 1)).not.toEqual(createMemoryDeck(0, 2))
  })

  it('配错后必须先记住再继续，收齐全部配对才算完成', () => {
    let state = startMemoryRound(0, 20261228)
    const [first, second, third] = state.deck
    const wrong = state.deck.find(card => card.pairId !== first.pairId)!
    state = flipMemoryCard(state, first.id).state
    const mismatch = flipMemoryCard(state, wrong.id)
    expect(mismatch.outcome).toBe('mismatch')
    expect(mismatch.state.mismatch).toEqual([first.id, wrong.id])
    expect(flipMemoryCard(mismatch.state, third.id).outcome).toBe('invalid')
    state = clearMemoryMismatch(mismatch.state)
    expect(state.mismatch).toEqual([])
    const hinted = revealMemoryHint(state)
    expect(hinted.hint).toMatch(/位置|图案|牌/)
    expect(hinted.message).not.toBe(hinted.hint)

    const pairs = new Map<string, string[]>()
    for (const card of state.deck) {
      pairs.set(card.pairId, [...(pairs.get(card.pairId) ?? []), card.id])
    }
    for (const [pairIndex, ids] of [...pairs.values()].entries()) {
      state = flipMemoryCard(state, ids[0]).state
      const result = flipMemoryCard(state, ids[1])
      state = result.state
      if (pairIndex < pairs.size - 1) expect(result.outcome).toBe('match')
      else expect(result.outcome).toBe('complete')
    }
    expect(state.completed).toBe(true)
    expect(state.matched).toHaveLength(state.deck.length)
    expect(state.moves).toBe(4)
    expect(flipMemoryCard(state, second.id).outcome).toBe('complete')
  })
})

function directionBetween(from: MazePosition, to: MazePosition): MazeDirection {
  if (to.row === from.row - 1 && to.col === from.col) return 'up'
  if (to.row === from.row + 1 && to.col === from.col) return 'down'
  if (to.row === from.row && to.col === from.col - 1) return 'left'
  if (to.row === from.row && to.col === from.col + 1) return 'right'
  throw new Error('不是相邻格')
}

function solveMazePath(roundIndex: number): MazePosition[] {
  const grid = MAZE_ROUNDS[roundIndex].grid
  const cells = mazeRoundCells(roundIndex)
  const rows = grid.length
  const cols = grid[0].length
  let start = 0
  let goal = 0
  const leafIndexes = new Map<number, number>()
  cells.forEach((cell, index) => {
    if (cell === 'S') start = index
    if (cell === 'G') goal = index
    if (cell === '*') leafIndexes.set(index, leafIndexes.size)
  })
  const fullMask = (1 << leafIndexes.size) - 1
  const queue: { index: number; mask: number; path: MazePosition[] }[] = [
    { index: start, mask: 0, path: [{ row: 0, col: 0 }] },
  ]
  const seen = new Set([`${start}:0`])
  while (queue.length) {
    const current = queue.shift()!
    const row = Math.floor(current.index / cols)
    const col = current.index % cols
    if (current.index === goal && current.mask === fullMask) return current.path
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = row + dr
      const nc = col + dc
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue
      const next = nr * cols + nc
      if (cells[next] === '#' || (next === goal && current.mask !== fullMask)) continue
      const count = current.mask.toString(2).split('1').length - 1
      if (Number(cells[next]) > count) continue
      let mask = current.mask
      const leaf = leafIndexes.get(next)
      if (leaf !== undefined) mask |= 1 << leaf
      const key = `${next}:${mask}`
      if (seen.has(key)) continue
      seen.add(key)
      queue.push({
        index: next,
        mask,
        path: [...current.path, { row: nr, col: nc }],
      })
    }
  }
  throw new Error(`第 ${roundIndex + 1} 关无解`)
}

describe('迁徙迷宫', () => {
  it('六关都可解，且收齐月叶后到达休息点', () => {
    for (let roundIndex = 0; roundIndex < MAZE_ROUNDS.length; roundIndex++) {
      const solution = solveMazePath(roundIndex)
      let state = startMazeRound(roundIndex)
      for (let index = 1; index < solution.length; index++) {
        const move = moveMaze(state, directionBetween(solution[index - 1], solution[index]))
        expect(['move', 'leaf', 'complete']).toContain(move.outcome)
        state = move.state
      }
      expect(state.completed).toBe(true)
      expect(state.collected).toHaveLength(
        mazeRoundCells(roundIndex).filter(cell => cell === '*').length,
      )
      expect(moveMaze(state, 'up').outcome).toBe('done')
    }
  })

  it('深水、越界和提前到终点都不会推进，退一步会重算已收月叶', () => {
    let state = startMazeRound(0)
    expect(moveMaze(state, 'right').outcome).toBe('blocked')
    expect(moveMaze(state, 'up').outcome).toBe('blocked')
    state = moveMaze(state, 'down').state
    const undone = undoMaze(state)
    expect(undone.outcome).toBe('undo')
    expect(undone.state.path).toHaveLength(1)
    expect(undoMaze(undone.state).outcome).toBe('invalid')

    state = startMazeRound(0)
    for (const direction of ['down', 'down', 'down', 'right', 'right'] as const) {
      state = moveMaze(state, direction).state
    }
    expect(state.collected).toEqual([])
    expect(state.path.at(-1)).toEqual({ row: 3, col: 2 })
    const earlyGoal = moveMaze(state, 'right')
    expect(earlyGoal.outcome).toBe('need-leaves')
    expect(earlyGoal.state.path).toEqual(state.path)
    expect(earlyGoal.state.completed).toBe(false)
    const hinted = revealMazeHint(state)
    expect(hinted.hint).toMatch(/起点右边/)
    expect(hinted.message).not.toBe(hinted.hint)

    let leafWalk = startMazeRound(1)
    expect(mazePositionKey(leafWalk.path[0])).toBe('0,0')
    leafWalk = moveMaze(leafWalk, 'down').state
    leafWalk = moveMaze(leafWalk, 'down').state
    leafWalk = moveMaze(leafWalk, 'right').state
    leafWalk = moveMaze(leafWalk, 'right').state
    expect(leafWalk.collected).toEqual(['2,2'])
    leafWalk = moveMaze(leafWalk, 'down').state
    expect(leafWalk.collected).toEqual(['2,2', '3,2'])
    leafWalk = undoMaze(leafWalk).state
    expect(leafWalk.collected).toEqual(['2,2'])
  })
})

describe('轮流猜猜看', () => {
  it('每轮候选和特点组合唯一，单人可凭两条线索完成', () => {
    for (const [roundIndex, round] of GUESS_ROUNDS.entries()) {
      expect(new Set(round.candidates.map(candidate => candidate.id)).size)
        .toBe(round.candidates.length)
      expect(new Set(round.candidates.map(candidate => candidate.traits.join('|'))).size)
        .toBe(round.candidates.length)
      let state = startGuessRound(roundIndex, 'solo')
      expect(state.phase).toBe('guess')
      expect(guessClues(state)).toEqual(
        round.candidates.find(candidate => candidate.id === round.soloTargetId)!.traits,
      )
      const wrong = round.candidates.find(candidate => candidate.id !== round.soloTargetId)!
      const missed = submitGuess(state, wrong.id)
      expect(missed.outcome).toBe('wrong')
      expect(missed.state.attempts).toBe(1)
      const found = submitGuess(missed.state, round.soloTargetId)
      expect(found.outcome).toBe('correct')
      expect(found.state).toMatchObject({ phase: 'done', completed: true, attempts: 2 })
    }
  })

  it('双人模式先由出题人选秘密卡并交接，猜题人交回正确答案', () => {
    let state = startGuessRound(2, 'duo')
    expect(state.phase).toBe('give')
    expect(submitGuess(state, 'spinosaurus').outcome).toBe('invalid')
    const chosen = chooseGuessSecret(state, 'velociraptor')
    expect(chosen.outcome).toBe('selected')
    state = chosen.state
    expect(state.phase).toBe('handoff')
    expect(guessClues(state)).toEqual(['轻快的双足', '爱吃肉'])
    expect(submitGuess(state, 'triceratops').outcome).toBe('invalid')
    state = handoffGuess(state).state
    expect(state.phase).toBe('guess')
    expect(chooseGuessSecret(state, 'triceratops').outcome).toBe('invalid')
    expect(submitGuess(state, 'triceratops').outcome).toBe('wrong')
    const found = submitGuess(state, 'velociraptor')
    expect(found.outcome).toBe('correct')
    expect(found.state.completed).toBe(true)
  })
})

it('巡游侦探的每条线索都有干扰项，首条匹配时不能碰巧猜中',()=>{
  for(const [n,round] of DETECTIVE_ROUNDS.entries()){
    if(n<3)continue
    for(const i of [0,1])expect(Object.values(round.clueMatches).filter(pair=>pair[i]).length).toBeGreaterThan(1)
    const result=chooseDetective(startDetectiveRound(n), round.targetId)
    expect(result.outcome).toBe('possible')
    expect(result.state.tried).toEqual([])
    expect(result.state.completed).toBe(false)
  }
})

it('顺序记忆先找到后面的对子会翻回，按队列配完才通关',()=>{
  for(const n of [3,4,5]){
    let state=startMemoryRound(n)
    const pairs=MEMORY_ROUNDS[n].pairs
    for(const pair of [pairs[1],...pairs]){
      state=flipMemoryCard(state,pair.id+'-a').state
      state=flipMemoryCard(state,pair.id+'-b').state
      if(state.moves===1){
        expect(state.mismatch).toHaveLength(2)
        expect(state.matched).toEqual([])
        state=clearMemoryMismatch(state)
      }
    }
    expect(state.completed).toBe(true)
  }
})

it('月叶门不消耗叶片，重复经过再撤销也不能多算',()=>{
  let state=startMazeRound(4)
  for(const d of ['right','left','right','left','down','down','right'] as const)
    state=moveMaze(state,d).state
  state=undoMaze(state).state
  expect(state.collected).toEqual(['0,1'])
  state=moveMaze(state,'right').state
  expect(moveMaze(state,'right').outcome).toBe('blocked')
  for(const d of ['left','down','down','up','up','right','right'] as const)
    state=moveMaze(state,d).state
  expect(state.path.at(-1)).toEqual({row:2,col:2})
  expect(state.collected).toHaveLength(2)
  for(let i=0;i<5;i++)state=undoMaze(state).state
  expect(state.collected).toHaveLength(1)
})

it('巡游猜题任意秘密卡都可通过两种图形唯一辨认',()=>{
  for(const n of [3,4,5]){
    const cards=GUESS_ROUNDS[n].candidates
    for(const card of cards){
      const chosen=chooseGuessSecret(startGuessRound(n,'duo'),card.id).state
      const turn=handoffGuess(chosen).state
      expect(guessClues(turn)).toEqual(card.traits)
      for(const i of [0,1])expect(cards.filter(c=>c.traits[i]===card.traits[i]).length).toBeGreaterThan(1)
      expect(submitGuess(turn,card.id).state.completed).toBe(true)
    }
  }
})

it('旧档和新档均拒绝无效日期、缺位标记和伪造的完成时间',()=>{
  for (const version of [1,2]){
    const records=createGamehallProgress().records
    for(const item of Object.values(records)){
      item.completedRounds=Array(version*3).fill(false)
      item.completedRounds[0]=true
      item.lastPlayedAt=NOW
    }
    expect(readGamehallProgress({version,records})).not.toBeNull()
    for(const time of ['0','2026-02-31T00:00:00.000Z']){
      records.memory.lastPlayedAt=time
      expect(readGamehallProgress({version,records})).toBeNull()
    }
    records.memory.lastPlayedAt=NOW
    delete records.memory.completedRounds[1]
    expect(readGamehallProgress({version,records})).toBeNull()
  }
})

it('错序翻回保留已经收下的对子',()=>{
  let state=startMemoryRound(3)
  for(const id of ['leaf-a','leaf-b','track-a','track-b'])state=flipMemoryCard(state,id).state
  expect(state.mismatch).toEqual(['track-a','track-b'])
  expect(clearMemoryMismatch(state).matched).toEqual(['leaf-a','leaf-b'])
})
