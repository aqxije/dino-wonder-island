import { describe, expect, it } from 'vitest'
import {
  EXPEDITION_REGIONS,
  EXPEDITION_SIDE_QUESTS,
  EXPEDITION_SPECIES,
  advanceExpeditionWeather,
  assignRandomTask,
  completeExpeditionTask,
  createExpedition,
  destinationsFrom,
  isExpeditionState,
  observeHere,
  solveExpeditionTask,
  travelExpedition,
  type ExpeditionRegionId,
  type ExpeditionState,
  type ExpeditionStep,
  type ExpeditionWeather,
} from '../src/world'

function applySteps(state:ExpeditionState,steps:ExpeditionStep[]):ExpeditionState{
  let next=state
  for(const step of steps){
    if(step==='wait'){
      next=advanceExpeditionWeather(next)
    }else{
      const result=travelExpedition(next,step.slice(7) as ExpeditionRegionId)
      expect(result.ok,result.error).toBe(true)
      next=result.state
    }
  }
  return next
}

function stateAt(region:ExpeditionRegionId,weather:ExpeditionWeather):ExpeditionState{
  let state=createExpedition()
  if(region!=='camp'){
    const queue=[{region:'camp' as ExpeditionRegionId,path:[] as ExpeditionRegionId[]}]
    const seen=new Set<ExpeditionRegionId>(['camp'])
    let path:ExpeditionRegionId[]=[]
    for(let index=0;index<queue.length;index++){
      const item=queue[index]
      if(item.region===region){path=item.path;break}
      for(const next of destinationsFrom(item.region,'sunny')){
        if(seen.has(next))continue
        seen.add(next);queue.push({region:next,path:[...item.path,next]})
      }
    }
    for(const step of path){
      const result=travelExpedition(state,step)
      expect(result.ok).toBe(true)
      state=result.state
    }
  }
  const turns={sunny:0,rain:1,fog:2,wind:3}[weather]
  for(let turn=0;turn<turns;turn++)state=advanceExpeditionWeather(state)
  expect(state.region).toBe(region)
  expect(state.weather).toBe(weather)
  return state
}

describe('v0.7 群岛探索规则',()=>{
  it('默认从晴天营地出发，区域、物种和支线数据完整',()=>{
    const state=createExpedition()
    expect(isExpeditionState(state)).toBe(true)
    expect(state).toMatchObject({region:'camp',weather:'sunny',mainComplete:false,activeTask:null})
    expect(EXPEDITION_REGIONS).toHaveLength(6)
    expect(EXPEDITION_SPECIES).toHaveLength(3)
    expect(EXPEDITION_SIDE_QUESTS).toHaveLength(3)
  })

  it('天气循环按晴雨雾风推进且不修改原状态',()=>{
    const original=createExpedition()
    let state=original
    const seen=[]
    for(let index=0;index<6;index++){
      seen.push(state.weather)
      state=advanceExpeditionWeather(state)
    }
    expect(seen).toEqual(['sunny','rain','fog','wind','sunny','rain'])
    expect(original.weather).toBe('sunny')
    expect(original.weatherStep).toBe(0)
    expect(state.weatherStep).toBe(6)
  })

  it('天气会限制道路，跨区可以往返且访问不重复',()=>{
    expect(destinationsFrom('forest','rain')).toEqual(['camp'])
    expect(destinationsFrom('forest','fog')).toContain('wind-highland')
    expect(destinationsFrom('river','wind')).not.toContain('tidal-bay')

    const blocked=stateAt('forest','rain')
    const refused=travelExpedition(blocked,'wind-highland')
    expect(refused.ok).toBe(false)
    expect(refused.error).toMatch(/天气/)
    expect(refused.state).toEqual(blocked)

    const back=travelExpedition(createExpedition(),'forest')
    expect(back.ok).toBe(true)
    const home=travelExpedition(back.state,'camp')
    expect(home.ok).toBe(true)
    expect(home.state.visited).toEqual(['camp','forest'])

    const noEdge=travelExpedition(createExpedition(),'tidal-bay')
    expect(noEdge.ok).toBe(false)
    expect(noEdge.error).toMatch(/直达/)
  })

  it('等待天气后原本关闭的路线恢复可走',()=>{
    let state=stateAt('forest','rain')
    expect(destinationsFrom(state.region,state.weather)).not.toContain('wind-highland')
    state=advanceExpeditionWeather(state)
    expect(state.weather).toBe('fog')
    const travel=travelExpedition(state,'wind-highland')
    expect(travel.ok).toBe(true)
    expect(travel.state.region).toBe('wind-highland')
  })

  it('只在正确区域观察物种，理想天气会同时记下支线',()=>{
    const empty=observeHere(createExpedition())
    expect(empty.error).toMatch(/没有新的/)
    expect(empty.observed).toBeUndefined()

    let state=travelExpedition(createExpedition(),'wind-highland').state
    state=observeHere(state).state
    expect(state.observed).toEqual(['parasaurolophus'])
    expect(state.sideQuests).toEqual([])
    state=advanceExpeditionWeather(advanceExpeditionWeather(state))
    expect(state.weather).toBe('fog')
    const fog=observeHere(state)
    expect(fog.observed).toBe('parasaurolophus')
    expect(fog.state.sideQuests).toEqual(['highland-fog'])
  })

  it('访问六区并观察三种物种后主调查只完成一次',()=>{
    let state=stateAt('wind-highland','fog')
    state=observeHere(state).state
    expect(state.sideQuests).toEqual(['highland-fog'])

    state=advanceExpeditionWeather(advanceExpeditionWeather(state))
    expect(state.weather).toBe('sunny')
    state=travelExpedition(state,'red-rock').state
    state=observeHere(state).state
    expect(state.sideQuests).toEqual(['highland-fog','red-rock-sun'])

    state=travelExpedition(state,'tidal-bay').state
    state=advanceExpeditionWeather(state)
    expect(state.weather).toBe('rain')
    state=observeHere(state).state
    expect(state.sideQuests).toEqual(['highland-fog','red-rock-sun','tidal-rain'])
    expect(state.visited).not.toContain('forest')
    expect(state.mainComplete).toBe(false)

    state=travelExpedition(state,'river').state
    state=travelExpedition(state,'camp').state
    state=travelExpedition(state,'forest').state
    expect(state.visited).toHaveLength(6)
    expect(state.observed).toHaveLength(3)
    expect(state.mainComplete).toBe(true)
    expect(isExpeditionState(state)).toBe(true)
  })

  it('随机任务在 100 个种子和六种起点上都有非空可复放解法',()=>{
    const starts=[
      stateAt('camp','sunny'),stateAt('forest','rain'),stateAt('river','fog'),
      stateAt('wind-highland','wind'),stateAt('red-rock','sunny'),stateAt('tidal-bay','rain'),
    ]
    for(const start of starts){
      for(let seed=1;seed<=100;seed++){
        const assigned=assignRandomTask(start,seed)
        expect(assigned.error).toBeUndefined()
        expect(assigned.task).toBeDefined()
        const task=assigned.task!
        expect(isExpeditionState(assigned.state)).toBe(true)
        expect(task.solution.length).toBeGreaterThan(0)
        expect(task.solution.length).toBeLessThanOrEqual(12)
        expect(task.region).toBe(EXPEDITION_SPECIES.find(species=>species.id===task.species)?.region)
        expect(task.weather).toBe(EXPEDITION_SPECIES.find(species=>species.id===task.species)?.idealWeather)

        const solved=applySteps(assigned.state,task.solution)
        expect(solved.region).toBe(task.region)
        expect(solved.weather).toBe(task.weather)
        const completed=completeExpeditionTask(solved)
        expect(completed.ok).toBe(true)
        expect(completed.species).toBe(task.species)
        expect(completed.state.completedTasks).toContain(task.id)
        expect(completed.state.observed).toContain(task.species)
        expect(completed.state.sideQuests).toContain(
          EXPEDITION_SIDE_QUESTS.find(quest=>quest.species===task.species)?.id,
        )
        expect(completed.state.activeTask).toBeNull()
        expect(isExpeditionState(completed.state)).toBe(true)

        const repeated=completeExpeditionTask(completed.state)
        expect(repeated.ok).toBe(false)
        expect(repeated.state).toEqual(completed.state)
      }
    }
  })

  it('任务生成可重复、拒绝重复挂起，并拒绝在错误地点结算',()=>{
    const start=stateAt('camp','sunny')
    const first=assignRandomTask(start,77)
    const again=assignRandomTask(start,77)
    expect(first.error).toBeUndefined()
    expect(again.task).toEqual(first.task)
    expect(again.state).toEqual(first.state)
    expect(assignRandomTask(first.state,78).error).toMatch(/已有一份/)
    expect(completeExpeditionTask(first.state).ok).toBe(false)
    expect(first.state).toEqual(expect.objectContaining({activeTask:first.task}))
  })

  it('求解器按最短步数返回 wait 与 travel，条件不匹配返回 null',()=>{
    const start=stateAt('camp','rain')
    const target={region:'wind-highland' as const,species:'parasaurolophus' as const,weather:'fog' as const}
    const solution=solveExpeditionTask(start,target)
    expect(solution).not.toBeNull()
    const solved=applySteps(start,solution!)
    expect(solved.region).toBe('wind-highland')
    expect(solved.weather).toBe('fog')
    for(let shorter=0;shorter<solution!.length;shorter++){
      expect(applySteps(start,solution!.slice(0,shorter))).not.toMatchObject({region:'wind-highland',weather:'fog'})
    }
    expect(solveExpeditionTask(start,{...target,region:'camp'})).toBeNull()
    expect(solveExpeditionTask(start,{...target,weather:'sunny'})).toBeNull()
  })

  it('完成记录限制为最近 40 个任务且保持状态有效',()=>{
    let state=stateAt('camp','sunny')
    for(let index=0;index<45;index++){
      const assigned=assignRandomTask(state,1000+index)
      expect(assigned.task).toBeDefined()
      const solved=applySteps(assigned.state,assigned.task!.solution)
      const completed=completeExpeditionTask(solved)
      expect(completed.ok).toBe(true)
      state=completed.state
    }
    expect(state.completedTasks).toHaveLength(40)
    expect(state.completedTasks.at(-1)).toMatch(/^scout-/)
    expect(isExpeditionState(state)).toBe(true)
  })

  it('拒绝损坏状态、非法步骤、重复历史和伪造主调查完成',()=>{
    const base=createExpedition()
    const invalid:unknown[]=[
      null,
      {...base,version:2},
      {...base,region:'moon'},
      {...base,weather:'snow'},
      {...base,weatherStep:-1},
      {...base,weatherStep:1.5},
      {...base,visited:[]},
      {...base,visited:['forest']},
      {...base,visited:['camp','camp']},
      {...base,observed:['parasaurolophus']},
      {...base,sideQuests:['highland-fog']},
      {...base,mainComplete:true},
      {...base,completedTasks:['bad-id']},
      {...base,completedTasks:['scout-a','scout-a']},
      {...base,extra:true},
    ]
    for(const value of invalid)expect(isExpeditionState(value)).toBe(false)

    const taskState=assignRandomTask(base,9).state
    const badTask=JSON.parse(JSON.stringify(taskState))
    badTask.activeTask.solution=['teleport:forest']
    expect(isExpeditionState(badTask)).toBe(false)
    badTask.activeTask.solution=[]
    expect(isExpeditionState(badTask)).toBe(false)
    const targetOnWrongRegion=JSON.parse(JSON.stringify(taskState))
    targetOnWrongRegion.activeTask.region='camp'
    expect(isExpeditionState(targetOnWrongRegion)).toBe(false)
    const completedActive=JSON.parse(JSON.stringify(taskState))
    completedActive.completedTasks=[completedActive.activeTask.id]
    expect(isExpeditionState(completedActive)).toBe(false)
  })
})
