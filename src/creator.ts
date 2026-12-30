export const CREATOR_COLS=7
export const CREATOR_ROWS=5
export const CREATOR_CELL_COUNT=CREATOR_COLS*CREATOR_ROWS
export const CREATOR_MAX_LEAVES=6
export type CreationTile='ground'|'water'|'rock'|'bridge'|'switch'|'leaf'|'start'|'goal'
export type CreationDirection='up'|'down'|'left'|'right'

export interface CreationTileInfo {
  id:CreationTile
  label:string
  icon:string
  hint:string
  walkable:boolean
}

export interface CreationDraft {
  id?:string
  title:string
  tiles:CreationTile[]
}

export interface CreationLevel {
  id:string
  title:string
  authorId:string
  tiles:CreationTile[]
  createdAt:string
  updatedAt:string
  plays:number
  completions:number
}

export interface CreationValidation {
  ok:boolean
  error?:string
  steps?:number
  path?:CreationDirection[]
}

export interface CreationPlayState {
  position:number
  switchOn:boolean
  collected:number[]
  steps:number
  completed:boolean
  notice?:string
}

export const CREATION_TILES:CreationTileInfo[]=[
  {id:'ground',label:'草地',icon:'🌱',hint:'可以自由行走。',walkable:true},
  {id:'water',label:'水坑',icon:'💧',hint:'不能直接穿过。',walkable:false},
  {id:'rock',label:'岩石',icon:'🪨',hint:'挡住去路，可以移开。',walkable:false},
  {id:'bridge',label:'机关桥',icon:'🌉',hint:'踩到开关后才会出现通路。',walkable:false},
  {id:'switch',label:'机关开关',icon:'⚡',hint:'踩到后启动所有机关桥。',walkable:true},
  {id:'leaf',label:'叶片',icon:'🍃',hint:'到达终点前要全部收集。',walkable:true},
  {id:'start',label:'起点',icon:'🧒',hint:'试玩从这里开始，只能放一个。',walkable:true},
  {id:'goal',label:'终点',icon:'🚩',hint:'收齐叶片后到达这里。',walkable:true},
]

const TILE_IDS=new Set<CreationTile>(CREATION_TILES.map(tile=>tile.id))
const DIRECTIONS:Record<CreationDirection,[number,number]>={
  up:[0,-1],down:[0,1],left:[-1,0],right:[1,0],
}
const LEVEL_KEYS=['id','title','authorId','tiles','createdAt','updatedAt','plays','completions']
export const creationTileInfo=(id:CreationTile)=>CREATION_TILES.find(tile=>tile.id===id)!

function cloneDraft(draft:CreationDraft):CreationDraft{
  return {id:draft.id,title:draft.title,tiles:[...draft.tiles]}
}

function clonePlay(state:CreationPlayState):CreationPlayState{
  return {...state,collected:[...state.collected]}
}

function tileAt(tiles:readonly CreationTile[],x:number,y:number):CreationTile|undefined{
  if(x<0||x>=CREATOR_COLS||y<0||y>=CREATOR_ROWS)return undefined
  return tiles[y*CREATOR_COLS+x]
}

function isRecord(value:unknown):value is Record<string,unknown>{
  return typeof value==='object'&&value!==null&&!Array.isArray(value)
}

function isNonNegativeInteger(value:unknown):value is number{
  return typeof value==='number'&&Number.isInteger(value)&&value>=0
}

function canEnter(tile:CreationTile|undefined,switchOn:boolean):boolean{
  if(!tile)return false
  if(tile==='water'||tile==='rock')return false
  if(tile==='bridge')return switchOn
  return true
}

export function createExampleCreation(title='豆豆的机关小路'):CreationDraft{
  const tiles=Array<CreationTile>(CREATOR_CELL_COUNT).fill('water')
  const row=2
  const path:CreationTile[]=['start','ground','leaf','switch','bridge','ground','goal']
  path.forEach((tile,x)=>{tiles[row*CREATOR_COLS+x]=tile})
  tiles[1*CREATOR_COLS+1]='rock'
  tiles[3*CREATOR_COLS+5]='rock'
  return {title,tiles}
}

export function createBlankCreation(title='我的新关卡'):CreationDraft{
  return {title,tiles:Array<CreationTile>(CREATOR_CELL_COUNT).fill('ground')}
}

export function setCreationTile(draft:CreationDraft,tool:CreationTile,index:number):CreationDraft{
  if(!TILE_IDS.has(tool))throw new Error('未知的关卡工具。')
  if(!Number.isInteger(index)||index<0||index>=CREATOR_CELL_COUNT)throw new Error('格子位置超出关卡范围。')
  if(draft.tiles.length!==CREATOR_CELL_COUNT)throw new Error('当前关卡格子数量不正确。')
  const next=cloneDraft(draft)
  if(tool==='start'||tool==='goal'){
    next.tiles=next.tiles.map(tile=>tile===tool?'ground':tile)
  }
  next.tiles[index]=tool
  return next
}

export function validateCreation(tiles:readonly CreationTile[]):CreationValidation{
  if(tiles.length!==CREATOR_CELL_COUNT)return {ok:false,error:`关卡需要正好 ${CREATOR_CELL_COUNT} 个格子。`}
  if(!tiles.every(tile=>TILE_IDS.has(tile)))return {ok:false,error:'关卡里有无法识别的格子。'}
  const starts=tiles.flatMap((tile,index)=>tile==='start'?[index]:[])
  const goals=tiles.flatMap((tile,index)=>tile==='goal'?[index]:[])
  const leafIndices=tiles.flatMap((tile,index)=>tile==='leaf'?[index]:[])
  if(starts.length!==1)return {ok:false,error:starts.length===0?'关卡里需要一个起点。':'关卡只能有一个起点。'}
  if(goals.length!==1)return {ok:false,error:goals.length===0?'关卡里需要一个终点。':'关卡只能有一个终点。'}
  if(leafIndices.length>CREATOR_MAX_LEAVES)return {ok:false,error:`最多只能放 ${CREATOR_MAX_LEAVES} 片树叶。`}
  const leafBit=new Map(leafIndices.map((index,bit)=>[index,bit]))
  const allLeaves=(1<<leafIndices.length)-1
  const start=starts[0]
  const goal=goals[0]
  const queue:Array<{position:number;switchOn:boolean;leafMask:number;path:CreationDirection[]}> = [
    {position:start,switchOn:false,leafMask:0,path:[]}
  ]
  const seen=new Set<string>([`${start}|0|0`])
  const directionList=Object.keys(DIRECTIONS) as CreationDirection[]
  for(let cursor=0;cursor<queue.length;cursor++){
    const node=queue[cursor]
    if(node.position===goal&&node.leafMask===allLeaves){
      return {ok:true,steps:node.path.length,path:node.path}
    }
    const x=node.position%CREATOR_COLS,y=Math.floor(node.position/CREATOR_COLS)
    for(const direction of directionList){
      const [dx,dy]=DIRECTIONS[direction]
      const nx=x+dx,ny=y+dy
      const tile=tileAt(tiles,nx,ny)
      if(!tile||!canEnter(tile,node.switchOn))continue
      const position=ny*CREATOR_COLS+nx
      const switchOn=node.switchOn||tile==='switch'
      const leafMask=node.leafMask|(leafBit.has(position)?1<<leafBit.get(position)!:0)
      const key=`${position}|${switchOn?1:0}|${leafMask}`
      if(seen.has(key))continue
      seen.add(key)
      queue.push({position,switchOn,leafMask,path:[...node.path,direction]})
    }
  }
  return {ok:false,error:'没有找到能收齐树叶并到达终点的路线。检查岩石、水和机关桥的开关。'}
}

export function startCreationPlay(tiles:readonly CreationTile[]):CreationPlayState{
  const validation=validateCreation(tiles)
  if(!validation.ok)throw new Error(validation.error??'关卡还不能试玩。')
  const position=tiles.findIndex(tile=>tile==='start')
  const leaf=position>=0&&tiles[position]==='leaf'
  return {
    position,switchOn:false,collected:leaf?[position]:[],steps:0,completed:false,
  }
}

export function moveCreationPlay(
  state:CreationPlayState,
  tiles:readonly CreationTile[],
  direction:CreationDirection,
):CreationPlayState{
  const next=clonePlay(state)
  delete next.notice
  if(!(direction in DIRECTIONS)){
    return {...next,notice:'没有这个移动方向。'}
  }
  if(state.completed){
    return {...next,notice:'这一关已经完成，可以重新开始。'}
  }
  const x=state.position%CREATOR_COLS,y=Math.floor(state.position/CREATOR_COLS)
  const [dx,dy]=DIRECTIONS[direction]
  const nx=x+dx,ny=y+dy
  const tile=tileAt(tiles,nx,ny)
  if(!tile){
    return {...next,notice:'前面已经到地图边缘。'}
  }
  if(tile==='water'){
    return {...next,notice:'水坑挡住了路，换一个方向试试。'}
  }
  if(tile==='rock'){
    return {...next,notice:'岩石挡住了路，换一个方向试试。'}
  }
  if(tile==='bridge'&&!state.switchOn){
    return {...next,notice:'机关桥还没有打开，先去找开关。'}
  }
  const position=ny*CREATOR_COLS+nx
  next.position=position
  next.switchOn=state.switchOn||tile==='switch'
  next.steps=state.steps+1
  if(tile==='leaf'&&!next.collected.includes(position)){
    next.collected=[...next.collected,position].sort((a,b)=>a-b)
  }
  const totalLeaves=tiles.filter(item=>item==='leaf').length
  if(tile==='goal'){
    if(next.collected.length>=totalLeaves){
      next.completed=true
      next.notice='收齐树叶，到达终点啦！'
    }else{
      const remaining=totalLeaves-next.collected.length
      next.notice=`先把剩下的 ${remaining} 片树叶收齐，再到终点。`
    }
  }
  return next
}

export function isCreationLevel(value:unknown):value is CreationLevel{
  if(!isRecord(value))return false
  if(Object.keys(value).some(key=>!LEVEL_KEYS.includes(key))||LEVEL_KEYS.some(key=>!(key in value)))return false
  if(typeof value.id!=='string'||!/^creation-[a-z0-9-]+$/i.test(value.id)||value.id.length>80)return false
  if(typeof value.title!=='string'||!value.title.trim()||value.title.trim().length>24)return false
  if(typeof value.authorId!=='string'||!value.authorId.trim()||value.authorId.length>80)return false
  if(!Array.isArray(value.tiles)||!value.tiles.every(tile=>typeof tile==='string'&&TILE_IDS.has(tile as CreationTile)))return false
  if(!validateCreation(value.tiles as CreationTile[]).ok)return false
  if(typeof value.createdAt!=='string'||Number.isNaN(Date.parse(value.createdAt)))return false
  if(typeof value.updatedAt!=='string'||Number.isNaN(Date.parse(value.updatedAt)))return false
  if(Date.parse(value.updatedAt)<Date.parse(value.createdAt))return false
  if(!isNonNegativeInteger(value.plays)||!isNonNegativeInteger(value.completions))return false
  return value.completions<=value.plays
}
