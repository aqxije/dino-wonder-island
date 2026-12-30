import { describe, expect, it } from 'vitest'
import {
  CHALLENGE_HISTORY_LIMIT,
  CHALLENGE_LEVELS,
  CHALLENGE_LIBRARY,
  OBSERVATION_STATIONS,
  buildChallengeTask,
  buildObservationStation,
  createChallengeProfile,
  effectiveChallengeLevel,
  isChallengeProfile,
  recordChallenge,
  type ChallengeId,
  type ChallengeLevel,
  type ChallengeProfile,
  type ChallengeRecord,
  type ChallengeTask,
  type ObservationStationId,
} from '../src/challenge'

const at='2026-12-23T10:00:00.000Z'

function record(overrides:Partial<ChallengeRecord>={}):ChallengeRecord{
  return {
    id:'record-1',challengeId:'grass-eyes',mode:'task',dimension:'attention',level:'explorer',seed:7,
    attempts:1,hintStep:0,independent:true,durationMs:3000,at,...overrides,
  }
}

function taskInvariants(task:ChallengeTask){
  expect(task.preview.length).toBeGreaterThan(0)
  expect(task.choices.length).toBeGreaterThanOrEqual(2)
  expect(task.hints).toHaveLength(3)
  expect(task.insight.length).toBeGreaterThan(5)
  expect(new Set(task.preview.map(item=>item.id)).size).toBe(task.preview.length)
  expect(new Set(task.choices.map(item=>item.id)).size).toBe(task.choices.length)
  expect(task.choices.some(item=>item.id===task.answer)).toBe(true)
  if(task.kind==='memory')expect(task.after?.length).toBeGreaterThan(0)
  if(task.kind==='sequence'){
    expect(task.sequence?.length).toBeGreaterThanOrEqual(2)
    expect(task.tones).toEqual([330,440,554])
  }
}

describe('v0.6 挑战档案与个性化',()=>{
  it('默认档案、锁定和按维度等级都通过严格校验',()=>{
    const profile=createChallengeProfile()
    expect(profile.preferences.level).toBe('explorer')
    expect(isChallengeProfile(profile)).toBe(true)
    const custom:ChallengeProfile={
      preferences:{level:'explorer',locked:true,byDimension:{attention:'sage',creation:'baby'}},
      history:[record()],
    }
    expect(isChallengeProfile(custom)).toBe(true)
    expect(effectiveChallengeLevel(custom.preferences,'attention')).toBe('sage')
    expect(effectiveChallengeLevel(custom.preferences,'memory')).toBe('explorer')
  })

  it('拒绝未知等级、维度、活动类型和损坏记录',()=>{
    const valid=createChallengeProfile()
    const invalid:unknown[]=[
      null,
      {...valid,preferences:{...valid.preferences,level:'giant'}},
      {...valid,preferences:{...valid.preferences,locked:'yes'}},
      {...valid,preferences:{...valid.preferences,byDimension:{movement:'explorer'}}},
      {...valid,preferences:{...valid.preferences,byDimension:{memory:'giant'}}},
      {...valid,history:[record({challengeId:'unknown' as ChallengeId})]},
      {...valid,history:[record({mode:'station'})]},
      {...valid,history:[record({dimension:'memory'})]},
      {...valid,history:[record({attempts:0})]},
      {...valid,history:[record({hintStep:4})]},
      {...valid,history:[record({durationMs:-1})]},
      {...valid,history:[record({at:'not-a-date'})]},
      {...valid,history:[record(),record()]},
      {...valid,history:Array.from({length:CHALLENGE_HISTORY_LIMIT+1},(_,index)=>record({id:`r-${index}`}))},
    ]
    for(const profile of invalid)expect(isChallengeProfile(profile)).toBe(false)
  })

  it('独立完成只提升该维度下一题等级，不修改原对象',()=>{
    const profile=createChallengeProfile()
    const before=JSON.stringify(profile)
    const result=recordChallenge(profile,record())
    expect(JSON.stringify(profile)).toBe(before)
    expect(result.adjusted).toBe(true)
    expect(result.nextLevel).toBe('researcher')
    expect(result.profile.preferences.byDimension.attention).toBe('researcher')
    expect(result.profile.preferences.byDimension.memory).toBeUndefined()
    expect(result.profile.history).toHaveLength(1)
  })

  it('手动锁定优先级最高，仍记录事实但不改偏好',()=>{
    const profile=createChallengeProfile()
    profile.preferences.locked=true
    const result=recordChallenge(profile,record({id:'locked',attempts:1,hintStep:0}))
    expect(result.adjusted).toBe(false)
    expect(result.nextLevel).toBe('explorer')
    expect(result.profile.preferences).toEqual(profile.preferences)
    expect(result.profile.history).toHaveLength(1)
  })

  it('重复结果幂等，不会重复增加历史或二次调整',()=>{
    const first=recordChallenge(createChallengeProfile(),record({id:'same'}))
    const second=recordChallenge(first.profile,record({id:'same',attempts:3,hintStep:3,independent:false}))
    expect(second.adjusted).toBe(false)
    expect(second.profile.history).toHaveLength(1)
    expect(second.profile.preferences).toEqual(first.profile.preferences)
  })

  it('观察站只记事实，不因观察结果调整等级',()=>{
    const stationRecord=record({
      id:'station',challengeId:'parasaurolophus-watch',mode:'station',dimension:'observation',attempts:3,hintStep:2,independent:false,
    })
    const result=recordChallenge(createChallengeProfile(),stationRecord)
    expect(result.adjusted).toBe(false)
    expect(result.nextLevel).toBe('explorer')
    expect(result.profile.history[0].mode).toBe('station')
  })

  it('连续两次需要较多帮助才降一级，单一失败或单纯耗时不降级',()=>{
    const hard1=record({id:'hard-1',attempts:3,hintStep:2,independent:false,durationMs:999999})
    const one=recordChallenge(createChallengeProfile(),hard1)
    expect(one.adjusted).toBe(false)
    const hard2=record({id:'hard-2',attempts:2,hintStep:2,independent:false,durationMs:5})
    const two=recordChallenge(one.profile,hard2)
    expect(two.adjusted).toBe(true)
    expect(two.nextLevel).toBe('observer')
    expect(two.profile.preferences.byDimension.attention).toBe('observer')

    const slowIndependent=record({id:'slow-ok',attempts:1,hintStep:0,independent:true,durationMs:9_999_999})
    const slow=recordChallenge(createChallengeProfile(),slowIndependent)
    expect(slow.nextLevel).toBe('researcher')
  })

  it('不同维度的历史互不影响，等级不会越出六级边界',()=>{
    let profile=createChallengeProfile()
    profile.preferences.level='baby'
    profile=recordChallenge(profile,record({id:'memory-hard-1',challengeId:'guard-eggs',dimension:'memory',attempts:3,hintStep:2,independent:false})).profile
    const attention=recordChallenge(profile,record({id:'attention-ok',attempts:1,hintStep:0,independent:true}))
    expect(attention.nextLevel).toBe('observer')
    expect(attention.profile.preferences.byDimension.memory).toBeUndefined()

    let top=createChallengeProfile()
    top.preferences.level='master'
    const atTop=recordChallenge(top,record({id:'top',level:'master'}))
    expect(atTop.adjusted).toBe(false)
    expect(atTop.nextLevel).toBe('master')
  })

  it('历史超过上限时保留最近记录',()=>{
    let profile:ChallengeProfile={preferences:{level:'explorer',locked:true,byDimension:{}},history:[]}
    for(let index=0;index<CHALLENGE_HISTORY_LIMIT+5;index++){
      profile=recordChallenge(profile,record({id:`history-${index}`})).profile
    }
    expect(profile.history).toHaveLength(CHALLENGE_HISTORY_LIMIT)
    expect(profile.history[0].id).toBe('history-5')
    expect(profile.history.at(-1)?.id).toBe(`history-${CHALLENGE_HISTORY_LIMIT+4}`)
  })
})

describe('v0.6 十类专注任务与观察站',()=>{
  it.each(CHALLENGE_LIBRARY.flatMap(task=>CHALLENGE_LEVELS.map(level=>[task.id,level.id] as const)))(
    '%s / %s 生成确定、单解且完整的任务',
    (id,level)=>{
      const first=buildChallengeTask(id,level,20261223)
      const second=buildChallengeTask(id,level,20261223)
      expect(second).toEqual(first)
      expect(first.id).toBe(id)
      expect(first.mode).toBe('task')
      expect(first.dimension).toBe(CHALLENGE_LIBRARY.find(task=>task.id===id)?.dimension)
      expect(first.level).toBe(level)
      taskInvariants(first)
    },
  )

  it('等级只按主变量逐步增加，不把难度藏在不可读装饰里',()=>{
    const levels=CHALLENGE_LEVELS.map(level=>level.id) as ChallengeLevel[]
    const grass=levels.map(level=>buildChallengeTask('grass-eyes',level,5).preview.length)
    expect(grass).toEqual([3,5,7,9,11,13])
    const patterns=levels.map(level=>buildChallengeTask('twin-patterns',level,5).preview[0].icon.length)
    expect(patterns).toEqual([2,3,4,5,6,7])
    const echoes=levels.map(level=>buildChallengeTask('valley-echo',level,5).sequence?.length)
    expect(echoes).toEqual([2,3,4,5,6,7])
    const stones=levels.map(level=>buildChallengeTask('vanished-stones',level,5).preview.length)
    expect(stones).toEqual([3,4,5,6,7,8])
    const patrol=levels.map(level=>buildChallengeTask('forest-patrol',level,5).preview.length)
    expect(patrol).toEqual([3,4,5,6,7,8])
  })

  it('记忆题必须提供前后画面，回声题带合法序列和音高',()=>{
    for(const level of CHALLENGE_LEVELS){
      for(const id of ['guard-eggs','vanished-stones'] as ChallengeId[]){
        const memory=buildChallengeTask(id,level.id,99)
        expect(memory.kind).toBe('memory')
        expect(memory.after).toBeDefined()
      }
      const echo=buildChallengeTask('valley-echo',level.id,99)
      expect(echo.kind).toBe('sequence')
      expect(echo.sequence?.every(value=>value>=0&&value<=2)).toBe(true)
    }
  })

  it('不同种子会变化题目内容，同一答案仍在候选中',()=>{
    const a=buildChallengeTask('who-was-here','explorer',1)
    const b=buildChallengeTask('who-was-here','explorer',2)
    expect(a.choices.map(item=>item.id)).toEqual(expect.arrayContaining(['visitor-dodo','visitor-triceratops','visitor-ankylosaurus']))
    expect(a.answer).not.toBe('')
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b))
  })

  it.each(OBSERVATION_STATIONS.flatMap(station=>CHALLENGE_LEVELS.map(level=>[station.id,level.id] as const)))(
    '观察站 %s / %s 安静、确定且逐步增加观察量',
    (id,level)=>{
      const task=buildObservationStation(id,level,20261223)
      expect(task).toEqual(buildObservationStation(id,level,20261223))
      expect(task.mode).toBe('station')
      expect(task.id).toBe(id)
      expect(task.dimension).toBe('observation')
      taskInvariants(task)
    },
  )

  it('观察站随等级增加观察条数，没有倒计时字段',()=>{
    const levels=CHALLENGE_LEVELS.map(level=>level.id)
    const counts=levels.map(level=>buildObservationStation('parasaurolophus-watch' as ObservationStationId,level,3).preview.length)
    expect(counts).toEqual([2,3,4,5,6,6])
    expect('timeLimit' in buildObservationStation('triceratops-watch','explorer',3)).toBe(false)
  })
})
