export type LanRole = 'navigator' | 'engineer'
export type LanPhase = 'lobby' | 'playing' | 'complete'
export type LanBoard = 'sun' | 'leaf' | 'moon' | 'vine'
export type LanErrorCode = 'forbidden' | 'conflict' | 'invalid' | 'stale_player'

export const LAN_BOARDS = [
  { id: 'sun', label: '太阳纹' },
  { id: 'leaf', label: '树叶纹' },
  { id: 'moon', label: '月亮纹' },
  { id: 'vine', label: '藤蔓纹' },
] as const satisfies readonly { id: LanBoard; label: string }[]

export type LanAction =
  | { type: 'start' }
  | { type: 'swap-roles' }
  | { type: 'toggle-board'; board: LanBoard }
  | { type: 'confirm' }

export interface LanActionEnvelope {
  actionId: string
  expectedRevision: number
  action: LanAction
}

export interface LanPlayer {
  id: string
  name: string
  role: LanRole
  online: boolean
}

interface ProcessedAction {
  actorId: string
  revision: number
  ok: boolean
  error?: string
  code?: LanErrorCode
}

export interface LanRoom {
  code: string
  hostId: string
  phase: LanPhase
  revision: number
  players: LanPlayer[]
  slots: LanBoard[]
  message: string
  result: 'idle' | 'success' | 'error'
  processed: Record<string, ProcessedAction>
  createdAt: number
  updatedAt: number
  completedAt?: number
}

export interface LanBoardView {
  id: LanBoard
  label: string
  cracked: boolean
}

export interface LanClue {
  title: string
  lines: string[]
}

export interface LanSnapshot {
  code: string
  phase: LanPhase
  revision: number
  hostId: string
  me: {
    id: string
    name: string
    role: LanRole
  }
  isHost: boolean
  players: Array<{
    id: string
    name: string
    role: LanRole
    online: boolean
    isHost: boolean
    isMe: boolean
  }>
  slots: LanBoard[]
  boards: LanBoardView[]
  clue: LanClue
  message: string
  result: 'idle' | 'success' | 'error'
  createdAt: number
  updatedAt: number
  completedAt?: number
}

export type LanActionResult =
  | { ok: true; room: LanRoom; duplicate?: true }
  | { ok: false; room: LanRoom; error: string; code: LanErrorCode }

export type LanJoinResult =
  | { ok: true; room: LanRoom }
  | { ok: false; room: LanRoom; error: string; code: 'room_full' | 'invalid' }

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const ROOM_CODE_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/

export function normalizeRoomCode(value: string) {
  return String(value ?? '').toUpperCase().replace(/[\s-]+/g, '')
}

export function normalizePlayerName(value: string) {
  const cleaned = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return Array.from(cleaned).slice(0, 12).join('') || '小探险家'
}

export function isValidRoomCode(code: string) {
  return ROOM_CODE_PATTERN.test(code)
}

function copyRoom(room: LanRoom): LanRoom {
  return {
    ...room,
    players: room.players.map(player => ({ ...player })),
    slots: [...room.slots],
    processed: { ...room.processed },
  }
}

function boardLabel(board: LanBoard) {
  return LAN_BOARDS.find(candidate => candidate.id === board)?.label ?? board
}

function clueFor(role: LanRole): LanClue {
  return role === 'navigator'
    ? {
        title: '领航员路线规则',
        lines: [
          '用三块完好的木板搭桥。',
          '月亮纹不能放在第一格。',
          '太阳纹和树叶纹要挨在一起。',
        ],
      }
    : {
        title: '工程师材料观察',
        lines: [
          '藤蔓纹木板有一道裂纹，不能承重。',
          '太阳纹、树叶纹和月亮纹木板边缘完好。',
        ],
      }
}

function confirmIssue(slots: LanBoard[]) {
  if (slots.length < 3) return `还差 ${3 - slots.length} 块木板，请让工程师补齐。`
  if (slots.includes('vine')) return '裂纹木板撑不住，请工程师把它换下来。'
  if (slots[0] === 'moon') return '月亮纹不能放在第一格。'
  const sun = slots.indexOf('sun')
  const leaf = slots.indexOf('leaf')
  if (sun < 0 || leaf < 0 || Math.abs(sun - leaf) !== 1) {
    return '太阳纹和树叶纹要挨在一起。'
  }
  if (slots[2] !== 'moon') return '三块木板还没有按规则排好。'
  return ''
}

export function createRoom(
  rawCode: string,
  hostId: string,
  hostName: string,
  now = Date.now(),
): LanRoom {
  const code = normalizeRoomCode(rawCode)
  if (!isValidRoomCode(code)) {
    throw new Error('房间码必须由 6 位不含易混字符的字母或数字组成。')
  }
  if (!hostId.trim()) throw new Error('缺少房主编号。')
  const name = normalizePlayerName(hostName)
  return {
    code,
    hostId,
    phase: 'lobby',
    revision: 1,
    players: [{ id: hostId, name, role: 'navigator', online: true }],
    slots: [],
    message: `${name} 创建了房间，等待另一位搭档加入。`,
    result: 'idle',
    processed: {},
    createdAt: now,
    updatedAt: now,
  }
}

export function joinRoom(
  room: LanRoom,
  playerId: string,
  playerName: string,
  now = Date.now(),
): LanJoinResult {
  if (!playerId.trim()) return { ok: false, room, error: '缺少玩家编号。', code: 'invalid' }
  const existing = room.players.find(player => player.id === playerId)
  if (existing) return { ok: true, room }
  if (room.players.length >= 2) {
    return {
      ok: false,
      room,
      error: '这个房间已经坐满两位搭档了。',
      code: 'room_full',
    }
  }
  if (room.phase !== 'lobby') {
    return { ok: false, room, error: '协作已经开始，无法中途加入。', code: 'invalid' }
  }
  const name = normalizePlayerName(playerName)
  const next = copyRoom(room)
  next.players.push({ id: playerId, name, role: 'engineer', online: true })
  next.revision += 1
  next.updatedAt = now
  next.message = `${name} 加入了房间，交换线索后由房主开始。`
  return { ok: true, room: next }
}

export function setPlayerOnline(
  room: LanRoom,
  playerId: string,
  online: boolean,
  now = Date.now(),
): LanRoom {
  const player = room.players.find(candidate => candidate.id === playerId)
  if (!player || player.online === online) return room
  const next = copyRoom(room)
  const changed = next.players.find(candidate => candidate.id === playerId)!
  changed.online = online
  next.revision += 1
  next.updatedAt = now
  if (room.phase !== 'complete') {
    next.result = 'idle'
    next.message = online
      ? `${changed.name} 重新连上了，协作继续。`
      : `${changed.name} 暂时离线，座位和进度已为对方保留。`
  }
  return next
}

function invalidResult(
  room: LanRoom,
  actorId: string,
  envelope: LanActionEnvelope,
  error: string,
  code: LanErrorCode,
): LanActionResult {
  if (code !== 'invalid') return { ok: false, room, error, code }
  const next = copyRoom(room)
  next.revision += 1
  next.updatedAt = Date.now()
  next.message = '这次摆放还没通过，请两位搭档对照各自线索再调整一下。'
  next.result = 'error'
  next.processed[envelope.actionId] = {
    actorId,
    revision: next.revision,
    ok: false,
    error,
    code,
  }
  return { ok: false, room: next, error, code }
}

function successResult(
  room: LanRoom,
  actorId: string,
  envelope: LanActionEnvelope,
  patch: Partial<LanRoom>,
): LanActionResult {
  const next = { ...copyRoom(room), ...patch }
  next.revision = room.revision + 1
  next.updatedAt = patch.updatedAt ?? Date.now()
  next.processed[envelope.actionId] = {
    actorId,
    revision: next.revision,
    ok: true,
  }
  return { ok: true, room: next }
}

export function applyAction(
  room: LanRoom,
  actorId: string,
  envelope: LanActionEnvelope,
): LanActionResult {
  const actor = room.players.find(player => player.id === actorId)
  if (!actor || !actor.online) {
    return { ok: false, room, error: '你当前不在线，请重新连接后再操作。', code: 'stale_player' }
  }
  const actionId = String(envelope.actionId ?? '').trim()
  if (!actionId) {
    return { ok: false, room, error: '操作编号无效，请重试。', code: 'invalid' }
  }
  const processed = room.processed[actionId]
  if (processed) {
    if (processed.actorId !== actorId) {
      return { ok: false, room, error: '这个操作编号已经由另一位搭档使用。', code: 'conflict' }
    }
    return processed.ok
      ? { ok: true, room, duplicate: true }
      : {
          ok: false,
          room,
          error: processed.error ?? '这次操作没有成功。',
          code: processed.code ?? 'invalid',
        }
  }
  if (envelope.expectedRevision !== room.revision) {
    return {
      ok: false,
      room,
      error: '房间进度已经更新，请先同步最新状态。',
      code: 'conflict',
    }
  }
  if (room.phase === 'complete') {
    return { ok: false, room, error: '这次协作已经完成了，可以创建新房间再玩。', code: 'invalid' }
  }
  const action = envelope.action
  if (action.type === 'start') {
    if (actorId !== room.hostId) {
      return { ok: false, room, error: '只有房主可以开始协作。', code: 'forbidden' }
    }
    if (room.phase !== 'lobby') {
      return { ok: false, room, error: '协作已经开始。', code: 'forbidden' }
    }
    if (room.players.length !== 2 || room.players.some(player => !player.online)) {
      return { ok: false, room, error: '要等两位搭档都在线才能开始。', code: 'invalid' }
    }
    if (room.players[0].role === room.players[1].role) {
      return { ok: false, room, error: '请先确认两位搭档拿到不同角色。', code: 'invalid' }
    }
    return successResult(room, actorId, envelope, {
      phase: 'playing',
      slots: [],
      result: 'idle',
      message: '路线规则和木板线索都已就位，开始协作吧！',
    })
  }
  if (action.type === 'swap-roles') {
    if (room.phase !== 'lobby') {
      return { ok: false, room, error: '开始后不能交换角色，请重新创建房间。', code: 'forbidden' }
    }
    const players = room.players.map(player => ({
      ...player,
      role: player.role === 'navigator' ? 'engineer' as const : 'navigator' as const,
    }))
    return successResult(room, actorId, envelope, {
      players,
      result: 'idle',
      message: '角色已交换，先看看各自的新线索。',
    })
  }
  if (action.type === 'toggle-board') {
    if (room.phase !== 'playing') {
      return { ok: false, room, error: '请等房主开始协作后再摆木板。', code: 'forbidden' }
    }
    if (actor.role !== 'engineer') {
      return { ok: false, room, error: '领航员负责规则与确认，请让工程师摆木板。', code: 'forbidden' }
    }
    if (!LAN_BOARDS.some(board => board.id === action.board)) {
      return invalidResult(room, actorId, envelope, '没有找到这块木板。', 'invalid')
    }
    const index = room.slots.indexOf(action.board)
    if (index >= 0) {
      const slots = room.slots.filter((_, slotIndex) => slotIndex !== index)
      return successResult(room, actorId, envelope, {
        slots,
        result: 'idle',
        message: `取回了${boardLabel(action.board)}木板，还可以继续调整。`,
      })
    }
    if (room.slots.length >= 3) {
      return invalidResult(
        room,
        actorId,
        envelope,
        '已经摆满三块木板，先取回一块再换。',
        'invalid',
      )
    }
    const slots = [...room.slots, action.board]
    return successResult(room, actorId, envelope, {
      slots,
      result: 'idle',
      message: slots.length === 3
        ? '三块木板摆好了，请领航员确认路线。'
        : `已经放好 ${slots.length} 块木板，请工程师继续摆放。`,
    })
  }
  if (action.type === 'confirm') {
    if (room.phase !== 'playing') {
      return { ok: false, room, error: '请等房主开始协作后再确认路线。', code: 'forbidden' }
    }
    if (actor.role !== 'navigator') {
      return { ok: false, room, error: '工程师负责摆板，请让领航员确认路线。', code: 'forbidden' }
    }
    const issue = confirmIssue(room.slots)
    if (issue) return invalidResult(room, actorId, envelope, issue, 'invalid')
    const now = Date.now()
    return successResult(room, actorId, envelope, {
      phase: 'complete',
      result: 'success',
      message: '木桥搭稳啦！两位搭档完成了协作。',
      completedAt: now,
      updatedAt: now,
    })
  }
  return { ok: false, room, error: '无法识别的操作。', code: 'invalid' }
}

export function snapshotFor(room: LanRoom, viewerId: string): LanSnapshot | null {
  const viewer = room.players.find(player => player.id === viewerId)
  if (!viewer) return null
  return {
    code: room.code,
    phase: room.phase,
    revision: room.revision,
    hostId: room.hostId,
    me: { id: viewer.id, name: viewer.name, role: viewer.role },
    isHost: viewer.id === room.hostId,
    players: room.players.map(player => ({
      id: player.id,
      name: player.name,
      role: player.role,
      online: player.online,
      isHost: player.id === room.hostId,
      isMe: player.id === viewer.id,
    })),
    slots: [...room.slots],
    boards: LAN_BOARDS.map(board => ({
      id: board.id,
      label: board.label,
      cracked: viewer.role === 'engineer' && board.id === 'vine',
    })),
    clue: clueFor(viewer.role),
    message: room.message,
    result: room.result,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    ...(room.completedAt === undefined ? {} : { completedAt: room.completedAt }),
  }
}
