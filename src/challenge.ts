export type ChallengeDimension='attention'|'observation'|'memory'|'logic'|'flexibility'|'creation'
export type ChallengeLevel='baby'|'observer'|'explorer'|'researcher'|'sage'|'master'
export type ChallengeId=
  |'grass-eyes'|'twin-patterns'|'guard-eggs'|'mystery-tracks'|'quiet-hunter'
  |'valley-echo'|'weather-changed'|'vanished-stones'|'forest-patrol'|'who-was-here'
export type ObservationStationId='parasaurolophus-watch'|'triceratops-watch'|'ankylosaurus-watch'
export type ChallengeActivityId=ChallengeId|ObservationStationId

export interface ChallengePreferences {
  level:ChallengeLevel
  locked:boolean
  byDimension:Partial<Record<ChallengeDimension,ChallengeLevel>>
}

export interface ChallengeRecord {
  id:string
  challengeId:ChallengeActivityId
  mode:'task'|'station'
  dimension:ChallengeDimension
  level:ChallengeLevel
  seed:number
  attempts:number
  hintStep:number
  independent:boolean
  durationMs:number
  at:string
}

export interface ChallengeProfile {
  preferences:ChallengePreferences
  history:ChallengeRecord[]
}

export interface ChallengeSceneItem {
  id:string
  icon:string
  label:string
  detail?:string
}

export interface ChallengeChoice {
  id:string
  icon:string
  label:string
  detail?:string
}

export interface ChallengeTask {
  id:ChallengeActivityId
  mode:'task'|'station'
  kind:'choice'|'memory'|'sequence'
  title:string
  goal:string
  prompt:string
  dimension:ChallengeDimension
  level:ChallengeLevel
  seed:number
  preview:ChallengeSceneItem[]
  after?:ChallengeSceneItem[]
  choices:ChallengeChoice[]
  answer:string
  sequence?:number[]
  tones?:number[]
  hints:string[]
  insight:string
}

export interface ChallengeLibraryEntry {
  id:ChallengeId
  title:string
  icon:string
  dimension:ChallengeDimension
  summary:string
}

export interface ObservationStationEntry {
  id:ObservationStationId
  title:string
  icon:string
  dimension:ChallengeDimension
  summary:string
}

export const CHALLENGE_HISTORY_LIMIT=40

export const CHALLENGE_LEVELS=[
  {id:'baby',label:'恐龙宝宝',rank:0,description:'从图形和单个线索开始。'},
  {id:'observer',label:'小小观察员',rank:1,description:'分辨相近图形和简单变化。'},
  {id:'explorer',label:'森林探险家',rank:2,description:'组合两条线索完成观察。'},
  {id:'researcher',label:'龙岛研究员',rank:3,description:'带着干扰信息核对线索。'},
  {id:'sage',label:'远古智者',rank:4,description:'记住更多细节并转换规则。'},
  {id:'master',label:'龙岛大师',rank:5,description:'在复杂变化中保持清晰。'},
] as const

export const CHALLENGE_DIMENSIONS=[
  {id:'attention',label:'专注',icon:'🌿'},
  {id:'observation',label:'观察',icon:'🔍'},
  {id:'memory',label:'记忆',icon:'🥚'},
  {id:'logic',label:'推理',icon:'🧩'},
  {id:'flexibility',label:'转换',icon:'🌦️'},
  {id:'creation',label:'创造',icon:'✨'},
] as const

export const CHALLENGE_LIBRARY:ChallengeLibraryEntry[]=[
  {id:'grass-eyes',title:'草丛里的眼睛',icon:'🌿',dimension:'attention',summary:'在相近草丛里持续寻找正确目标。'},
  {id:'twin-patterns',title:'找到双胞胎',icon:'🦋',dimension:'observation',summary:'对照局部花纹，找到完全相同的一片。'},
  {id:'guard-eggs',title:'守护恐龙蛋',icon:'🥚',dimension:'memory',summary:'记住蛋的位置，再在选择中恢复。'},
  {id:'mystery-tracks',title:'神秘足迹',icon:'👣',dimension:'attention',summary:'从混合痕迹中持续追踪同一种足迹。'},
  {id:'quiet-hunter',title:'安静的猎手',icon:'🍃',dimension:'flexibility',summary:'等到合适信号再行动，克制抢先选择。'},
  {id:'valley-echo',title:'山谷回声',icon:'🎵',dimension:'memory',summary:'记住声音顺序，并用图示重建。'},
  {id:'weather-changed',title:'天气变了',icon:'🌦️',dimension:'flexibility',summary:'发现规则变化，改用新的路线办法。'},
  {id:'vanished-stones',title:'消失的石头',icon:'🪨',dimension:'memory',summary:'比较前后变化，找出消失的位置。'},
  {id:'forest-patrol',title:'森林巡逻员',icon:'🧭',dimension:'observation',summary:'同时留意多个区域里的目标线索。'},
  {id:'who-was-here',title:'谁来过这里',icon:'🦕',dimension:'logic',summary:'把足迹、环境和行为合成一个判断。'},
]

export const OBSERVATION_STATIONS:ObservationStationEntry[]=[
  {id:'parasaurolophus-watch',title:'副栉龙瞭望台',icon:'🔭',dimension:'observation',summary:'安静观察副栉龙望向哪里，再选择调查方向。'},
  {id:'triceratops-watch',title:'三角龙照看台',icon:'🌿',dimension:'observation',summary:'留意三角龙如何守护幼崽，找到不会打扰它们的路。'},
  {id:'ankylosaurus-watch',title:'甲龙觅食台',icon:'🛡️',dimension:'observation',summary:'观察甲龙挑选草叶的规律，判断它下一步走向。'},
]

const LEVEL_IDS=new Set<ChallengeLevel>(CHALLENGE_LEVELS.map(level=>level.id))
const DIMENSION_IDS=new Set<ChallengeDimension>(CHALLENGE_DIMENSIONS.map(dimension=>dimension.id))
const TASK_IDS=new Set<ChallengeId>(CHALLENGE_LIBRARY.map(task=>task.id))
const STATION_IDS=new Set<ObservationStationId>(OBSERVATION_STATIONS.map(station=>station.id))
const TASK_BY_ID=new Map<ChallengeId,ChallengeLibraryEntry>(CHALLENGE_LIBRARY.map(task=>[task.id,task]))
const STATION_BY_ID=new Map<ObservationStationId,ObservationStationEntry>(OBSERVATION_STATIONS.map(station=>[station.id,station]))

function isRecord(value:unknown):value is Record<string,unknown>{
  return typeof value==='object'&&value!==null&&!Array.isArray(value)
}

function isLevel(value:unknown):value is ChallengeLevel{
  return typeof value==='string'&&LEVEL_IDS.has(value as ChallengeLevel)
}

function isDimension(value:unknown):value is ChallengeDimension{
  return typeof value==='string'&&DIMENSION_IDS.has(value as ChallengeDimension)
}

function isFiniteNonNegative(value:unknown):value is number{
  return typeof value==='number'&&Number.isFinite(value)&&value>=0
}

function activityDimension(id:ChallengeActivityId):ChallengeDimension|undefined{
  return TASK_BY_ID.get(id as ChallengeId)?.dimension??STATION_BY_ID.get(id as ObservationStationId)?.dimension
}

export function isChallengeRecord(value:unknown):value is ChallengeRecord{
  if(!isRecord(value))return false
  if(typeof value.id!=='string'||!value.id.trim()||value.id.length>80)return false
  if(typeof value.mode!=='string'||(value.mode!=='task'&&value.mode!=='station'))return false
  if(typeof value.challengeId!=='string')return false
  const id=value.challengeId as ChallengeActivityId
  if(value.mode==='task'&&!TASK_IDS.has(id as ChallengeId))return false
  if(value.mode==='station'&&!STATION_IDS.has(id as ObservationStationId))return false
  if(!isDimension(value.dimension)||activityDimension(id)!==value.dimension)return false
  if(!isLevel(value.level)||!Number.isInteger(value.seed))return false
  if(!Number.isInteger(value.attempts)||(value.attempts as number)<1||(value.attempts as number)>99)return false
  if(!Number.isInteger(value.hintStep)||(value.hintStep as number)<0||(value.hintStep as number)>3)return false
  if(typeof value.independent!=='boolean'||!isFiniteNonNegative(value.durationMs))return false
  return typeof value.at==='string'&&!Number.isNaN(Date.parse(value.at))
}

export function isChallengeProfile(value:unknown):value is ChallengeProfile{
  if(!isRecord(value)||!isRecord(value.preferences)||!Array.isArray(value.history))return false
  const preferences=value.preferences
  if(!isLevel(preferences.level)||typeof preferences.locked!=='boolean'||!isRecord(preferences.byDimension))return false
  if(Object.keys(preferences).some(key=>!['level','locked','byDimension'].includes(key)))return false
  for(const [dimension,level] of Object.entries(preferences.byDimension)){
    if(!isDimension(dimension)||!isLevel(level))return false
  }
  if(value.history.length>CHALLENGE_HISTORY_LIMIT||!value.history.every(isChallengeRecord))return false
  return new Set(value.history.map(record=>(record as ChallengeRecord).id)).size===value.history.length
}

function cloneProfile(profile:ChallengeProfile):ChallengeProfile{
  return {
    preferences:{
      level:profile.preferences.level,
      locked:profile.preferences.locked,
      byDimension:{...profile.preferences.byDimension},
    },
    history:profile.history.map(record=>({...record})),
  }
}

export function createChallengeProfile():ChallengeProfile{
  return {preferences:{level:'explorer',locked:false,byDimension:{}},history:[]}
}

export function effectiveChallengeLevel(preferences:ChallengePreferences,dimension:ChallengeDimension):ChallengeLevel{
  return preferences.byDimension[dimension]??preferences.level
}

function levelRank(level:ChallengeLevel):number{
  return CHALLENGE_LEVELS.find(item=>item.id===level)?.rank??0
}

function levelFromRank(rank:number):ChallengeLevel{
  const bounded=Math.max(0,Math.min(CHALLENGE_LEVELS.length-1,rank))
  return CHALLENGE_LEVELS.find(level=>level.rank===bounded)!.id
}

function needsMoreHelp(record:ChallengeRecord):boolean{
  return record.hintStep>=2||record.attempts>=3
}

export function recordChallenge(
  profile:ChallengeProfile,
  record:ChallengeRecord,
):{profile:ChallengeProfile;adjusted:boolean;nextLevel:ChallengeLevel}{
  if(!isChallengeProfile(profile))throw new Error('invalid challenge profile')
  if(!isChallengeRecord(record))throw new Error('invalid challenge record')
  const next=cloneProfile(profile)
  const current=effectiveChallengeLevel(next.preferences,record.dimension)
  if(next.history.some(item=>item.id===record.id))return {profile:next,adjusted:false,nextLevel:current}
  next.history.push({...record})
  if(next.history.length>CHALLENGE_HISTORY_LIMIT)next.history.splice(0,next.history.length-CHALLENGE_HISTORY_LIMIT)
  if(record.mode==='station'||next.preferences.locked)return {profile:next,adjusted:false,nextLevel:current}
  const recent=next.history.filter(item=>item.mode==='task'&&item.dimension===record.dimension).slice(-2)
  let target=levelRank(current)
  if(record.independent)target++
  else if(recent.length===2&&recent.every(needsMoreHelp))target--
  const recommended=levelFromRank(target)
  if(recommended===current)return {profile:next,adjusted:false,nextLevel:current}
  next.preferences.byDimension[record.dimension]=recommended
  return {profile:next,adjusted:true,nextLevel:recommended}
}

function normalizeSeed(seed:number):number{
  return Number.isFinite(seed)?Math.trunc(seed)>>>0:0
}

function hashText(text:string):number{
  let hash=2166136261
  for(let index=0;index<text.length;index++)hash=Math.imul(hash^text.charCodeAt(index),16777619)
  return hash>>>0
}

function randomFor(id:string,level:number,seed:number):()=>number{
  let state=(hashText(`${id}:${level}`)^normalizeSeed(seed))>>>0
  return ()=>{
    state+=0x6D2B79F5
    let value=state
    value=Math.imul(value^value>>>15,value|1)
    value^=value+Math.imul(value^value>>>7,value|61)
    return ((value^value>>>14)>>>0)/4294967296
  }
}

function randomInt(random:()=>number,max:number):number{
  return Math.floor(random()*max)
}

function shuffled<T>(values:readonly T[],random:()=>number):T[]{
  const copy=[...values]
  for(let index=copy.length-1;index>0;index--){
    const swap=randomInt(random,index+1)
    ;[copy[index],copy[swap]]=[copy[swap],copy[index]]
  }
  return copy
}

function sample<T>(values:readonly T[],count:number,random:()=>number):T[]{
  return shuffled(values,random).slice(0,Math.min(count,values.length))
}

interface TaskBase {
  id:ChallengeId
  title:string
  dimension:ChallengeDimension
  icon:string
}

function baseFor(id:ChallengeId):TaskBase{
  const task=TASK_BY_ID.get(id)
  if(!task)throw new Error(`unknown challenge ${id}`)
  return {id:task.id,title:task.title,dimension:task.dimension,icon:task.icon}
}

function task(
  id:ChallengeId,
  level:ChallengeLevel,
  seed:number,
  value:Omit<ChallengeTask,'id'|'mode'|'title'|'dimension'|'level'|'seed'>,
):ChallengeTask{
  const base=baseFor(id)
  return {id:base.id,mode:'task',title:base.title,dimension:base.dimension,level,seed,...value}
}

function grassEyes(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('grass-eyes',rank,seed)
  const targets=['🐸','🦋','🦎','🐌']
  const target=targets[randomInt(random,targets.length)]
  const distractors=['🍃','🌼','🪨','🦗'].concat(targets.filter(icon=>icon!==target))
  const total=3+rank*2
  const items=[target,...Array.from({length:total-1},(_,index)=>distractors[(index+randomInt(random,distractors.length))%distractors.length])]
  const preview=shuffled(items,random).map((icon,index)=>({id:`grass-${index+1}`,icon,label:`草丛 ${index+1}`}))
  const targetItem=preview.find(item=>item.icon===target)!
  const picked=shuffled([targetItem,...sample(preview.filter(item=>item!==targetItem),Math.min(4,preview.length-1),random)],random)
  const choices=picked.map(item=>({id:`pick-${item.id}`,icon:item.icon,label:item.label}))
  return task('grass-eyes',level,seed,{
    kind:'choice',goal:`样本是 ${target}。`,prompt:'在草丛里找出和样本一样的目标。',preview,
    choices,answer:`pick-${targetItem.id}`,
    hints:['先看清样本的轮廓和颜色。','逐个比较，不被旁边的草叶和石头分心。','目标就在选项里，留意和样本一样的图标。'],
    insight:'先记牢目标特征，再逐项排除相近的干扰。',
  })
}

function twinPatterns(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('twin-patterns',rank,seed)
  const symbols=['●','▲','◆','✚','★','☾']
  const length=2+rank
  const pattern=Array.from({length},(_,index)=>symbols[randomInt(random,Math.min(symbols.length,3+Math.ceil(rank/2)))])
  const variant=(position:number)=>{
    const copy=[...pattern]
    const options=symbols.filter(symbol=>symbol!==copy[position])
    copy[position]=options[randomInt(random,options.length)]
    return copy
  }
  const first=variant(0),second=variant(length-1)
  const candidates=shuffled([pattern,first,second],random)
  const preview=[{id:'pattern-sample',icon:pattern.join(''),label:'样本花纹'}]
  const choices=candidates.map((candidate,index)=>({id:`pattern-${index+1}`,icon:candidate.join(''),label:`候选 ${String.fromCharCode(65+index)}`}))
  const correctIndex=candidates.findIndex(candidate=>candidate.every((symbol,index)=>symbol===pattern[index]))
  return task('twin-patterns',level,seed,{
    kind:'choice',goal:'找出和样本完全相同的花纹。',prompt:'从候选花纹里选出正确的一片。',preview,
    choices,answer:`pattern-${correctIndex+1}`,
    hints:['从第一个符号开始，按顺序比较。','注意每个位置的颜色和形状都要相同。','只有一个候选从头到尾都和样本一致。'],
    insight:'把图案拆成位置，再逐个核对细节。',
  })
}

function guardEggs(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('guard-eggs',rank,seed)
  const eggCount=2+rank
  const slots=8
  const occupied=shuffled(Array.from({length:slots},(_,index)=>index),random).slice(0,eggCount)
  const missing=occupied[randomInt(random,occupied.length)]
  const toCards=(removed:number|null):ChallengeSceneItem[]=>Array.from({length:slots},(_,index)=>({
    id:`nest-${index+1}`,icon:occupied.includes(index)&&index!==removed?'🥚':'🌿',label:`第 ${index+1} 个草窝`,
  }))
  const extras=shuffled(Array.from({length:slots},(_,index)=>index).filter(index=>!occupied.includes(index)),random).slice(0,2)
  const optionSlots=shuffled([...occupied,...extras],random)
  return task('guard-eggs',level,seed,{
    kind:'memory',goal:'记住哪些草窝里有蛋。',prompt:'看清楚后点“我记住了”，再找出消失的那一枚。',
    preview:toCards(null),after:toCards(missing),
    choices:optionSlots.map(index=>({id:`missing-${index+1}`,icon:'🪨',label:`第 ${index+1} 个草窝`})),
    answer:`missing-${missing+1}`,
    hints:['先记住有蛋的草窝在哪几格。','比较前后两张图，只少了一枚蛋。','想一想刚才哪些位置有蛋但后来空了出来。'],
    insight:'把位置当作线索，前后对照就能找到变化。',
  })
}

function mysteryTracks(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('mystery-tracks',rank,seed)
  const target=random()<.5?'🦶':'🐾'
  const other=target==='🦶'?'🐾':'🦶'
  const length=2+rank
  const paths=[
    Array.from({length},()=>target).join(''),
    Array.from({length},(_,index)=>index%2===0?target:other).join(''),
    Array.from({length},(_,index)=>index===length-1?other:target).join(''),
  ]
  if(paths[1]===paths[2])paths[2]=other.repeat(length)
  const order=shuffled([0,1,2],random)
  const preview=order.map((pathIndex,index)=>({id:`path-${pathIndex+1}`,icon:paths[pathIndex],label:`小路 ${String.fromCharCode(65+index)}`}))
  return task('mystery-tracks',level,seed,{
    kind:'choice',goal:`目标足迹是 ${target}。`,prompt:'哪条小路从头到尾都是同一种目标足迹？',preview,
    choices:preview.map(item=>({id:`track-${item.id}`,icon:item.icon,label:item.label})),answer:'track-path-1',
    hints:['从第一条路径的第一个脚印开始看。','相邻的足迹要连续相同，不能夹进另一种。','目标足迹是题干里的那一个，整条路都应是它。'],
    insight:'持续追踪同一种特征，比只看第一格更可靠。',
  })
}

function quietHunter(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('quiet-hunter',rank,seed)
  const count=2+rank
  const lastCalm=random()<.5
  const signals=Array.from({length:count},(_,index)=>index===count-1?lastCalm:random()<.5)
  const preview=signals.map((calm,index)=>({id:`signal-${index+1}`,icon:calm?'🍃':'🌬️',label:`第 ${index+1} 刻·${calm?'草叶安静':'风还在吹'}`}))
  const choices=[
    {id:'quiet-wait',icon:'⏳',label:'再安静等一刻'},
    {id:'quiet-move',icon:'👣',label:'轻轻向前走'},
    {id:'quiet-call',icon:'📣',label:'大声叫同伴'},
  ]
  return task('quiet-hunter',level,seed,{
    kind:'choice',goal:'只有最后一刻草叶安静时，才能悄悄前进。',prompt:'看清每一次风的变化，现在该选哪一个动作？',preview,
    choices,answer:lastCalm?'quiet-move':'quiet-wait',
    hints:['不要只看前面的风，要留意最后一张卡。','风还在吹时先等待；草叶安静时才行动。','规则说的是最后一刻，不是最早的一刻。'],
    insight:'先确认信号，再决定行动，能避免抢先。',
  })
}

function valleyEcho(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('valley-echo',rank,seed)
  const length=2+rank
  const sequence=Array.from({length},()=>randomInt(random,3))
  const altered=(position:number)=>{
    const copy=[...sequence]
    copy[position]=(copy[position]+1+randomInt(random,2))%3
    return copy
  }
  const candidates=shuffled([sequence,altered(0),altered(length-1)],random)
  const symbols=['●','▲','◆']
  const renderCandidate=(candidate:number[])=>candidate.map(value=>symbols[value]).join('')
  const correctIndex=candidates.findIndex(candidate=>candidate.every((value,index)=>value===sequence[index]))
  return task('valley-echo',level,seed,{
    kind:'sequence',goal:'先听山谷回声，再选出相同的图示顺序。',prompt:'点“播放回声”认真听，然后选择顺序。',
    preview:[
      {id:'note-0',icon:'●',label:'低音'},
      {id:'note-1',icon:'▲',label:'中音'},
      {id:'note-2',icon:'◆',label:'高音'},
    ],
    choices:candidates.map((candidate,index)=>({id:`echo-${index+1}`,icon:renderCandidate(candidate),label:`回声 ${String.fromCharCode(65+index)}`})),
    answer:`echo-${correctIndex+1}`,sequence,tones:[330,440,554],
    hints:['先听清第一个声音，再听后面的顺序。','把声音对应的符号在脑中排成一列。','三个候选只有一组从头到尾都相同。'],
    insight:'把听到的顺序变成符号，短暂记忆就能保持更久。',
  })
}

function weatherChanged(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('weather-changed',rank,seed)
  const length=2+rank
  const states=[
    {icon:'☀️',label:'晴天·走太阳路'},
    {icon:'🌧️',label:'下雨·走溪边路'},
    {icon:'🌬️',label:'大风·走石墙路'},
  ]
  const sequence=Array.from({length},(_,index)=>index===length-1?randomInt(random,3):randomInt(random,3))
  const last=states[sequence.at(-1)!]
  const preview=sequence.map((value,index)=>({id:`weather-${index+1}`,icon:states[value].icon,label:`第 ${index+1} 张·${states[value].label}`}))
  const choices=[
    {id:'weather-sun',icon:'☀️',label:'走太阳路'},
    {id:'weather-rain',icon:'🌧️',label:'走溪边路'},
    {id:'weather-wind',icon:'🌬️',label:'走石墙路'},
  ]
  const answer=['weather-sun','weather-rain','weather-wind'][sequence.at(-1)!]
  return task('weather-changed',level,seed,{
    kind:'choice',goal:'天气会改变可走的路线，要用最后一条规则。',prompt:`刚才的天气变成了“${last.label}”，现在该走哪条路？`,preview,
    choices,answer,
    hints:['前面的天气卡只表示变化的经过。','真正决定现在路线的是最后一张天气卡。','看清最后一刻的天气图标，再选对应道路。'],
    insight:'规则变化时，及时更新判断比背住旧答案更重要。',
  })
}

function vanishedStones(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('vanished-stones',rank,seed)
  const gridSize=3+rank
  const occupied=shuffled(Array.from({length:gridSize},(_,index)=>index),random).slice(0,3)
  const missing=occupied[randomInt(random,occupied.length)]
  const cards=(removed:number|null):ChallengeSceneItem[]=>Array.from({length:gridSize},(_,index)=>({
    id:`stone-${index+1}`,icon:occupied.includes(index)&&index!==removed?'🪨':'·',label:`第 ${index+1} 格`,
  }))
  const empty=shuffled(Array.from({length:gridSize},(_,index)=>index).filter(index=>!occupied.includes(index)),random)
  const optionSlots=shuffled([...occupied,...empty.slice(0,1)],random)
  return task('vanished-stones',level,seed,{
    kind:'memory',goal:'记住石头原来在哪几格。',prompt:'点“我记住了”后，找出消失的那块石头。',
    preview:cards(null),after:cards(missing),
    choices:optionSlots.map(index=>({id:`vanish-${index+1}`,icon:'🪨',label:`第 ${index+1} 格`})),
    answer:`vanish-${missing+1}`,
    hints:['看前面的图，留意哪些格子有石头。','后面一张图只是少了一个石头，其他位置没动。','选那个“刚才有、现在没有”的格子。'],
    insight:'比较前后状态，能发现只改变的小位置。',
  })
}

function forestPatrol(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('forest-patrol',rank,seed)
  const regionCount=3+rank
  const patterns=['👣💧🌿','👣🍃🪨','💧🌿🪨','🍃🌿🪨','👣👣🍃','💧💧🌿','🌿🪨🌿','🍃🪨🍃']
  const regions=shuffled(patterns.slice(0,regionCount),random)
  const correct=regions.findIndex(pattern=>pattern.includes('👣')&&pattern.includes('💧'))
  const preview=regions.map((icon,index)=>({id:`region-${index+1}`,icon,label:`区域 ${index+1}`}))
  return task('forest-patrol',level,seed,{
    kind:'choice',goal:'巡逻时同时留意脚印和水珠。',prompt:'哪片区域同时出现了脚印和水珠？',preview,
    choices:preview.map(item=>({id:`patrol-${item.id}`,icon:item.icon,label:item.label})),
    answer:`patrol-region-${correct+1}`,
    hints:['每个区域都要看完整，别停在第一个图标。','正确区域必须同时有两类线索：脚印和水珠。','少一类线索的区域可以先排除。'],
    insight:'巡逻时需要同时追踪多个目标，并把它们合在一起。',
  })
}

const VISITOR_CLUES:Record<'dodo'|'triceratops'|'ankylosaurus',{icon:string;label:string}[]>={
  dodo:[
    {icon:'👣',label:'小小的三趾印'},
    {icon:'🌿',label:'嫩叶边有细小齿痕'},
    {icon:'🪨',label:'石头旁有短尾巴拖痕'},
    {icon:'🤝',label:'总跟着同伴一起走'},
    {icon:'✨',label:'停下看了漂亮的石头'},
    {icon:'😄',label:'听见伙伴叫声就加快脚步'},
    {icon:'🌱',label:'只踩倒低矮嫩草'},
  ],
  triceratops:[
    {icon:'👣',label:'粗壮的三趾印'},
    {icon:'🌿',label:'宽叶被喙状嘴咬断'},
    {icon:'🛡️',label:'树干旁有大头盾擦痕'},
    {icon:'🐣',label:'一直挡在幼崽外侧'},
    {icon:'🔊',label:'远处传来低沉的叫声'},
    {icon:'🚧',label:'小心绕开了小窝'},
    {icon:'🍃',label:'压弯了一片高蕨叶'},
  ],
  ankylosaurus:[
    {icon:'🛡️',label:'地面留有骨甲擦痕'},
    {icon:'🔨',label:'树根旁有尾锤敲出的坑'},
    {icon:'🌿',label:'低矮草丛被压平'},
    {icon:'🐢',label:'脚印间隔短，走得很慢'},
    {icon:'🌱',label:'只吃了贴地的嫩草'},
    {icon:'🪨',label:'一路朝岩石边挪动'},
    {icon:'🍃',label:'叶子背面沾着干土'},
  ],
}

function whoWasHere(level:ChallengeLevel,seed:number,rank:number):ChallengeTask{
  const random=randomFor('who-was-here',rank,seed)
  const visitors=[
    {id:'dodo',icon:'🦕',label:'豆豆（三角龙幼崽）'},
    {id:'triceratops',icon:'🌿',label:'成年三角龙'},
    {id:'ankylosaurus',icon:'🛡️',label:'米粒（甲龙）'},
  ] as const
  const visitor=visitors[randomInt(random,visitors.length)]
  const clueCount=2+rank
  const clues=sample(VISITOR_CLUES[visitor.id],clueCount,random)
  const preview=clues.map((clue,index)=>({id:`clue-${index+1}`,...clue}))
  const choices=shuffled(visitors,random).map(item=>({id:`visitor-${item.id}`,icon:item.icon,label:item.label}))
  return task('who-was-here',level,seed,{
    kind:'choice',goal:'把每条线索放到一起，判断是谁来过。',prompt:'这些痕迹共同指向哪一位恐龙朋友？',preview,
    choices,answer:`visitor-${visitor.id}`,
    hints:['先分清哪些线索在说外形，哪些在说行为。','把脚印、食物和移动方式放在一起看。','只有一个候选符合全部线索，不要只凭一个线索决定。'],
    insight:'一次看一条线索容易猜错，组合信息才能形成判断。',
  })
}

export function buildChallengeTask(id:ChallengeId,level:ChallengeLevel,seed:number):ChallengeTask{
  if(!TASK_IDS.has(id))throw new Error(`unknown challenge ${id}`)
  if(!isLevel(level))throw new Error(`unknown challenge level ${level}`)
  const rank=levelRank(level)
  switch(id){
    case 'grass-eyes':return grassEyes(level,seed,rank)
    case 'twin-patterns':return twinPatterns(level,seed,rank)
    case 'guard-eggs':return guardEggs(level,seed,rank)
    case 'mystery-tracks':return mysteryTracks(level,seed,rank)
    case 'quiet-hunter':return quietHunter(level,seed,rank)
    case 'valley-echo':return valleyEcho(level,seed,rank)
    case 'weather-changed':return weatherChanged(level,seed,rank)
    case 'vanished-stones':return vanishedStones(level,seed,rank)
    case 'forest-patrol':return forestPatrol(level,seed,rank)
    case 'who-was-here':return whoWasHere(level,seed,rank)
  }
}

const STATION_SCENARIOS:Record<ObservationStationId,{
  goal:string
  prompt:string
  observations:{icon:string;label:string}[]
  choices:ChallengeChoice[]
  answer:string
  hints:string[]
  insight:string
}>={
  'parasaurolophus-watch':{
    goal:'安静观察副栉龙的视线和周围痕迹，再选择调查方向。',
    prompt:'看不打扰副栉龙的情况下，下一步应该做什么？',
    observations:[
      {icon:'👀',label:'副栉龙三次望向森林北边'},
      {icon:'📣',label:'北边传来低沉的叫声'},
      {icon:'🌿',label:'北边泥地有新折的嫩枝'},
      {icon:'🐾',label:'北边泥地上留着浅浅脚印'},
      {icon:'🌬️',label:'南边的草被风吹弯'},
      {icon:'🌞',label:'太阳升高了一些'},
    ],
    choices:[
      {id:'par-relief',icon:'🔭',label:'绕到侧面，去北边安静查看泥地'},
      {id:'par-walk',icon:'🏃',label:'从正面跑过去，让副栉龙让路'},
      {id:'par-wait',icon:'⛺',label:'什么也不看，留在原地一整天'},
    ],
    answer:'par-relief',
    hints:['先看副栉龙把注意力放在哪一边。','把视线、声音和泥地线索放在一起。','靠近时保持安静，别挡住它和环境。'],
    insight:'连续观察行为与痕迹，可以决定更友善的调查方向。',
  },
  'triceratops-watch':{
    goal:'观察三角龙如何守护幼崽，找到不会打扰它们的路。',
    prompt:'哪一种做法最像安静的观察员？',
    observations:[
      {icon:'🌿',label:'成年三角龙站在幼崽和小路之间'},
      {icon:'🐣',label:'它轻轻把幼崽推向树荫'},
      {icon:'👂',label:'它转向远处的声音后停下脚步'},
      {icon:'🍃',label:'它咬断了路边的宽叶'},
      {icon:'🌞',label:'幼崽在树荫下慢慢休息'},
      {icon:'🪨',label:'远处的石头滚了一下'},
    ],
    choices:[
      {id:'tri-edge',icon:'🔭',label:'退到路边安静观看，不挡住幼崽'},
      {id:'tri-middle',icon:'🏃',label:'从它们中间穿过去'},
      {id:'tri-call',icon:'📣',label:'大声叫它们靠近一点'},
    ],
    answer:'tri-edge',
    hints:['成年三角龙正站在幼崽外侧。','离远一点、走侧面，不要改变它们的路线。','动作越慢、声音越小，越不容易打扰它们。'],
    insight:'观察保护行为时，给动物留出空间本身就是重要线索。',
  },
  'ankylosaurus-watch':{
    goal:'观察甲龙挑选草叶的规律，判断它接下来会去哪里。',
    prompt:'根据这些安静的观察，甲龙下一步最可能走向哪里？',
    observations:[
      {icon:'🌱',label:'甲龙绕过了高高的硬叶草'},
      {icon:'🌿',label:'它停在贴地的嫩草旁慢慢吃'},
      {icon:'🪨',label:'石缝里长着一片柔软的新叶'},
      {icon:'🌳',label:'树荫下有一小片潮湿草地'},
      {icon:'🦋',label:'蝴蝶飞过时它没有追赶'},
      {icon:'☀️',label:'阳光照在空石头上，甲龙没有靠近'},
    ],
    choices:[
      {id:'ank-soft',icon:'🪨',label:'去有嫩草遮荫的石缝边等候'},
      {id:'ank-chase',icon:'📣',label:'跑到它身后催它快走'},
      {id:'ank-hard',icon:'🌵',label:'把它赶到只有硬草的空地'},
    ],
    answer:'ank-soft',
    hints:['甲龙反复选择了什么样的草？','把嫩草、树荫和石缝三条线索放在一起。','最合适的下一步是提前到下一处合适的觅食点安静观察。'],
    insight:'不追赶动物，只根据它已表现出的选择预测下一步。',
  },
}

export function buildObservationStation(id:ObservationStationId,level:ChallengeLevel,seed:number):ChallengeTask{
  if(!STATION_IDS.has(id))throw new Error(`unknown observation station ${id}`)
  if(!isLevel(level))throw new Error(`unknown challenge level ${level}`)
  const station=STATION_BY_ID.get(id)!
  const scenario=STATION_SCENARIOS[id]
  const random=randomFor(id,levelRank(level),seed)
  const count=2+levelRank(level)
  const head=scenario.observations.slice(0,2)
  const rest=sample(scenario.observations.slice(2),count-2,random)
  const observations=[...head,...rest]
  return {
    id:station.id,mode:'station',kind:'choice',title:station.title,goal:scenario.goal,prompt:scenario.prompt,
    dimension:station.dimension,level,seed:normalizeSeed(seed),
    preview:observations.map((item,index)=>({id:`observe-${index+1}`,...item})),
    choices:scenario.choices.map(choice=>({...choice})),answer:scenario.answer,
    hints:scenario.hints,insight:scenario.insight,
  }
}
