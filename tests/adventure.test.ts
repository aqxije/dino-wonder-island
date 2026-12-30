import { expect,it } from 'vitest'
import { Adventure, boards, bridgeIssue, steppingPath, type Board } from '../src/adventure'
import {mapCount, directions, maps} from '../src/migration'
import { ROLE_IDS, coopGuide, roleClue } from '../src/roles'

function walkToRiver(game:Adventure){
  expect(game.choose('圆脚印')).toBe('地图')
  for(const {rows} of maps.slice(0,mapCount(game.difficulty))){
    const width=rows[0].length
    function solve(path:number[]):number[]|undefined {
      const last=path.at(-1)!
      if(rows.join('')[last]==='F')return path
      for(const next of [last+1,last+width,last-1,last-width]){
        if(directions(rows,path,next))continue
        const solution=solve([...path,next])
        if(solution)return solution
      }
    }
    const solution=solve([0])
    expect(solution).toBeDefined()
    for(const next of solution!.slice(1))expect(game.walkMap(next)).toBe('')
  }
  expect(game.stage).toBe('build')
}

it.each(['easy','normal','advanced'] as const)('迁徙地图 %s 能按规则抵达河谷',difficulty=>{
  const game=new Adventure({difficulty})
  game.startTrail()
  game.tracks.add('三趾印')
  game.tracks.add('圆脚印')
  expect(game.walkMap(5)).toMatch(/相邻/)
  expect(game.walkMap(1)).toBe('')
  expect(game.walkMap(5)).toMatch(/深水/)
  expect(game.walkMap(0)).toMatch(/旧脚印/)
  game.path.pop()
  walkToRiver(game)
})

function reachRiver(coop=false){
  const game=new Adventure({coop})
  game.startTrail()
  game.tracks.add('三趾印')
  game.tracks.add('圆脚印')
  walkToRiver(game)
  return game
}

it('观察不齐不能跳关，走错路可以带着记录重试',()=>{
  const g=new Adventure()
  expect(g.stage).toBe('camp')
  g.startTrail()
  g.tracks.add('圆脚印')
  expect(g.choose('圆脚印')).toMatch(/比较/)
  g.tracks.add('三趾印')
  expect(g.choose('三趾印')).toMatch(/倒下的树/)
  expect(g.stage).toBe('trail')
  expect(g.tracks.size).toBe(2)
  walkToRiver(g)
  expect(g.stage).toBe('build')
})
it('遍历所有不重复的三块木板，仅接受两种完整且合规的排法',()=>{
  const accepted:string[]=[]
  for(const a of boards)for(const b of boards)for(const c of boards){
    const row=[a,b,c]
    if(new Set(row).size===3&&!bridgeIssue(row))accepted.push(row.join())
  }
  expect(accepted.sort()).toEqual(['leaf,sun,moon','sun,leaf,moon'])
})
it('裂板退回，其他板保留，不提前结算或重复奖励',()=>{
  const g=reachRiver()
  for(const b of ['sun','split','moon'] as Board[])g.toggleBoard(b)
  expect(g.tryCross()).toMatch(/裂纹/)
  expect(g.stage).toBe('build')
  g.toggleBoard('split')
  expect(g.planks).toEqual(['sun','moon'])
  g.toggleBoard('moon')
  g.toggleBoard('leaf')
  g.toggleBoard('moon')
  expect(g.tryCross()).toBe('')
  expect(g.completed.size).toBe(0)
  g.toggleBoard('moon')
  expect(g.planks).toHaveLength(3)
  g.arrive();g.arrive()
  expect([...g.completed]).toEqual(['bridge'])
})
it('石头摆放与推入次序无关，跨距过大和跳列不能通行',()=>{
  const answers=[]
  for(let i=0;i<6;i++)for(let j=i+1;j<6;j++)for(let k=j+1;k<6;k++){
    if(steppingPath(new Set([k,i,j])))answers.push([i,j,k])
  }
  expect(answers).toEqual([[0,1,2],[3,4,5]])
})
it('不修桥，挪动石块后也能安全抵岸',()=>{
  const g=reachRiver()
  g.setMethod('stones')
  for(const i of [0,4,2])g.toggleStone(i)
  expect(g.tryCross()).toMatch(/太远/)
  g.toggleStone(4);g.toggleStone(1)
  expect(g.tryCross()).toBe('')
  g.arrive()
  expect(g.planks).toHaveLength(0)
  expect([...g.completed]).toEqual(['stones'])
})
it('两种路线都成功后记录一次奇思妙想',()=>{
  const g=reachRiver()
  for(const b of ['leaf','sun','moon'] as Board[])g.toggleBoard(b)
  g.anchor()
  expect(g.tryCross()).toBe('')
  g.arrive()
  expect(g.badges.has('奇思妙想')).toBe(false)
  g.setMethod('stones')
  for(const slot of [0,1,2])g.toggleStone(slot)
  expect(g.tryCross()).toBe('')
  g.arrive()
  expect(g.badges.has('奇思妙想')).toBe(true)
  expect([...g.badges].filter(badge=>badge==='奇思妙想')).toHaveLength(1)
})
it('重复放置、容量耗尽和切换路线不吞材料',()=>{
  const g=reachRiver()
  g.toggleBoard('leaf')
  g.setMethod('stones')
  for(const i of [0,1,1,2,3,4])g.toggleStone(i)
  expect([...g.stones]).toEqual([0,2,3])
  g.setMethod('bridge')
  expect(g.planks).toEqual(['leaf'])
  g.toggleBoard('leaf')
  expect(g.planks).toHaveLength(0)
  expect(g.tryCross()).toMatch(/缺口/)
})

it('六个职业拿到不同线索，切换玩家时各自保留职业',()=>{
  expect(new Set(ROLE_IDS.map(role=>roleClue(role,'trail','bridge'))).size).toBe(6)
  expect(new Set(ROLE_IDS.map(role=>roleClue(role,'build','bridge'))).size).toBe(6)
  expect(new Set(ROLE_IDS.map(role=>roleClue(role,'build','stones'))).size).toBe(6)
  const game=reachRiver(true)
  game.setPlayerRole('child','observer')
  game.setPlayerRole('parent','engineer')
  expect(game.role).toBe('observer')
  game.switchPlayer()
  expect(game.activePlayer).toBe('parent')
  expect(game.role).toBe('engineer')
  game.switchPlayer()
  expect(game.role).toBe('observer')
})

it('观察员、工程师和领航员各有职责，不能越权替代同伴',()=>{
  const game=reachRiver(true)
  game.setRole('observer')
  expect(game.inspectBoards()).toBe('')
  expect(game.toggleBoard('sun')).toMatch(/观察员/)
  expect(game.anchor()).toMatch(/观察员/)

  game.setRole('engineer')
  expect(game.toggleBoard('leaf')).toBe('')
  expect(game.toggleBoard('sun')).toBe('')
  expect(game.toggleBoard('moon')).toBe('')
  expect(game.anchor()).toMatch(/工程师/)

  game.setRole('navigator')
  expect(game.toggleBoard('moon')).toMatch(/领航员/)
  expect(game.anchor()).toBe('')
})

it('恐龙语者能推石但不能铺桥，博物学家能检查但不能固定桥端',()=>{
  const bridge=reachRiver(true)
  bridge.setRole('whisperer')
  expect(bridge.toggleBoard('sun')).toMatch(/恐龙语者/)
  bridge.setMethod('stones')
  expect(bridge.toggleStone(0)).toBe('')
  expect(bridge.anchor()).toMatch(/恐龙语者/)

  const inspect=reachRiver(true)
  inspect.setRole('naturalist')
  expect(inspect.inspectBoards()).toBe('')
  expect(inspect.toggleBoard('sun')).toMatch(/博物学家/)
  expect(inspect.anchor()).toMatch(/博物学家/)
})

it('亲子四步提示按顺序指出当前玩家、职业和下一步按钮',()=>{
  const context={stage:'trail',activePlayer:'child',role:'observer',leader:'parent'} as const
  expect(coopGuide(1,context)).toEqual({
    step:1,
    title:'确认谁操作',
    copy:'现在轮到孩子（观察员）。要换搭档，点“① 换人”；确定后点“② 职业”。',
  })
  expect(coopGuide(2,context).copy).toBe('现在轮到孩子（观察员）。点“② 职业”选分工，再点“③ 分工笔记”。')
  expect(coopGuide(3,context).copy).toBe('现在轮到孩子（观察员）。点“③ 分工笔记”，把看到的线索告诉家长。')
  expect(coopGuide(4,context).copy).toBe('现在轮到孩子（观察员）。双方把线索说完后，由家长担任小队长；到河谷后再完成队长确认。')
  expect(coopGuide(4,{...context,stage:'build'}).copy)
    .toBe('现在轮到孩子（观察员）。双方都准备好后，由家长担任小队长。过河前点“④ 队长”交接，再由小队长确认出发。')
  expect(coopGuide(4,{...context,stage:'arrived'}).copy)
    .toBe('现在轮到孩子（观察员）。双方把线索说完后，由家长担任小队长；到河谷后再完成队长确认。')
  expect(coopGuide(2,{...context,activePlayer:'parent',role:'navigator'}).copy)
    .toBe('现在轮到家长（领航员）。点“② 职业”选分工，再点“③ 分工笔记”。')
})

it('同一位玩家做完全部操作仍不算双人配合',()=>{
  const game=reachRiver(true)
  expect(game.inspectBoards()).toBe('')
  for(const piece of ['leaf','sun','moon'] as const)expect(game.toggleBoard(piece)).toBe('')
  expect(game.anchor()).toBe('')
  expect(game.confirmLeader()).toBe('')
  expect([...game.contributors]).toEqual(['child'])
  expect(game.tryCross()).toMatch(/同伴有自己的任务/)
})

it('两位玩家都参与后仍要小队长确认，换队长或改桥面会撤销确认',()=>{
  const game=reachRiver(true)
  game.setPlayerRole('child','observer')
  expect(game.inspectBoards()).toBe('')

  game.setPlayerRole('child','engineer')
  for(const piece of ['leaf','sun','moon'] as const)expect(game.toggleBoard(piece)).toBe('')

  game.switchPlayer()
  expect(game.role).toBe('navigator')
  expect(game.anchor()).toBe('')
  expect(game.tryCross()).toMatch(/小队长确认/)
  expect(game.confirmLeader()).toMatch(/换人/)

  game.toggleLeader()
  expect(game.leader).toBe('parent')
  expect(game.confirmLeader()).toBe('')
  expect(game.leaderConfirmed).toBe(true)

  game.switchPlayer()
  game.setRole('engineer')
  expect(game.toggleBoard('moon')).toBe('')
  expect(game.anchored).toBe(false)
  expect(game.leaderConfirmed).toBe(false)
  expect(game.toggleBoard('moon')).toBe('')
  game.setRole('navigator')
  expect(game.anchor()).toBe('')
  expect(game.tryCross()).toMatch(/小队长确认/)
  game.switchPlayer()
  expect(game.confirmLeader()).toBe('')
  expect(game.tryCross()).toBe('')
})

it('亲子铺石由不同成员合作，改石位会同时撤销路线和小队长确认',()=>{
  const game=reachRiver(true)
  game.setMethod('stones')
  game.setPlayerRole('child','engineer')
  for(const slot of [3,4,5])expect(game.toggleStone(slot)).toBe('')

  game.switchPlayer()
  expect(game.role).toBe('navigator')
  expect(game.anchor()).toBe('')
  game.toggleLeader()
  expect(game.confirmLeader()).toBe('')

  game.switchPlayer()
  game.setRole('engineer')
  expect(game.toggleStone(3)).toBe('')
  expect(game.anchored).toBe(false)
  expect(game.leaderConfirmed).toBe(false)
  expect(game.toggleStone(3)).toBe('')
  game.switchPlayer()
  game.setRole('navigator')
  expect(game.anchor()).toBe('')
  expect(game.tryCross()).toMatch(/小队长确认/)
  expect(game.confirmLeader()).toBe('')
  expect(game.tryCross()).toBe('')
})

it('职业、贡献者、队长与确认状态随存档完整恢复',()=>{
  const game=reachRiver(true)
  game.setPlayerRole('child','observer')
  game.inspectBoards()
  game.setPlayerRole('child','engineer')
  for(const piece of ['leaf','sun','moon'] as const)game.toggleBoard(piece)
  game.switchPlayer()
  game.anchor()
  game.toggleLeader()
  game.confirmLeader()

  const saved=JSON.parse(JSON.stringify(game.snapshot()))
  const restored=new Adventure()
  restored.restore(saved)
  expect(restored.snapshot()).toEqual(saved)
  expect(restored.childRole).toBe('engineer')
  expect(restored.parentRole).toBe('navigator')
  expect(restored.activePlayer).toBe('parent')
  expect(restored.leader).toBe('parent')
  expect(restored.leaderConfirmed).toBe(true)
  expect([...restored.contributors]).toEqual(['child','parent'])
  expect(restored.tryCross()).toBe('')
})

it('半桥、团聚、返回后的存档逐段恢复，奖励只能拿一次',()=>{
  const game=reachRiver()
  const restored=new Adventure()
  game.toggleBoard('leaf')
  restored.restore(JSON.parse(JSON.stringify(game.snapshot())))
  expect(restored.snapshot()).toEqual(game.snapshot())
  expect(restored.reunite()).toMatch(/对岸/)
  restored.toggleBoard('sun')
  restored.toggleBoard('moon')
  expect(restored.tryCross()).toBe('')
  restored.arrive()
  expect(restored.reunite()).toBe('')
  game.restore(restored.snapshot())
  expect(game.stage).toBe('reunion')
  expect(game.returnCamp()).toBe('')
  const before=game.snapshot()
  restored.restore(before)
  restored.arrive()
  expect(restored.reunite()).not.toBe('')
  expect(restored.snapshot()).toEqual(before)
})
