import {
  ECOLOGY_ROUNDS,
  FOSSIL_PIECES,
  FOSSIL_ROUNDS,
  RESCUE_ROUNDS,
  TRIALS,
  TRIAL_ROUND_COUNT,
  applyRescueAction,
  checkEcology,
  hintEcology,
  hintFossil,
  hintRescue,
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
  type EcologyState,
  type FossilState,
  type RescueState,
  type TrialId,
} from './trials'
import { recordTrialRound, type FamilyState } from './family'

type CommitResult = { ok: true } | { ok: false; error: string }
type MessageKind = 'info' | 'error' | 'success'

export interface TrialsHost {
  family: () => FamilyState
  commit: (next: FamilyState) => CommitResult
  stop: () => void
  unlock: () => void
  chime: (notes: number[], duration?: number) => void
}

export interface TrialsController {
  open: () => void
  close: () => void
  isOpen: () => boolean
  reset: () => void
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T

function seedNow() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    return crypto.getRandomValues(new Uint32Array(1))[0]
  }
  return (Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0
}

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

export function mountTrials(host: TrialsHost): TrialsController {
  const dialog = byId<HTMLDialogElement>('trials')
  const closeButton = byId<HTMLButtonElement>('close-trials')
  const progress = byId('trials-progress')
  const status = byId('trials-status')
  const cardsBox = byId('trials-cards')
  const stage = byId('trials-stage')
  const activeRegion = byId('trials-active-region')
  const activeTitle = byId('trials-active-title')
  const activeCopy = byId('trials-active-copy')
  const activeSkill = byId('trials-active-skill')
  const roundsBox = byId('trials-rounds')
  const body = byId('trials-body')

  let activeTrial: TrialId | null = null
  let activeRound = 0
  let fossil: FossilState | null = null
  let rescue: RescueState | null = null
  let ecology: EcologyState | null = null
  let selectedFossil: string | null = null
  let roundMessage = ''
  let roundMessageKind: MessageKind = 'info'
  let roundRecorded = false
  let submittedHints = 0
  let nextFocusSelector = ''

  function setStatus(text: string, kind: MessageKind = 'info') {
    status.hidden = !text
    status.textContent = text
    status.dataset.kind = kind
  }

  function trialInfo(id: TrialId) {
    return TRIALS.find(trial => trial.id === id)!
  }

  function activeState(): FossilState | RescueState | EcologyState | null {
    if (activeTrial === 'fossil') return fossil
    if (activeTrial === 'rescue') return rescue
    if (activeTrial === 'ecology') return ecology
    return null
  }

  function selectorFor(element: Element | null) {
    if (!(element instanceof HTMLElement)) return ''
    if (element.id) return `#${element.id}`
    const attributes = [
      'data-trial',
      'data-trial-round',
      'data-fossil-piece',
      'data-fossil-rotate',
      'data-rescue-action',
      'data-ecology-habitat',
      'data-ecology-food',
      'data-trial-hint',
      'data-trial-reset',
      'data-trial-undo',
      'data-trial-check',
      'data-trial-next',
      'data-trial-other',
      'data-trial-replay',
    ]
    for (const name of attributes) {
      if (!element.hasAttribute(name)) continue
      const value = element.getAttribute(name) ?? ''
      return `[${name}="${value.replace(/["\\]/g, '\\$&')}"]`
    }
    return ''
  }

  function focusFallback() {
    if (activeState()?.completed) {
      return dialog.querySelector<HTMLElement>(
        '[data-trial-next], [data-trial-other], [data-trial-replay]',
      )
    }
    return body.querySelector<HTMLElement>(
      '[data-rescue-action]:not([disabled]), [data-ecology-habitat]:not([disabled]), ' +
      '[data-ecology-food]:not([disabled]), [data-fossil-piece]:not([disabled]), ' +
      '[data-trial-undo]:not([disabled]), [data-trial-check]:not([disabled]), ' +
      '[data-trial-hint], [data-trial-reset]',
    )
  }

  function startRound(trialId: TrialId, roundIndex: number) {
    activeTrial = trialId
    activeRound = Math.max(0, Math.min(TRIAL_ROUND_COUNT - 1, roundIndex))
    selectedFossil = null
    roundMessage = ''
    roundMessageKind = 'info'
    roundRecorded = false
    submittedHints = 0
    if (trialId === 'fossil') {
      fossil = startFossilRound(activeRound, seedNow())
      rescue = null
      ecology = null
    } else if (trialId === 'rescue') {
      rescue = startRescueRound(activeRound)
      fossil = null
      ecology = null
    } else {
      ecology = startEcologyRound(activeRound)
      fossil = null
      rescue = null
    }
  }

  function roundIsDone(trialId: TrialId, roundIndex: number) {
    return host.family().world.trials.records[trialId]?.completedRounds[roundIndex] === true
  }

  function commitCompletedRound() {
    if (!activeTrial || roundRecorded) return
    const state = activeState()
    if (!state?.completed) return
    const hintDelta = Math.max(0, state.hints - submittedHints)
    const result = recordTrialRound(
      host.family(),
      activeTrial,
      activeRound,
      { moves: state.moves, hints: hintDelta },
      new Date().toISOString(),
    )
    if (!result.ok) {
      roundMessageKind = 'error'
      setStatus(result.error ?? '本轮进度没有保存，请再试一次。', 'error')
      return
    }
    const committed = host.commit(result.family)
    if (!committed.ok) {
      roundMessageKind = 'error'
      setStatus(committed.error, 'error')
      return
    }
    roundRecorded = true
    submittedHints = Math.max(submittedHints, state.hints)
    host.chime([392, 523, 659], 0.14)
    if (result.event) {
      setStatus(`新发现：${result.event.title}。${result.event.detail}`, 'success')
    } else if (result.completedTrial) {
      setStatus('这项试炼已经完成过，这次的新尝试也保存好了。', 'success')
    } else {
      setStatus('本轮成绩已保存，可以继续下一轮或再试一次。', 'success')
    }
  }

  function selectTrial(trialId: TrialId, options: { preserve?: boolean } = {}) {
    if (options.preserve && activeTrial === trialId && activeState()) {
      render()
      revealStage()
      return
    }
    host.unlock()
    host.stop()
    setStatus('')
    const record = host.family().world.trials.records[trialId]
    const firstIncomplete = record.completedRounds.findIndex(done => !done)
    startRound(trialId, firstIncomplete < 0 ? 0 : firstIncomplete)
    nextFocusSelector = '.trial-round.active'
    render()
    revealStage()
  }

  function revealStage() {
    requestAnimationFrame(() => {
      const scroll = dialog.querySelector<HTMLElement>('.trials-scroll')
      if (!scroll || stage.hidden) return
      const top = stage.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop - 4
      scroll.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    })
  }

  function chooseRound(roundIndex: number) {
    if (!activeTrial) return
    host.unlock()
    host.stop()
    setStatus('')
    startRound(activeTrial, roundIndex)
    nextFocusSelector = `.trial-round[data-trial-round="${roundIndex}"]`
    render()
  }

  function resetCurrent() {
    if (activeTrial === 'fossil' && fossil) fossil = resetFossilRound(fossil)
    else if (activeTrial === 'rescue' && rescue) rescue = resetRescueRound(rescue)
    else if (activeTrial === 'ecology' && ecology) ecology = resetEcologyRound(ecology)
    selectedFossil = null
    roundMessage = ''
    roundMessageKind = 'info'
    roundRecorded = false
    setStatus('')
    render()
  }

  function nextRound() {
    if (!activeTrial || activeRound >= TRIAL_ROUND_COUNT - 1) return
    startRound(activeTrial, activeRound + 1)
    setStatus('')
    nextFocusSelector = `.trial-round[data-trial-round="${activeRound}"]`
    render()
  }

  function hintCurrent() {
    host.unlock()
    host.stop()
    setStatus('')
    if (activeTrial === 'fossil' && fossil) {
      const result = hintFossil(fossil)
      fossil = result.state
    } else if (activeTrial === 'rescue' && rescue) {
      const result = hintRescue(rescue)
      rescue = result.state
    } else if (activeTrial === 'ecology' && ecology) {
      const result = hintEcology(ecology)
      ecology = result.state
    }
    roundMessage = ''
    roundMessageKind = 'info'
    render()
  }

  function renderProgressAndCards() {
    const progressState = host.family().world.trials
    const completedTrials = TRIALS.filter(trial => progressState.records[trial.id].completions > 0).length
    const completedRounds = TRIALS.reduce(
      (total, trial) => total + progressState.records[trial.id].completedRounds.filter(Boolean).length,
      0,
    )
    progress.textContent = `群岛试炼 ${completedTrials} / ${TRIALS.length} 项完成 · ${completedRounds} / ${TRIALS.length * TRIAL_ROUND_COUNT} 轮`

    cardsBox.replaceChildren(...TRIALS.map(trial => {
      const record = progressState.records[trial.id]
      const card = button('trial-card' + (activeTrial === trial.id ? ' active' : ''), '', {
        'data-trial': trial.id,
        'aria-pressed': String(activeTrial === trial.id),
      })
      const top = node('div', 'trial-card-top')
      top.append(
        node('span', 'trial-card-icon', trial.icon),
        node('span', 'trial-card-region', trial.region),
      )
      top.firstElementChild?.setAttribute('aria-hidden', 'true')
      const dots = node('div', 'trial-card-dots')
      let doneRounds = 0
      record.completedRounds.forEach(done => {
        if (done) doneRounds += 1
        const dot = node('i', done ? 'done' : '')
        dot.setAttribute('aria-label', done ? '这一轮已完成' : '这一轮还没完成')
        dots.append(dot)
      })
      const foot = node('div', 'trial-card-foot')
      foot.append(
        node('span', '', `${doneRounds} / ${TRIAL_ROUND_COUNT} 轮`),
        node('span', '', record.completions ? `完成 ${record.completions} 次` : '等待挑战'),
      )
      card.append(
        top,
        node('strong', '', trial.title),
        node('p', '', trial.summary),
        dots,
        foot,
      )
      card.onclick = () => selectTrial(trial.id, { preserve: true })
      return card
    }))
  }

  function renderRoundTabs() {
    if (!activeTrial) return
    const trial = trialInfo(activeTrial)
    roundsBox.replaceChildren(...trial.rounds.map((title, index) => {
      const done = roundIsDone(activeTrial!, index)
      const tab = button(
        'trial-round' + (activeRound === index ? ' active' : '') + (done ? ' done' : ''),
        `${done ? '✓ ' : ''}${index + 1}. ${title}`,
        {
          'data-trial-round': String(index),
          'aria-pressed': String(activeRound === index),
        },
      )
      tab.onclick = () => chooseRound(index)
      return tab
    }))
  }

  function copyBlock(icon: string, title: string, intro: string, clue: string) {
    const panel = node('section', 'trial-panel trial-copy')
    const iconNode = node('span', 'trial-copy-icon', icon)
    iconNode.setAttribute('aria-hidden', 'true')
    const copy = node('div')
    copy.append(
      node('strong', '', title),
      node('p', '', `${intro} ${clue}`),
    )
    panel.append(iconNode, copy)
    return panel
  }

  function messageBlock(text: string, kind: MessageKind) {
    const element = node('div', 'trial-message' + (kind === 'info' ? '' : ` ${kind}`), text)
    element.setAttribute('role', 'status')
    element.setAttribute('aria-live', 'polite')
    return element
  }

  function completionBlock() {
    const state = activeState()
    if (!state?.completed) return null
    const section = node('section', 'trial-complete')
    section.append(
      node('strong', '', activeTrial === 'fossil'
        ? '骨架完整复原了！'
        : activeTrial === 'rescue'
          ? '这次救援成功啦！'
          : '生态安排通过啦！'),
      node('p', '', state.message),
    )
    const actions = node('div', 'trial-next-actions')
    if (activeRound < TRIAL_ROUND_COUNT - 1) {
      const next = button('go', '下一轮', { 'data-trial-next': '' })
      next.onclick = nextRound
      actions.append(next)
    } else {
      const other = button('go', '试试其他试炼', { 'data-trial-other': '' })
      other.onclick = () => {
        cardsBox.scrollIntoView({ block: 'start', behavior: 'smooth' })
        cardsBox.querySelector<HTMLButtonElement>('.trial-card:not(.active)')?.focus()
      }
      actions.append(other)
    }
    const replay = button('', '再试一次', { 'data-trial-replay': '' })
    replay.onclick = resetCurrent
    actions.append(replay)
    section.append(actions)
    return section
  }

  function renderFossilBody(state: FossilState) {
    const round = FOSSIL_ROUNDS[state.roundIndex]
    body.replaceChildren()
    body.append(copyBlock('🦴', round.title, round.intro, round.clue))
    const panel = node('section', 'trial-panel')
    const toolbar = node('div', 'trial-toolbar')
    const heading = node('div')
    heading.append(node('h4', '', '按顺序拼接骨骼'), node('p', '', '点两块骨骼交换位置，也可以单独翻转每一块。'))
    const tools = node('div', 'trial-tools')
    const hintButton = button('', '给一点思路', { 'data-trial-hint': '' })
    hintButton.onclick = hintCurrent
    const resetButton = button('', '重新排列', { 'data-trial-reset': '' })
    resetButton.onclick = resetCurrent
    tools.append(hintButton, resetButton)
    toolbar.append(heading, tools)
    panel.append(toolbar)

    const pieces = node('div', 'trial-pieces')
    state.order.forEach((pieceId, index) => {
      const piece = FOSSIL_PIECES[pieceId]
      const turn = state.turns[pieceId]
      const card = node(
        'article',
        'trial-piece-card' +
          (selectedFossil === pieceId ? ' selected' : '') +
          (state.completed ? ' solved' : ''),
      )
      card.dataset.pieceId = pieceId
      card.dataset.turn = String(turn)
      const select = button('trial-piece-select', '', {
        'data-fossil-piece': pieceId,
        'aria-pressed': String(selectedFossil === pieceId),
        'aria-label': `${piece.label}，${turn === 0 ? '朝右' : '朝左'}`,
      })
      select.disabled = state.completed
      select.append(
        node('span', 'trial-order-number', `第 ${index + 1} 段`),
        node('b', '', piece.icon),
        node('span', '', piece.label),
        node('em', '', turn === 0 ? '→' : '←'),
      )
      select.onclick = () => {
        host.unlock()
        if (!selectedFossil) {
          selectedFossil = pieceId
          roundMessage = `已选中${piece.label}，再点另一块骨头交换。`
          roundMessageKind = 'info'
          render()
          return
        }
        if (selectedFossil === pieceId) {
          selectedFossil = null
          roundMessage = '取消选择，可以重新挑一块。'
          roundMessageKind = 'info'
          render()
          return
        }
        const before = state.moves
        fossil = swapFossilPieces(state, selectedFossil, pieceId)
        roundMessage = fossil.message
        roundMessageKind = fossil.moves === before ? 'error' : fossil.completed ? 'success' : 'info'
        selectedFossil = null
        commitCompletedRound()
        render()
      }
      const rotate = button('trial-rotate', '↻ 翻转', {
        'data-fossil-rotate': pieceId,
        'aria-label': `翻转${piece.label}`,
      })
      rotate.disabled = state.completed
      rotate.onclick = () => {
        host.unlock()
        const before = state.moves
        fossil = rotateFossilPiece(state, pieceId)
        roundMessage = fossil.message
        roundMessageKind = fossil.moves === before ? 'error' : fossil.completed ? 'success' : 'info'
        commitCompletedRound()
        render()
      }
      card.append(select, rotate)
      pieces.append(card)
    })
    panel.append(
      pieces,
      messageBlock(roundMessage || state.message, roundMessageKind),
    )
    body.append(panel)
    const done = completionBlock()
    if (done) body.append(done)
  }

  function renderRescueBody(state: RescueState) {
    const round = RESCUE_ROUNDS[state.roundIndex]
    body.replaceChildren()
    body.append(copyBlock('🛟', round.title, round.intro, round.clue))
    const panel = node('section', 'trial-panel')
    const toolbar = node('div', 'trial-toolbar')
    const energy = node('div', 'trial-energy')
    energy.append(node('span', '', `行动力 ${state.energy} / ${round.energy}`))
    for (let index = 0; index < round.energy; index++) {
      energy.append(node('i', index >= state.energy ? 'used' : ''))
    }
    const tools = node('div', 'trial-tools')
    const undo = button('', '退回一步', { 'data-trial-undo': '' })
    undo.disabled = state.taken.length === 0 || state.completed
    undo.onclick = () => {
      host.unlock()
      const before = state.moves
      rescue = undoRescue(state)
      roundMessage = rescue.message
      roundMessageKind = rescue.moves === before ? 'error' : 'info'
      render()
    }
    const reset = button('', '重新开始', { 'data-trial-reset': '' })
    reset.onclick = resetCurrent
    const hint = button('', '给一点思路', { 'data-trial-hint': '' })
    hint.onclick = hintCurrent
    tools.append(undo, reset, hint)
    toolbar.append(energy, tools)
    panel.append(toolbar)

    const actions = node('div', 'trial-actions-grid')
    round.actions.forEach(action => {
      const taken = state.taken.includes(action.id)
      const card = button(
        'trial-action' + (taken ? ' taken' : '') + (action.goal ? ' goal' : ''),
        '',
        {
          'data-rescue-action': action.id,
          'aria-pressed': String(taken),
        },
      )
      card.disabled = taken || state.completed
      const icon = node('b', '', action.icon)
      icon.setAttribute('aria-hidden', 'true')
      const copy = node('span')
      copy.append(
        node('strong', '', action.label),
        node('small', '', `${action.detail} ${action.cost ? `消耗 ${action.cost} 点行动力` : '不消耗行动力'}`),
      )
      card.append(icon, copy)
      card.onclick = () => {
        host.unlock()
        const result = applyRescueAction(state, action.id)
        rescue = result.state
        roundMessage = result.message
        roundMessageKind = result.ok ? (result.state.completed ? 'success' : 'info') : 'error'
        commitCompletedRound()
        render()
      }
      actions.append(card)
    })
    panel.append(actions)
    const steps = node('div', 'trial-steps')
    steps.append(node('strong', '', '已做的步骤  '))
    if (state.taken.length === 0) {
      steps.append(node('span', '', '还没有行动'))
    } else {
      state.taken.forEach((id, index) => {
        const action = round.actions.find(item => item.id === id)
        steps.append(node('span', '', `${index + 1}. ${action?.label ?? id}`))
      })
    }
    panel.append(steps, messageBlock(roundMessage || state.message, roundMessageKind))
    body.append(panel)
    const done = completionBlock()
    if (done) body.append(done)
  }

  function renderEcologyBody(state: EcologyState) {
    const round = ECOLOGY_ROUNDS[state.roundIndex]
    body.replaceChildren()
    body.append(copyBlock('🌿', round.title, round.intro, round.clue))
    const panel = node('section', 'trial-panel')
    const toolbar = node('div', 'trial-toolbar')
    const heading = node('div')
    heading.append(
      node('h4', '', '给每只恐龙安排住处和食物'),
      node('p', '', '每种资源有容量限制，安排好后再检查。'),
    )
    const tools = node('div', 'trial-tools')
    const reset = button('', '重新安排', { 'data-trial-reset': '' })
    reset.onclick = resetCurrent
    const hint = button('', '给一点思路', { 'data-trial-hint': '' })
    hint.onclick = hintCurrent
    tools.append(reset, hint)
    toolbar.append(heading, tools)
    panel.append(toolbar)

    const list = node('div', 'trial-ecology-list')
    round.dinos.forEach(dino => {
      const assignment = state.assignments[dino.id]
      const row = node('article', 'trial-ecology-row')
      row.dataset.ecologyDino = dino.id
      const head = node('div', 'trial-ecology-head')
      const icon = node('b', '', dino.icon)
      icon.setAttribute('aria-hidden', 'true')
      head.append(icon, node('strong', '', dino.label))
      row.append(head)
      const habitatLine = node('div', 'trial-option-line')
      habitatLine.append(node('span', '', '住处'))
      round.habitats.forEach(option => {
        const used = round.dinos.filter(item => state.assignments[item.id]?.habitat === option.id).length
        const selected = assignment.habitat === option.id
        const choice = button(
          'trial-option' + (selected ? ' selected' : ''),
          `${option.icon} ${option.label} ${used}/${option.capacity}`,
          {
            'data-ecology-habitat': option.id,
            'aria-pressed': String(selected),
          },
        )
        choice.disabled = state.completed
        choice.onclick = () => {
          host.unlock()
          ecology = setEcologyHabitat(state, dino.id, option.id)
          roundMessage = ecology.message
          roundMessageKind = 'info'
          render()
        }
        habitatLine.append(choice)
      })
      const foodLine = node('div', 'trial-option-line')
      foodLine.append(node('span', '', '食物'))
      round.foods.forEach(option => {
        const used = round.dinos.filter(item => state.assignments[item.id]?.food === option.id).length
        const selected = assignment.food === option.id
        const choice = button(
          'trial-option' + (selected ? ' selected' : ''),
          `${option.icon} ${option.label} ${used}/${option.capacity}`,
          {
            'data-ecology-food': option.id,
            'aria-pressed': String(selected),
          },
        )
        choice.disabled = state.completed
        choice.onclick = () => {
          host.unlock()
          ecology = setEcologyFood(state, dino.id, option.id)
          roundMessage = ecology.message
          roundMessageKind = 'info'
          render()
        }
        foodLine.append(choice)
      })
      row.append(habitatLine, foodLine)
      list.append(row)
    })
    panel.append(list)
    const check = button('go', '检查生态', { 'data-trial-check': '' })
    check.disabled = state.completed
    check.onclick = () => {
      host.unlock()
      const result = checkEcology(state)
      ecology = result.state
      roundMessage = result.message
      roundMessageKind = result.ok ? 'success' : 'error'
      commitCompletedRound()
      render()
    }
    const footer = node('div', 'trial-toolbar')
    footer.style.marginTop = '9px'
    footer.style.marginBottom = '0'
    footer.append(check)
    panel.append(footer, messageBlock(roundMessage || state.message, roundMessageKind))
    body.append(panel)
    const done = completionBlock()
    if (done) body.append(done)
  }

  function render() {
    const previousFocus = dialog.contains(document.activeElement)
      ? selectorFor(document.activeElement)
      : ''
    renderProgressAndCards()
    if (!activeTrial) {
      stage.hidden = true
      return
    }
    const trial = trialInfo(activeTrial)
    stage.hidden = false
    activeRegion.textContent = `${trial.icon} ${trial.region}`
    activeTitle.textContent = trial.title
    activeCopy.textContent = trial.summary
    activeSkill.textContent = trial.skill
    renderRoundTabs()
    if (activeTrial === 'fossil' && fossil) renderFossilBody(fossil)
    else if (activeTrial === 'rescue' && rescue) renderRescueBody(rescue)
    else if (activeTrial === 'ecology' && ecology) renderEcologyBody(ecology)
    const wanted = nextFocusSelector || previousFocus
    nextFocusSelector = ''
    if (!wanted) return
    let target = dialog.querySelector<HTMLElement>(wanted)
    if (target instanceof HTMLButtonElement && target.disabled) target = null
    if (!target) target = focusFallback()
    target?.focus({ preventScroll: true })
  }

  closeButton.onclick = () => dialog.close()
  dialog.addEventListener('cancel', event => {
    event.preventDefault()
    dialog.close()
  })
  dialog.addEventListener('close', () => host.stop())

  function resetSession() {
    activeTrial = null
    activeRound = 0
    fossil = null
    rescue = null
    ecology = null
    selectedFossil = null
    roundMessage = ''
    roundMessageKind = 'info'
    roundRecorded = false
    submittedHints = 0
    nextFocusSelector = ''
    setStatus('')
    if (dialog.open) dialog.close()
  }

  return {
    open() {
      host.stop()
      host.unlock()
      setStatus('')
      if (!activeTrial || !activeState()) {
        const firstOpen = TRIALS.find(trial =>
          host.family().world.trials.records[trial.id].completedRounds.some(done => !done))
        const fallback = firstOpen?.id ?? 'fossil'
        const record = host.family().world.trials.records[fallback]
        const firstIncomplete = record.completedRounds.findIndex(done => !done)
        startRound(fallback, firstIncomplete < 0 ? 0 : firstIncomplete)
      }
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
