import { describe, expect, it } from 'vitest'
import { Adventure } from '../src/adventure'
import { createChallengeProfile } from '../src/challenge'
import { createBlankCreation, createExampleCreation } from '../src/creator'
import {
  EXPEDITION_REGIONS,
  EXPEDITION_SPECIES,
  createExpedition,
} from '../src/world'
import { createTrialProgress, type TrialId } from '../src/trials'
import { createGamehallProgress, type GamehallGameId } from '../src/gamehall'
import { createActionProgress, type ActionGameId } from '../src/action'
import { createRoutineSettings, type RoutineSettings } from '../src/routine'
import {
  CAMP_FACILITIES,
  COMPENDIUM_ENTRIES,
  activeProfile,
  addProfile,
  createBackup,
  createFamily,
  facilityUnlocked,
  hatchEgg,
  migrateLegacyAdventure,
  parseBackup,
  parseFamilyState,
  recordAdventure,
  recordActionRound,
  recordCampVisit,
  recordCreationPlay,
  recordExpedition,
  recordGamehallRound,
  recordTrialRound,
  saveCreation,
  selectProfile,
  setFamilyRoutine,
} from '../src/family'

const now='2026-12-22T12:00:00.000Z'

function finishLegacy(){
  const game=new Adventure({coop:true,difficulty:'advanced'})
  game.stage='returned'
  game.completed.add('bridge')
  game.completed.add('stones')
  game.badges.add('小小工程师')
  game.badges.add('最佳搭档')
  game.badges.add('合作小队')
  game.badges.add('小小队长')
  return {...game.snapshot(),revision:'legacy-revision'}
}

describe('家庭档案与共享成长',()=>{
  it('默认包含孩子、家长、豆豆与未解锁的图鉴和营地设施',()=>{
    const family=createFamily(now)
    expect(family.version).toBe(2)
    expect(family.profiles.map(profile=>profile.id)).toEqual(['child','parent'])
    expect(activeProfile(family).id).toBe('child')
    expect(family.world.discovered).toEqual(['dodo'])
    expect(family.world.expedition).toEqual(createExpedition())
    expect(family.world.creations).toEqual([])
    expect(family.world.trials).toEqual(createTrialProgress())
    expect(family.world.gamehall).toEqual(createGamehallProgress())
    expect(family.world.action).toEqual(createActionProgress())
    expect(family.routine).toEqual(createRoutineSettings())
    expect(family.world.companions[0]).toMatchObject({id:'dodo',name:'豆豆',level:1,xp:0})
    expect(COMPENDIUM_ENTRIES).toHaveLength(6)
    expect(COMPENDIUM_ENTRIES.map(entry=>entry.id)).toEqual([
      'dodo','triceratops','ankylosaurus','parasaurolophus','stegosaurus','spinosaurus',
    ])
    expect(CAMP_FACILITIES).toHaveLength(4)
    expect(facilityUnlocked(family,'campfire')).toBe(true)
    expect(facilityUnlocked(family,'dodo-nest')).toBe(false)
  })

  it('可以新增和切换玩家，个人徽章互不混用',()=>{
    const family=createFamily(now)
    const added=addProfile(family,{name:' 朵朵 ',kind:'child'})
    expect(added.error).toBeUndefined()
    expect(added.profile?.name).toBe('朵朵')
    expect(added.family.profiles).toHaveLength(3)
    expect(activeProfile(added.family).name).toBe('朵朵')

    const switched=selectProfile(added.family,'parent')
    expect(activeProfile(switched).id).toBe('parent')
    expect(activeProfile(selectProfile(switched,'missing')).id).toBe('parent')

    expect(addProfile(family,{name:'',kind:'child'}).error).toMatch(/名字/)
    expect(addProfile(family,{name:'十三个字的名字真的超过限制啦',kind:'child'}).error).toMatch(/12/)
    let full=family
    for(const name of ['二号','三号'])full=addProfile(full,{name,kind:'adult'}).family
    expect(full.profiles).toHaveLength(4)
    expect(addProfile(full,{name:'五号',kind:'child'}).error).toMatch(/4/)
  })

  it('家庭节奏设置可以保存，非法值不会改动原配置',()=>{
    const family=createFamily(now)
    expect(family.routine).toEqual({
      sessionMinutes:0,
      dailyMinutes:0,
      breakMinutes:0,
      allowNextSession:true,
    })
    const settings:RoutineSettings={
      sessionMinutes:30,
      dailyMinutes:60,
      breakMinutes:10,
      allowNextSession:false,
    }
    const saved=setFamilyRoutine(family,settings)
    expect(saved.ok).toBe(true)
    expect(saved.family.routine).toEqual(settings)
    expect(saved.family).not.toBe(family)
    expect(family.routine.sessionMinutes).toBe(0)

    const invalid:RoutineSettings[]=[
      {...settings,sessionMinutes:10 as RoutineSettings['sessionMinutes']},
      {...settings,dailyMinutes:25 as RoutineSettings['dailyMinutes']},
      {...settings,breakMinutes:1 as RoutineSettings['breakMinutes']},
      {...settings,allowNextSession:'yes' as unknown as boolean},
      {...settings,extra:true} as unknown as RoutineSettings,
    ]
    for(const value of invalid){
      const result=setFamilyRoutine(family,value)
      expect(result.ok).toBe(false)
      expect(result.error).toMatch(/节奏设置/)
      expect(result.family).toBe(family)
    }
  })

  it('初次到达营地只记录一次纪念，不重复增加豆豆经验',()=>{
    const family=createFamily(now)
    const first=recordCampVisit(family,now)
    expect(first.event?.id).toBe('first-camp')
    expect(first.family.world.album.map(entry=>entry.id)).toEqual(['first-camp'])
    expect(first.family.world.milestones).toContain('first-camp')
    expect(first.family.world.companions[0].xp).toBe(10)
    expect(family.world.album).toHaveLength(0)

    const again=recordCampVisit(first.family,now)
    expect(again.event).toBeUndefined()
    expect(again.family).toEqual(first.family)
  })

  it('完成首章、两种路线和合作只结算一次，个人徽章随玩家保存',()=>{
    const visited=recordCampVisit(createFamily(now),now).family
    const summary={profileId:'child',coop:true,badges:['小小工程师','最佳搭档','合作小队','小小队长'],completed:['bridge','stones'] as ('bridge'|'stones')[]}
    const completed=recordAdventure(visited,summary,now)
    expect(completed.events.map(event=>event.id)).toEqual([
      'chapter-dodo-home','route-bridge','route-stones','team-coop','personal-coop',
    ])
    expect(completed.family.world.badges).toEqual(expect.arrayContaining(summary.badges))
    expect(completed.family.world.discovered).toEqual(expect.arrayContaining(['dodo','triceratops']))
    expect(completed.family.world.egg).toBe('ready')
    expect(completed.family.world.album).toHaveLength(5)
    expect(completed.family.world.companions[0]).toMatchObject({xp:90,level:3})
    expect(completed.family.world.companions[0].skills).toEqual(expect.arrayContaining([
      '跟随','发现足迹','搭桥搭档','铺石帮手','合作默契',
    ]))
    expect(completed.family.profiles.find(profile=>profile.id==='child')?.badges).toContain('同行搭档')
    expect(completed.family.profiles.find(profile=>profile.id==='parent')?.badges).toEqual([])
    expect(facilityUnlocked(completed.family,'dodo-nest')).toBe(true)
    expect(facilityUnlocked(completed.family,'hatch-garden')).toBe(true)

    const replay=recordAdventure(completed.family,summary,now)
    expect(replay.events).toEqual([])
    expect(replay.family).toEqual(completed.family)

    const parentSolo=recordAdventure(selectProfile(replay.family,'parent'),{
      profileId:'parent',coop:false,badges:['小小工程师'],completed:['bridge'],
    },now)
    expect(parentSolo.family.profiles.find(profile=>profile.id==='parent')?.badges).toContain('独立探险家')
    expect(parentSolo.family.profiles.find(profile=>profile.id==='child')?.badges).not.toContain('独立探险家')
  })

  it('孵化必须按线索完成，成功后伙伴、图鉴、徽章和相册同时更新',()=>{
    const locked=hatchEgg(createFamily(now),now)
    expect(locked.ok).toBe(false)
    expect(locked.error).toMatch(/豆豆/)

    let family=recordCampVisit(createFamily(now),now).family
    family=recordAdventure(family,{profileId:'child',coop:false,badges:['小小工程师','奇思妙想'],completed:['bridge']},now).family
    const hatched=hatchEgg(family,now)
    expect(hatched.ok).toBe(true)
    expect(hatched.event?.id).toBe('hatch-ankylosaurus')
    expect(hatched.family.world.egg).toBe('hatched')
    expect(hatched.family.world.companions.map(companion=>companion.name)).toEqual(['豆豆','米粒'])
    expect(hatched.family.world.discovered).toContain('ankylosaurus')
    expect(hatched.family.world.badges).toContain('孵化守护者')
    expect(hatched.family.world.album.at(-1)?.id).toBe('hatch-ankylosaurus')
    expect(facilityUnlocked(hatched.family,'friends-corner')).toBe(true)

    const repeated=hatchEgg(hatched.family,now)
    expect(repeated.ok).toBe(false)
    expect(repeated.family).toEqual(hatched.family)
  })

  it('群岛观察同步图鉴，主调查完成只结算一次',()=>{
    const partial={
      ...createExpedition(),
      visited:['camp','wind-highland'] as ('camp'|'wind-highland')[],
      observed:['parasaurolophus'] as 'parasaurolophus'[],
    }
    const partialResult=recordExpedition(createFamily(now),partial,now)
    expect(partialResult.event).toBeUndefined()
    expect(partialResult.family.world.discovered).toContain('parasaurolophus')
    expect(partialResult.family.world.milestones).toEqual([])

    const complete={
      ...createExpedition(),
      visited:EXPEDITION_REGIONS.map(region=>region.id),
      observed:EXPEDITION_SPECIES.map(species=>species.id),
      mainComplete:true,
    }
    const first=recordExpedition(createFamily(now),complete,now)
    expect(first.event?.id).toBe('island-survey')
    expect(first.family.world.discovered).toEqual(expect.arrayContaining([
      'parasaurolophus','stegosaurus','spinosaurus',
    ]))
    expect(first.family.world.badges).toContain('群岛生态员')
    expect(first.family.world.milestones).toContain('island-survey')
    expect(first.family.world.album.at(-1)).toMatchObject({id:'island-survey',title:'群岛生态调查'})
    expect(first.family.world.companions[0]).toMatchObject({xp:20,level:1})
    expect(first.family.world.companions[0].skills).toContain('群岛巡访')

    const repeated=recordExpedition(first.family,complete,now)
    expect(repeated.event).toBeUndefined()
    expect(repeated.family).toEqual(first.family)
  })

  it('三套群岛试炼逐关保存，首次全部完成才奖励且回放不重复结算',()=>{
    const awards=[
      {id:'fossil' as const,event:'trial-fossil',badge:'化石复原师',title:'化石复原',skill:'观察连接'},
      {id:'rescue' as const,event:'trial-rescue',badge:'救援搭档',title:'森林救援',skill:'协作救援'},
      {id:'ecology' as const,event:'trial-ecology',badge:'生态管家',title:'潮汐生态员',skill:'平衡照料'},
    ]
    let family=createFamily(now)
    for(const [index,award] of awards.entries()){
      const first=recordTrialRound(family,award.id,0,{moves:4,hints:1},now)
      expect(first).toMatchObject({ok:true,completedTrial:false})
      expect(first.event).toBeUndefined()
      expect(first.family.world.trials.records[award.id]).toMatchObject({
        completedRounds:[true,false,false],
        completions:0,
        hints:1,
        lastPlayedAt:now,
      })
      const second=recordTrialRound(first.family,award.id,1,{moves:5,hints:2},now)
      expect(second.event).toBeUndefined()
      const completed=recordTrialRound(
        second.family,
        award.id,
        2,
        {moves:6,hints:1},
        now,
      )
      expect(completed).toMatchObject({ok:true,completedTrial:true})
      expect(completed.event).toMatchObject({
        id:award.event,
        title:award.title,
      })
      expect(completed.family.world.milestones).toContain(award.event)
      expect(completed.family.world.badges).toContain(award.badge)
      expect(completed.family.world.album.at(-1)).toMatchObject({
        id:award.event,
        title:award.title,
      })
      expect(completed.family.world.trials.records[award.id]).toMatchObject({
        completedRounds:[true,true,true],
        completions:1,
        hints:4,
      })
      expect(completed.family.world.companions[0]).toMatchObject({
        xp:(index+1)*10,
      })
      expect(completed.family.world.companions[0].skills).toContain(award.skill)

      const replay=recordTrialRound(completed.family,award.id,2,{moves:1,hints:4},now)
      expect(replay).toMatchObject({ok:true,completedTrial:false})
      expect(replay.event).toBeUndefined()
      expect(replay.family.world.trials.records[award.id]).toMatchObject({
        completedRounds:[true,true,true],
        completions:1,
        hints:8,
      })
      expect(replay.family.world.companions[0].xp).toBe((index+1)*10)
      family=replay.family
    }
    expect(family.world.album.filter(entry=>entry.id.startsWith('trial-'))).toHaveLength(3)
    expect(family.world.companions[0].xp).toBe(30)
  })

  it('无效试炼编号、关卡、统计或时间不会改动家庭档案',()=>{
    const family=createFamily(now)
    const invalid=[
      recordTrialRound(family,'unknown' as TrialId,0,{moves:1,hints:0},now),
      recordTrialRound(family,'fossil',-1,{moves:1,hints:0},now),
      recordTrialRound(family,'fossil',3,{moves:1,hints:0},now),
      recordTrialRound(family,'fossil',0,{moves:-1,hints:0},now),
      recordTrialRound(family,'fossil',0,{moves:1,hints:Number.NaN},now),
      recordTrialRound(family,'fossil',0,{moves:1,hints:0},'not-a-time'),
    ]
    for(const result of invalid){
      expect(result.ok).toBe(false)
      expect(result.error).toBeTruthy()
      expect(result.family).toEqual(family)
    }
  })

  it('家庭游戏厅逐关保存，四类游戏都可完成且回放不重复结算',()=>{
    let family=createFamily(now)
    for(const gameId of ['detective','memory','maze','guess'] as const){
      const first=recordGamehallRound(family,gameId,0,now)
      expect(first).toMatchObject({ok:true,firstRound:true,completedGame:false})
      family=first.family
      for(let i=1;i<5;i++){
        const partial=recordGamehallRound(family,gameId,i,now)
        expect(partial.completedGame).toBe(false)
        family=partial.family
      }
      const done=recordGamehallRound(family,gameId,5,now)
      expect(done).toMatchObject({ok:true,firstRound:true,completedGame:true})
      family=done.family
      const replay=recordGamehallRound(family,gameId,5,now)
      expect(replay).toMatchObject({ok:true,firstRound:false,completedGame:false})
      family=replay.family
    }
    expect(family.world.gamehall.records.detective.completedRounds).toEqual([true,true,true,true,true,true])
    expect(family.world.milestones).toEqual([])
    expect(family.world.companions[0].xp).toBe(0)
  })

  it('无效家庭游戏编号、关卡或时间不会改动档案',()=>{
    const family=createFamily(now)
    const invalid=[
      recordGamehallRound(family,'unknown' as GamehallGameId,0,now),
      recordGamehallRound(family,'maze',-1,now),
      recordGamehallRound(family,'maze',6,now),
      recordGamehallRound(family,'maze',0,'not-a-time'),
    ]
    for(const result of invalid){
      expect(result.ok).toBe(false)
      expect(result.error).toBeTruthy()
      expect(result.family).toBe(family)
    }
  })

  it('恐龙运动场逐关保存，三类运动都可完成且回放不重复结算',()=>{
    let family=createFamily(now)
    for(const gameId of ['ski','flight','egg'] as const){
      const first=recordActionRound(family,gameId,0,now)
      expect(first).toMatchObject({ok:true,firstRound:true,completedGame:false})
      family=first.family
      const second=recordActionRound(family,gameId,1,now)
      expect(second).toMatchObject({ok:true,firstRound:true,completedGame:false})
      family=second.family
      const done=recordActionRound(family,gameId,2,now)
      expect(done).toMatchObject({ok:true,firstRound:true,completedGame:true})
      family=done.family
      const replay=recordActionRound(family,gameId,2,now)
      expect(replay).toMatchObject({ok:true,firstRound:false,completedGame:false})
      family=replay.family
    }
    expect(family.world.action.records.ski.completedRounds).toEqual([true,true,true])
    expect(family.world.action.records.flight.completedRounds).toEqual([true,true,true])
    expect(family.world.action.records.egg.completedRounds).toEqual([true,true,true])
    expect(family.world.milestones).toEqual([])
    expect(family.world.companions[0].xp).toBe(0)
  })

  it('无效恐龙运动编号、关卡或时间不会改动档案',()=>{
    const family=createFamily(now)
    const invalid=[
      recordActionRound(family,'unknown' as ActionGameId,0,now),
      recordActionRound(family,'ski',-1,now),
      recordActionRound(family,'ski',3,now),
      recordActionRound(family,'flight',0,'not-a-time'),
    ]
    for(const result of invalid){
      expect(result.ok).toBe(false)
      expect(result.error).toBeTruthy()
      expect(result.family).toBe(family)
    }
  })
})

describe('备份、校验与旧档升级',()=>{
  it('家庭进度可以完整导出并无损读回',()=>{
    let family=recordCampVisit(createFamily(now),now).family
    family=addProfile(family,{name:'朵朵',kind:'child'}).family
    family.adventure=finishLegacy()
    const backup=createBackup(family,now)
    expect(backup).toMatchObject({format:'dino-wonder-island-backup',version:2,exportedAt:now})
    const parsed=parseBackup(JSON.stringify(backup))
    expect(parsed.ok).toBe(true)
    if(parsed.ok)expect(parsed.family).toEqual(family)
  })

  it('v0.5.2 家庭存档与备份缺少挑战字段时补齐默认值，损坏字段会拒绝读入',()=>{
    const family=createFamily(now)
    const legacy=JSON.parse(JSON.stringify(family))
    for(const profile of legacy.profiles)delete profile.challenge

    const parsed=parseFamilyState(legacy)
    expect(parsed.ok).toBe(true)
    if(parsed.ok){
      for(const profile of parsed.family.profiles)expect(profile.challenge).toEqual(createChallengeProfile())
    }

    const backup={
      format:'dino-wonder-island-backup',
      version:2,
      exportedAt:now,
      data:legacy,
    }
    const imported=parseBackup(JSON.stringify(backup))
    expect(imported.ok).toBe(true)
    if(imported.ok){
      expect(imported.family.profiles.every(profile=>profile.challenge.history.length===0)).toBe(true)
    }

    const broken=JSON.parse(JSON.stringify(family))
    broken.profiles[0].challenge.preferences.level='unknown'
    expect(parseFamilyState(broken).ok).toBe(false)
    broken.profiles[0].challenge={preferences:createChallengeProfile().preferences,history:[{id:'x'}]}
    expect(parseFamilyState(broken).ok).toBe(false)
  })

  it('旧家庭世界缺少创作库时补空数组，作品与试玩记录随备份无损往返',()=>{
    const family=createFamily(now)
    const legacy=JSON.parse(JSON.stringify(family))
    delete legacy.world.creations
    const parsed=parseFamilyState(legacy)
    expect(parsed.ok).toBe(true)
    if(parsed.ok)expect(parsed.family.world.creations).toEqual([])

    const draft=createExampleCreation('豆豆的机关小路')
    const created=saveCreation(family,{title:draft.title,authorId:'child',tiles:draft.tiles},now)
    expect(created.error).toBeUndefined()
    expect(created.creation).toBeDefined()
    const started=recordCreationPlay(created.family,created.creation!.id,'parent','start',now)
    const completed=recordCreationPlay(started.family,created.creation!.id,'parent','complete',now)
    expect(completed.ok).toBe(true)

    const backup=createBackup(completed.family,now)
    const restored=parseBackup(JSON.stringify(backup))
    expect(restored.ok).toBe(true)
    if(restored.ok)expect(restored.family.world.creations).toEqual(completed.family.world.creations)
  })

  it('家庭作品拒绝损坏地图、未知作者、重复编号和超量列表',()=>{
    const draft=createExampleCreation('检查作品')
    const created=saveCreation(createFamily(now),{title:draft.title,authorId:'child',tiles:draft.tiles},now)
    const creation=created.creation!
    const invalidTiles=createBlankCreation().tiles

    const broken=JSON.parse(JSON.stringify(created.family))
    broken.world.creations[0].tiles=invalidTiles
    expect(parseFamilyState(broken).ok).toBe(false)

    const unknownAuthor=JSON.parse(JSON.stringify(created.family))
    unknownAuthor.world.creations[0].authorId='ghost'
    expect(parseFamilyState(unknownAuthor).ok).toBe(false)

    const duplicate=JSON.parse(JSON.stringify(created.family))
    duplicate.world.creations.push({...creation,title:'重复作品'})
    expect(parseFamilyState(duplicate).ok).toBe(false)

    const tooMany=JSON.parse(JSON.stringify(createFamily(now)))
    tooMany.world.creations=Array.from({length:13},(_,index)=>({...creation,id:`creation-${index+1}`}))
    expect(parseFamilyState(tooMany).ok).toBe(false)
  })

  it('旧家庭世界缺少群岛状态时补默认值，损坏的群岛状态会拒绝读入',()=>{
    const family=createFamily(now)
    const legacy=JSON.parse(JSON.stringify(family))
    delete legacy.world.expedition
    const parsed=parseFamilyState(legacy)
    expect(parsed.ok).toBe(true)
    if(parsed.ok)expect(parsed.family.world.expedition).toEqual(createExpedition())

    const backup={
      format:'dino-wonder-island-backup',
      version:2,
      exportedAt:now,
      data:legacy,
    }
    const restored=parseBackup(JSON.stringify(backup))
    expect(restored.ok).toBe(true)

    const broken=JSON.parse(JSON.stringify(family))
    broken.world.expedition={...createExpedition(),region:'lost'}
    expect(parseFamilyState(broken).ok).toBe(false)
    broken.world.expedition=null
    expect(parseFamilyState(broken).ok).toBe(false)
  })

  it('旧存档缺少群岛试炼时补默认值，损坏拒绝，合法进度随备份往返',()=>{
    const family=createFamily(now)
    const legacy=JSON.parse(JSON.stringify(family))
    delete legacy.world.trials
    const parsed=parseFamilyState(legacy)
    expect(parsed.ok).toBe(true)
    if(parsed.ok)expect(parsed.family.world.trials).toEqual(createTrialProgress())

    const legacyBackup=parseBackup(JSON.stringify({
      format:'dino-wonder-island-backup',
      version:2,
      exportedAt:now,
      data:legacy,
    }))
    expect(legacyBackup.ok).toBe(true)

    const broken=JSON.parse(JSON.stringify(family))
    broken.world.trials={version:1,records:{}}
    expect(parseFamilyState(broken).ok).toBe(false)
    broken.world.trials=null
    expect(parseFamilyState(broken).ok).toBe(false)

    let played=family
    for(let round=0;round<3;round++){
      played=recordTrialRound(played,'rescue',round,{moves:round+2,hints:1},now).family
    }
    const restored=parseBackup(JSON.stringify(createBackup(played,now)))
    expect(restored.ok).toBe(true)
    if(restored.ok){
      expect(restored.family.world.trials).toEqual(played.world.trials)
      expect(restored.family.world.milestones).toContain('trial-rescue')
    }
  })

  it('旧存档缺少家庭节奏时补默认，损坏拒绝，合法设置随备份往返',()=>{
    const family=createFamily(now)
    const legacy=JSON.parse(JSON.stringify(family))
    delete legacy.routine
    const parsed=parseFamilyState(legacy)
    expect(parsed.ok).toBe(true)
    if(parsed.ok)expect(parsed.family.routine).toEqual(createRoutineSettings())

    const broken=JSON.parse(JSON.stringify(family))
    broken.routine={...createRoutineSettings(),sessionMinutes:10}
    expect(parseFamilyState(broken).ok).toBe(false)
    broken.routine=null
    expect(parseFamilyState(broken).ok).toBe(false)

    const custom=setFamilyRoutine(family,{
      sessionMinutes:20,
      dailyMinutes:45,
      breakMinutes:5,
      allowNextSession:false,
    }).family
    const backup=parseBackup(JSON.stringify(createBackup(custom,now)))
    expect(backup.ok).toBe(true)
    if(backup.ok)expect(backup.family.routine).toEqual(custom.routine)
  })

  it('游戏厅旧版三关存档和备份保留原进度和时间，仅新增三关未完成',()=>{
    const family=createFamily(now)
    const legacy=JSON.parse(JSON.stringify(family))
    legacy.world.gamehall.version=1
    for(const id of ['detective','memory','maze','guess']){
      legacy.world.gamehall.records[id]={completedRounds:[true,false,true],lastPlayedAt:now}
    }
    const before=JSON.stringify(legacy)
    for(const result of [parseFamilyState(legacy),parseBackup(JSON.stringify(createBackup(legacy,now)))]){
      expect(result.ok).toBe(true)
      if(!result.ok)throw Error(result.error)
      expect(result.family.world.gamehall.version).toBe(2)
      for(const record of Object.values(result.family.world.gamehall.records)){
        expect(record).toEqual({completedRounds:[true,false,true,false,false,false],lastPlayedAt:now})
      }
      expect(parseFamilyState(result.family)).toEqual(result)
    }
    expect(JSON.stringify(legacy)).toBe(before)
    legacy.world.gamehall.records.memory.lastPlayedAt=now.toLowerCase()
    const migrated=parseBackup(JSON.stringify(createBackup(legacy,now)))
    expect(migrated.ok).toBe(true)
    if(migrated.ok){
      expect(migrated.family.world.gamehall.records.memory.lastPlayedAt).toBe(now.toLowerCase())
      expect(parseFamilyState(migrated.family)).toEqual(migrated)
    }
    for(const bad of [[true,true,true,true,true,true],[true,true],[true,1,false]]){
      legacy.world.gamehall.records.guess.completedRounds=bad
      expect(parseFamilyState(legacy).ok).toBe(false)
    }
    legacy.world.gamehall.version=2
    expect(parseFamilyState(legacy).ok).toBe(false)
  })

  it('旧存档缺少家庭游戏厅时补默认，损坏拒绝，合法进度随备份往返',()=>{
    const family=createFamily(now)
    const legacy=JSON.parse(JSON.stringify(family))
    delete legacy.world.gamehall
    const parsed=parseFamilyState(legacy)
    expect(parsed.ok).toBe(true)
    if(parsed.ok)expect(parsed.family.world.gamehall).toEqual(createGamehallProgress())

    const broken=JSON.parse(JSON.stringify(family))
    broken.world.gamehall={version:1,records:{}}
    expect(parseFamilyState(broken).ok).toBe(false)
    broken.world.gamehall=null
    expect(parseFamilyState(broken).ok).toBe(false)

    let played=family
    for(let round=0;round<3;round++)played=recordGamehallRound(played,'guess',round,now).family
    const backup=parseBackup(JSON.stringify(createBackup(played,now)))
    expect(backup.ok).toBe(true)
    if(backup.ok)expect(backup.family.world.gamehall).toEqual(played.world.gamehall)
  })

  it('旧存档缺少恐龙运动场时补默认，损坏拒绝，合法进度随备份往返',()=>{
    const family=createFamily(now)
    const legacy=JSON.parse(JSON.stringify(family))
    delete legacy.world.action
    const parsed=parseFamilyState(legacy)
    expect(parsed.ok).toBe(true)
    if(!parsed.ok)throw Error(parsed.error)
    expect(parsed.family.world.action).toEqual(createActionProgress())

    const invalid:((family:any)=>void)[]=[
      family=>{family.world.action=null},
      family=>{family.world.action.version=2},
      family=>{family.world.action.records.ski.completedRounds=[true,false]},
      family=>{family.world.action.records.egg.completedRounds=[true,1,false]},
      family=>{family.world.action.records.flight.lastPlayedAt='not-a-time'},
      family=>{delete family.world.action.records.flight},
    ]
    for(const mutate of invalid){
      const broken=JSON.parse(JSON.stringify(family))
      mutate(broken)
      expect(parseFamilyState(broken).ok).toBe(false)
    }

    let played=parsed.family
    for(let round=0;round<3;round++)played=recordActionRound(played,'egg',round,now).family
    const backup=parseBackup(JSON.stringify(createBackup(played,now)))
    expect(backup.ok).toBe(true)
    if(backup.ok)expect(backup.family.world.action).toEqual(played.world.action)

    const lower=JSON.parse(JSON.stringify(family))
    lower.world.action.records.ski.lastPlayedAt=now.toLowerCase()
    lower.world.action.records.ski.completedRounds[0]=true
    const migrated=parseFamilyState(lower)
    expect(migrated.ok).toBe(true)
    if(migrated.ok)expect(migrated.family.world.action.records.ski.lastPlayedAt).toBe(now.toLowerCase())
  })

  it('试炼完成状态与里程碑、徽章、相册、技能和经验不一致时拒绝导入',()=>{
    let played=createFamily(now)
    for(let round=0;round<3;round++){
      played=recordTrialRound(played,'fossil',round,{moves:round+2,hints:0},now).family
    }
    const invalid:((family:any)=>void)[]=[
      family=>{family.world.milestones=family.world.milestones.filter((id:string)=>id!=='trial-fossil')},
      family=>{family.world.badges=family.world.badges.filter((id:string)=>id!=='化石复原师')},
      family=>{family.world.album=family.world.album.filter((entry:any)=>entry.id!=='trial-fossil')},
      family=>{family.world.companions[0].skills=family.world.companions[0].skills.filter((skill:string)=>skill!=='观察连接')},
      family=>{family.world.companions[0].xp-=10},
      family=>{family.world.trials.records.fossil.completedRounds[0]=false;family.world.trials.records.fossil.completions=0},
    ]
    for(const mutate of invalid){
      const broken=JSON.parse(JSON.stringify(played))
      mutate(broken)
      expect(parseFamilyState(broken).ok).toBe(false)
    }
  })

  it('损坏、伪格式和错误版本不会产生可导入家庭',()=>{
    const invalid=[
      '{',
      '{}',
      JSON.stringify({format:'another-game',version:2,data:createFamily(now)}),
      JSON.stringify({format:'dino-wonder-island-backup',version:1,data:createFamily(now)}),
      JSON.stringify({format:'dino-wonder-island-backup',version:2,data:{...createFamily(now),profiles:[]}}),
      JSON.stringify({format:'dino-wonder-island-backup',version:2,data:{
        ...createFamily(now),adventure:{...finishLegacy(),stage:'unknown'},
      }}),
      JSON.stringify({format:'dino-wonder-island-backup',version:2,data:{
        ...createFamily(now),adventure:{...finishLegacy(),badges:['<script>故意插入的字幕</script>']},
      }}),
    ]
    for(const text of invalid){
      const parsed=parseBackup(text)
      expect(parsed.ok).toBe(false)
      if(!parsed.ok)expect(parsed.error).toMatch(/没有变化|版本|损坏|备份/)
    }
  })

  it('v0.4 单档存档升级时保留冒险快照，并把已完成的发现迁入共享世界',()=>{
    const legacy=finishLegacy()
    const migrated=migrateLegacyAdventure(legacy,now)
    expect(migrated.error).toBeUndefined()
    expect(migrated.family?.adventure).toEqual(legacy)
    expect(migrated.family?.profiles).toHaveLength(2)
    expect(migrated.family?.world.badges).toEqual(expect.arrayContaining(['小小工程师','最佳搭档','合作小队']))
    expect(migrated.family?.world.discovered).toContain('triceratops')
    expect(migrated.family?.world.egg).toBe('ready')
    expect(migrated.family?.world.album.map(entry=>entry.id)).toEqual(expect.arrayContaining(['first-camp','chapter-dodo-home']))
    expect(migrated.family?.world.expedition).toEqual(createExpedition())
    expect(migrated.family?.routine).toEqual(createRoutineSettings())

    const bad=migrateLegacyAdventure({version:1,stage:'lost'},now)
    expect(bad.error).toMatch(/旧存档/)
    expect(bad.family).toBeUndefined()
  })

  it('冒险中途的旧档只迁移章节进度，不伪造完成奖励',()=>{
    const game=new Adventure({coop:true,difficulty:'advanced'})
    game.stage='crossing'
    game.method='stones'
    game.stones.add(0);game.stones.add(1);game.stones.add(2)
    game.contributors.add('child');game.contributors.add('parent')
    game.childRole='engineer';game.parentRole='navigator'
    game.activePlayer='parent';game.role='navigator';game.leader='parent';game.leaderConfirmed=true
    const legacy={...game.snapshot(),revision:'mid-run',positions:[[1,2,.3]]}
    const migrated=migrateLegacyAdventure(legacy,now)
    expect(migrated.error).toBeUndefined()
    expect(migrated.family?.adventure?.stage).toBe('build')
    expect(migrated.family?.adventure?.stones).toEqual([0,1,2])
    expect(migrated.family?.adventure?.childRole).toBe('engineer')
    expect(migrated.family?.adventure?.contributors).toEqual(['child','parent'])
    expect(migrated.family?.adventure?.positions).toEqual([[1,2,.3]])
    expect(migrated.family?.world.album).toEqual([])
    expect(migrated.family?.world.egg).toBe('locked')
    expect(migrated.family?.world.milestones).toEqual([])
  })

  it('共享存档拒绝悬空玩家和重复玩家编号',()=>{
    const family=createFamily(now)
    expect(parseFamilyState({...family,activeProfileId:'missing'}).ok).toBe(false)
    expect(parseFamilyState({...family,profiles:[family.profiles[0],family.profiles[0]]}).ok).toBe(false)
  })
})

describe('家庭创作工坊',()=>{
  it('创作者可以保存和更新作品，其他玩家不能改写原作者作品',()=>{
    const draft=createExampleCreation('豆豆的机关小路')
    const saved=saveCreation(createFamily(now),{title:`  ${draft.title}  `,authorId:'child',tiles:draft.tiles},now)
    expect(saved.error).toBeUndefined()
    expect(saved.creation).toMatchObject({
      title:'豆豆的机关小路',
      authorId:'child',
      createdAt:now,
      updatedAt:now,
      plays:0,
      completions:0,
    })
    expect(saved.family.world.creations).toHaveLength(1)
    const id=saved.creation!.id
    const later='2026-12-23T08:00:00.000Z'
    const edited=saveCreation(saved.family,{id,title:'机关小路二版',authorId:'child',tiles:draft.tiles},later)
    expect(edited.error).toBeUndefined()
    expect(edited.creation).toMatchObject({id,title:'机关小路二版',createdAt:now,updatedAt:later})

    const foreign=saveCreation(saved.family,{id,title:'家长改版',authorId:'parent',tiles:draft.tiles},later)
    expect(foreign.error).toMatch(/创作者/)
    expect(foreign.family.world.creations[0].title).toBe('豆豆的机关小路')
  })

  it('另一名家庭成员可以开始并完成试玩，计数不会重复增加',()=>{
    const draft=createExampleCreation('家长来试玩')
    const saved=saveCreation(createFamily(now),{title:draft.title,authorId:'child',tiles:draft.tiles},now)
    const id=saved.creation!.id
    const ghost=recordCreationPlay(saved.family,id,'ghost','start',now)
    expect(ghost.ok).toBe(false)
    expect(ghost.error).toMatch(/玩家/)
    const beforeComplete=recordCreationPlay(saved.family,id,'parent','complete',now)
    expect(beforeComplete.ok).toBe(false)
    expect(beforeComplete.error).toMatch(/先开始/)

    const started=recordCreationPlay(saved.family,id,'parent','start',now)
    expect(started.ok).toBe(true)
    expect(started.creation).toMatchObject({plays:1,completions:0})
    const completed=recordCreationPlay(started.family,id,'parent','complete',now)
    expect(completed.ok).toBe(true)
    expect(completed.creation).toMatchObject({plays:1,completions:1})
    const duplicate=recordCreationPlay(completed.family,id,'parent','complete',now)
    expect(duplicate.ok).toBe(false)
    expect(duplicate.family.world.creations[0]).toMatchObject({plays:1,completions:1})
  })

  it('保存前验证标题、作者、地图和 12 份上限',()=>{
    const family=createFamily(now)
    const draft=createExampleCreation('合法作品')
    expect(saveCreation(family,{title:'',authorId:'child',tiles:draft.tiles},now).error).toMatch(/名字/)
    expect(saveCreation(family,{title:'这是一个超过二十四个字的作品名字真的应该被拒绝保存',authorId:'child',tiles:draft.tiles},now).error).toMatch(/24/)
    expect(saveCreation(family,{title:'没有作者',authorId:'ghost',tiles:draft.tiles},now).error).toMatch(/创作者/)
    expect(saveCreation(family,{title:'空白地图',authorId:'child',tiles:createBlankCreation().tiles},now).error).toMatch(/验证/)

    let full=family
    for(let index=0;index<12;index++)full=saveCreation(full,{title:`作品 ${index+1}`,authorId:'child',tiles:draft.tiles},now).family
    expect(full.world.creations).toHaveLength(12)
    const fullResult=saveCreation(full,{title:'第十三份',authorId:'child',tiles:draft.tiles},now)
    expect(fullResult.error).toMatch(/12/)
    expect(fullResult.family.world.creations).toHaveLength(12)
  })
})
