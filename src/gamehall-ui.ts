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
  currentMazePosition,
  flipMemoryCard,
  gateCost,
  memoryTarget,
  type DinoCard,
  guessClues,
  handoffGuess,
  mazePositionKey,
  moveMaze,
  revealDetectiveClue,
  revealMazeHint,
  revealMemoryHint,
  startDetectiveRound,
  startGuessRound,
  startMazeRound,
  startMemoryRound,
  submitGuess,
  totalGamehallRounds,
  undoMaze,
  type DetectiveState,
  type GamehallGameId,
  type GamehallState,
  type GuessMode,
  type GuessState,
  type MazeDirection,
  type MazeState,
  type MemoryState,
} from './gamehall'
import { recordGamehallRound, type FamilyState } from './family'
import { playerName, type Player } from './roles'

type CommitResult = { ok: true } | { ok: false; error: string }
type MessageKind = 'info' | 'error' | 'success'

export interface GamehallHost {
  family: () => FamilyState
  commit: (next: FamilyState) => CommitResult
  stop: () => void
  unlock: () => void
  chime: (notes: number[], duration?: number) => void
}

export interface GamehallController {
  open: () => void
  close: () => void
  isOpen: () => boolean
  reset: () => void
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T

const escapeHTML = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]!))

function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
) {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (text) element.textContent = text
  return element
}

function button(
  className: string,
  text: string,
  attributes: Record<string, string> = {},
) {
  const element = node('button', className, text)
  element.type = 'button'
  element.style.touchAction = 'manipulation'
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  return element
}

function portrait(card: DinoCard) {
  if (!card.outfit) return card.icon
  const { pattern, badge } = card.outfit
  const [skin, ink, markings] = {
    dots: ['#6fd4b9', '#17675c', '<circle cx="35" cy="33" r="4"/><circle cx="46" cy="28" r="4"/><circle cx="56" cy="34" r="4"/>'],
    stripes: ['#ffbd62', '#91411d', '<path d="M32 28v9m12-13v11m12-9v9" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>'],
    triangles: ['#bba0ed', '#573774', '<path d="m29 37 6-10 6 10zm12-6 6-10 6 10zm12 6 6-10 6 10z"/>'],
  }[pattern]
  const emblem = {
    star: '<path fill="#ffca25" d="m0-12 4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z"/>',
    heart: '<path fill="#fc6479" d="M0 11C-23-4-7-16 0-7 7-16 23-4 0 11Z"/>',
    moon: '<path fill="#6a9bff" d="M3-11A11 11 0 1 0 11 4Q-4 5 3-11Z"/>',
  }[badge]
  return `<svg class="parade-dino" viewBox="0 0 104 104" aria-hidden="true">
    <ellipse cx="52" cy="95" rx="42" ry="5" fill="#61462421"/>
    <g stroke="${ink}" stroke-width="2.8" stroke-linejoin="round" fill="${skin}">
      <path d="M26 67Q7 63 8 46Q20 52 26 46L14 27 35 29 34 8 50 21 65 6 69 28 88 21 77 50Z" fill="${ink}"/>
      <path d="M29 54Q22 80 12 89Q33 100 76 91Q75 67 59 60Z"/>
      <path d="M18 46Q18 14 50 17Q77 17 81 43Q100 43 97 59Q94 74 61 74Q18 74 18 46Z"/>
      <path d="M29 60Q37 75 69 72Q93 72 95 59Q69 68 63 55Q39 50 29 60" fill="#fff2c4" stroke="none"/>
      <g color="${ink}" fill="currentColor" stroke="none">${markings}</g>
      <ellipse cx="60" cy="46" rx="6" ry="7" fill="#293641" stroke="white"/>
      <circle cx="62" cy="44" r="1.6" stroke="none" fill="white"/>
      <ellipse cx="44" cy="54" rx="7" ry="3.5" fill="#ff9378" stroke="none"/>
      <path d="M68 61Q72 67 83 62M88 51v1" fill="none" stroke-linecap="round"/>
      <g transform="translate(47 82)" stroke="#714427" stroke-width="1.8">
        <circle r="15" fill="#fff9df"/>${emblem}
      </g>
    </g>
  </svg>`
}

function otherPlayer(player: Player): Player {
  return player === 'child' ? 'parent' : 'child'
}

export function mountGamehall(host: GamehallHost): GamehallController {
  const dialog = byId<HTMLDialogElement>('gamehall')
  const closeButton = byId<HTMLButtonElement>('close-gamehall')
  const progress = byId('gamehall-progress')
  const modes = byId('gamehall-modes')
  const status = byId('gamehall-status')
  const cardsBox = byId('gamehall-cards')
  const stage = byId('gamehall-stage')
  const activeSkill = byId('gamehall-active-skill')
  const activeTitle = byId('gamehall-active-title')
  const activeCopy = byId('gamehall-active-copy')
  const turn = byId('gamehall-turn')
  const backButton = byId<HTMLButtonElement>('gamehall-back')
  const roundsBox = byId('gamehall-rounds')
  const body = byId('gamehall-body')

  let mode: GuessMode = 'solo'
  let activeGame: GamehallGameId | null = null
  let activeRound = 0
  let activePlayer: Player = 'child'
  let guessGiver: Player = 'child'
  let memoryShuffle = 0
  let detective: DetectiveState | null = null
  let memory: MemoryState | null = null
  let maze: MazeState | null = null
  let guess: GuessState | null = null
  let roundRecorded = false
  let memorySwitchAfterClear = false
  let nextFocusSelector = ''

  function setStatus(text: string, kind: MessageKind = 'info') {
    status.hidden = !text
    status.textContent = text
    status.dataset.kind = kind
  }

  function gameInfo(id: GamehallGameId) {
    return GAMEHALL_GAMES.find(game => game.id === id)!
  }

  function currentState(): GamehallState | null {
    if (activeGame === 'detective') return detective
    if (activeGame === 'memory') return memory
    if (activeGame === 'maze') return maze
    if (activeGame === 'guess') return guess
    return null
  }

  function roundDone(gameId: GamehallGameId, roundIndex: number) {
    return host.family().world.gamehall.records[gameId].completedRounds[roundIndex] === true
  }

  function startRound(gameId: GamehallGameId, roundIndex: number) {
    activeGame = gameId
    activeRound = Math.max(0, Math.min(GAMEHALL_ROUND_COUNT - 1, roundIndex))
    detective = null
    memory = null
    maze = null
    guess = null
    memorySwitchAfterClear = false
    roundRecorded = false
    if (gameId === 'detective') detective = startDetectiveRound(activeRound)
    else if (gameId === 'memory') {
      memory = startMemoryRound(activeRound, 9109 + activeRound * 101 + memoryShuffle * 997)
      memoryShuffle++
    }
    else if (gameId === 'maze') maze = startMazeRound(activeRound)
    else {
      if (mode === 'duo') activePlayer = guessGiver
      guess = startGuessRound(activeRound, mode)
    }
  }

  function revealStage() {
    requestAnimationFrame(() => {
      const scroll = dialog.querySelector<HTMLElement>('.gamehall-scroll')
      if (!scroll || stage.hidden) return
      const top = stage.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop - 4
      scroll.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    })
  }

  function rememberCompleted() {
    const state = currentState()
    if (!activeGame || !state?.completed || roundRecorded) return
    const result = recordGamehallRound(
      host.family(),
      activeGame,
      activeRound,
      new Date().toISOString(),
    )
    if (!result.ok) {
      setStatus(result.error ?? '游戏进度没有保存，请再试一次。', 'error')
      return
    }
    const committed = host.commit(result.family)
    if (!committed.ok) {
      setStatus(committed.error, 'error')
      return
    }
    roundRecorded = true
    host.chime([392, 523, 659], 0.14)
    const game = gameInfo(activeGame)
    setStatus(
      result.completedGame
        ? `《${game.title}》六关全部完成，进度已保存！`
        : result.firstRound
          ? `第 ${activeRound + 1} 关已完成，进度已经保存。`
          : '这次尝试已经保存，可以继续下一关或再玩一次。',
      'success',
    )
  }

  function switchPlayer() {
    if (mode === 'duo') activePlayer = otherPlayer(activePlayer)
  }

  function selectGame(gameId: GamehallGameId, preserve = false) {
    if (preserve && activeGame === gameId && currentState()) {
      render()
      revealStage()
      return
    }
    host.unlock()
    host.stop()
    setStatus('')
    activePlayer = 'child'
    const record = host.family().world.gamehall.records[gameId]
    const firstOpen = record.completedRounds.findIndex(done => !done)
    startRound(gameId, firstOpen < 0 ? 0 : firstOpen)
    nextFocusSelector = '.gamehall-round.active'
    render()
    revealStage()
  }

  function backToCards() {
    const previousGame = activeGame
    activeGame = null
    detective = null
    memory = null
    maze = null
    guess = null
    activePlayer = 'child'
    roundRecorded = false
    setStatus('')
    nextFocusSelector = previousGame ? `[data-gamehall-game="${previousGame}"]` : ''
    render()
    const scroll = dialog.querySelector<HTMLElement>('.gamehall-scroll')
    if (scroll) scroll.scrollTo({ top: 0 })
  }

  function chooseRound(roundIndex: number) {
    if (!activeGame) return
    host.unlock()
    host.stop()
    setStatus('')
    startRound(activeGame, roundIndex)
    nextFocusSelector = `.gamehall-round[data-gamehall-round="${roundIndex}"]`
    render()
    revealStage()
  }

  function resetCurrent() {
    if (!activeGame) return
    startRound(activeGame, activeRound)
    nextFocusSelector = '.gamehall-round.active'
    setStatus('')
    render()
    revealStage()
  }

  function nextRound() {
    if (!activeGame || activeRound >= GAMEHALL_ROUND_COUNT - 1) return
    startRound(activeGame, activeRound + 1)
    setStatus('')
    nextFocusSelector = `.gamehall-round[data-gamehall-round="${activeRound}"]`
    render()
    revealStage()
  }

  function renderProgressAndCards() {
    const state = host.family().world.gamehall
    progress.textContent = `${totalGamehallRounds(state)} / ${GAMEHALL_GAMES.length * GAMEHALL_ROUND_COUNT} 关完成`
    for (const buttonElement of modes.querySelectorAll<HTMLButtonElement>('button[data-gamehall-mode]')) {
      const active = buttonElement.dataset.gamehallMode === mode
      buttonElement.classList.toggle('active', active)
      buttonElement.setAttribute('aria-pressed', String(active))
    }
    cardsBox.replaceChildren(...GAMEHALL_GAMES.map(game => {
      const record = state.records[game.id]
      const done = record.completedRounds.filter(Boolean).length
      const card = button('gamehall-card' + (activeGame === game.id ? ' active' : ''), '', {
        'data-gamehall-game': game.id,
        'aria-pressed': String(activeGame === game.id),
      })
      const dots = record.completedRounds.map((complete, index) =>
        `<i class="${complete ? 'done' : ''}" aria-label="第 ${index + 1} 关${complete ? '已完成' : '未完成'}"></i>`,
      ).join('')
      card.innerHTML = `
        <span class="gamehall-card-icon" aria-hidden="true">${game.icon}</span>
        <span class="gamehall-card-skill">${escapeHTML(game.skill)}</span>
        <strong>${escapeHTML(game.title)}</strong>
        <p>${escapeHTML(game.summary)}</p>
        <span class="gamehall-card-dots">${dots}</span>
        <small>${done} / ${GAMEHALL_ROUND_COUNT} 关</small>`
      card.onclick = () => selectGame(game.id, true)
      return card
    }))
  }

  function renderRoundTabs() {
    if (!activeGame) return
    const game = gameInfo(activeGame)
    roundsBox.replaceChildren(...game.rounds.map((title, index) => {
      const done = roundDone(activeGame!, index)
      const tab = button(
        'gamehall-round' + (activeRound === index ? ' active' : '') + (done ? ' done' : ''),
        '',
        {
          'data-gamehall-round': String(index),
          'aria-pressed': String(activeRound === index),
        },
      )
      tab.append(node('span', '', `${done ? '✓ ' : ''}${index + 1}.`), node('span', '', title))
      tab.onclick = () => chooseRound(index)
      return tab
    }))
  }

  function messageBlock(text: string, kind: MessageKind = 'info') {
    const element = node('div', 'gamehall-message' + (kind === 'info' ? '' : ` ${kind}`), text)
    element.setAttribute('role', 'status')
    element.setAttribute('aria-live', 'polite')
    return element
  }

  function completionBlock(title: string) {
    const state = currentState()
    if (!state?.completed) return null
    const section = node('section', 'gamehall-complete')
    section.append(
      node('strong', '', title),
      node('p', '', activeGame === 'detective'
        ? '外形和习性线索都对上了。'
        : activeGame === 'memory'
          ? '所有配对都找到了，刚才记住的位置帮了大忙。'
          : activeGame === 'maze'
            ? '月叶已经收齐，豆豆安全到达新的休息点。'
            : '两条线索和描述合在一起，答案猜对啦。'),
    )
    const actions = node('div', 'gamehall-next-actions')
    if (activeRound < GAMEHALL_ROUND_COUNT - 1) {
      const next = button('go', '下一关', { 'data-gamehall-next': '' })
      next.onclick = nextRound
      actions.append(next)
    } else {
      const other = button('go', '换一类游戏', { 'data-gamehall-other': '' })
      other.onclick = backToCards
      actions.append(other)
    }
    const replay = button('', '再玩一次', { 'data-gamehall-replay': '' })
    replay.onclick = resetCurrent
    actions.append(replay)
    section.append(actions)
    return section
  }

  function renderDetectiveBody(state: DetectiveState) {
    const round = DETECTIVE_ROUNDS[state.roundIndex]
    body.replaceChildren()
    const clues = node('section', 'gamehall-clue-panel')
    clues.append(node('h4', '', '现场线索'))
    round.clues.forEach((clue, index) => {
      const visible = index < state.cluesShown
      const item = node('p', 'gamehall-clue' + (visible ? '' : ' locked'), visible ? `${index + 1}. ${clue}` : `${index + 1}. 还没有展开`)
      clues.append(item)
    })
    const tools = node('div', 'gamehall-tools')
    if (state.cluesShown < 2 && !state.completed) {
      const reveal = button('', '再看一条线索', { 'data-detective-clue': '' })
      reveal.onclick = () => {
        detective = revealDetectiveClue(state)
        nextFocusSelector = '[data-detective-suspect]:not([disabled])'
        render()
      }
      tools.append(reveal)
    }
    const reset = button('', '重新查看', { 'data-gamehall-reset': '' })
    reset.onclick = resetCurrent
    tools.append(reset)
    clues.append(tools)
    body.append(clues)

    const grid = node('div', 'gamehall-suspects')
    round.suspects.forEach(card => {
      const tried = state.tried.includes(card.id)
      const choose = button(
        'gamehall-suspect' +
          (tried ? ' tried' : '') +
          (state.completed && card.id === round.targetId ? ' correct' : ''),
        '',
        {
          'data-detective-suspect': card.id,
          'aria-pressed': String(state.completed && card.id === round.targetId),
        },
      )
      choose.disabled = tried || state.completed
      choose.innerHTML = `
        <span aria-hidden="true">${portrait(card)}</span>
        <strong>${escapeHTML(card.name)}</strong>
        <small>${escapeHTML(card.traits[0])}</small>
        <small>${escapeHTML(card.traits[1])}</small>`
      choose.onclick = () => {
        const result = chooseDetective(state, card.id)
        detective = result.state
        if (result.outcome === 'correct') {
          switchPlayer()
          rememberCompleted()
        }
        if (result.outcome === 'possible') nextFocusSelector = '[data-detective-clue]'
        if (result.outcome === 'wrong') {
          switchPlayer()
          nextFocusSelector = '[data-detective-suspect]:not([disabled]), [data-detective-clue]'
        }
        render()
      }
      grid.append(choose)
    })
    body.append(grid, messageBlock(state.message))
    const done = completionBlock('找到目标恐龙啦！')
    if (done) body.append(done)
  }

  function renderMemoryBody(state: MemoryState) {
    body.replaceChildren()
    const tools = node('div', 'gamehall-tools')
    const hint = button('', '给一点记忆提示', { 'data-memory-hint': '' })
    hint.disabled = Boolean(state.hint) || state.completed
    hint.onclick = () => {
      memory = revealMemoryHint(state)
      nextFocusSelector = '[data-memory-card]:not([disabled])'
      render()
    }
    const reset = button('', '重新洗牌', { 'data-memory-reset': '' })
    reset.onclick = resetCurrent
    tools.append(hint, reset)
    body.append(tools)
    if (state.hint) body.append(node('p', 'gamehall-hint', state.hint))

    const target = memoryTarget(state)
    if (target) {
      const queue = node('div', 'memory-queue')
      queue.append(node('strong', '', '先找' + target.label))
      MEMORY_ROUNDS[state.roundIndex].pairs.forEach((pair, index) => {
        const item = node('span', pair.id === target.id ? 'wanted' : '', index < state.matched.length / 2 ? '✓' : pair.icon)
        queue.append(item)
      })
      body.append(queue)
    }
    const grid = node('div', `gamehall-memory-grid gamehall-memory-${state.deck.length}`)
    state.deck.forEach((card, index) => {
      const matched = state.matched.includes(card.id)
      const selected = state.selected.includes(card.id)
      const mismatch = state.mismatch.includes(card.id)
      const faceUp = matched || selected || mismatch
      const disabled = state.completed || matched || selected || Boolean(state.mismatch.length)
      const tile = button(
        'gamehall-memory-card' +
          (faceUp ? ' face-up' : '') +
          (matched ? ' matched' : '') +
          (mismatch ? ' mismatch' : ''),
        '',
        {
          'data-memory-card': card.id,
          'aria-label': faceUp
            ? `第 ${index + 1} 张牌，${card.label}${matched ? '，已配对' : ''}`
            : `第 ${index + 1} 张牌，背面`,
        },
      )
      tile.disabled = disabled
      tile.innerHTML = faceUp
        ? `<span aria-hidden="true">${card.icon}</span><strong>${escapeHTML(card.label)}</strong>`
        : '<span aria-hidden="true">🦕</span><strong>?</strong>'
      tile.onclick = () => {
        const result = flipMemoryCard(state, card.id)
        memory = result.state
        if (result.outcome === 'mismatch') {
          memorySwitchAfterClear = mode === 'duo'
          nextFocusSelector = '[data-memory-clear]'
        } else if (result.outcome === 'flip') {
          nextFocusSelector = '[data-memory-card]:not([disabled])'
        }
        else if (result.outcome === 'match' || result.outcome === 'complete') {
          if (result.outcome === 'match') nextFocusSelector = '[data-memory-card]:not([disabled])'
          if (mode === 'duo') switchPlayer()
          if (result.outcome === 'complete') rememberCompleted()
        }
        render()
      }
      grid.append(tile)
    })
    body.append(grid, messageBlock(state.message))
    if (state.mismatch.length) {
      const remember = button('go gamehall-clear-mismatch', '记住位置，继续', {
        'data-memory-clear': '',
      })
      remember.onclick = () => {
        memory = clearMemoryMismatch(state)
        if (memorySwitchAfterClear) switchPlayer()
        memorySwitchAfterClear = false
        nextFocusSelector = '[data-memory-card]:not([disabled])'
        render()
      }
      body.append(remember)
    }
    const done = completionBlock('所有配对都找到啦！')
    if (done) body.append(done)
  }

  function mazeAdjacent(from: { row: number; col: number }, to: { row: number; col: number }) {
    const delta = Math.abs(from.row - to.row) + Math.abs(from.col - to.col)
    if (delta !== 1) return null
    if (to.row === from.row - 1) return 'up' as const
    if (to.row === from.row + 1) return 'down' as const
    if (to.col === from.col - 1) return 'left' as const
    return 'right' as const
  }

  function renderMazeBody(state: MazeState) {
    const round = MAZE_ROUNDS[state.roundIndex]
    body.replaceChildren()
    const layout = node('div', 'gamehall-maze-layout')
    const grid = node('div', 'gamehall-maze-grid')
    grid.style.gridTemplateColumns = `repeat(${round.grid[0].length}, minmax(0, 1fr))`
    const current = currentMazePosition(state)
    const collected = new Set(state.collected)
    const visited = new Set(state.path.map(mazePositionKey))
    const cells: { row: number; col: number; cell: string }[] = []
    round.grid.forEach((row, rowIndex) => {
      ;[...row].forEach((cell, colIndex) => cells.push({ row: rowIndex, col: colIndex, cell }))
    })
    for (const item of cells) {
      const key = mazePositionKey(item)
      const isCurrent = current.row === item.row && current.col === item.col
      const cost = gateCost(item.cell)
      const locked = cost > collected.size
      const classes = [
        cost ? (locked ? 'gate-locked' : 'gate-open') : '',
        'gamehall-maze-cell',
        item.cell === '#' ? 'blocked' : '',
        item.cell === '*' ? 'leaf' : '',
        item.cell === 'G' ? 'goal' : '',
        item.cell === 'S' ? 'start' : '',
        visited.has(key) ? 'visited' : '',
        collected.has(key) ? 'collected' : '',
        isCurrent ? 'current' : '',
      ].filter(Boolean).join(' ')
      const label = cost ? `${cost} 片月叶的门，${locked ? '未开' : '已开'}`
        : item.cell === '#' ? '深水'
        : item.cell === '*' ? (collected.has(key) ? '已经捡过的月叶' : '月叶')
          : item.cell === 'G' ? '休息点'
            : item.cell === 'S' ? '起点'
              : '草地'
      const content = isCurrent ? '🦕'
        : cost ? (locked ? '🔒' : '✓') + cost
        : item.cell === '#' ? '≈'
          : item.cell === '*' && !collected.has(key) ? '🍃'
            : item.cell === 'G' ? '🏁'
              : item.cell === 'S' ? '🏕️'
                : visited.has(key) ? '👣' : ''
      const cell = button(classes, content, {
        'data-maze-cell': key,
        'aria-label': `第 ${item.row + 1} 行第 ${item.col + 1} 列，${label}${isCurrent ? '，豆豆在这里' : ''}`,
      })
      cell.disabled = item.cell === '#' || state.completed
      cell.onclick = () => {
        const direction = mazeAdjacent(current, item)
        if (!direction) {
          setStatus('一次只能走到相邻的一格，也可以点方向按钮。', 'info')
          return
        }
        tryMazeMove(direction, state)
      }
      grid.append(cell)
    }
    layout.append(grid)

    const controls = node('div', 'gamehall-maze-controls')
    const dpad = node('div', 'gamehall-dpad')
    const move = (direction: MazeDirection, symbol: string, label: string) => {
      const element = button('gamehall-dpad-button', symbol, {
        'data-maze-move': direction,
        'aria-label': label,
      })
      element.disabled = state.completed
      element.onclick = () => tryMazeMove(direction, state)
      return element
    }
    dpad.append(
      node('span', 'gamehall-dpad-spacer'),
      move('up', '↑', '向上走'),
      node('span', 'gamehall-dpad-spacer'),
      move('left', '←', '向左走'),
      move('down', '↓', '向下走'),
      move('right', '→', '向右走'),
    )
    const tools = node('div', 'gamehall-tools gamehall-maze-tools')
    const undo = button('', '退一步', { 'data-maze-undo': '' })
    undo.disabled = state.path.length <= 1 || state.completed
    undo.onclick = () => {
      const result = undoMaze(state)
      maze = result.state
      if (result.outcome === 'undo') switchPlayer()
      render()
    }
    const hint = button('', '给一点方向', { 'data-maze-hint': '' })
    hint.disabled = Boolean(state.hint) || state.completed
    hint.onclick = () => {
      maze = revealMazeHint(state)
      render()
    }
    const reset = button('', '重新走', { 'data-maze-reset': '' })
    reset.onclick = resetCurrent
    tools.append(undo, hint, reset)
    controls.append(dpad, tools)
    layout.append(controls)
    body.append(layout)
    if (state.hint) body.append(node('p', 'gamehall-hint', state.hint))
    body.append(
      node('p', 'gamehall-maze-count', `已收月叶 ${state.collected.length} / ${round.grid.join('').split('*').length - 1} · 第 ${state.moves} 步`),
      messageBlock(state.message),
    )
    const done = completionBlock('豆豆到达新休息点啦！')
    if (done) body.append(done)
  }

  function tryMazeMove(direction: MazeDirection, state: MazeState) {
    setStatus('')
    const result = moveMaze(state, direction)
    if (result.outcome === 'blocked' || result.outcome === 'need-leaves') {
      maze = { ...result.state, message: result.message }
      render()
      return
    }
    maze = result.state
    switchPlayer()
    if (result.outcome === 'complete') rememberCompleted()
    render()
  }

  function drawGuessCard(element: HTMLButtonElement, candidate: DinoCard) {
    if (!candidate.outfit) return
    element.innerHTML = portrait(candidate) + escapeHTML(candidate.name)
    element.setAttribute('aria-label', [candidate.name, ...candidate.traits].join('，'))
  }

  function renderGuessBody(state: GuessState) {
    const round = GUESS_ROUNDS[state.roundIndex]
    body.replaceChildren()
    const clues = guessClues(state)
    if (state.phase === 'give') {
      body.append(
        node('p', 'gamehall-guess-tip', '出题人：选一张卡当秘密。选好后会显示两条要描述的特点。'),
      )
      const candidates = node('div', 'gamehall-guess-candidates')
      round.candidates.forEach(candidate => {
        const choose = button(
          'gamehall-guess-card',
          `${candidate.icon} ${candidate.name}`,
          {
            'data-guess-secret': candidate.id,
            'aria-label': `选择${candidate.name}作为秘密卡`,
          },
        )
        drawGuessCard(choose, candidate)
        choose.onclick = () => {
          const result = chooseGuessSecret(state, candidate.id)
          guess = result.state
          nextFocusSelector = '[data-guess-handoff]'
          render()
        }
        candidates.append(choose)
      })
      body.append(candidates, messageBlock(state.message))
      return
    }

    if (state.phase === 'handoff') {
      const secret = round.candidates.find(candidate => candidate.id === state.secretId)!
      const secretCard = node('section', 'gamehall-secret-card')
      const image = node('span')
      image.innerHTML = portrait(secret)
      secretCard.append(
        image,
        node('strong', '', `${playerName(activePlayer)}的秘密恐龙：${secret.name}`),
        ...(clues ?? []).map((clue, index) =>
          node('p', '', `要说的线索 ${index + 1}：${clue}`)),
      )
      const handoff = button('go', `记住了，交给${playerName(otherPlayer(activePlayer))}`, {
        'data-guess-handoff': '',
      })
      handoff.onclick = () => {
        guess = handoffGuess(state).state
        switchPlayer()
        nextFocusSelector = '[data-guess-answer]'
        render()
      }
      body.append(secretCard, handoff)
      return
    }

    if (clues) {
      const outfit = round.candidates.find(card => card.id === state.secretId)?.outfit
      const symbols = outfit ? [
        { dots: '● ●', stripes: '┃┃', triangles: '▲ ▲' }[outfit.pattern],
        { star: '★', moon: '☾', heart: '♥' }[outfit.badge],
      ] : null
      const cluePanel = node('section', symbols ? 'gamehall-guess-clues with-icons' : 'gamehall-guess-clues')
      cluePanel.append(node('strong', '', state.mode === 'duo' && state.phase === 'guess'
        ? '出题人先说出来，猜题人也可以一起看图线索'
        : '两条图线索'))
      clues.forEach((clue, index) => {
        const line = node('p', '', `${index + 1}. ${clue}`)
        if (symbols) {
          const symbol = node('b', '', symbols[index])
          symbol.setAttribute('aria-hidden', 'true')
          line.prepend(symbol)
        }
        cluePanel.append(line)
      })
      body.append(cluePanel)
    }

    const candidates = node('div', 'gamehall-guess-candidates')
    round.candidates.forEach(candidate => {
      const tried = state.tried.includes(candidate.id)
      const answer = button(
        'gamehall-guess-card' +
          (tried ? ' tried' : '') +
          (state.completed && candidate.id === state.secretId ? ' correct' : ''),
        `${candidate.icon} ${candidate.name}`,
        {
          'data-guess-answer': candidate.id,
          'aria-pressed': String(state.completed && candidate.id === state.secretId),
        },
      )
      drawGuessCard(answer, candidate)
      answer.disabled = tried || state.completed
      answer.onclick = () => {
        const result = submitGuess(state, candidate.id)
        guess = result.state
        if (result.outcome === 'correct') {
          if (mode === 'duo') guessGiver = activePlayer
          rememberCompleted()
        }
        render()
      }
      candidates.append(answer)
    })
    body.append(candidates, messageBlock(state.message))
    const done = completionBlock('猜对恐龙朋友啦！')
    if (done) body.append(done)
  }

  function renderStageHeader() {
    if (!activeGame) return
    const game = gameInfo(activeGame)
    activeSkill.textContent = game.skill
    activeTitle.textContent = game.title
    const rounds = { detective: DETECTIVE_ROUNDS, memory: MEMORY_ROUNDS, maze: MAZE_ROUNDS, guess: GUESS_ROUNDS }
    activeCopy.textContent = activeRound < 3 ? game.summary : rounds[activeGame][activeRound].intro
    let text = '单人探索'
    if (mode === 'solo') text = '单人探索'
    else if (activeGame === 'guess' && guess) {
      if (guess.phase === 'give') text = `出题人：${playerName(activePlayer)}`
      else if (guess.phase === 'handoff') text = `交给：${playerName(otherPlayer(activePlayer))}`
      else text = `猜题人：${playerName(activePlayer)}`
    } else {
      text = `现在轮到：${playerName(activePlayer)}`
    }
    if (turn.textContent !== text) turn.textContent = text
  }

  function activeSelector(element: Element | null) {
    if (!(element instanceof HTMLElement)) return ''
    if (element.id) return `#${element.id}`
    const attributes = [
      'data-gamehall-game',
      'data-gamehall-mode',
      'data-gamehall-round',
      'data-detective-clue',
      'data-detective-suspect',
      'data-memory-card',
      'data-memory-clear',
      'data-memory-hint',
      'data-memory-reset',
      'data-maze-move',
      'data-maze-cell',
      'data-maze-undo',
      'data-maze-hint',
      'data-maze-reset',
      'data-guess-secret',
      'data-guess-handoff',
      'data-guess-answer',
      'data-gamehall-next',
      'data-gamehall-other',
      'data-gamehall-replay',
      'data-gamehall-reset',
    ]
    for (const name of attributes) {
      if (!element.hasAttribute(name)) continue
      const value = element.getAttribute(name) ?? ''
      return `[${name}="${value.replace(/["\\]/g, '\\$&')}"]`
    }
    return ''
  }

  function focusFallback() {
    if (!activeGame) return cardsBox.querySelector<HTMLElement>('button[data-gamehall-game]')
    const prioritized = [
      '[data-gamehall-next]',
      '[data-gamehall-other]',
      '[data-gamehall-replay]',
      '[data-memory-clear]',
      'button:not([disabled])',
      '[data-gamehall-round]',
    ]
    for (const selector of prioritized) {
      const target = body.querySelector<HTMLElement>(selector)
      if (target) return target
    }
    return roundsBox.querySelector<HTMLElement>('button:not([disabled])')
  }

  function restoreFocus(previousFocus: string) {
    const wanted = nextFocusSelector || previousFocus
    nextFocusSelector = ''
    if (!wanted) return
    let target = dialog.querySelector<HTMLElement>(wanted)
    if (target instanceof HTMLButtonElement && target.disabled) target = null
    if (!target) target = focusFallback()
    target?.focus({ preventScroll: true })
    if (target && body.contains(target)) target.scrollIntoView({ block: 'nearest' })
  }

  function render() {
    const previousFocus = dialog.contains(document.activeElement)
      ? activeSelector(document.activeElement)
      : ''
    renderProgressAndCards()
    dialog.dataset.view = activeGame ? 'stage' : 'cards'
    dialog.dataset.game = activeGame ?? ''
    renderStageHeader()
    if (!activeGame) {
      stage.hidden = true
      restoreFocus(previousFocus)
      return
    }
    stage.hidden = false
    renderRoundTabs()
    if (activeGame === 'detective' && detective) renderDetectiveBody(detective)
    else if (activeGame === 'memory' && memory) renderMemoryBody(memory)
    else if (activeGame === 'maze' && maze) renderMazeBody(maze)
    else if (activeGame === 'guess' && guess) renderGuessBody(guess)
    restoreFocus(previousFocus)
  }

  modes.addEventListener('click', event => {
    const selected = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-gamehall-mode]')
    if (!selected) return
    const nextMode = selected.dataset.gamehallMode === 'duo' ? 'duo' : 'solo'
    if (nextMode === mode) return
    mode = nextMode
    activePlayer = 'child'
    if (activeGame && !currentState()?.completed) startRound(activeGame, activeRound)
    setStatus('')
    nextFocusSelector = `[data-gamehall-mode="${mode}"]`
    render()
    revealStage()
  })

  backButton.onclick = backToCards

  closeButton.onclick = () => dialog.close()
  dialog.addEventListener('cancel', event => {
    event.preventDefault()
    dialog.close()
  })
  dialog.addEventListener('close', () => host.stop())

  function resetSession() {
    mode = 'solo'
    activeGame = null
    activeRound = 0
    activePlayer = 'child'
    guessGiver = 'child'
    memoryShuffle = 0
    detective = null
    memory = null
    maze = null
    guess = null
    roundRecorded = false
    memorySwitchAfterClear = false
    nextFocusSelector = ''
    setStatus('')
    if (dialog.open) dialog.close()
  }

  return {
    open() {
      host.stop()
      host.unlock()
      setStatus('')
      render()
      if (!dialog.open) dialog.showModal()
    },
    close() {
      if (dialog.open) dialog.close()
    },
    isOpen() {
      return dialog.open
    },
    reset() {
      resetSession()
    },
  }
}
