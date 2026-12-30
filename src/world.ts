export type ExpeditionRegionId='camp'|'forest'|'river'|'wind-highland'|'red-rock'|'tidal-bay'
export type ExpeditionWeather='sunny'|'rain'|'fog'|'wind'
export type ExpeditionSpeciesId='parasaurolophus'|'stegosaurus'|'spinosaurus'
export type ExpeditionStep='wait'|`travel:${ExpeditionRegionId}`

export interface ExpeditionRegion {
  id:ExpeditionRegionId
  name:string
  icon:string
  summary:string
  ecology:string
  species:ExpeditionSpeciesId[]
}

export interface ExpeditionSpecies {
  id:ExpeditionSpeciesId
  icon:string
  name:string
  category:string
  fact:string
  fantasy:string
  unlock:string
  region:ExpeditionRegionId
  idealWeather:ExpeditionWeather
  weatherClue:string
}

export interface ExpeditionWeatherInfo {
  id:ExpeditionWeather
  name:string
  icon:string
  effect:string
}

export interface ExpeditionSideQuest {
  id:string
  icon:string
  title:string
  detail:string
  region:ExpeditionRegionId
  species:ExpeditionSpeciesId
  weather:ExpeditionWeather
}

export interface ExpeditionTask {
  id:string
  seed:number
  region:ExpeditionRegionId
  species:ExpeditionSpeciesId
  weather:ExpeditionWeather
  title:string
  clue:string
  solution:ExpeditionStep[]
}

export interface ExpeditionState {
  version:1
  region:ExpeditionRegionId
  weather:ExpeditionWeather
  weatherStep:number
  visited:ExpeditionRegionId[]
  observed:ExpeditionSpeciesId[]
  sideQuests:string[]
  mainComplete:boolean
  activeTask:ExpeditionTask|null
  completedTasks:string[]
}

export const EXPEDITION_WEATHER_ORDER:ExpeditionWeather[]=['sunny','rain','fog','wind']
export const EXPEDITION_REGIONS:ExpeditionRegion[]=[
  {id:'camp',name:'萌芽营地',icon:'⛺',summary:'出发与回来的地方。',ecology:'营地周围有暖光营火和迁移动线。',species:[]},
  {id:'forest',name:'迷雾森林',icon:'🌿',summary:'沿着足印寻找林间线索。',ecology:'薄雾让痕迹更明显，也遮住远处的路标。',species:[]},
  {id:'river',name:'翡翠河谷',icon:'💧',summary:'水道与桥面决定过河办法。',ecology:'水位和雨势会改变岸边可走的路线。',species:[]},
  {id:'wind-highland',name:'风语高地',icon:'🌬️',summary:'高处的风送来长长的号声。',ecology:'副栉龙喜欢在雾里用头冠发出低沉回声。',species:['parasaurolophus']},
  {id:'red-rock',name:'红岩台地',icon:'🪨',summary:'太阳把红岩晒得暖暖的。',ecology:'剑龙会在晴朗的台地上慢慢移动，借阳光取暖。',species:['stegosaurus']},
  {id:'tidal-bay',name:'潮汐浅湾',icon:'🌊',summary:'潮水退后露出浅浅的滩涂。',ecology:'棘龙会在雨后到浅湾观察水面，寻找鱼群的波纹。',species:['spinosaurus']},
]
export const EXPEDITION_SPECIES:ExpeditionSpecies[]=[
  {id:'parasaurolophus',icon:'🎺',name:'副栉龙',category:'高地观察',fact:'副栉龙是植食恐龙，头顶长长的中空头冠可能帮助发声和辨认同伴。',fantasy:'风语高地的副栉龙会用低沉的号声穿过薄雾，提醒同伴避开险坡。',unlock:'在风语高地观察副栉龙',region:'wind-highland',idealWeather:'fog',weatherClue:'雾天里，头冠传出的低沉回声最清楚。'},
  {id:'stegosaurus',icon:'🌞',name:'剑龙',category:'红岩观察',fact:'剑龙是植食恐龙，背上有成排骨板，尾巴末端有尖刺，生活在侏罗纪晚期。',fantasy:'红岩台地的剑龙喜欢顺着暖石慢慢走，骨板在阳光下像一排小盾牌。',unlock:'在红岩台地观察剑龙',region:'red-rock',idealWeather:'sunny',weatherClue:'晴天里，剑龙会借暖石提高体温。'},
  {id:'spinosaurus',icon:'🐟',name:'棘龙',category:'浅湾观察',fact:'棘龙有狭长的吻部和背部帆状结构，许多研究认为它擅长捕鱼并常在水边活动。',fantasy:'潮汐浅湾的棘龙会等雨点打出波纹，再沿着鱼群留下的水纹前进。',unlock:'在潮汐浅湾观察棘龙',region:'tidal-bay',idealWeather:'rain',weatherClue:'雨天里，浅滩上的鱼群波纹最容易辨认。'},
]
export const EXPEDITION_WEATHER:ExpeditionWeatherInfo[]=[
  {id:'sunny',name:'晴天',icon:'☀️',effect:'红岩暖路可通行，阳光帮助辨认影子。'},
  {id:'rain',name:'雨天',icon:'🌧️',effect:'岸边湿泥留下新线索，部分坡道会泥泞。'},
  {id:'fog',name:'雾天',icon:'🌫️',effect:'高处和浅湾出现薄雾，副栉龙的回声更清楚。'},
  {id:'wind',name:'大风',icon:'🌬️',effect:'高地号声传得更远，浅湾木桥暂时关闭。'},
]
export const EXPEDITION_EDGES:{a:ExpeditionRegionId;b:ExpeditionRegionId;weather:ExpeditionWeather[]}[]=[
  {a:'camp',b:'forest',weather:['sunny','rain','fog','wind']},
  {a:'camp',b:'river',weather:['sunny','rain','fog','wind']},
  {a:'forest',b:'wind-highland',weather:['sunny','fog','wind']},
  {a:'forest',b:'red-rock',weather:['sunny','wind']},
  {a:'river',b:'red-rock',weather:['sunny','fog']},
  {a:'river',b:'tidal-bay',weather:['sunny','rain','fog']},
  {a:'wind-highland',b:'red-rock',weather:['sunny','rain','fog','wind']},
  {a:'red-rock',b:'tidal-bay',weather:['sunny','wind']},
  {a:'camp',b:'wind-highland',weather:['sunny','wind']},
]
export const EXPEDITION_SIDE_QUESTS:ExpeditionSideQuest[]=[
  {id:'highland-fog',icon:'🎺',title:'雾中的号声',detail:'在雾天到风语高地，记录副栉龙的低沉回声。',region:'wind-highland',species:'parasaurolophus',weather:'fog'},
  {id:'red-rock-sun',icon:'🌞',title:'暖石上的骨板',detail:'在晴天到红岩台地，记录剑龙选择暖石的规律。',region:'red-rock',species:'stegosaurus',weather:'sunny'},
  {id:'tidal-rain',icon:'🐟',title:'雨后的水纹',detail:'在雨天到潮汐浅湾，观察棘龙如何追踪鱼群。',region:'tidal-bay',species:'spinosaurus',weather:'rain'},
]

export const expeditionRegionById=(id:ExpeditionRegionId)=>EXPEDITION_REGIONS.find(region=>region.id===id)!
export const expeditionSpeciesById=(id:ExpeditionSpeciesId)=>EXPEDITION_SPECIES.find(species=>species.id===id)!
export const expeditionWeatherById=(id:ExpeditionWeather)=>EXPEDITION_WEATHER.find(weather=>weather.id===id)!

const TASK_HISTORY_LIMIT=40
const REGION_IDS=new Set<ExpeditionRegionId>(EXPEDITION_REGIONS.map(region=>region.id))
const WEATHER_IDS=new Set<ExpeditionWeather>(EXPEDITION_WEATHER_ORDER)
const SPECIES_IDS=new Set<ExpeditionSpeciesId>(EXPEDITION_SPECIES.map(species=>species.id))
const SIDE_QUEST_IDS=new Set(EXPEDITION_SIDE_QUESTS.map(quest=>quest.id))

function isRecord(value:unknown):value is Record<string,unknown>{
  return typeof value==='object'&&value!==null&&!Array.isArray(value)
}

function isRegion(value:unknown):value is ExpeditionRegionId{
  return typeof value==='string'&&REGION_IDS.has(value as ExpeditionRegionId)
}

function isWeather(value:unknown):value is ExpeditionWeather{
  return typeof value==='string'&&WEATHER_IDS.has(value as ExpeditionWeather)
}

function isSpecies(value:unknown):value is ExpeditionSpeciesId{
  return typeof value==='string'&&SPECIES_IDS.has(value as ExpeditionSpeciesId)
}

function isUniqueArray<T extends string>(value:unknown,allowed?:ReadonlySet<T>,limit=Infinity):value is T[]{
  if(!Array.isArray(value)||value.length>limit||!value.every(item=>typeof item==='string'&&(!allowed||allowed.has(item as T))))return false
  return new Set(value).size===value.length
}

function isFiniteNonNegativeInteger(value:unknown):value is number{
  return typeof value==='number'&&Number.isInteger(value)&&value>=0
}

function isStep(value:unknown):value is ExpeditionStep{
  if(value==='wait')return true
  return typeof value==='string'&&value.startsWith('travel:')&&isRegion(value.slice(7))
}

function isExpeditionTask(value:unknown):value is ExpeditionTask{
  if(!isRecord(value))return false
  const keys=['id','seed','region','species','weather','title','clue','solution']
  if(Object.keys(value).some(key=>!keys.includes(key))||keys.some(key=>!(key in value)))return false
  if(typeof value.id!=='string'||!/^scout-[a-z0-9-]+$/.test(value.id)||value.id.length>80)return false
  if(!Number.isInteger(value.seed)||!isRegion(value.region)||!isSpecies(value.species)||!isWeather(value.weather))return false
  const species=expeditionSpeciesById(value.species)
  if(species.region!==value.region||species.idealWeather!==value.weather)return false
  if(typeof value.title!=='string'||!value.title.trim()||value.title.length>120)return false
  if(typeof value.clue!=='string'||!value.clue.trim()||value.clue.length>240)return false
  if(!Array.isArray(value.solution)||value.solution.length<1||value.solution.length>12)return false
  return value.solution.every(isStep)
}

function surveyComplete(visited:readonly ExpeditionRegionId[],observed:readonly ExpeditionSpeciesId[]):boolean{
  return EXPEDITION_REGIONS.every(region=>visited.includes(region.id))&&
    EXPEDITION_SPECIES.every(species=>observed.includes(species.id))
}

function syncMainProgress(state:ExpeditionState):ExpeditionState{
  for(const quest of EXPEDITION_SIDE_QUESTS){
    if(state.region===quest.region&&state.weather===quest.weather&&state.observed.includes(quest.species)){
      addUnique(state.sideQuests,quest.id)
    }
  }
  state.mainComplete=surveyComplete(state.visited,state.observed)
  return state
}

function cloneState(state:ExpeditionState):ExpeditionState{
  return JSON.parse(JSON.stringify(state)) as ExpeditionState
}

function addUnique<T extends string>(values:T[],value:T):boolean{
  if(values.includes(value))return false
  values.push(value)
  return true
}

function addMatchingSideQuest(state:ExpeditionState,speciesId:ExpeditionSpeciesId,region:ExpeditionRegionId,weather:ExpeditionWeather):void{
  for(const quest of EXPEDITION_SIDE_QUESTS){
    if(quest.species===speciesId&&quest.region===region&&quest.weather===weather)addUnique(state.sideQuests,quest.id)
  }
}

export function createExpedition():ExpeditionState{
  return {
    version:1,
    region:'camp',
    weather:'sunny',
    weatherStep:0,
    visited:['camp'],
    observed:[],
    sideQuests:[],
    mainComplete:false,
    activeTask:null,
    completedTasks:[],
  }
}

export function isExpeditionState(value:unknown):value is ExpeditionState{
  if(!isRecord(value))return false
  const keys=['version','region','weather','weatherStep','visited','observed','sideQuests','mainComplete','activeTask','completedTasks']
  if(Object.keys(value).some(key=>!keys.includes(key))||keys.some(key=>!(key in value)))return false
  if(value.version!==1||!isRegion(value.region)||!isWeather(value.weather)||!isFiniteNonNegativeInteger(value.weatherStep))return false
  const visited=value.visited
  if(!isUniqueArray<ExpeditionRegionId>(visited,REGION_IDS)||visited.length<1||!visited.includes(value.region))return false
  const observed=value.observed
  if(!isUniqueArray<ExpeditionSpeciesId>(observed,SPECIES_IDS))return false
  if(!observed.every(species=>visited.includes(expeditionSpeciesById(species).region)))return false
  const sideQuests=value.sideQuests
  if(!isUniqueArray<string>(sideQuests,SIDE_QUEST_IDS))return false
  for(const questId of sideQuests){
    const quest=EXPEDITION_SIDE_QUESTS.find(item=>item.id===questId)!
    if(!observed.includes(quest.species))return false
  }
  if(typeof value.mainComplete!=='boolean'||value.mainComplete!==surveyComplete(visited,observed))return false
  const completedTasks=value.completedTasks
  if(!isUniqueArray<string>(completedTasks,undefined,TASK_HISTORY_LIMIT)||
    !completedTasks.every(id=>/^scout-[a-z0-9-]+$/.test(id)&&id.length<=80))return false
  if(value.activeTask!==null){
    if(!isExpeditionTask(value.activeTask)||completedTasks.includes(value.activeTask.id))return false
  }
  return true
}

export function destinationsFrom(region:ExpeditionRegionId,weather:ExpeditionWeather):ExpeditionRegionId[]{
  const destinations:ExpeditionRegionId[]=[]
  for(const edge of EXPEDITION_EDGES){
    if(!edge.weather.includes(weather))continue
    if(edge.a===region&&!destinations.includes(edge.b))destinations.push(edge.b)
    if(edge.b===region&&!destinations.includes(edge.a))destinations.push(edge.a)
  }
  return destinations
}

export function travelExpedition(state:ExpeditionState,to:ExpeditionRegionId):{state:ExpeditionState;ok:boolean;error?:string}{
  if(!isExpeditionState(state))return {state,ok:false,error:'群岛探索状态无效。'}
  if(!isRegion(to))return {state:cloneState(state),ok:false,error:'未找到这个探索区域。'}
  if(to===state.region)return {state:cloneState(state),ok:false,error:`已经在${expeditionRegionById(to).name}。`}
  const edge=EXPEDITION_EDGES.find(item=>(item.a===state.region&&item.b===to)||(item.b===state.region&&item.a===to))
  if(!edge)return {state:cloneState(state),ok:false,error:'这里没有直达路线。'}
  if(!edge.weather.includes(state.weather)){
    return {state:cloneState(state),ok:false,error:`${expeditionWeatherById(state.weather).name}时这条路线走不通，等天气变化再试试。`}
  }
  const next=cloneState(state)
  next.region=to
  addUnique(next.visited,to)
  syncMainProgress(next)
  return {state:next,ok:true}
}

export function advanceExpeditionWeather(state:ExpeditionState):ExpeditionState{
  if(!isExpeditionState(state))throw new Error('invalid expedition state')
  const next=cloneState(state)
  const index=EXPEDITION_WEATHER_ORDER.indexOf(state.weather)
  next.weather=EXPEDITION_WEATHER_ORDER[(index+1)%EXPEDITION_WEATHER_ORDER.length]
  next.weatherStep+=1
  return syncMainProgress(next)
}

export function observeHere(state:ExpeditionState):{state:ExpeditionState;observed?:ExpeditionSpeciesId;error?:string}{
  if(!isExpeditionState(state))return {state,error:'群岛探索状态无效。'}
  const species=EXPEDITION_SPECIES.find(item=>item.region===state.region)
  if(!species)return {state:cloneState(state),error:`${expeditionRegionById(state.region).name}暂时没有新的恐龙踪迹。`}
  const next=cloneState(state)
  addUnique(next.observed,species.id)
  if(state.weather===species.idealWeather&&state.region===species.region){
    addMatchingSideQuest(next,species.id,species.region,species.idealWeather)
  }
  syncMainProgress(next)
  return {state:next,observed:species.id}
}

export function solveExpeditionTask(
  state:ExpeditionState,
  target:Pick<ExpeditionTask,'region'|'species'|'weather'>,
):ExpeditionStep[]|null{
  if(!isExpeditionState(state))return null
  if(!isRegion(target.region)||!isSpecies(target.species)||!isWeather(target.weather))return null
  const species=expeditionSpeciesById(target.species)
  if(species.region!==target.region||species.idealWeather!==target.weather)return null
  type Node={region:ExpeditionRegionId;weather:ExpeditionWeather;steps:ExpeditionStep[]}
  const queue:Node[]=[{region:state.region,weather:state.weather,steps:[]}]
  const seen=new Set<string>([`${state.region}|${state.weather}`])
  for(let cursor=0;cursor<queue.length;cursor++){
    const node=queue[cursor]
    if(node.region===target.region&&node.weather===target.weather)return [...node.steps]
    if(node.steps.length>=12)continue
    const nextWeather=EXPEDITION_WEATHER_ORDER[(EXPEDITION_WEATHER_ORDER.indexOf(node.weather)+1)%EXPEDITION_WEATHER_ORDER.length]
    const waitKey=`${node.region}|${nextWeather}`
    if(!seen.has(waitKey)){
      seen.add(waitKey)
      queue.push({region:node.region,weather:nextWeather,steps:[...node.steps,'wait']})
    }
    for(const destination of destinationsFrom(node.region,node.weather)){
      const travelKey=`${destination}|${node.weather}`
      if(seen.has(travelKey))continue
      seen.add(travelKey)
      queue.push({region:destination,weather:node.weather,steps:[...node.steps,`travel:${destination}`]})
    }
  }
  return null
}

export function assignRandomTask(state:ExpeditionState,seed:number):{state:ExpeditionState;task?:ExpeditionTask;error?:string}{
  if(!isExpeditionState(state))return {state,error:'群岛探索状态无效。'}
  if(state.activeTask)return {state:cloneState(state),error:'当前已有一份随机任务，请先完成或返回后再生成。'}
  if(!Number.isFinite(seed))return {state:cloneState(state),error:'随机任务种子无效。'}
  const safeSeed=Math.trunc(seed)>>>0
  const offset=(Math.imul(safeSeed^0x9e3779b9,2654435761)>>>0)%EXPEDITION_SPECIES.length
  for(let turn=0;turn<EXPEDITION_SPECIES.length;turn++){
    const species=EXPEDITION_SPECIES[(offset+turn)%EXPEDITION_SPECIES.length]
    const solution=solveExpeditionTask(state,{region:species.region,species:species.id,weather:species.idealWeather})
    if(!solution||solution.length<1||solution.length>12)continue
    let id=`scout-${safeSeed.toString(36)}-${species.id}`
    let suffix=2
    while(state.completedTasks.includes(id))id=`scout-${safeSeed.toString(36)}-${species.id}-${suffix++}`
    const region=expeditionRegionById(species.region)
    const weather=expeditionWeatherById(species.idealWeather)
    const task:ExpeditionTask={
      id,
      seed:safeSeed,
      region:species.region,
      species:species.id,
      weather:species.idealWeather,
      title:`${species.name}观察 · ${region.name}`,
      clue:`到${region.name}，等到${weather.name}，记录${species.name}的踪迹。${species.weatherClue}`,
      solution,
    }
    const next=cloneState(state)
    next.activeTask=task
    if(!isExpeditionState(next))return {state:cloneState(state),error:'生成的随机任务未通过可解性检查。'}
    return {state:next,task}
  }
  return {state:cloneState(state),error:'当前没有可验证的随机任务，请改变天气后再试。'}
}

export function completeExpeditionTask(state:ExpeditionState):{state:ExpeditionState;ok:boolean;error?:string;species?:ExpeditionSpeciesId}{
  if(!isExpeditionState(state))return {state,ok:false,error:'群岛探索状态无效。'}
  const task=state.activeTask
  if(!task)return {state:cloneState(state),ok:false,error:'当前没有进行中的随机任务。'}
  if(state.region!==task.region||state.weather!==task.weather){
    const needRegion=expeditionRegionById(task.region).name
    const needWeather=expeditionWeatherById(task.weather).name
    return {state:cloneState(state),ok:false,error:`还需要在${needWeather}时到达${needRegion}。`}
  }
  const next=cloneState(state)
  next.activeTask=null
  addUnique(next.observed,task.species)
  addUnique(next.completedTasks,task.id)
  if(next.completedTasks.length>TASK_HISTORY_LIMIT)next.completedTasks.splice(0,next.completedTasks.length-TASK_HISTORY_LIMIT)
  addMatchingSideQuest(next,task.species,task.region,task.weather)
  syncMainProgress(next)
  return {state:next,ok:true,species:task.species}
}
