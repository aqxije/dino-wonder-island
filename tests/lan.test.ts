import { describe, expect, it } from 'vitest'
import {
  LAN_BOARDS,
  applyAction,
  createRoom,
  isValidRoomCode,
  joinRoom,
  normalizePlayerName,
  normalizeRoomCode,
  setPlayerOnline,
  snapshotFor,
  type LanAction,
  type LanRoom,
} from '../src/lan'

const CODE = 'ABC234'
const HOST = 'child-device'
const GUEST = 'parent-device'
let actionCount = 0

function act(
  room: LanRoom,
  actorId: string,
  action: LanAction,
  expectedRevision = room.revision,
) {
  return applyAction(room, actorId, {
    actionId: `action-${++actionCount}`,
    expectedRevision,
    action,
  })
}

function roomWithTwo() {
  const created = createRoom(CODE, HOST, '小豆', 1000)
  const joined = joinRoom(created, GUEST, '妈妈', 1100)
  expect(joined.ok).toBe(true)
  return joined.room
}

function startedRoom() {
  const joined = roomWithTwo()
  const started = act(joined, HOST, { type: 'start' })
  expect(started.ok).toBe(true)
  return started.room
}

function place(room: LanRoom, boards: Array<'sun' | 'leaf' | 'moon' | 'vine'>) {
  let next = room
  for (const board of boards) {
    const result = act(next, GUEST, { type: 'toggle-board', board })
    expect(result.ok).toBe(true)
    next = result.room
  }
  return next
}

describe('家庭局域网房间入口与身份', () => {
  it('规范化房间码和昵称', () => {
    expect(normalizeRoomCode(' ab-c 2 34 ')).toBe('ABC234')
    expect(isValidRoomCode('ABC234')).toBe(true)
    expect(isValidRoomCode('ABC10O')).toBe(false)
    expect(normalizePlayerName('  小  豆\u0000  ')).toBe('小 豆')
    expect(normalizePlayerName('')).toBe('小探险家')
    expect(Array.from(normalizePlayerName('一二三四五六七八九十甲乙丙'))).toHaveLength(12)
  })

  it('拒绝含易混字符或长度不符的房间码', () => {
    expect(() => createRoom('ABC10O', HOST, '小豆')).toThrow(/房间码/)
    expect(() => createRoom('ABC23', HOST, '小豆')).toThrow(/房间码/)
  })

  it('创建房间后房主默认是领航员', () => {
    const room = createRoom(' ab-c 234 ', HOST, '小豆', 1000)
    expect(room).toMatchObject({
      code: CODE,
      hostId: HOST,
      phase: 'lobby',
      revision: 1,
      createdAt: 1000,
      slots: [],
    })
    expect(room.players).toEqual([
      { id: HOST, name: '小豆', role: 'navigator', online: true },
    ])
  })

  it('第二位玩家默认成为工程师，第三人被拒绝', () => {
    const joined = joinRoom(createRoom(CODE, HOST, '小豆'), GUEST, '妈妈')
    expect(joined.ok).toBe(true)
    expect(joined.room.players[1]).toEqual({
      id: GUEST,
      name: '妈妈',
      role: 'engineer',
      online: true,
    })
    const full = joinRoom(joined.room, 'third-device', '表哥')
    expect(full).toMatchObject({ ok: false, code: 'room_full' })
    expect(full.room.players).toHaveLength(2)
  })

  it('加入与在线状态变化保留原座位，不制造新玩家', () => {
    let room = roomWithTwo()
    const revision = room.revision
    room = setPlayerOnline(room, GUEST, false, 2000)
    expect(room.revision).toBe(revision + 1)
    expect(room.players.find(player => player.id === GUEST)?.online).toBe(false)
    expect(room.players).toHaveLength(2)
    const same = setPlayerOnline(room, GUEST, false, 2100)
    expect(same).toBe(room)
    room = setPlayerOnline(room, GUEST, true, 2200)
    expect(room.players.find(player => player.id === GUEST)?.online).toBe(true)
    expect(room.slots).toEqual([])
  })
})

describe('角色分工与开始条件', () => {
  it('只有房主能在两人在线时开始', () => {
    const joined = roomWithTwo()
    const guestStart = act(joined, GUEST, { type: 'start' })
    expect(guestStart).toMatchObject({ ok: false, code: 'forbidden' })
    expect(guestStart.room.revision).toBe(joined.revision)

    const onlyOne = createRoom('XYZ789', HOST, '小豆')
    const alone = act(onlyOne, HOST, { type: 'start' })
    expect(alone).toMatchObject({ ok: false, code: 'invalid' })

    let offline = setPlayerOnline(joined, GUEST, false)
    const missing = act(offline, HOST, { type: 'start' })
    expect(missing).toMatchObject({ ok: false, code: 'invalid' })
    offline = setPlayerOnline(offline, GUEST, true)
    expect(act(offline, HOST, { type: 'start' }).room.phase).toBe('playing')
  })

  it('大厅可交换角色，开始后锁定角色与交换操作', () => {
    let room = roomWithTwo()
    const swapped = act(room, GUEST, { type: 'swap-roles' })
    expect(swapped.ok).toBe(true)
    room = swapped.room
    expect(room.players.map(player => [player.id, player.role])).toEqual([
      [HOST, 'engineer'],
      [GUEST, 'navigator'],
    ])
    room = act(room, HOST, { type: 'start' }).room
    const locked = act(room, GUEST, { type: 'swap-roles' })
    expect(locked).toMatchObject({ ok: false, code: 'forbidden' })
    expect(locked.room.revision).toBe(room.revision)
  })

  it('只有工程师能摆板，只有领航员能确认', () => {
    const room = startedRoom()
    const navigatorBoard = act(room, HOST, { type: 'toggle-board', board: 'sun' })
    expect(navigatorBoard).toMatchObject({ ok: false, code: 'forbidden' })
    const engineerConfirm = act(room, GUEST, { type: 'confirm' })
    expect(engineerConfirm).toMatchObject({ ok: false, code: 'forbidden' })
    expect(engineerConfirm.room.revision).toBe(room.revision)
  })
})

describe('摆板规则、隐私线索与完成', () => {
  it('领航员和工程师各自只拿到所需线索，快照不含处理记录', () => {
    const room = roomWithTwo()
    const navigator = snapshotFor(room, HOST)!
    const engineer = snapshotFor(room, GUEST)!
    expect(navigator.clue.title).toContain('路线规则')
    expect(navigator.clue.lines.join('')).toContain('月亮纹不能放在第一格')
    expect(navigator.clue.lines.join('')).not.toContain('裂纹')
    expect(navigator.boards.every(board => !board.cracked)).toBe(true)

    expect(engineer.clue.title).toContain('材料观察')
    expect(engineer.clue.lines.join('')).toContain('裂纹')
    expect(engineer.clue.lines.join('')).not.toContain('月亮纹不能')
    expect(engineer.boards.find(board => board.id === 'vine')?.cracked).toBe(true)
    expect(JSON.stringify(navigator)).not.toContain('split')
    expect(snapshotFor(room, 'stranger')).toBeNull()
    expect('processed' in navigator).toBe(false)
    expect(JSON.stringify(navigator)).not.toContain('action-')
  })

  it('工程师可摆下与取回木板，第四块必须先换下旧板', () => {
    const room = startedRoom()
    let next = place(room, ['sun', 'leaf'])
    next = act(next, GUEST, { type: 'toggle-board', board: 'leaf' }).room
    expect(next.slots).toEqual(['sun'])
    next = place(next, ['leaf', 'moon'])
    expect(next.slots).toEqual(['sun', 'leaf', 'moon'])
    const full = act(next, GUEST, { type: 'toggle-board', board: 'vine' })
    expect(full).toMatchObject({ ok: false, code: 'invalid' })
    expect(full.room.slots).toEqual(['sun', 'leaf', 'moon'])
    expect(full.room.revision).toBe(next.revision + 1)
  })

  it.each([
    [[], /还差 3 块木板/],
    [['sun'], /还差 2 块木板/],
    [['sun', 'vine', 'moon'], /裂纹木板/],
    [['moon', 'sun', 'leaf'], /月亮纹不能放在第一格/],
    [['sun', 'moon', 'leaf'], /太阳纹和树叶纹要挨在一起/],
  ] as const)('确认失败会同步明确原因：%j', (boards, pattern) => {
    let room = startedRoom()
    if (boards.length) room = place(room, [...boards])
    const result = act(room, HOST, { type: 'confirm' })
    expect(result.ok).toBe(false)
    expect(result).toMatchObject({ code: 'invalid' })
    if (result.ok) throw new Error('预期确认失败')
    expect(result.error).toMatch(pattern)
    expect(result.room.message).not.toMatch(pattern)
    expect(result.room.message).toContain('还没通过')
    expect(result.room.result).toBe('error')
    expect(result.room.revision).toBe(room.revision + 1)
    expect(result.room.phase).toBe('playing')
  })

  it('失败原因只返回给操作者，搭档快照不泄露路线规则', () => {
    const room = place(startedRoom(), ['moon', 'sun', 'leaf'])
    const failed = act(room, HOST, { type: 'confirm' })
    if (failed.ok) throw new Error('预期确认失败')
    expect(failed.error).toContain('月亮纹不能放在第一格')
    const engineer = snapshotFor(failed.room, GUEST)!
    expect(engineer.message).not.toContain('月亮纹不能')
    expect(JSON.stringify(engineer)).not.toContain('月亮纹不能放在第一格')
  })

  it.each([
    ['sun', 'leaf', 'moon'],
    ['leaf', 'sun', 'moon'],
  ] as const)('两种已确认的合法顺序都能完成：%j', (...order) => {
    const ready = place(startedRoom(), [...order])
    const completed = act(ready, HOST, { type: 'confirm' })
    expect(completed.ok).toBe(true)
    expect(completed.room.phase).toBe('complete')
    expect(completed.room.result).toBe('success')
    expect(completed.room.completedAt).toEqual(expect.any(Number))
    expect(completed.room.revision).toBe(ready.revision + 1)
    const after = act(completed.room, GUEST, { type: 'toggle-board', board: 'sun' })
    expect(after.ok).toBe(false)
    expect(after.room).toBe(completed.room)
  })

  it('冲突版本不改变状态，同 actionId 重放保持幂等', () => {
    const room = startedRoom()
    const staleAction = {
      actionId: 'stale-action',
      expectedRevision: room.revision - 1,
      action: { type: 'toggle-board', board: 'sun' } as const,
    }
    const stale = applyAction(room, GUEST, staleAction)
    expect(stale).toMatchObject({ ok: false, code: 'conflict' })
    expect(stale.room).toBe(room)

    const envelope = {
      actionId: 'same-action',
      expectedRevision: room.revision,
      action: { type: 'toggle-board', board: 'sun' } as const,
    }
    const first = applyAction(room, GUEST, envelope)
    expect(first.ok).toBe(true)
    const replay = applyAction(first.room, GUEST, envelope)
    expect(replay).toMatchObject({ ok: true, duplicate: true })
    expect(replay.room).toBe(first.room)
    expect(replay.room.revision).toBe(room.revision + 1)
    expect(replay.room.slots).toEqual(['sun'])
  })

  it('失败的确认操作重放也不会重复增加版本', () => {
    const room = startedRoom()
    const envelope = {
      actionId: 'confirm-empty',
      expectedRevision: room.revision,
      action: { type: 'confirm' } as const,
    }
    const first = applyAction(room, HOST, envelope)
    expect(first.ok).toBe(false)
    const replay = applyAction(first.room, HOST, envelope)
    expect(replay).toMatchObject({ ok: false, code: 'invalid' })
    expect(replay.room).toBe(first.room)
    expect(replay.room.revision).toBe(room.revision + 1)
  })

  it('离线玩家不能操作，重连后原角色和桌面不变', () => {
    let room = place(startedRoom(), ['sun', 'leaf'])
    room = setPlayerOnline(room, GUEST, false)
    const blocked = act(room, GUEST, { type: 'toggle-board', board: 'moon' })
    expect(blocked).toMatchObject({ ok: false, code: 'stale_player' })
    expect(blocked.room).toBe(room)
    room = setPlayerOnline(room, GUEST, true)
    const reconnected = snapshotFor(room, GUEST)!
    expect(reconnected.me.role).toBe('engineer')
    expect(reconnected.slots).toEqual(['sun', 'leaf'])
    expect(reconnected.players).toHaveLength(2)
    expect(LAN_BOARDS).toHaveLength(4)
  })

  it('共用 actionId 不能被另一位玩家借用来隐藏冲突', () => {
    const room = startedRoom()
    const envelope = {
      actionId: 'shared-id',
      expectedRevision: room.revision,
      action: { type: 'toggle-board', board: 'sun' } as const,
    }
    const first = applyAction(room, GUEST, envelope)
    expect(first.ok).toBe(true)
    const other = applyAction(first.room, HOST, envelope)
    expect(other).toMatchObject({ ok: false, code: 'conflict' })
  })
})
