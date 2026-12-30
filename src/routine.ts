export type RoutineSessionMinutes = 0 | 5 | 15 | 20 | 30 | 45
export type RoutineDailyMinutes = 0 | 30 | 45 | 60 | 90
export type RoutineBreakMinutes = 0 | 5 | 10 | 15

export const SESSION_MINUTE_OPTIONS = [0, 5, 15, 20, 30, 45] as const
export const DAILY_MINUTE_OPTIONS = [0, 30, 45, 60, 90] as const
export const BREAK_MINUTE_OPTIONS = [0, 5, 10, 15] as const

export interface RoutineSettings {
  sessionMinutes: RoutineSessionMinutes
  dailyMinutes: RoutineDailyMinutes
  breakMinutes: RoutineBreakMinutes
  allowNextSession: boolean
}

export interface RoutineUsage {
  version: 1
  day: string
  todaySeconds: number
  sessionSeconds: number
  sessionsToday: number
  sessionActive: boolean
  sessionWarnLimit: number
  dailyWarnLimit: number
  breakUntil: number
  updatedAt: number
}

export type RoutineNoticeKind =
  | 'session-limit'
  | 'daily-limit'
  | 'break'
  | 'daily-blocked'
  | 'next-session-blocked'

export interface RoutineNotice {
  kind: RoutineNoticeKind
  message: string
  remainingSeconds?: number
}

export interface RoutineSummary {
  todayMinutes: number
  sessionMinutes: number
  sessionsToday: number
  breakRemainingMinutes: number
  breakActive: boolean
  dailyReached: boolean
  canStart: boolean
  stateLabel: string
}

export interface RoutineStartResult {
  allowed: boolean
  usage: RoutineUsage
  notice?: RoutineNotice
}

export interface RoutineTickResult {
  usage: RoutineUsage
  notices: RoutineNotice[]
}

export interface RoutineFinishResult {
  usage: RoutineUsage
  notice?: RoutineNotice
}

const SETTINGS_KEYS = ['sessionMinutes', 'dailyMinutes', 'breakMinutes', 'allowNextSession']
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAY_SECONDS = 86_400
const MAX_SESSIONS_PER_DAY = 64
const MAX_BREAK_LOOKAHEAD_MS = 16 * 60 * 1000
const CLOCK_SKEW_MS = 60 * 1000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

function timeValue(now: number | Date): number {
  const value = now instanceof Date ? now.getTime() : now
  return Number.isFinite(value) ? value : Date.now()
}

function roundSeconds(value: number): number {
  return Math.round(Math.max(0, value) * 1000) / 1000
}

function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY_PATTERN.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function dayKey(now: number | Date = Date.now()): string {
  const date = new Date(timeValue(now))
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function createRoutineSettings(): RoutineSettings {
  return {
    sessionMinutes: 0,
    dailyMinutes: 0,
    breakMinutes: 0,
    allowNextSession: true,
  }
}

export function isRoutineSettings(value: unknown): value is RoutineSettings {
  if (!isRecord(value)) return false
  const keys = Object.keys(value)
  if (
    keys.length !== SETTINGS_KEYS.length ||
    keys.some(key => !SETTINGS_KEYS.includes(key))
  ) {
    return false
  }
  return (
    typeof value.sessionMinutes === 'number' &&
    SESSION_MINUTE_OPTIONS.includes(value.sessionMinutes as RoutineSessionMinutes) &&
    typeof value.dailyMinutes === 'number' &&
    DAILY_MINUTE_OPTIONS.includes(value.dailyMinutes as RoutineDailyMinutes) &&
    typeof value.breakMinutes === 'number' &&
    BREAK_MINUTE_OPTIONS.includes(value.breakMinutes as RoutineBreakMinutes) &&
    typeof value.allowNextSession === 'boolean'
  )
}

function safeSettings(value: unknown): RoutineSettings {
  return isRoutineSettings(value) ? value : createRoutineSettings()
}

export function createRoutineUsage(now: number | Date = Date.now()): RoutineUsage {
  const at = timeValue(now)
  return {
    version: 1,
    day: dayKey(at),
    todaySeconds: 0,
    sessionSeconds: 0,
    sessionsToday: 0,
    sessionActive: false,
    sessionWarnLimit: 0,
    dailyWarnLimit: 0,
    breakUntil: 0,
    updatedAt: at,
  }
}

export function normalizeRoutineUsage(
  value: unknown,
  now: number | Date = Date.now(),
): RoutineUsage {
  const at = timeValue(now)
  if (!isRecord(value) || value.version !== 1) return createRoutineUsage(at)
  const rawBreakActive =
    typeof value.breakUntil === 'number' &&
    Number.isFinite(value.breakUntil) &&
    value.breakUntil > at
  const activeWithoutSession =
    value.sessionActive === true &&
    typeof value.sessionsToday === 'number' &&
    value.sessionsToday === 0
  if (
    !validDay(value.day) ||
    !isFiniteNonNegative(value.todaySeconds) ||
    value.todaySeconds > MAX_DAY_SECONDS ||
    !isFiniteNonNegative(value.sessionSeconds) ||
    value.sessionSeconds > MAX_DAY_SECONDS ||
    typeof value.sessionsToday !== 'number' ||
    !Number.isInteger(value.sessionsToday) ||
    value.sessionsToday < 0 ||
    value.sessionsToday > MAX_SESSIONS_PER_DAY ||
    typeof value.sessionActive !== 'boolean' ||
    typeof value.sessionWarnLimit !== 'number' ||
    !SESSION_MINUTE_OPTIONS.includes(value.sessionWarnLimit as RoutineSessionMinutes) ||
    typeof value.dailyWarnLimit !== 'number' ||
    !DAILY_MINUTE_OPTIONS.includes(value.dailyWarnLimit as RoutineDailyMinutes) ||
    !isFiniteNonNegative(value.breakUntil) ||
    value.breakUntil > at + MAX_BREAK_LOOKAHEAD_MS ||
    !isFiniteNonNegative(value.updatedAt) ||
    value.updatedAt > at + CLOCK_SKEW_MS ||
    (!rawBreakActive && activeWithoutSession)
  ) {
    return createRoutineUsage(at)
  }

  const currentDay = dayKey(at)
  const crossDay = value.day !== currentDay
  const breakUntil = value.breakUntil > at ? value.breakUntil : 0
  const onBreak = breakUntil > 0
  const sessionActive = onBreak ? false : value.sessionActive
  return {
    version: 1,
    day: currentDay,
    todaySeconds: crossDay ? 0 : roundSeconds(value.todaySeconds),
    sessionSeconds: onBreak || !sessionActive ? 0 : roundSeconds(value.sessionSeconds),
    sessionsToday: crossDay ? (sessionActive ? 1 : 0) : value.sessionsToday,
    sessionActive,
    sessionWarnLimit: sessionActive ? value.sessionWarnLimit : 0,
    dailyWarnLimit: crossDay ? 0 : value.dailyWarnLimit,
    breakUntil,
    updatedAt: Number.isFinite(at) ? at : value.updatedAt,
  }
}

function remainingText(seconds: number): string {
  if (seconds >= 60) return `约 ${Math.ceil(seconds / 60)} 分钟`
  return `${Math.max(1, Math.ceil(seconds))} 秒`
}

export function startRoutineSession(
  current: RoutineUsage,
  settings: RoutineSettings,
  now: number | Date = Date.now(),
): RoutineStartResult {
  const at = timeValue(now)
  const usage = normalizeRoutineUsage(current, at)
  const safe = safeSettings(settings)
  if (usage.breakUntil > at) {
    const remainingSeconds = Math.ceil((usage.breakUntil - at) / 1000)
    return {
      allowed: false,
      usage,
      notice: {
        kind: 'break',
        message: `先休息一会儿，还有${remainingText(remainingSeconds)}。`,
        remainingSeconds,
      },
    }
  }
  if (usage.sessionActive) return { allowed: true, usage }
  const dailyLimit = safe.dailyMinutes * 60
  if (dailyLimit > 0 && usage.todaySeconds >= dailyLimit) {
    return {
      allowed: false,
      usage,
      notice: {
        kind: 'daily-blocked',
        message: '今天建议的游玩时间已经到了，明天再继续吧。',
      },
    }
  }
  if (!safe.allowNextSession && usage.sessionsToday >= 1 && !usage.sessionActive) {
    return {
      allowed: false,
      usage,
      notice: {
        kind: 'next-session-blocked',
        message: '家长设置今天只安排一场，已经完成一场啦。',
      },
    }
  }
  return {
    allowed: true,
    usage: {
      ...usage,
      sessionActive: true,
      sessionSeconds: 0,
      sessionsToday: Math.min(MAX_SESSIONS_PER_DAY, usage.sessionsToday + 1),
      sessionWarnLimit: 0,
      updatedAt: at,
    },
  }
}

export function tickRoutine(
  current: RoutineUsage,
  settings: RoutineSettings,
  elapsedSeconds: number,
  now: number | Date = Date.now(),
): RoutineTickResult {
  const at = timeValue(now)
  const usage = normalizeRoutineUsage(current, at)
  const safe = safeSettings(settings)
  const elapsed =
    typeof elapsedSeconds === 'number' && Number.isFinite(elapsedSeconds)
      ? roundSeconds(elapsedSeconds)
      : 0
  if (!usage.sessionActive || elapsed === 0) return { usage, notices: [] }

  usage.todaySeconds = Math.min(MAX_DAY_SECONDS, roundSeconds(usage.todaySeconds + elapsed))
  usage.sessionSeconds = Math.min(MAX_DAY_SECONDS, roundSeconds(usage.sessionSeconds + elapsed))
  usage.updatedAt = at
  const notices: RoutineNotice[] = []
  const sessionLimit = safe.sessionMinutes * 60
  if (
    sessionLimit > 0 &&
    usage.sessionSeconds >= sessionLimit &&
    usage.sessionWarnLimit !== safe.sessionMinutes
  ) {
    usage.sessionWarnLimit = safe.sessionMinutes
    notices.push({
      kind: 'session-limit',
      message: `这一场已经玩了 ${safe.sessionMinutes} 分钟，完成手头这一步后可以休息一会儿。`,
    })
  }
  const dailyLimit = safe.dailyMinutes * 60
  if (
    dailyLimit > 0 &&
    usage.todaySeconds >= dailyLimit &&
    usage.dailyWarnLimit !== safe.dailyMinutes
  ) {
    usage.dailyWarnLimit = safe.dailyMinutes
    notices.push({
      kind: 'daily-limit',
      message: '今天累计已经到建议时长啦，完成这一步后就让眼睛和身体休息一下吧。',
    })
  }
  return { usage, notices }
}

export function finishRoutineSession(
  current: RoutineUsage,
  settings: RoutineSettings,
  now: number | Date = Date.now(),
): RoutineFinishResult {
  const at = timeValue(now)
  const usage = normalizeRoutineUsage(current, at)
  const safe = safeSettings(settings)
  if (usage.breakUntil > at) {
    const remainingSeconds = Math.ceil((usage.breakUntil - at) / 1000)
    return {
      usage,
      notice: {
        kind: 'break',
        message: `还在休息中，还有${remainingText(remainingSeconds)}。`,
        remainingSeconds,
      },
    }
  }
  if (!usage.sessionActive) return { usage }
  const breakSeconds = safe.breakMinutes * 60
  const next: RoutineUsage = {
    ...usage,
    sessionActive: false,
    sessionSeconds: 0,
    sessionWarnLimit: 0,
    breakUntil: breakSeconds > 0 ? at + breakSeconds * 1000 : 0,
    updatedAt: at,
  }
  if (breakSeconds <= 0) return { usage: next }
  return {
    usage: next,
    notice: {
      kind: 'break',
      message: `这一场结束啦，先休息 ${safe.breakMinutes} 分钟，之后再回来探索。`,
      remainingSeconds: breakSeconds,
    },
  }
}

export function routineSummary(
  current: RoutineUsage,
  settings: RoutineSettings,
  now: number | Date = Date.now(),
): RoutineSummary {
  const at = timeValue(now)
  const usage = normalizeRoutineUsage(current, at)
  const safe = safeSettings(settings)
  const breakRemainingSeconds =
    usage.breakUntil > at ? Math.ceil((usage.breakUntil - at) / 1000) : 0
  const breakActive = breakRemainingSeconds > 0
  const dailyReached = safe.dailyMinutes > 0 && usage.todaySeconds >= safe.dailyMinutes * 60
  const sessionReached =
    safe.sessionMinutes > 0 && usage.sessionActive && usage.sessionSeconds >= safe.sessionMinutes * 60
  const nextBlocked =
    !safe.allowNextSession && usage.sessionsToday >= 1 && !usage.sessionActive
  const canStart = !breakActive && !dailyReached && !nextBlocked
  const todayMinutes = Math.floor(usage.todaySeconds / 60)
  const sessionMinutes = Math.floor(usage.sessionSeconds / 60)
  let stateLabel: string
  if (breakActive) {
    stateLabel = `休息中 · 还有 ${Math.ceil(breakRemainingSeconds / 60)} 分钟`
  } else if (dailyReached) {
    stateLabel = '今天的建议时长已到'
  } else if (usage.sessionActive) {
    stateLabel = sessionReached
      ? '本场已到建议时长，可以找自然停点'
      : `正在游玩 · 本场 ${sessionMinutes} 分钟`
  } else if (nextBlocked) {
    stateLabel = '今天已完成一场'
  } else {
    stateLabel = '尚未开始，可以按自己的节奏探索'
  }
  return {
    todayMinutes,
    sessionMinutes,
    sessionsToday: usage.sessionsToday,
    breakRemainingMinutes: breakActive ? Math.ceil(breakRemainingSeconds / 60) : 0,
    breakActive,
    dailyReached,
    canStart,
    stateLabel,
  }
}
