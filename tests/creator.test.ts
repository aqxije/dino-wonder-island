import { describe, expect, it } from 'vitest'
import {
  CREATOR_CELL_COUNT,
  CREATOR_COLS,
  CREATOR_MAX_LEAVES,
  CREATOR_ROWS,
  createBlankCreation,
  createExampleCreation,
  isCreationLevel,
  moveCreationPlay,
  setCreationTile,
  startCreationPlay,
  validateCreation,
  type CreationLevel,
  type CreationTile,
} from '../src/creator'

const at='2026-12-23T15:00:00.000Z'

function blankTiles():CreationTile[]{
  return Array<CreationTile>(CREATOR_CELL_COUNT).fill('ground')
}

function buildWith(placements:Record<number,CreationTile>):CreationTile[]{
  const tiles=blankTiles()
  for(const [index,tile] of Object.entries(placements))tiles[Number(index)]=tile
  return tiles
}

describe('自由创造编辑器与机关验证',()=>{
  it('默认示例是 7×5 的单解机关路，向右 6 步完成',()=>{
    expect([CREATOR_COLS,CREATOR_ROWS,CREATOR_CELL_COUNT]).toEqual([7,5,35])
    const draft=createExampleCreation('机关小路')
    expect(draft.tiles).toHaveLength(35)
    expect(draft.tiles.slice(2*7,3*7)).toEqual(['start','ground','leaf','switch','bridge','ground','goal'])
    expect(validateCreation(draft.tiles)).toEqual({
      ok:true,steps:6,path:['right','right','right','right','right','right'],
    })
    expect(draft.title).toBe('机关小路')
  })

  it('空白画布需要补齐起点和终点',()=>{
    expect(createBlankCreation().tiles.every(tile=>tile==='ground')).toBe(true)
    expect(validateCreation(createBlankCreation().tiles)).toMatchObject({ok:false,error:'关卡里需要一个起点。'})
  })

  it('编辑保持不可变，放置重复起点或终点时自动移动唯一标记',()=>{
    const draft=createBlankCreation()
    const once=setCreationTile(draft,'start',0)
    expect(draft.tiles[0]).toBe('ground')
    expect(once.tiles[0]).toBe('start')
    const moved=setCreationTile(once,'start',1)
    expect(moved.tiles[0]).toBe('ground')
    expect(moved.tiles[1]).toBe('start')
    const goal=setCreationTile(moved,'goal',4)
    const movedGoal=setCreationTile(goal,'goal',6)
    expect(movedGoal.tiles[4]).toBe('ground')
    expect(movedGoal.tiles[6]).toBe('goal')
    expect(()=>setCreationTile(draft,'start',35)).toThrow(/范围/)
    expect(()=>setCreationTile(draft,'lava' as CreationTile,0)).toThrow(/工具/)
  })

  it('拒绝缺失/重复起点终点、超量叶片和不可达机关路线',()=>{
    const example=createExampleCreation()
    const noGoal=[...example.tiles];noGoal[20]='ground'
    expect(validateCreation(noGoal)).toMatchObject({ok:false,error:'关卡里需要一个终点。'})
    const duplicate=[...example.tiles];duplicate[15]='start'
    expect(validateCreation(duplicate)).toMatchObject({ok:false,error:'关卡只能有一个起点。'})

    const bridgeOnly=Array<CreationTile>(CREATOR_CELL_COUNT).fill('water')
    bridgeOnly[0]='start';bridgeOnly[1]='bridge';bridgeOnly[2]='goal'
    expect(validateCreation(bridgeOnly)).toMatchObject({ok:false})
    expect(validateCreation(bridgeOnly).error).toMatch(/路线|机关桥/)

    const isolated=setCreationTile(example,'leaf',0)
    expect(validateCreation(isolated.tiles)).toMatchObject({ok:false})
    expect(validateCreation(example.tiles.slice(0,-1))).toMatchObject({ok:false})
    const unknown=[...example.tiles];unknown[0]='lava' as CreationTile
    expect(validateCreation(unknown)).toMatchObject({ok:false,error:'关卡里有无法识别的格子。'})
  })

  it('叶片超过上限时拒绝验证',()=>{
    const tiles=buildWith({0:'start',34:'goal'})
    for(let index=1;index<=CREATOR_MAX_LEAVES+1;index++)tiles[index]='leaf'
    expect(validateCreation(tiles).error).toMatch(/最多/)
  })

  it('机关桥只有踩到开关后才可通行，并返回最短路线',()=>{
    const tiles=buildWith({
      7:'start',0:'switch',1:'ground',8:'bridge',9:'goal',
      2:'water',3:'water',4:'water',5:'water',6:'water',
      10:'water',11:'water',12:'water',13:'water',14:'water',
      21:'water',22:'water',23:'water',24:'water',25:'water',
      28:'water',29:'water',30:'water',31:'water',32:'water',33:'water',34:'water',
    })
    const validation=validateCreation(tiles)
    expect(validation.ok).toBe(true)
    expect(validation.steps).toBe(4)
    let play=startCreationPlay(tiles)
    play=moveCreationPlay(play,tiles,'right')
    expect(play.position).toBe(7)
    expect(play.steps).toBe(0)
    expect(play.notice).toMatch(/机关桥/)
    play=moveCreationPlay(play,tiles,'up')
    expect(play.switchOn).toBe(true)
    play=moveCreationPlay(play,tiles,'right')
    play=moveCreationPlay(play,tiles,'down')
    play=moveCreationPlay(play,tiles,'right')
    expect(play).toMatchObject({position:9,steps:4,completed:true})
  })

  it('到达终点前必须收齐所有叶片，碰撞不增加步数',()=>{
    const tiles=buildWith({0:'start',1:'ground',2:'goal',7:'leaf'})
    expect(validateCreation(tiles)).toMatchObject({ok:true,steps:4})
    let play=startCreationPlay(tiles)
    play=moveCreationPlay(play,tiles,'right')
    play=moveCreationPlay(play,tiles,'right')
    expect(play.position).toBe(2)
    expect(play.steps).toBe(2)
    expect(play.completed).toBe(false)
    expect(play.notice).toMatch(/1 片树叶/)
    play=moveCreationPlay(play,tiles,'left')
    play=moveCreationPlay(play,tiles,'left')
    play=moveCreationPlay(play,tiles,'down')
    expect(play.collected).toEqual([7])
    play=moveCreationPlay(play,tiles,'up')
    play=moveCreationPlay(play,tiles,'right')
    play=moveCreationPlay(play,tiles,'right')
    expect(play.completed).toBe(true)
    expect(play.steps).toBe(8)

    const edge=moveCreationPlay(startCreationPlay(tiles),tiles,'left')
    expect(edge.steps).toBe(0)
    expect(edge.position).toBe(0)
    expect(edge.notice).toMatch(/边缘/)

    const blocked=moveCreationPlay(startCreationPlay(createExampleCreation().tiles),createExampleCreation().tiles,'up')
    expect(blocked.steps).toBe(0)
    expect(blocked.notice).toMatch(/水坑/)
    const finished=moveCreationPlay({...play,steps:99},tiles,'right')
    expect(finished.steps).toBe(99)
    expect(finished.notice).toMatch(/已经完成/)
  })

  it('保存关卡结构严格校验并拒绝不可解或字段损坏的作品',()=>{
    const example=createExampleCreation('机关小路')
    const level:CreationLevel={
      id:'creation-test-1',title:'机关小路',authorId:'child',tiles:example.tiles,
      createdAt:at,updatedAt:at,plays:1,completions:1,
    }
    expect(isCreationLevel(level)).toBe(true)
    expect(isCreationLevel({...level,extra:true})).toBe(false)
    expect(isCreationLevel({...level,id:'bad'})).toBe(false)
    expect(isCreationLevel({...level,completions:2})).toBe(false)
    expect(isCreationLevel({...level,updatedAt:'2026-12-22T00:00:00.000Z'})).toBe(false)
    expect(isCreationLevel({...level,plays:-1})).toBe(false)
    expect(isCreationLevel({...level,tiles:createBlankCreation().tiles})).toBe(false)
  })
})
