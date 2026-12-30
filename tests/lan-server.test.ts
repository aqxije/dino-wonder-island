import { beforeAll, afterAll, describe, expect, it } from 'vitest'
// @ts-expect-error Node 内置模块由 Vitest 运行时提供。
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
// @ts-expect-error Node 内置模块由 Vitest 运行时提供。
import { join } from 'node:path'
// @ts-expect-error Node 内置模块由 Vitest 运行时提供。
import { tmpdir } from 'node:os'
// @ts-expect-error Node 内置模块由 Vitest 运行时提供。
import { request as httpRequest } from 'node:http'
// @ts-expect-error 本地服务器是没有声明文件的 Node ESM 模块。
import { createLanServer } from '../scripts/lan-server.mjs'

interface Snapshot {
  code: string
  phase: string
  revision: number
  message: string
  result: string
  players: Array<{ id: string; name: string; role: string; online: boolean; isHost: boolean; isMe: boolean }>
  slots: string[]
  boards: Array<{ id: string; label: string; cracked: boolean }>
  clue: { title: string; lines: string[] }
  me: { id: string; name: string; role: string }
}

interface RoomCredentials {
  code: string
  token: string
  playerId: string
  snapshot: Snapshot
}

interface SseMessage {
  event: string
  data: any
}

function sseClient(url: string) {
  const controller = new AbortController()
  const messages: SseMessage[] = []
  const waiters: Array<{
    event: string
    predicate: (data: any) => boolean
    resolve: (data: any) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  }> = []
  let cursor = 0
  let failure: Error | null = null

  function dispatch(message: SseMessage) {
    const pending = waiters.find(waiter =>
      waiter.event === message.event && waiter.predicate(message.data))
    if (pending) {
      clearTimeout(pending.timer)
      waiters.splice(waiters.indexOf(pending), 1)
      pending.resolve(message.data)
      return
    }
    messages.push(message)
  }

  function pushBlock(block: string) {
    let event = 'message'
    const data: string[] = []
    for (const line of block.split(/\r?\n/)) {
      if (!line || line.startsWith(':')) continue
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
    }
    if (!data.length) return
    const raw = data.join('\n')
    let parsed: any = raw
    try { parsed = JSON.parse(raw) } catch {}
    dispatch({ event, data: parsed })
  }

  const ready = fetch(url, {
    headers: { Accept: 'text/event-stream' },
    signal: controller.signal,
  }).then(async response => {
    if (!response.ok) throw new Error(`SSE ${response.status}: ${await response.text()}`)
    if (!response.body) throw new Error('SSE 缺少响应体。')
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    void (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          for (;;) {
            const separator = /\r?\n\r?\n/.exec(buffer)
            if (!separator || separator.index === undefined) break
            const block = buffer.slice(0, separator.index)
            buffer = buffer.slice(separator.index + separator[0].length)
            pushBlock(block)
          }
        }
      } catch (error) {
        failure = controller.signal.aborted ? null : error instanceof Error ? error : new Error(String(error))
        for (const waiter of waiters.splice(0)) {
          clearTimeout(waiter.timer)
          waiter.reject(failure ?? new Error('SSE 已关闭。'))
        }
      }
    })()
    return response
  })

  async function next(
    event = 'snapshot',
    predicate: (data: any) => boolean = () => true,
    timeoutMs = 3000,
  ): Promise<any> {
    for (let index = cursor; index < messages.length; index++) {
      const message = messages[index]
      if (message.event !== event || !predicate(message.data)) continue
      cursor = index + 1
      return message.data
    }
    if (failure) throw failure
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = waiters.findIndex(waiter => waiter.resolve === resolve)
        if (index >= 0) waiters.splice(index, 1)
        reject(new Error(`等待 SSE ${event} 超时。`))
      }, timeoutMs)
      waiters.push({ event, predicate, resolve, reject, timer })
    })
  }

  return {
    ready,
    next,
    close() { controller.abort() },
  }
}

const siteRoot = await mkdtemp(join(tmpdir(), 'dino-lan-server-'))
const distRoot = join(siteRoot, 'dist')
await mkdir(join(distRoot, 'assets'), { recursive: true })
await writeFile(join(distRoot, 'index.html'), '<!doctype html><title>LAN 房间测试</title>')
await writeFile(join(distRoot, 'assets', 'app-test.js'), 'console.log("lan")\n')
await writeFile(join(distRoot, 'assets', 'sound.wav'), new TextEncoder().encode('RIFF0000WAVE'))
await writeFile(join(siteRoot, 'secret.txt'), 'outside-secret')

let service: any
let baseUrl = ''
let joinAttempt = 0

async function jsonRequest(path: string, body: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(baseUrl.replace(/\/$/, '') + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const text = await response.text()
  let data: any = null
  try { data = JSON.parse(text) } catch {}
  return { response, data }
}

async function createRoom(name = '小豆') {
  const { response, data } = await jsonRequest('/api/lan/rooms', { name })
  expect(response.status, JSON.stringify(data)).toBe(201)
  return data as RoomCredentials
}

function delayedJoin(port: number, code: string, name: string, delayMs = 80) {
  return new Promise<{ status: number; data: any }>((resolve, reject) => {
    const body = JSON.stringify({ name })
    const byteLength = new TextEncoder().encode(body).length
    const req = httpRequest({
      host: '127.0.0.1',
      port,
      path: `/api/lan/rooms/${code}/join`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': byteLength,
      },
    }, (response: any) => {
      const chunks: string[] = []
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => chunks.push(chunk))
      response.on('end', () => {
        const text = chunks.join('')
        let data: any = null
        try { data = JSON.parse(text) } catch {}
        resolve({ status: response.statusCode ?? 0, data })
      })
    })
    req.on('error', reject)
    req.write(body.slice(0, 8))
    setTimeout(() => req.end(body.slice(8)), delayMs)
  })
}

async function joinRoom(code: string, name = '朵朵') {
  const { response, data } = await jsonRequest(`/api/lan/rooms/${code}/join`, {
    name,
    joinKey: `join-${++joinAttempt}`,
  })
  expect(response.status, JSON.stringify(data)).toBe(201)
  return data as RoomCredentials
}

async function action(
  credentials: RoomCredentials,
  actionId: string,
  expectedRevision: number,
  body: unknown,
) {
  const { response, data } = await jsonRequest(
    `/api/lan/rooms/${credentials.code}/actions`,
    { actionId, expectedRevision, action: body },
    { 'X-Lan-Token': credentials.token },
  )
  return { response, data }
}

beforeAll(async () => {
  service = createLanServer({
    root: distRoot,
    port: 0,
    host: '127.0.0.1',
    offlineGraceMs: 35,
    initialOfflineMs: 1000,
    heartbeatMs: 80,
    roomTtlMs: 60_000,
  })
  await service.start()
  baseUrl = service.address
})

afterAll(async () => {
  await service?.close()
})

describe('家庭局域网房间服务', () => {
  it('静态资源带正确缓存和 MIME，支持音频字节范围且阻止目录穿越', async () => {
    const index = await fetch(baseUrl)
    expect(index.status).toBe(200)
    expect(index.headers.get('cache-control')).toBe('no-cache')
    expect(index.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await index.text()).toContain('LAN 房间测试')

    const asset = await fetch(`${baseUrl}assets/app-test.js`)
    expect(asset.headers.get('content-type')).toContain('text/javascript')
    expect(asset.headers.get('cache-control')).toContain('immutable')

    const audio = await fetch(`${baseUrl}assets/sound.wav`, { headers: { Range: 'bytes=0-3' } })
    expect(audio.status).toBe(206)
    expect(audio.headers.get('content-range')).toBe('bytes 0-3/12')
    expect(await audio.text()).toBe('RIFF')

    const traversal = await fetch(`${baseUrl}%2e%2e%2fsecret.txt`)
    expect(traversal.status).toBeGreaterThanOrEqual(400)
    expect(traversal.status).toBeLessThan(500)
    expect(await traversal.text()).not.toContain('outside-secret')
  })

  it('创建、加入和令牌边界正确，第三人无法进入', async () => {
    const host = await createRoom('  小豆  ')
    expect(host.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/)
    expect(host.snapshot.players).toHaveLength(1)
    expect(host.snapshot.me).toMatchObject({ name: '小豆', role: 'navigator' })
    expect(host.snapshot.boards.find(board => board.id === 'vine')?.cracked).toBe(false)

    const guest = await joinRoom(host.code.toLowerCase(), '朵朵')
    expect(guest.snapshot.players).toHaveLength(2)
    expect(guest.snapshot.me.role).toBe('engineer')
    expect(guest.snapshot.boards.find(board => board.id === 'vine')?.cracked).toBe(true)
    expect(guest.snapshot.clue.title).toContain('工程师')
    expect(host.snapshot.clue.title).toContain('领航员')

    const third = await jsonRequest(`/api/lan/rooms/${host.code}/join`, { name: '陌生人' })
    expect(third.response.status).toBe(409)
    expect(third.data.code).toBe('room_full')
    expect(third.response.headers.get('access-control-allow-origin')).toBeNull()

    const noToken = await fetch(`${baseUrl}api/lan/rooms/${host.code}/events`)
    expect(noToken.status).toBe(401)
    const badSnapshot = await fetch(`${baseUrl}api/lan/rooms/${host.code}/snapshot?token=bad`)
    expect(badSnapshot.status).toBe(403)
    const badAction = await action({ ...guest, token: 'bad' }, 'bad-token', 2, { type: 'start' })
    expect(badAction.response.status).toBe(403)
  })

  it('两名设备通过 SSE 分工完成协作，不泄露各自线索', async () => {
    const host = await createRoom('领航甲')
    const hostSse = sseClient(`${baseUrl}api/lan/rooms/${host.code}/events?token=${host.token}`)
    await hostSse.ready
    const hostInitial: Snapshot = await hostSse.next('snapshot')
    expect(hostInitial.players).toHaveLength(1)
    expect(hostInitial.boards.every(board => board.cracked === false)).toBe(true)
    expect(hostInitial.clue.title).toBe('领航员路线规则')

    const guest = await joinRoom(host.code, '工程乙')
    const guestSse = sseClient(`${baseUrl}api/lan/rooms/${guest.code}/events?token=${guest.token}`)
    await guestSse.ready
    const guestInitial: Snapshot = await guestSse.next('snapshot', (snapshot: Snapshot) => snapshot.players.length === 2)
    expect(guestInitial.me.role).toBe('engineer')
    expect(guestInitial.clue.title).toBe('工程师材料观察')
    expect(guestInitial.boards.find(board => board.id === 'vine')?.cracked).toBe(true)
    expect(guestInitial.clue.lines.join('')).not.toContain('月亮纹不能放在第一格')

    const hostJoined = await hostSse.next('snapshot', (snapshot: Snapshot) =>
      snapshot.players.length === 2 && snapshot.players.every((player: any) => player.online))
    let revision = hostJoined.revision
    const started = await action(host, 'start-1', revision, { type: 'start' })
    expect(started.response.status).toBe(200)
    expect(started.data.snapshot.phase).toBe('playing')
    revision = started.data.snapshot.revision
    await hostSse.next('snapshot', (snapshot: Snapshot) => snapshot.revision === revision)
    await guestSse.next('snapshot', (snapshot: Snapshot) => snapshot.revision === revision)

    const wrongRole = await action(host, 'nav-toggle', revision, { type: 'toggle-board', board: 'sun' })
    expect(wrongRole.response.status).toBe(403)
    const engineerConfirm = await action(guest, 'eng-confirm', revision, { type: 'confirm' })
    expect(engineerConfirm.response.status).toBe(403)

    for (const board of ['sun', 'leaf', 'vine'] as const) {
      const step = await action(guest, `place-${board}`, revision, { type: 'toggle-board', board })
      expect(step.response.status).toBe(200)
      revision = step.data.snapshot.revision
      await hostSse.next('snapshot', (snapshot: Snapshot) => snapshot.revision === revision)
    }
    const cracked = await action(host, 'confirm-cracked', revision, { type: 'confirm' })
    expect(cracked.response.status).toBe(400)
    expect(cracked.data.error).toContain('裂纹')
    expect(cracked.data.snapshot.message).not.toContain('裂纹')
    expect(cracked.data.snapshot.result).toBe('error')
    revision = cracked.data.snapshot.revision
    const guestRejected = await guestSse.next('snapshot', (snapshot: Snapshot) => snapshot.revision === revision)
    expect(guestRejected.message).not.toContain('裂纹')

    const remove = await action(guest, 'remove-vine', revision, { type: 'toggle-board', board: 'vine' })
    revision = remove.data.snapshot.revision
    const moon = await action(guest, 'place-moon', revision, { type: 'toggle-board', board: 'moon' })
    revision = moon.data.snapshot.revision
    const complete = await action(host, 'confirm-valid', revision, { type: 'confirm' })
    expect(complete.response.status).toBe(200)
    expect(complete.data.snapshot.phase).toBe('complete')
    expect(complete.data.snapshot.result).toBe('success')
    const completedRevision = complete.data.snapshot.revision

    const hostDone = await hostSse.next('snapshot', (snapshot: Snapshot) => snapshot.revision === completedRevision)
    const guestDone = await guestSse.next('snapshot', (snapshot: Snapshot) => snapshot.revision === completedRevision)
    expect(hostDone.phase).toBe('complete')
    expect(guestDone.phase).toBe('complete')

    const duplicate = await action(host, 'confirm-valid', revision, { type: 'confirm' })
    expect(duplicate.response.status).toBe(200)
    expect(duplicate.data.duplicate).toBe(true)
    expect(duplicate.data.snapshot.revision).toBe(completedRevision)
    const after = await action(guest, 'after-done', completedRevision, { type: 'toggle-board', board: 'sun' })
    expect(after.response.status).toBe(400)
    const afterState = await fetch(`${baseUrl}api/lan/rooms/${guest.code}/snapshot?token=${guest.token}`)
    expect((await afterState.json()).snapshot.revision).toBe(completedRevision)
    hostSse.close()
    guestSse.close()
  })

  it('过期 revision 返回冲突快照，同时重放 actionId 不会重复生效', async () => {
    const host = await createRoom('甲')
    const guest = await joinRoom(host.code, '乙')
    let revision = guest.snapshot.revision
    const started = await action(host, 'conflict-start', revision, { type: 'start' })
    expect(started.response.status).toBe(200)
    revision = started.data.snapshot.revision
    const first = await action(guest, 'conflict-sun', revision, { type: 'toggle-board', board: 'sun' })
    expect(first.response.status).toBe(200)
    expect(first.data.snapshot.slots).toEqual(['sun'])
    const nextRevision = first.data.snapshot.revision
    const stale = await action(guest, 'conflict-leaf', revision, { type: 'toggle-board', board: 'leaf' })
    expect(stale.response.status).toBe(409)
    expect(stale.data.code).toBe('conflict')
    expect(stale.data.snapshot.revision).toBe(nextRevision)
    expect(stale.data.snapshot.slots).toEqual(['sun'])
    const replay = await action(guest, 'conflict-sun', revision, { type: 'toggle-board', board: 'sun' })
    expect(replay.response.status).toBe(200)
    expect(replay.data.duplicate).toBe(true)
    expect(replay.data.snapshot.revision).toBe(nextRevision)
    expect(replay.data.snapshot.slots).toEqual(['sun'])
  })

  it('断线宽限后标记离线，同令牌重连后恢复座位、角色与局面', async () => {
    const host = await createRoom('房主')
    const guest = await joinRoom(host.code, '搭档')
    const hostSse = sseClient(`${baseUrl}api/lan/rooms/${host.code}/events?token=${host.token}`)
    await hostSse.ready
    const guestSse = sseClient(`${baseUrl}api/lan/rooms/${guest.code}/events?token=${guest.token}`)
    await guestSse.ready
    const both: Snapshot = await hostSse.next('snapshot', (snapshot: Snapshot) =>
      snapshot.players.length === 2 && snapshot.players.every((player: any) => player.online))
    const started = await action(host, 'reconnect-start', both.revision, { type: 'start' })
    const playingRevision = started.data.snapshot.revision
    const placed = await action(guest, 'reconnect-sun', playingRevision, { type: 'toggle-board', board: 'sun' })
    const withSun = placed.data.snapshot.revision
    await hostSse.next('snapshot', (snapshot: Snapshot) => snapshot.revision === withSun)

    guestSse.close()
    const offline: Snapshot = await hostSse.next('snapshot', (snapshot: Snapshot) =>
      snapshot.players.find(player => player.id === guest.playerId)?.online === false)
    expect(offline.slots).toEqual(['sun'])
    expect(offline.players.find(player => player.id === guest.playerId)?.role).toBe('engineer')

    const reconnected = sseClient(`${baseUrl}api/lan/rooms/${guest.code}/events?token=${guest.token}`)
    await reconnected.ready
    const resume: Snapshot = await reconnected.next('snapshot', (snapshot: Snapshot) =>
      snapshot.me.id === guest.playerId && snapshot.me.role === 'engineer')
    expect(resume.slots).toEqual(['sun'])
    expect(resume.phase).toBe('playing')
    await hostSse.next('snapshot', (snapshot: Snapshot) =>
      snapshot.players.find(player => player.id === guest.playerId)?.online === true)
    const polled = await fetch(`${baseUrl}api/lan/rooms/${guest.code}/snapshot?token=${guest.token}`)
    expect(polled.status).toBe(200)
    expect((await polled.json()).snapshot.slots).toEqual(['sun'])
    hostSse.close()
    reconnected.close()
  })

  it('拒绝跨源、错误类型、过大内容和原型污染字段', async () => {
    const crossOrigin = await jsonRequest('/api/lan/rooms', { name: '坏来源' }, { Origin: 'http://evil.example' })
    expect(crossOrigin.response.status).toBe(403)

    const wrongType = await fetch(`${baseUrl}api/lan/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ name: '错误类型' }),
    })
    expect(wrongType.status).toBe(415)

    const huge = await fetch(`${baseUrl}api/lan/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'x'.repeat(17_000) }),
    })
    expect(huge.status).toBe(413)

    const polluted = await fetch(`${baseUrl}api/lan/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"探险家","__proto__":{"polluted":true}}',
    })
    expect(polluted.status).toBe(400)
    expect(({} as any).polluted).toBeUndefined()
  })

  it('并发加入同一空房时只接受一位，另一位收到满员错误', async () => {
    const host = await createRoom('并发房主')
    const port = Number(new URL(baseUrl).port)
    const joined = await Promise.all([
      delayedJoin(port, host.code, '第一位'),
      delayedJoin(port, host.code, '第二位'),
    ])
    expect(joined.map(result => result.status).sort()).toEqual([201, 409])
    expect(joined.find(result => result.status === 409)?.data.code).toBe('room_full')
    const snapshot = await fetch(`${baseUrl}api/lan/rooms/${host.code}/snapshot?token=${host.token}`)
    expect((await snapshot.json()).snapshot.players).toHaveLength(2)
  })

  it('加入响应丢失后使用同一 joinKey 重试会返回原座位与令牌', async () => {
    const host = await createRoom('重试房主')
    const first = await jsonRequest(`/api/lan/rooms/${host.code}/join`, {
      name: '重试搭档',
      joinKey: 'lost-response-join-key',
    })
    expect(first.response.status).toBe(201)
    const replay = await jsonRequest(`/api/lan/rooms/${host.code}/join`, {
      name: '重试搭档',
      joinKey: 'lost-response-join-key',
    })
    expect(replay.response.status).toBe(200)
    expect(replay.data.duplicate).toBe(true)
    expect(replay.data.token).toBe(first.data.token)
    expect(replay.data.playerId).toBe(first.data.playerId)
    expect(replay.data.snapshot.players).toHaveLength(2)

    const different = await jsonRequest(`/api/lan/rooms/${host.code}/join`, {
      name: '第三位',
      joinKey: 'another-join-key',
    })
    expect(different.response.status).toBe(409)
    expect(different.data.code).toBe('room_full')
  })

  it('绑定所有网卡时返回非回环局域网邀请基址', async () => {
    const wide = createLanServer({
      root: distRoot,
      port: 0,
      host: '0.0.0.0',
      offlineGraceMs: 10,
      heartbeatMs: 50,
    })
    await wide.start()
    try {
      const response = await fetch(`${wide.address}api/lan/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '局域网房主' }),
      })
      const created = await response.json()
      expect(Array.isArray(created.lanUrls)).toBe(true)
      for (const url of created.lanUrls) {
        expect(url).toMatch(/^http:\/\//)
        expect(new URL(url).hostname).not.toMatch(/^(127\.|localhost$)/)
      }
    } finally {
      await wide.close()
    }
  })

  it('无 SSE 时快照轮询会维持在线，停止轮询后标记离线并可在重试时恢复', async () => {
    const polling = createLanServer({
      root: distRoot,
      port: 0,
      host: '127.0.0.1',
      offlineGraceMs: 30,
      pollOfflineMs: 120,
      heartbeatMs: 40,
    })
    await polling.start()
    try {
      const created = await (await fetch(`${polling.address}api/lan/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '轮询房主' }),
      })).json()
      const guest = await (await fetch(`${polling.address}api/lan/rooms/${created.code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '轮询搭档', joinKey: 'poll-join' }),
      })).json()
      const first = await fetch(
        `${polling.address}api/lan/rooms/${created.code}/snapshot?token=${guest.token}`,
      )
      expect(first.status).toBe(200)
      await new Promise(resolve => setTimeout(resolve, 220))
      const hostSnapshot = await (await fetch(
        `${polling.address}api/lan/rooms/${created.code}/snapshot?token=${created.token}`,
      )).json()
      expect(hostSnapshot.snapshot.players.find((player: any) => player.id === guest.playerId)?.online)
        .toBe(false)
      const resumed = await (await fetch(
        `${polling.address}api/lan/rooms/${created.code}/snapshot?token=${guest.token}`,
      )).json()
      expect(resumed.snapshot.players.every((player: any) => player.online)).toBe(true)
    } finally {
      await polling.close()
    }
  })

  it('落座后始终没有建立 SSE 或轮询时会按初始宽限转为离线', async () => {
    const abandoned = createLanServer({
      root: distRoot,
      port: 0,
      host: '127.0.0.1',
      offlineGraceMs: 20,
      initialOfflineMs: 60,
      pollOfflineMs: 120,
      heartbeatMs: 30,
    })
    await abandoned.start()
    try {
      const created = await (await fetch(`${abandoned.address}api/lan/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '初始超时房主' }),
      })).json()
      const joined = await (await fetch(`${abandoned.address}api/lan/rooms/${created.code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '从未连接', joinKey: 'abandoned-join' }),
      })).json()
      await new Promise(resolve => setTimeout(resolve, 140))
      const hostView = await (await fetch(
        `${abandoned.address}api/lan/rooms/${created.code}/snapshot?token=${created.token}`,
      )).json()
      expect(hostView.snapshot.players.find((player: any) => player.id === joined.playerId)?.online)
        .toBe(false)
    } finally {
      await abandoned.close()
    }
  })

  it('没有连接的房间会在保留时间后回收，内存不会无限增长', async () => {
    const shortLived = createLanServer({
      root: distRoot,
      port: 0,
      host: '127.0.0.1',
      roomTtlMs: 100,
      offlineGraceMs: 10,
      heartbeatMs: 50,
    })
    await shortLived.start()
    const response = await fetch(`${shortLived.address}api/lan/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '短房间' }),
    })
    const created = await response.json()
    await new Promise(resolve => setTimeout(resolve, 260))
    expect(shortLived.rooms.size).toBe(0)
    const expired = await fetch(
      `${shortLived.address}api/lan/rooms/${created.code}/snapshot?token=${created.token}`,
    )
    expect(expired.status).toBe(404)
    await shortLived.close()
  })

  it('保持 SSE 长连接但长期无操作也会按时回收空闲房间', async () => {
    const shortLived = createLanServer({
      root: distRoot,
      port: 0,
      host: '127.0.0.1',
      roomTtlMs: 120,
      offlineGraceMs: 10,
      heartbeatMs: 30,
    })
    await shortLived.start()
    const response = await fetch(`${shortLived.address}api/lan/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '长连接房间' }),
    })
    const created = await response.json()
    const stream = sseClient(
      `${shortLived.address}api/lan/rooms/${created.code}/events?token=${created.token}`,
    )
    await stream.ready
    await stream.next('snapshot')
    await new Promise(resolve => setTimeout(resolve, 320))
    expect(shortLived.rooms.size).toBe(0)
    const expired = await fetch(
      `${shortLived.address}api/lan/rooms/${created.code}/snapshot?token=${created.token}`,
    )
    expect(expired.status).toBe(404)
    stream.close()
    await shortLived.close()
  })
})
