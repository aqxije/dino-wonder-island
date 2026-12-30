import { describe, expect, it } from 'vitest'
import {
  BREAK_MINUTE_OPTIONS,
  DAILY_MINUTE_OPTIONS,
  SESSION_MINUTE_OPTIONS,
  createRoutineSettings,
  createRoutineUsage,
  dayKey,
  finishRoutineSession,
  isRoutineSettings,
  normalizeRoutineUsage,
  routineSummary,
  startRoutineSession,
  tickRoutine,
  type RoutineSettings,
  type RoutineUsage,
} from '../src/routine'

const NOW = new Date(2026, 11, 24, 10, 0, 0).getTime()
const NEXT_DAY = new Date(2026, 11, 25, 0, 5, 0).getTime()

function settings(overrides: Partial<RoutineSettings> = {}): RoutineSettings {
  return { ...createRoutineSettings(), ...overrides }
}

function activeUsage(overrides: Partial<RoutineUsage> = {}): RoutineUsage {
  return {
    ...createRoutineUsage(NOW),
    sessionActive: true,
    sessionsToday: 1,
    ...overrides,
  }
}

describe('家庭节奏设置与本地日期', () => {
  it('默认全部关闭，且只接受规定的选项值', () => {
    expect(SESSION_MINUTE_OPTIONS).toEqual([0, 5, 15, 20, 30, 45])
    expect(DAILY_MINUTE_OPTIONS).toEqual([0, 30, 45, 60, 90])
    expect(BREAK_MINUTE_OPTIONS).toEqual([0, 5, 10, 15])
    const defaults = createRoutineSettings()
    expect(defaults).toEqual({
      sessionMinutes: 0,
      dailyMinutes: 0,
      breakMinutes: 0,
      allowNextSession: true,
    })
    expect(isRoutineSettings(defaults)).toBe(true)
    expect(isRoutineSettings(settings({
      sessionMinutes: 45,
      dailyMinutes: 90,
      breakMinutes: 15,
      allowNextSession: false,
    }))).toBe(true)
    for (const invalid of [
      null,
      {},
      { ...defaults, extra: true },
      { ...defaults, sessionMinutes: 1 },
      { ...defaults, dailyMinutes: 120 },
      { ...defaults, breakMinutes: 2 },
      { ...defaults, allowNextSession: 'yes' },
    ]) {
      expect(isRoutineSettings(invalid)).toBe(false)
    }
  })

  it('本地日期跨午夜正确切换，不依赖 UTC 日期', () => {
    const late = new Date(2026, 0, 5, 23, 59, 58)
    const early = new Date(2026, 0, 6, 0, 0, 2)
    expect(dayKey(late)).toBe('2026-01-05')
    expect(dayKey(early)).toBe('2026-01-06')
    expect(createRoutineUsage(late)).toMatchObject({
      version: 1,
      day: '2026-01-05',
      todaySeconds: 0,
      sessionSeconds: 0,
      sessionsToday: 0,
      sessionActive: false,
      sessionWarnLimit: 0,
      dailyWarnLimit: 0,
      breakUntil: 0,
    })
  })

  it('损坏的用量状态自动回到安全的新日状态，不抛异常', () => {
    const cases: unknown[] = [
      null,
      {},
      { version: 2 },
      { ...createRoutineUsage(NOW), day: '2026-99-99' },
      { ...createRoutineUsage(NOW), todaySeconds: -1 },
      { ...createRoutineUsage(NOW), sessionSeconds: Number.NaN },
      { ...createRoutineUsage(NOW), sessionsToday: 1.5 },
      { ...createRoutineUsage(NOW), sessionsToday: 999 },
      { ...createRoutineUsage(NOW), sessionActive: true, sessionsToday: 0 },
      { ...createRoutineUsage(NOW), sessionActive: 'yes' },
      { ...createRoutineUsage(NOW), sessionWarnLimit: 1 },
      { ...createRoutineUsage(NOW), dailyWarnLimit: 31 },
      { ...createRoutineUsage(NOW), breakUntil: -1 },
      { ...createRoutineUsage(NOW), breakUntil: NOW + 20 * 60 * 1000 },
      { ...createRoutineUsage(NOW), todaySeconds: 90_000 },
      { ...createRoutineUsage(NOW), updatedAt: Number.POSITIVE_INFINITY },
      { ...createRoutineUsage(NOW), updatedAt: NOW + 120_000 },
    ]
    for (const value of cases) {
      expect(normalizeRoutineUsage(value, NOW)).toEqual(createRoutineUsage(NOW))
    }
  })

  it('跨日清空当日用时和提醒，但保留进行中的本场时间与当日场次', () => {
    const previous = activeUsage({
      todaySeconds: 900,
      sessionSeconds: 240,
      sessionsToday: 2,
      sessionWarnLimit: 5,
      dailyWarnLimit: 30,
    })
    const next = normalizeRoutineUsage(previous, NEXT_DAY)
    expect(next).toMatchObject({
      day: dayKey(NEXT_DAY),
      todaySeconds: 0,
      sessionsToday: 1,
      dailyWarnLimit: 0,
      sessionActive: true,
      sessionSeconds: 240,
      sessionWarnLimit: 5,
    })
    const finished = finishRoutineSession(next, settings({ allowNextSession: false }), NEXT_DAY)
    expect(startRoutineSession(finished.usage, settings({ allowNextSession: false }), NEXT_DAY).allowed).toBe(false)
  })

  it('有效的未来休息时间会保留，并修复同时 active 的损坏组合', () => {
    const breakUntil = NEXT_DAY + 120_000
    const next = normalizeRoutineUsage(activeUsage({
      sessionSeconds: 80,
      sessionWarnLimit: 5,
      breakUntil,
    }), NEXT_DAY)
    expect(next).toMatchObject({
      breakUntil,
      sessionActive: false,
      sessionSeconds: 0,
      sessionWarnLimit: 0,
    })
    expect(normalizeRoutineUsage(next, breakUntil)).toMatchObject({
      breakUntil: 0,
      sessionActive: false,
    })
    const idle = normalizeRoutineUsage({
      ...createRoutineUsage(NOW),
      sessionSeconds: 90,
      sessionWarnLimit: 5,
    }, NOW)
    expect(idle).toMatchObject({
      sessionSeconds: 0,
      sessionWarnLimit: 0,
    })
  })
})

describe('开始、累计与提醒', () => {
  it('第一次开始计入一场，重复开始不会重复加场也不再清空本场时间', () => {
    const initial = createRoutineUsage(NOW)
    const first = startRoutineSession(initial, createRoutineSettings(), NOW)
    expect(first.allowed).toBe(true)
    expect(first.notice).toBeUndefined()
    expect(first.usage).toMatchObject({
      sessionActive: true,
      sessionSeconds: 0,
      sessionsToday: 1,
      updatedAt: NOW,
    })
    expect(initial.sessionActive).toBe(false)

    const ticked = tickRoutine(first.usage, createRoutineSettings(), 30, NOW + 30_000)
    const again = startRoutineSession(ticked.usage, createRoutineSettings(), NOW + 40_000)
    expect(again.allowed).toBe(true)
    expect(again.usage).toMatchObject({
      sessionActive: true,
      sessionSeconds: 30,
      sessionsToday: 1,
    })
  })

  it('默认关闭时长时间游玩也不提醒、不强制停止', () => {
    const started = startRoutineSession(createRoutineUsage(NOW), createRoutineSettings(), NOW).usage
    const long = tickRoutine(started, createRoutineSettings(), 7200, NOW + 7_200_000)
    expect(long.notices).toEqual([])
    expect(long.usage).toMatchObject({
      sessionActive: true,
      sessionSeconds: 7200,
      todaySeconds: 7200,
      sessionWarnLimit: 0,
      dailyWarnLimit: 0,
    })
  })

  it('负数和无效累计时间按零处理，不破坏进度', () => {
    const started = activeUsage({ todaySeconds: 30, sessionSeconds: 10 })
    for (const elapsed of [-10, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = tickRoutine(started, settings({ sessionMinutes: 5 }), elapsed, NOW + 1000)
      expect(result.usage.todaySeconds).toBe(30)
      expect(result.usage.sessionSeconds).toBe(10)
      expect(result.notices).toEqual([])
    }
  })

  it('达到内部计数上限后继续游玩不会写出下一次读取会清空的数据', () => {
    const opened = startRoutineSession(
      { ...createRoutineUsage(NOW), sessionsToday: 64 },
      createRoutineSettings(),
      NOW,
    )
    expect(opened.allowed).toBe(true)
    expect(opened.usage).toMatchObject({
      sessionActive: true,
      sessionsToday: 64,
    })
    expect(normalizeRoutineUsage(opened.usage, NOW)).toEqual(opened.usage)

    const active = activeUsage({
      todaySeconds: 86_400,
      sessionSeconds: 86_400,
    })
    const ticked = tickRoutine(active, createRoutineSettings(), 60, NOW + 60_000).usage
    expect(ticked).toMatchObject({
      todaySeconds: 86_400,
      sessionSeconds: 86_400,
      sessionActive: true,
    })
    expect(normalizeRoutineUsage(ticked, NOW + 60_000)).toEqual(ticked)
  })

  it('单次与每日建议时长在同一刻度达到时各提醒一次，之后继续但不强制结束', () => {
    const config = settings({ sessionMinutes: 5, dailyMinutes: 30, breakMinutes: 10 })
    const almost = activeUsage({
      todaySeconds: 1799,
      sessionSeconds: 299,
      sessionsToday: 1,
    })
    const reached = tickRoutine(almost, config, 1, NOW + 1000)
    expect(reached.notices.map(notice => notice.kind)).toEqual([
      'session-limit',
      'daily-limit',
    ])
    expect(reached.notices[0].message).toMatch(/5 分钟.*休息/)
    expect(reached.notices[1].message).toMatch(/今天累计.*休息/)
    expect(reached.usage).toMatchObject({
      sessionActive: true,
      sessionSeconds: 300,
      todaySeconds: 1800,
      sessionWarnLimit: 5,
      dailyWarnLimit: 30,
    })

    const more = tickRoutine(reached.usage, config, 60, NOW + 61_000)
    expect(more.notices).toEqual([])
    expect(more.usage.sessionSeconds).toBe(360)
    expect(more.usage.todaySeconds).toBe(1860)
    expect(more.usage.sessionActive).toBe(true)

    const continueCurrent = startRoutineSession(more.usage, config, NOW + 62_000)
    expect(continueCurrent.allowed).toBe(true)
    expect(continueCurrent.notice).toBeUndefined()
    expect(continueCurrent.usage.sessionsToday).toBe(1)
  })

  it('家长调高已触发的建议阈值后，新阈值达到时仍会再次提醒', () => {
    const lower = settings({ sessionMinutes: 5, dailyMinutes: 30 })
    const first = tickRoutine(
      activeUsage({ todaySeconds: 1799, sessionSeconds: 299 }),
      lower,
      1,
      NOW + 1000,
    )
    expect(first.notices.map(notice => notice.kind)).toEqual(['session-limit', 'daily-limit'])
    expect(first.usage).toMatchObject({ sessionWarnLimit: 5, dailyWarnLimit: 30 })

    const raised = settings({ sessionMinutes: 15, dailyMinutes: 45 })
    const beforeNext = tickRoutine(first.usage, raised, 599, NOW + 600_000)
    expect(beforeNext.notices).toEqual([])
    const second = tickRoutine(beforeNext.usage, raised, 1, NOW + 601_000)
    expect(second.notices.map(notice => notice.kind)).toEqual(['session-limit'])
    expect(second.usage.sessionWarnLimit).toBe(15)

    const beforeDaily = tickRoutine(second.usage, raised, 299, NOW + 901_000)
    expect(beforeDaily.notices).toEqual([])
    const atDaily = tickRoutine(beforeDaily.usage, raised, 1, NOW + 902_000)
    expect(atDaily.notices.map(notice => notice.kind)).toEqual(['daily-limit'])
    expect(atDaily.usage.dailyWarnLimit).toBe(45)
  })

  it('只到单次阈值时只给单次提醒，只到每日阈值时只给每日提醒', () => {
    const sessionOnly = tickRoutine(
      activeUsage({ sessionSeconds: 299, todaySeconds: 299 }),
      settings({ sessionMinutes: 5 }),
      1,
      NOW + 1000,
    )
    expect(sessionOnly.notices.map(notice => notice.kind)).toEqual(['session-limit'])

    const dailyOnly = tickRoutine(
      activeUsage({ sessionSeconds: 30, todaySeconds: 1799 }),
      settings({ dailyMinutes: 30 }),
      1,
      NOW + 1000,
    )
    expect(dailyOnly.notices.map(notice => notice.kind)).toEqual(['daily-limit'])
  })

  it('无效设置不会意外阻止或报错，按默认关闭处理', () => {
    const invalid = { sessionMinutes: 1 } as never
    const started = startRoutineSession(createRoutineUsage(NOW), invalid, NOW)
    expect(started.allowed).toBe(true)
    expect(tickRoutine(started.usage, invalid, 3600, NOW + 3_600_000).notices).toEqual([])
  })
})

describe('结束休息、阻断与进度摘要', () => {
  it('结束本场后开启休息倒计时，休息期间拒绝新场，到点恢复', () => {
    const config = settings({ breakMinutes: 5, allowNextSession: true })
    const started = startRoutineSession(createRoutineUsage(NOW), config, NOW).usage
    const ticked = tickRoutine(started, config, 120, NOW + 120_000).usage
    const finished = finishRoutineSession(ticked, config, NOW + 120_000)
    expect(finished.notice).toMatchObject({ kind: 'break', remainingSeconds: 300 })
    expect(finished.usage).toMatchObject({
      sessionActive: false,
      sessionSeconds: 0,
      sessionWarnLimit: 0,
      sessionsToday: 1,
      breakUntil: NOW + 420_000,
    })

    const blocked = startRoutineSession(finished.usage, config, NOW + 180_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.notice).toMatchObject({ kind: 'break', remainingSeconds: 240 })
    expect(blocked.usage.sessionsToday).toBe(1)
    expect(blocked.usage.sessionActive).toBe(false)
    expect(blocked.notice?.message).toMatch(/休息.*4 分钟/)

    const resumed = startRoutineSession(finished.usage, config, NOW + 420_000)
    expect(resumed.allowed).toBe(true)
    expect(resumed.usage.sessionsToday).toBe(2)
    expect(resumed.usage.breakUntil).toBe(0)
  })

  it('休息期间再次结束本场只提示剩余休息，不重置倒计时', () => {
    const config = settings({ breakMinutes: 5 })
    const started = startRoutineSession(createRoutineUsage(NOW), config, NOW).usage
    const finished = finishRoutineSession(started, config, NOW)
    const again = finishRoutineSession(finished.usage, config, NOW + 60_000)
    expect(again.notice).toMatchObject({ kind: 'break', remainingSeconds: 240 })
    expect(again.notice?.message).toMatch(/还在休息中.*4 分钟/)
    expect(again.usage.breakUntil).toBe(finished.usage.breakUntil)
  })

  it('休息关闭时立即结束且不发休息提醒；未开始时结束保持不变', () => {
    const quiet = settings({ breakMinutes: 0 })
    const started = startRoutineSession(createRoutineUsage(NOW), quiet, NOW).usage
    const finished = finishRoutineSession(started, quiet, NOW + 10_000)
    expect(finished.notice).toBeUndefined()
    expect(finished.usage).toMatchObject({
      sessionActive: false,
      sessionSeconds: 0,
      breakUntil: 0,
    })
    const idle = finishRoutineSession(finished.usage, quiet, NOW + 20_000)
    expect(idle.notice).toBeUndefined()
    expect(idle.usage).toEqual(normalizeRoutineUsage(finished.usage, NOW + 20_000))
  })

  it('家长关闭下一场时，当前场可续玩，结束后当天阻止再开一场，次日恢复', () => {
    const config = settings({ allowNextSession: false })
    const started = startRoutineSession(createRoutineUsage(NOW), config, NOW)
    expect(started.allowed).toBe(true)
    expect(startRoutineSession(started.usage, config, NOW + 1000).allowed).toBe(true)

    const finished = finishRoutineSession(started.usage, config, NOW + 60_000)
    const blocked = startRoutineSession(finished.usage, config, NOW + 70_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.notice?.kind).toBe('next-session-blocked')
    expect(blocked.usage.sessionsToday).toBe(1)

    const nextDay = startRoutineSession(finished.usage, config, NEXT_DAY)
    expect(nextDay.allowed).toBe(true)
    expect(nextDay.usage.sessionsToday).toBe(1)
  })

  it('达到每日建议时长后不再开新场，但当前场可结束并等到次日', () => {
    const config = settings({ dailyMinutes: 30, allowNextSession: true })
    const reached = activeUsage({
      todaySeconds: 1800,
      sessionSeconds: 600,
      dailyWarnLimit: 30,
    })
    const finished = finishRoutineSession(reached, config, NOW + 1000).usage
    const blocked = startRoutineSession(finished, config, NOW + 2000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.notice).toMatchObject({ kind: 'daily-blocked' })
    expect(blocked.notice?.message).toMatch(/明天再继续/)
    expect(blocked.usage.sessionsToday).toBe(1)

    const nextDay = startRoutineSession(finished, config, NEXT_DAY)
    expect(nextDay.allowed).toBe(true)
    expect(nextDay.usage.todaySeconds).toBe(0)
    expect(nextDay.usage.sessionsToday).toBe(1)
  })

  it('摘要展示分钟数、休息与可开始状态', () => {
    const config = settings({ sessionMinutes: 30, dailyMinutes: 60, breakMinutes: 10 })
    const initial = routineSummary(createRoutineUsage(NOW), config, NOW)
    expect(initial).toEqual({
      todayMinutes: 0,
      sessionMinutes: 0,
      sessionsToday: 0,
      breakRemainingMinutes: 0,
      breakActive: false,
      dailyReached: false,
      canStart: true,
      stateLabel: '尚未开始，可以按自己的节奏探索',
    })

    const started = startRoutineSession(createRoutineUsage(NOW), config, NOW).usage
    const ticked = tickRoutine(started, config, 125, NOW + 125_000).usage
    const active = routineSummary(ticked, config, NOW + 125_000)
    expect(active).toMatchObject({
      todayMinutes: 2,
      sessionMinutes: 2,
      sessionsToday: 1,
      canStart: true,
    })
    expect(active.stateLabel).toMatch(/正在游玩.*2 分钟/)

    const reached = tickRoutine(
      activeUsage({ sessionSeconds: 299, todaySeconds: 299 }),
      settings({ sessionMinutes: 5 }),
      1,
      NOW + 300_000,
    ).usage
    expect(routineSummary(reached, settings({ sessionMinutes: 5 }), NOW + 300_000)).toMatchObject({
      stateLabel: '本场已到建议时长，可以找自然停点',
    })
    expect(routineSummary(reached, settings({ sessionMinutes: 15 }), NOW + 300_000).stateLabel)
      .toMatch(/正在游玩.*5 分钟/)
    expect(routineSummary(reached, settings({ sessionMinutes: 0 }), NOW + 300_000).stateLabel)
      .toMatch(/正在游玩.*5 分钟/)

    const finished = finishRoutineSession(ticked, config, NOW + 125_000).usage
    const resting = routineSummary(finished, config, NOW + 185_000)
    expect(resting).toMatchObject({
      breakActive: true,
      breakRemainingMinutes: 9,
      canStart: false,
    })
    expect(resting.stateLabel).toMatch(/休息中.*9 分钟/)

    const dailyDone = routineSummary(
      activeUsage({ todaySeconds: 3600, sessionSeconds: 600, dailyWarnLimit: 30 }),
      config,
      NOW + 1000,
    )
    expect(dailyDone).toMatchObject({
      dailyReached: true,
      canStart: false,
      stateLabel: '今天的建议时长已到',
    })
  })
})
