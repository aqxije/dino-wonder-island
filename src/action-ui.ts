import {
  ACTION_GAMES,
  ACTION_GAME_ROUND_COUNT,
  actionRoundDefinition,
  moveAction,
  pressAction,
  startActionRound,
  stepAction,
  totalActionRounds,
  type ActionCourseItem,
  type ActionEvent,
  type ActionGameId,
  type ActionRoundDefinition,
  type ActionState,
} from './action'
import { recordActionRound, type FamilyState } from './family'
import { playerName, type Player } from './roles'

type CommitResult = { ok: true } | { ok: false; error: string }
type MessageKind = 'info' | 'error' | 'success'
type ActionMode = 'solo' | 'duo'

export interface ActionHost {
  family: () => FamilyState
  latestFamily: () => FamilyState | null
  commit: (next: FamilyState) => CommitResult
  stop: () => void
  unlock: () => void
  chime: (notes: number[], duration?: number) => void
}

export interface ActionController {
  open: () => void
  close: () => void
  isOpen: () => boolean
  isPaused: () => boolean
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

const LANE_LABELS: Record<ActionGameId, readonly [string, string, string]> = {
  ski: ['左雪道', '中雪道', '右雪道'],
  flight: ['高空', '云层', '低空'],
  egg: ['北侧路', '中间路', '南侧路'],
}

const ITEM_ICONS: Record<ActionGameId, Record<ActionCourseItem['kind'], string>> = {
  ski: { avoid: '🪨', action: '🪵', collectible: '⭐' },
  flight: { avoid: '⛰️', action: '⛈️', collectible: '🐟' },
  egg: { avoid: '🪨', action: '🪵', collectible: '🪶' },
}

const RUNNER_ICONS: Record<ActionGameId, string> = {
  ski: '🦕',
  flight: `<svg class="action-pterosaur" viewBox="0 0 104 72" aria-hidden="true">
    <path d="M48 37Q30 22 5 11Q16 38 48 48Z" fill="#7bd8c6" stroke="#225f5a" stroke-width="3" stroke-linejoin="round"/>
    <path d="M58 36Q76 18 100 12Q89 37 62 48Z" fill="#9ce7d6" stroke="#225f5a" stroke-width="3" stroke-linejoin="round"/>
    <path d="M48 37Q32 23 20 18M57 37Q72 25 85 20" fill="none" stroke="#4bab9e" stroke-width="2" stroke-linecap="round"/>
    <path d="M43 36Q34 19 27 8L46 29Z" fill="#ff9461" stroke="#763d28" stroke-width="2.5" stroke-linejoin="round"/>
    <ellipse cx="55" cy="40" rx="17" ry="12" fill="#54bdaa" stroke="#225f5a" stroke-width="3"/>
    <path d="M62 30Q72 24 78 29L99 36L79 41Q69 46 59 42Z" fill="#70d0bd" stroke="#225f5a" stroke-width="3" stroke-linejoin="round"/>
    <path d="M62 30L53 19L71 27Z" fill="#ffbd62" stroke="#763d28" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="75" cy="34" r="3.2" fill="#183943"/>
    <circle cx="76" cy="33" r="1" fill="white"/>
    <path d="M48 49L43 63M61 48L65 61" stroke="#225f5a" stroke-width="3" stroke-linecap="round"/>
  </svg>`,
  egg: '🦕',
}

const RUNNER_PROPS: Record<ActionGameId, string> = {
  ski: '⛷️',
  flight: '',
  egg: '🥚',
}

const GAME_COMPLETIONS: Record<ActionGameId, string> = {
  ski: '雪道滑到终点啦！碰到障碍只会慢一下，继续滑就更熟练。',
  flight: '穿过云层和石峰啦！每一次拍翅都记在本次练习里。',
  egg: '把恐龙蛋稳稳送到终点啦！遇到颠簸时稳住篮子，速度马上会回来。',
}

const otherPlayer = (player: Player): Player => player === 'child' ? 'parent' : 'child'

export function mountActionPark(host: ActionHost): ActionController {
  const dialog = byId<HTMLDialogElement>('actionpark')
  const closeButton = byId<HTMLButtonElement>('close-action')
  const progress = byId('action-progress')
  const modes = byId('action-modes')
  const orderSteps = [...dialog.querySelectorAll<HTMLElement>('.action-order li')]
  const roleBar = byId('action-rolebar')
  const roleCopy = byId('action-rolecopy')
  const swapButton = byId<HTMLButtonElement>('action-swap')
  const status = byId('action-status')
  const cardsBox = byId('action-cards')
  const stage = byId('action-stage')
  const activeSkill = byId('action-active-skill')
  const activeTitle = byId('action-active-title')
  const activeCopy = byId('action-active-copy')
  const backButton = byId<HTMLButtonElement>('action-back')
  const roundsBox = byId('action-rounds')
  const body = byId('action-body')

  let mode: ActionMode = 'solo'
  let rolesSwapped = false
  let activeGame: ActionGameId | null = null
  let activeRound = 0
  let activeDefinition: ActionRoundDefinition | null = null
  let state: ActionState | null = null
  let roundRecorded = false
  let paused = false
  let rafId: number | null = null
  let revealRaf: number | null = null
  let lastFrame = 0
  let animationTimer = 0
  let progressText = ''
  let distanceValue: HTMLProgressElement | null = null
  let distanceText: HTMLElement | null = null
  let collectedText: HTMLElement | null = null
  let bumpedText: HTMLElement | null = null
  let arena: HTMLElement | null = null
  let playerNode: HTMLElement | null = null
  let actionButton: HTMLButtonElement | null = null
  let pauseButton: HTMLButtonElement | null = null
  let pauseVeil: HTMLElement | null = null
  let upButton: HTMLButtonElement | null = null
  let downButton: HTMLButtonElement | null = null
  let directionRole: HTMLElement | null = null
  let actionRole: HTMLElement | null = null
  let itemNodes = new Map<string, HTMLElement>()
  const collectedIds = new Set<string>()
  const bumpedIds = new Set<string>()

  function setStatus(text: string, kind: MessageKind = 'info') {
    status.hidden = !text
    status.textContent = text
    status.dataset.kind = kind
  }

  function gameInfo(id: ActionGameId) {
    return ACTION_GAMES.find(game => game.id === id)!
  }

  function setOrderStep(view: 'cards' | 'stage') {
    orderSteps.forEach((step, index) => {
      step.classList.toggle('done', view === 'stage' || index === 0)
      step.classList.toggle('active', view === 'cards' ? index === 1 : index === 2)
    })
  }

  function updateModeUI() {
    for (const element of modes.querySelectorAll<HTMLButtonElement>('button[data-action-mode]')) {
      const active = element.dataset.actionMode === mode
      element.classList.toggle('active', active)
      element.setAttribute('aria-pressed', String(active))
    }
    dialog.dataset.mode = mode
    const showRoles = mode === 'duo'
    roleBar.hidden = !showRoles
    if (!showRoles) {
      if (directionRole) {
        directionRole.textContent = ''
        directionRole.hidden = true
      }
      if (actionRole) {
        actionRole.textContent = ''
        const rolePart = actionRole.closest<HTMLElement>('.action-role-part')
        if (rolePart) rolePart.hidden = true
      }
      if (upButton) upButton.setAttribute('aria-label', '向上换道')
      if (downButton) downButton.setAttribute('aria-label', '向下换道')
      if (actionButton) {
        actionButton.setAttribute('aria-label', activeDefinition?.actionLabel ?? '做出动作')
      }
      return
    }
    const directionOwner: Player = rolesSwapped ? 'parent' : 'child'
    const actionOwner = otherPlayer(directionOwner)
    roleCopy.textContent = activeGame
      ? `亲子分工 · 第 1 步：${playerName(directionOwner)}上下换道；` +
        `第 2 步：${playerName(actionOwner)}在动作图标靠近时按键。两边都可以点屏幕按钮。`
      : `亲子分工 · 选好运动后，第 1 步：${playerName(directionOwner)}负责上下换道；` +
        `第 2 步：${playerName(actionOwner)}负责动作键。`
    if (directionRole) {
      directionRole.textContent = `方向：${playerName(directionOwner)}`
      directionRole.hidden = false
    }
    if (actionRole) {
      actionRole.textContent = `动作：${playerName(actionOwner)}`
      const rolePart = actionRole.closest<HTMLElement>('.action-role-part')
      if (rolePart) rolePart.hidden = false
    }
    if (upButton) upButton.setAttribute('aria-label', `由${playerName(directionOwner)}向上换道`)
    if (downButton) downButton.setAttribute('aria-label', `由${playerName(directionOwner)}向下换道`)
    if (actionButton) actionButton.setAttribute('aria-label', `由${playerName(actionOwner)}${activeDefinition?.actionLabel ?? '做出动作'}`)
  }

  function renderCards() {
    const familyProgress = host.family().world.action
    progressText = `${totalActionRounds(familyProgress)} / ${ACTION_GAMES.length * ACTION_GAME_ROUND_COUNT} 关完成`
    progress.textContent = progressText
    cardsBox.replaceChildren()
    const guide = node('div', 'action-guide')
    guide.append(
      node('span', '', '没有倒计时失败'),
      node('span', '', '碰撞只会慢一下'),
      node('span', '', '完成进度自动保存'),
    )
    const cards = node('div', 'action-cards')
    for (const game of ACTION_GAMES) {
      const done = familyProgress.records[game.id].completedRounds.filter(Boolean).length
      const card = button('action-card', '', {
        'data-action-game': game.id,
        'aria-label': `${game.title}，${done} / ${ACTION_GAME_ROUND_COUNT} 关完成`,
      })
      const dots = familyProgress.records[game.id].completedRounds.map((complete, index) =>
        `<i class="${complete ? 'done' : ''}" aria-label="第 ${index + 1} 关${complete ? '已完成' : '未完成'}"></i>`,
      ).join('')
      card.innerHTML = `
        <span class="action-card-icon" aria-hidden="true">${game.icon}</span>
        <span class="action-card-skill">${escapeHTML(game.skill)}</span>
        <strong>${escapeHTML(game.title)}</strong>
        <p>${escapeHTML(game.summary)}</p>
        <span class="action-card-dots">${dots}</span>
        <small>${done} / ${ACTION_GAME_ROUND_COUNT} 关 · ${done === ACTION_GAME_ROUND_COUNT ? '可以重玩' : '点击出发'}</small>`
      card.onclick = () => selectGame(game.id)
      cards.append(card)
    }
    cardsBox.append(guide, cards)
    stage.hidden = true
    dialog.dataset.view = 'cards'
    dialog.dataset.game = ''
    setOrderStep('cards')
    setStatus('')
    updateModeUI()
  }

  function renderRounds() {
    if (!activeGame) return
    const game = gameInfo(activeGame)
    roundsBox.replaceChildren(...game.rounds.map((title, index) => {
      const done = host.family().world.action.records[activeGame!].completedRounds[index] === true
      const tab = button(
        'action-round' + (activeRound === index ? ' active' : '') + (done ? ' done' : ''),
        `${done ? '✓ ' : ''}${index + 1}. ${title}`,
        {
          'data-action-round': String(index),
          'aria-pressed': String(activeRound === index),
        },
      )
      tab.onclick = () => {
        if (!activeGame) return
        startRound(activeGame, index)
      }
      return tab
    }))
  }

  function makeCourseItem(item: ActionCourseItem, gameId: ActionGameId) {
    const element = node('span', `action-course-item ${item.kind}`)
    element.dataset.actionItem = item.id
    element.dataset.kind = item.kind
    element.setAttribute('role', 'img')
    const actionName = item.kind === 'avoid'
      ? `需要换道避开：${item.label}`
      : item.kind === 'action'
        ? `接近时需要做动作：${item.label}`
        : `同一跑道可以收集：${item.label}`
    element.setAttribute('aria-label', actionName)
    element.innerHTML = `
      <b aria-hidden="true">${ITEM_ICONS[gameId][item.kind]}</b>
      <em aria-hidden="true">${item.kind === 'avoid' ? '避' : item.kind === 'action' ? '动' : '收'}</em>`
    return element
  }

  function renderPlayArea() {
    if (!activeGame || !activeDefinition || !state) return
    const game = gameInfo(activeGame)
    const definition = activeDefinition
    body.replaceChildren()
    collectedIds.clear()
    bumpedIds.clear()
    itemNodes = new Map()

    const brief = node('div', 'action-brief')
    const title = node('strong', '', `${activeRound + 1}. ${definition.title}`)
    const steps = node('div', 'action-steps')
    const stepItems = [
      '先看前方图标',
      definition.kindCopy ?? '换到安全跑道避开障碍',
      definition.actionHint,
    ]
    stepItems.forEach((text, index) => {
      const item = node('span', '')
      item.append(node('b', '', `${index + 1}`), document.createTextNode(text))
      steps.append(item)
    })
    const legend = node('div', 'action-legend')
    legend.append(
      node('span', 'avoid', `${ITEM_ICONS[activeGame].avoid} 换道`,
      ),
      node('span', 'action', `${ITEM_ICONS[activeGame].action} 按动作`),
      node('span', 'collectible', `${ITEM_ICONS[activeGame].collectible} 同路收集`),
    )
    brief.append(title, steps, legend)

    const hud = node('div', 'action-hud')
    const distanceMeter = node('label', 'action-meter')
    const distanceLabel = node('span', '', '本关路程')
    distanceValue = node('progress', '')
    distanceValue.max = definition.duration
    distanceValue.value = state.distance
    distanceValue.setAttribute('aria-label', '本关前进进度')
    distanceText = node('output', '', `0 / ${definition.duration}`)
    distanceMeter.append(distanceLabel, distanceValue, distanceText)
    collectedText = node('strong', '', '收集 0')
    bumpedText = node('strong', '', '缓速 0 次')
    const counters = node('div', 'action-counters')
    counters.append(
      node('strong', 'action-round-count', `第 ${activeRound + 1} / ${ACTION_GAME_ROUND_COUNT} 关`),
      collectedText,
      bumpedText,
    )
    hud.append(distanceMeter, counters)

    const wrap = node('div', 'action-arena-wrap')
    const field = node('div', 'action-field')
    const arenaElement = node('div', 'action-arena')
    arena = arenaElement
    arenaElement.dataset.game = activeGame
    arenaElement.tabIndex = 0
    arenaElement.setAttribute('role', 'application')
    arenaElement.setAttribute('aria-label', `${game.title}实时画面。方向键上下换道，空格或 J 做动作。`)
    const scenery = node('div', 'action-scenery')
    scenery.setAttribute('aria-hidden', 'true')
    scenery.append(node('i', 'sun'), node('i', 'hill-a'), node('i', 'hill-b'), node('i', 'ridge'))
    arenaElement.append(scenery)
    LANE_LABELS[activeGame].forEach((label, index) => {
      const lane = node('div', 'action-lane')
      lane.style.top = `${(index + 0.5) * (100 / 3)}%`
      lane.append(node('span', '', label))
      arenaElement.append(lane)
    })
    for (const item of definition.items) {
      const element = makeCourseItem(item, activeGame)
      itemNodes.set(item.id, element)
      field.append(element)
    }
    playerNode = node('div', 'action-player')
    playerNode.setAttribute('aria-label', `${game.title}角色`)
    playerNode.innerHTML = `
      <span class="action-runner" aria-hidden="true">${RUNNER_ICONS[activeGame]}</span>
      <span class="action-prop" aria-hidden="true">${RUNNER_PROPS[activeGame]}</span>
      <i class="action-shadow" aria-hidden="true"></i>`
    pauseVeil = node('div', 'action-pause-veil')
    pauseVeil.hidden = true
    pauseVeil.append(node('strong', '', '暂停中'), node('span', '', '休息好了，再从这里继续。'))
    arenaElement.append(field, playerNode, pauseVeil)

    const controls = node('div', 'action-controls')
    const dpad = node('div', 'action-dpad')
    upButton = button('action-move-button', '', {
      'data-action-move': 'up',
      'aria-label': '向上换道',
    })
    upButton.innerHTML = '<b aria-hidden="true">↑</b><span>上移</span><small data-action-role="direction"></small>'
    downButton = button('action-move-button', '', {
      'data-action-move': 'down',
      'aria-label': '向下换道',
    })
    downButton.innerHTML = '<b aria-hidden="true">↓</b><span>下移</span><small data-action-role="direction"></small>'
    directionRole = upButton.querySelector<HTMLElement>('[data-action-role="direction"]')
    dpad.append(upButton, downButton)

    actionButton = button('action-press-button', '', { 'data-action-press': '' })
    actionButton.innerHTML = `
      <b aria-hidden="true">✦</b>
      <span>${escapeHTML(definition.actionLabel)}</span>
      <small><kbd>Space</kbd> / <kbd>J</kbd><span class="action-role-part"> · <i data-action-role="action"></i></span></small>`
    actionRole = actionButton.querySelector<HTMLElement>('[data-action-role="action"]')

    const tools = node('div', 'action-tools')
    pauseButton = button('', '暂停', { id: 'action-pause', 'aria-pressed': 'false' })
    const restart = button('', '重新开始', { id: 'action-restart' })
    tools.append(pauseButton, restart)
    controls.append(dpad, actionButton, tools)
    wrap.append(arenaElement, controls)
    body.append(brief, hud, wrap)

    const bindPlayControl = (element: HTMLButtonElement, action: () => void) => {
      let pointerAt = -Infinity
      element.addEventListener('pointerdown', event => {
        if (event.pointerType === 'mouse' && event.button !== 0) return
        event.preventDefault()
        pointerAt = performance.now()
        action()
        arenaElement.focus({ preventScroll: true })
      })
      element.addEventListener('click', event => {
        const fromRecentPointer = performance.now() - pointerAt < 750
        pointerAt = -Infinity
        if (event.detail > 0 || fromRecentPointer) return
        action()
        arenaElement.focus({ preventScroll: true })
      })
    }
    bindPlayControl(upButton, () => doMove('up'))
    bindPlayControl(downButton, () => doMove('down'))
    bindPlayControl(actionButton, doAction)
    pauseButton.onclick = togglePause
    restart.onclick = () => {
      if (activeGame) startRound(activeGame, activeRound)
    }
    updateModeUI()
    updateArena()
  }

  function renderStage() {
    if (!activeGame || !activeDefinition || !state) return
    const game = gameInfo(activeGame)
    activeSkill.textContent = game.skill
    activeTitle.textContent = game.title
    activeCopy.textContent = activeDefinition.intro
    dialog.dataset.view = 'stage'
    dialog.dataset.game = activeGame
    stage.hidden = false
    setOrderStep('stage')
    renderRounds()
    renderPlayArea()
  }

  function updateArena() {
    if (!state || !activeDefinition || !activeGame || !arena) return
    distanceValue!.value = Math.min(state.duration, state.distance)
    distanceValue!.max = state.duration
    distanceText!.textContent = `${Math.floor(state.distance)} / ${state.duration}`
    collectedText!.textContent = `收集 ${state.collected}`
    bumpedText!.textContent = `缓速 ${state.bumped} 次`
    progress.textContent = progressText
    arena.classList.toggle('action-slowing', state.slowRemaining > 0)
    arena.classList.toggle('action-acting', state.actionRemaining > 0)
    actionButton?.classList.toggle('active', state.actionRemaining > 0)
    actionButton?.setAttribute('aria-pressed', String(state.actionRemaining > 0))
    const resolved = new Set(state.resolved)
    const laneTop = (state.lane + 0.5) * (100 / 3)
    if (playerNode) playerNode.style.top = `${laneTop}%`
    arena.dataset.lane = String(state.lane)
    for (const item of activeDefinition.items) {
      const element = itemNodes.get(item.id)
      if (!element) continue
      const ahead = item.at - state.distance
      const visible = ahead >= -2 && ahead <= 42
      element.hidden = !visible
      element.style.left = `${12 + Math.max(-2, Math.min(42, ahead)) / 42 * 82}%`
      element.style.top = `${(item.lane + 0.5) * (100 / 3)}%`
      element.classList.toggle('resolved', resolved.has(item.id))
      element.classList.toggle('collected', collectedIds.has(item.id))
      element.classList.toggle('bumped', bumpedIds.has(item.id))
      element.classList.toggle('near', ahead >= -1 && ahead <= 8)
    }
  }

  function pulseArena(className: string) {
    if (!arena) return
    const target = arena
    target.classList.remove('action-bumped', 'action-collected')
    void target.offsetWidth
    target.classList.add(className)
    window.clearTimeout(animationTimer)
    animationTimer = window.setTimeout(() => {
      target.classList.remove('action-bumped', 'action-collected')
    }, 650)
  }

  function handleEvents(events: ActionEvent[]) {
    let bumpText = ''
    let collectCount = 0
    let collectLabel = ''
    for (const event of events) {
      if (event.type === 'bump') {
        bumpText = event.label
        bumpedIds.add(event.itemId)
      } else if (event.type === 'collect') {
        collectCount++
        collectLabel = event.label
        collectedIds.add(event.itemId)
      }
    }
    if (bumpText) {
      setStatus(`和${bumpText}碰到啦，速度只是缓一下，接着向前！`, 'info')
      pulseArena('action-bumped')
      host.chime([180, 160], 0.07)
    } else if (collectCount) {
      setStatus(
        collectCount > 1
          ? `一次收集到 ${collectCount} 份，已经记为 ${collectLabel}。`
          : `收集到${collectLabel}，已经记在本关里。`,
        'success',
      )
      pulseArena('action-collected')
      host.chime([392, 523], 0.08)
    }
  }

  function stopLoop() {
    if (rafId !== null) cancelAnimationFrame(rafId)
    rafId = null
    lastFrame = 0
  }

  function frame(now: number) {
    rafId = null
    if (!state || state.completed || paused || !dialog.open) {
      lastFrame = 0
      return
    }
    const elapsed = lastFrame ? Math.min(0.1, Math.max(0, (now - lastFrame) / 1000)) : 0
    lastFrame = now
    if (elapsed > 0) {
      const result = stepAction(state, elapsed)
      state = result.state
      handleEvents(result.events)
      updateArena()
      if (state.completed) {
        finishRound()
        return
      }
    }
    rafId = requestAnimationFrame(frame)
  }

  function startLoop() {
    if (rafId !== null || paused || !state || state.completed || !dialog.open) return
    lastFrame = 0
    rafId = requestAnimationFrame(frame)
  }

  function completionBlock() {
    if (!state?.completed || !activeGame) return null
    const section = node('section', 'action-complete')
    section.dataset.actionComplete = ''
    section.append(
      node('strong', '', `${gameInfo(activeGame).title} · 第 ${activeRound + 1} 关完成！`),
      node('p', '', GAME_COMPLETIONS[activeGame]),
    )
    const actions = node('div', 'action-next-actions')
    if (activeRound < ACTION_GAME_ROUND_COUNT - 1) {
      const next = button('go', '下一关', { 'data-action-next': '' })
      next.onclick = () => {
        if (activeGame) startRound(activeGame, activeRound + 1)
      }
      actions.append(next)
    } else {
      const other = button('go', '换一款运动', { 'data-action-other': '' })
      other.onclick = backToCards
      actions.append(other)
    }
    const replay = button('', '再玩一次', { 'data-action-replay': '' })
    replay.onclick = () => {
      if (activeGame) startRound(activeGame, activeRound)
    }
    actions.append(replay)
    section.append(actions)
    return section
  }

  function finishRound() {
    if (!state || !activeGame || roundRecorded) return
    roundRecorded = true
    paused = false
    stopLoop()
    if (arena) arena.classList.remove('action-slowing', 'action-acting')
    if (actionButton) {
      actionButton.classList.remove('active')
      actionButton.setAttribute('aria-pressed', 'false')
    }
    if (pauseButton) pauseButton.disabled = true
    if (actionButton) actionButton.disabled = true
    if (upButton) upButton.disabled = true
    if (downButton) downButton.disabled = true
    const latestFamily = host.latestFamily()
    if (!latestFamily) {
      setStatus('另一页的家庭存档无法读取或已损坏，本关没有覆盖原存档。', 'error')
    } else {
      const result = recordActionRound(
        latestFamily,
        activeGame,
        activeRound,
        new Date().toISOString(),
      )
      if (!result.ok) {
        setStatus(result.error ?? '本关进度没有保存，可以再玩一次。', 'error')
      } else {
        const committed = host.commit(result.family)
        if (!committed.ok) {
          setStatus(committed.error, 'error')
        } else {
          progressText = `${totalActionRounds(result.family.world.action)} / ${ACTION_GAMES.length * ACTION_GAME_ROUND_COUNT} 关完成`
          progress.textContent = progressText
          setStatus(
            result.completedGame
              ? `《${gameInfo(activeGame).title}》三关全部完成，进度已经保存！`
              : result.firstRound
                ? '本关完成，进度已经保存。'
                : '又完成了一次，可以继续下一关或再玩一次。',
            'success',
          )
          host.chime([392, 523, 659], 0.14)
        }
      }
    }
    const done = completionBlock()
    if (done) {
      body.append(done)
      requestAnimationFrame(() => {
        done.querySelector<HTMLButtonElement>('[data-action-next], [data-action-other]')?.focus({
          preventScroll: true,
        })
        done.scrollIntoView({ block: 'nearest', behavior: 'auto' })
      })
    }
  }

  function startRound(gameId: ActionGameId, roundIndex: number) {
    host.stop()
    host.unlock()
    stopLoop()
    collectedIds.clear()
    bumpedIds.clear()
    activeGame = gameId
    activeRound = Math.max(0, Math.min(ACTION_GAME_ROUND_COUNT - 1, roundIndex))
    activeDefinition = actionRoundDefinition(activeGame, activeRound)
    state = startActionRound(activeGame, activeRound)
    paused = false
    roundRecorded = false
    renderStage()
    setStatus(
      `准备出发 · 第 ${activeRound + 1} 关「${activeDefinition.title}」：` +
      `先看右侧接近的图标。${activeDefinition.kindCopy ?? '障碍靠近时上下换道'}。` +
      activeDefinition.actionHint,
    )
    startLoop()
    requestAnimationFrame(() => {
      revealPlayArea()
      arena?.focus({ preventScroll: true })
    })
  }

  function revealPlayArea() {
    if (!dialog.open || !activeGame || !arena || state?.completed) return
    const scroll = dialog.querySelector<HTMLElement>('.action-scroll')
    const controls = dialog.querySelector<HTMLElement>('.action-controls')
    if (!scroll || !controls) return
    const scrollRect = scroll.getBoundingClientRect()
    const arenaRect = arena.getBoundingClientRect()
    const controlsRect = controls.getBoundingClientRect()
    const arenaOffset = arenaRect.top - scrollRect.top + scroll.scrollTop
    const combinedHeight = controlsRect.bottom - arenaRect.top + 10
    const overflow = Math.max(0, combinedHeight - scroll.clientHeight)
    scroll.scrollTop = Math.max(0, arenaOffset - 5 + overflow)
  }

  function scheduleReveal() {
    if (revealRaf !== null) cancelAnimationFrame(revealRaf)
    revealRaf = requestAnimationFrame(() => {
      revealRaf = null
      revealPlayArea()
    })
  }

  function selectGame(gameId: ActionGameId) {
    const record = host.family().world.action.records[gameId]
    const firstOpen = record.completedRounds.findIndex(done => !done)
    startRound(gameId, firstOpen < 0 ? 0 : firstOpen)
  }

  function backToCards() {
    const previousGame = activeGame
    stopLoop()
    state = null
    activeDefinition = null
    activeGame = null
    paused = false
    roundRecorded = false
    renderCards()
    const scroll = dialog.querySelector<HTMLElement>('.action-scroll')
    if (scroll) scroll.scrollTop = 0
    if (previousGame) {
      requestAnimationFrame(() => {
        cardsBox.querySelector<HTMLButtonElement>(`[data-action-game="${previousGame}"]`)?.focus({
          preventScroll: true,
        })
      })
    }
  }

  function doMove(direction: 'up' | 'down') {
    if (!state || paused || state.completed) return
    state = moveAction(state, direction)
    updateArena()
  }

  function doAction() {
    if (!state || paused || state.completed) return
    state = pressAction(state)
    updateArena()
  }

  function togglePause() {
    if (!state?.completed) {
      paused = !paused
    } else {
      paused = false
    }
    if (pauseVeil) pauseVeil.hidden = !paused
    if (pauseButton) {
      pauseButton.textContent = paused ? '继续' : '暂停'
      pauseButton.setAttribute('aria-pressed', String(paused))
    }
    if (arena) arena.classList.toggle('paused', paused)
    if (paused) {
      stopLoop()
      setStatus('已经暂停。方向、动作和路程都停在原地，点「继续」再出发。')
    } else {
      setStatus('继续出发，看看前方有什么。')
      startLoop()
      scheduleReveal()
      requestAnimationFrame(() => arena?.focus({ preventScroll: true }))
    }
  }

  modes.addEventListener('click', event => {
    const selected = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action-mode]')
    if (!selected) return
    const nextMode: ActionMode = selected.dataset.actionMode === 'duo' ? 'duo' : 'solo'
    const returnToArena = Boolean(activeGame && !paused && !state?.completed)
    if (nextMode === mode) {
      if (returnToArena) {
        scheduleReveal()
        requestAnimationFrame(() => arena?.focus({ preventScroll: true }))
      }
      return
    }
    mode = nextMode
    rolesSwapped = false
    updateModeUI()
    setStatus(
      mode === 'duo'
        ? activeGame
          ? `已经切到亲子合作，不用重来：《${gameInfo(activeGame).title}》继续游玩；` +
            '孩子负责方向，家长负责动作，也可以点「交换分工」。'
          : '已经选择亲子合作：孩子和家长的步骤已经写在下面，也可以先交换分工。'
        : activeGame
          ? '已经切回单人探索，当前关卡不会重来。'
          : '已经选择单人探索，选一款运动就可以出发。',
      'info',
    )
    if (returnToArena) {
      scheduleReveal()
      requestAnimationFrame(() => arena?.focus({ preventScroll: true }))
    }
  })

  dialog.addEventListener('keydown', event => {
    if (!state || state.completed || paused || event.repeat) return
    const target = event.target
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) {
      return
    }
    const key = event.key.toLowerCase()
    if (key === 'arrowup' || key === 'w') {
      event.preventDefault()
      doMove('up')
      return
    }
    if (key === 'arrowdown' || key === 's') {
      event.preventDefault()
      doMove('down')
      return
    }
    if (key === 'j' || (event.code === 'Space' && !(target instanceof HTMLButtonElement))) {
      event.preventDefault()
      doAction()
      return
    }
    if (key === 'enter' && !(target instanceof HTMLButtonElement)) {
      event.preventDefault()
      doAction()
    }
  })

  swapButton.onclick = () => {
    rolesSwapped = !rolesSwapped
    updateModeUI()
    const directionOwner: Player = rolesSwapped ? 'parent' : 'child'
    setStatus(`分工已经交换：现在由${playerName(directionOwner)}负责方向，另一位负责动作。`)
    if (activeGame && !paused && !state?.completed) {
      scheduleReveal()
      requestAnimationFrame(() => arena?.focus({ preventScroll: true }))
    }
  }

  backButton.onclick = backToCards
  closeButton.onclick = () => dialog.close()
  dialog.addEventListener('cancel', event => {
    event.preventDefault()
    dialog.close()
  })
  dialog.addEventListener('close', () => {
    stopLoop()
    if (revealRaf !== null) cancelAnimationFrame(revealRaf)
    revealRaf = null
    window.clearTimeout(animationTimer)
    state = null
    activeDefinition = null
    activeGame = null
    paused = false
    roundRecorded = false
    host.stop()
  })
  window.addEventListener('resize', scheduleReveal)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !state || state.completed || paused || !dialog.open) return
    paused = true
    stopLoop()
    if (pauseVeil) pauseVeil.hidden = false
    if (pauseButton) {
      pauseButton.textContent = '继续'
      pauseButton.setAttribute('aria-pressed', 'true')
    }
    if (arena) arena.classList.add('paused')
    setStatus('页面切到后台时已自动暂停。回来后点「继续」即可接着玩。')
  })

  function resetSession() {
    stopLoop()
    if (revealRaf !== null) cancelAnimationFrame(revealRaf)
    revealRaf = null
    window.clearTimeout(animationTimer)
    state = null
    activeDefinition = null
    activeGame = null
    paused = false
    roundRecorded = false
    rolesSwapped = false
    mode = 'solo'
    setStatus('')
    if (dialog.open) dialog.close()
  }

  return {
    open() {
      host.stop()
      host.unlock()
      stopLoop()
      state = null
      activeDefinition = null
      activeGame = null
      paused = false
      roundRecorded = false
      renderCards()
      if (!dialog.open) dialog.showModal()
      requestAnimationFrame(() => {
        cardsBox.querySelector<HTMLButtonElement>('[data-action-game]')?.focus({ preventScroll: true })
      })
    },
    close() {
      if (dialog.open) dialog.close()
    },
    isOpen() {
      return dialog.open
    },
    isPaused() {
      return paused
    },
    reset() {
      resetSession()
    },
  }
}
