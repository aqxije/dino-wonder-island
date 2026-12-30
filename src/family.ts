import type { Crossing, Difficulty, SavedGame, Stage, Track } from './adventure'
import {
  ACTION_GAMES,
  ACTION_GAME_ROUND_COUNT,
  createActionProgress,
  readActionProgress,
  recordActionRoundProgress,
  type ActionGameId,
  type ActionProgressState,
} from './action'
import {
  createChallengeProfile,
  isChallengeProfile,
  type ChallengeProfile,
} from './challenge'
import {
  isCreationLevel,
  validateCreation,
  type CreationLevel,
  type CreationTile,
} from './creator'
import { ROLE_IDS, type Player, type Role } from './roles'
import {
  GAMEHALL_GAMES,
  GAMEHALL_ROUND_COUNT,
  createGamehallProgress,
  readGamehallProgress,
  recordGamehallRoundProgress,
  type GamehallGameId,
  type GamehallProgressState,
} from './gamehall'
import {
  createRoutineSettings,
  isRoutineSettings,
  type RoutineSettings,
} from './routine'
import {
  EXPEDITION_SPECIES,
  createExpedition,
  isExpeditionState,
  type ExpeditionSpeciesId,
  type ExpeditionState,
} from './world'
import {
  TRIAL_ROUND_COUNT,
  TRIALS,
  createTrialProgress,
  isTrialProgressState,
  recordTrialRoundProgress,
  type TrialId,
  type TrialProgressState,
  type TrialStats,
} from './trials'

export const FAMILY_STORAGE_KEY='dino-wonder-island-family-v2'
export const LEGACY_ADVENTURE_KEY='dino-wonder-island-save-v1'
export const LEGACY_BACKUP_KEY='dino-wonder-island-legacy-v1-backup'
export const PREIMPORT_BACKUP_KEY='dino-wonder-island-preimport-v2'

export type ProfileKind='child'|'adult'
export type ProfileColor='sun'|'leaf'|'sky'|'rose'
export type EggState='locked'|'ready'|'hatched'

export interface Profile {
  id:string
  name:string
  kind:ProfileKind
  symbol:string
  color:ProfileColor
  badges:string[]
  challenge:ChallengeProfile
}

type StoredProfile=Omit<Profile,'challenge'>&{challenge?:ChallengeProfile}

export interface Companion {
  id:'dodo'|'ankylosaurus'
  name:string
  level:number
  xp:number
  skills:string[]
}

export interface AlbumEntry {
  id:string
  icon:string
  title:string
  detail:string
  date:string
}

export interface FamilyWorld {
  milestones:string[]
  badges:string[]
  discovered:string[]
  album:AlbumEntry[]
  companions:Companion[]
  egg:EggState
  expedition:ExpeditionState
  creations:CreationLevel[]
  trials:TrialProgressState
  gamehall:GamehallProgressState
  action:ActionProgressState
}

export interface AdventureSettings {
  quality?:string
  sound?:boolean
  focus?:boolean
}

export interface AdventureData extends SavedGame {
  revision?:string
  positions?:number[][]
  settings?:AdventureSettings
}

export interface FamilyState {
  version:2
  world:FamilyWorld
  profiles:Profile[]
  activeProfileId:string
  adventure:AdventureData|null
  routine:RoutineSettings
}

export interface GrowthEvent {
  id:string
  icon:string
  title:string
  detail:string
}

export interface AdventureSummary {
  profileId?:string
  coop:boolean
  badges:string[]
  completed:Crossing[]
}

export interface FamilyBackup {
  format:'dino-wonder-island-backup'
  version:2
  exportedAt:string
  data:FamilyState
}

export interface CompendiumEntry {
  id:'dodo'|'triceratops'|'ankylosaurus'|ExpeditionSpeciesId
  icon:string
  title:string
  category:string
  fact:string
  fantasy:string
  unlock:string
}

export interface CampFacility {
  id:'campfire'|'dodo-nest'|'hatch-garden'|'friends-corner'
  icon:string
  name:string
  requirement:string
  effect:string
}

export const COMPENDIUM_ENTRIES:CompendiumEntry[]=[
  {
    id:'dodo',
    icon:'🦕',
    title:'豆豆 · 幼年三角龙',
    category:'恐龙朋友',
    fact:'三角龙生活在白垩纪晚期，是植食恐龙。它们有大头盾和角，走路时四肢着地，前肢比后肢短。',
    fantasy:'奇迹龙岛上的豆豆喜欢漂亮石头，会跟着朋友行动，也会帮忙推小障碍。',
    unlock:'初次见面',
  },
  {
    id:'triceratops',
    icon:'🌿',
    title:'成年三角龙',
    category:'家族伙伴',
    fact:'成年三角龙体型粗壮，喙状嘴适合咬断植物。头盾和角是它们最醒目的外形特征。',
    fantasy:'岛上的成年三角龙会照看幼崽，并用叫声和家人保持联系。',
    unlock:'完成《豆豆回家》',
  },
  {
    id:'ankylosaurus',
    icon:'🛡️',
    title:'米粒 · 甲龙宝宝',
    category:'孵化伙伴',
    fact:'甲龙生活在白垩纪晚期，是植食恐龙。它背上覆盖骨质甲板，尾巴末端有骨质尾锤。',
    fantasy:'奇迹龙岛上的甲龙宝宝喜欢观察草叶和石头，长大后能保护同伴。',
    unlock:'完成营地孵化',
  },
  ...EXPEDITION_SPECIES.map(species=>({
    id:species.id,
    icon:species.icon,
    title:species.name,
    category:species.category,
    fact:species.fact,
    fantasy:species.fantasy,
    unlock:species.unlock,
  })),
]

export const CAMP_FACILITIES:CampFacility[]=[
  {id:'campfire',icon:'🔥',name:'暖光营火',requirement:'初次到达营地',effect:'照亮萌芽营地，也是大家集合的地方。'},
  {id:'dodo-nest',icon:'🌙',name:'豆豆的小窝',requirement:'完成《豆豆回家》',effect:'豆豆有了安心休息的小窝，成长手册开始记录它的本领。'},
  {id:'hatch-garden',icon:'🥚',name:'孵化草圃',requirement:'把发现的蛋带回营地',effect:'用观察到的环境线索照顾新蛋，不需要等待现实时间。'},
  {id:'friends-corner',icon:'🏡',name:'伙伴小院',requirement:'孵化米粒',effect:'米粒住进小院，图鉴和营地相册都会留下它的故事。'},
]

const PROFILE_COLORS:ProfileColor[]=['sun','leaf','sky','rose']
const PROFILE_SYMBOLS:Record<ProfileKind,string[]>={child:['🧒','🌟','🦕'],adult:['🧭','🌿','☀️']}
const MILESTONE_IDS=new Set([
  'first-camp','chapter-dodo-home','route-bridge','route-stones','team-coop','hatch-ankylosaurus','island-survey',
  'trial-fossil','trial-rescue','trial-ecology',
])
const MILESTONE_XP:Record<string,number>={
  'first-camp':10,
  'chapter-dodo-home':50,
  'route-bridge':10,
  'route-stones':10,
  'team-coop':10,
  'hatch-ankylosaurus':20,
  'island-survey':20,
  'trial-fossil':10,
  'trial-rescue':10,
  'trial-ecology':10,
}
const ALBUM_IDS=new Set([
  'first-camp','chapter-dodo-home','route-bridge','route-stones','team-coop','hatch-ankylosaurus','island-survey',
  'trial-fossil','trial-rescue','trial-ecology',
])
const DISCOVERY_IDS=[
  'dodo','triceratops','ankylosaurus',
  ...EXPEDITION_SPECIES.map(species=>species.id),
]
const STAGES:Stage[]=['camp','trail','build','crossing','arrived','reunion','returned']
const DIFFICULTIES:Difficulty[]=['easy','normal','advanced']
const TRACKS:Track[]=['三趾印','圆脚印']
const CROSSINGS:Crossing[]=['bridge','stones']
const BOARDS=['sun','moon','leaf','split']
const PLAYERS:Player[]=['child','parent']
const PROFILE_KINDS:ProfileKind[]=['child','adult']
export const ADVENTURE_BADGES=[
  '森林访客','小小领航员','小小工程师','最佳搭档','奇思妙想',
  '合作小队','小小队长','记忆达人','火眼金睛','小小探险家',
] as const

const TRIAL_AWARDS:Record<TrialId,{
  icon:string
  title:string
  detail:string
  badge:string
  skill:string
  xp:number
}>={
  fossil:{
    icon:'🦴',
    title:'化石复原',
    detail:'你把头骨、脊柱、四肢和尾骨连成完整骨架，也看清了方向线索。',
    badge:'化石复原师',
    skill:'观察连接',
    xp:10,
  },
  rescue:{
    icon:'🛟',
    title:'森林救援',
    detail:'你让豆豆和米粒分工配合，把遇到困难的小恐龙安全带回。',
    badge:'救援搭档',
    skill:'协作救援',
    xp:10,
  },
  ecology:{
    icon:'🌿',
    title:'潮汐生态员',
    detail:'你按食物、水和栖息空间安排了恐龙，让浅湾重新安静下来。',
    badge:'生态管家',
    skill:'平衡照料',
    xp:10,
  },
}

function trialRewardsConsistent(world:Record<string,unknown>):boolean{
  const trials=world.trials===undefined
    ?createTrialProgress()
    :world.trials as TrialProgressState
  const milestones=world.milestones as string[]
  const badges=world.badges as string[]
  const album=world.album as AlbumEntry[]
  const dodo=(world.companions as Companion[]).find(companion=>companion.id==='dodo')!
  for(const trial of TRIALS){
    const complete=trials.records[trial.id].completions===1
    const award=TRIAL_AWARDS[trial.id]
    const eventId=`trial-${trial.id}`
    const rewards=[
      milestones.includes(eventId),
      badges.includes(award.badge),
      album.some(entry=>entry.id===eventId),
      dodo.skills.includes(award.skill),
    ]
    if(rewards.every(Boolean)!==complete||rewards.some(Boolean)!==complete)return false
  }
  return dodo.xp===milestones.reduce((total,id)=>total+(MILESTONE_XP[id]??0),0)
}

const profileKindNames:Record<ProfileKind,string>={child:'孩子',adult:'大人'}
export const profileKindName=(kind:ProfileKind)=>profileKindNames[kind]

const clone=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T
export const cloneFamily=(family:FamilyState)=>clone(family)

function initialProfile(id:string,name:string,kind:ProfileKind,symbol:string,color:ProfileColor):Profile{
  return {id,name,kind,symbol,color,badges:[],challenge:createChallengeProfile()}
}

export function createFamily(now=new Date().toISOString()):FamilyState{
  return {
    version:2,
    activeProfileId:'child',
    profiles:[
      initialProfile('child','小探险家','child','🧒','sun'),
      initialProfile('parent','同行家长','adult','🧭','leaf'),
    ],
    world:{
      milestones:[],
      badges:[],
      discovered:['dodo'],
      album:[],
      companions:[{id:'dodo',name:'豆豆',level:1,xp:0,skills:['跟随']}],
      egg:'locked',
      expedition:createExpedition(),
      creations:[],
      trials:createTrialProgress(),
      gamehall:createGamehallProgress(),
      action:createActionProgress(),
    },
    adventure:null,
    routine:createRoutineSettings(),
  }
}

export function activeProfile(family:FamilyState):Profile{
  return family.profiles.find(profile=>profile.id===family.activeProfileId)??family.profiles[0]
}

export function selectProfile(family:FamilyState,id:string):FamilyState{
  const next=cloneFamily(family)
  if(next.profiles.some(profile=>profile.id===id))next.activeProfileId=id
  return next
}

export function setFamilyRoutine(
  family:FamilyState,
  settings:RoutineSettings,
):{family:FamilyState;ok:boolean;error?:string}{
  if(!isRoutineSettings(settings)){
    return {family,ok:false,error:'家庭节奏设置无效，原设置没有变化。'}
  }
  const next=cloneFamily(family)
  next.routine=clone(settings)
  return {family:next,ok:true}
}

export function addProfile(
  family:FamilyState,
  input:{name:string;kind:ProfileKind},
):{family:FamilyState;profile?:Profile;error?:string}{
  const name=input.name.trim()
  if(!name)return {family,error:'请先写下玩家名字。'}
  if(name.length>12)return {family,error:'玩家名字最多 12 个字。'}
  if(family.profiles.length>=4)return {family,error:'一个家庭最多保存 4 位玩家。'}
  if(!PROFILE_KINDS.includes(input.kind))return {family,error:'请选择孩子或大人。'}
  const next=cloneFamily(family)
  const usedIds=new Set(next.profiles.map(profile=>profile.id))
  let index=next.profiles.length+1,id=`player-${index}`
  while(usedIds.has(id)){index++;id=`player-${index}`}
  const sameKind=next.profiles.filter(profile=>profile.kind===input.kind).length
  const profile=initialProfile(
    id,name,input.kind,PROFILE_SYMBOLS[input.kind][sameKind%PROFILE_SYMBOLS[input.kind].length],
    PROFILE_COLORS[(index-1)%PROFILE_COLORS.length],
  )
  next.profiles.push(profile)
  next.activeProfileId=profile.id
  return {family:next,profile}
}

function companionLevel(xp:number){
  return Math.min(5,1+Math.floor(Math.max(0,xp)/40))
}

function addUnique(target:string[],values:string[]){
  for(const value of values)if(!target.includes(value))target.push(value)
}

function addAlbum(world:FamilyWorld,id:string,icon:string,title:string,detail:string,now:string){
  if(world.album.some(entry=>entry.id===id))return false
  world.album.push({id,icon,title,detail,date:now})
  return true
}

function addMilestone(
  world:FamilyWorld,
  id:string,
  xp:number,
  skill:string|undefined,
):boolean{
  if(world.milestones.includes(id))return false
  world.milestones.push(id)
  const dodo=world.companions.find(companion=>companion.id==='dodo')
  if(dodo){
    dodo.xp+=xp
    dodo.level=companionLevel(dodo.xp)
    if(skill)addUnique(dodo.skills,[skill])
  }
  return true
}

function personalBadge(family:FamilyState,profileId:string,badge:string):GrowthEvent|undefined{
  const profile=family.profiles.find(item=>item.id===profileId)
  if(!profile||profile.badges.includes(badge))return undefined
  profile.badges.push(badge)
  return {id:badge==='同行搭档'?'personal-coop':'personal-solo',icon:badge==='同行搭档'?'🤝':'🧭',
    title:`个人徽章 · ${badge}`,detail:'这是一枚只记在个人档案里的成长印记。'}
}

export function recordCampVisit(
  family:FamilyState,
  now=new Date().toISOString(),
):{family:FamilyState;event?:GrowthEvent}{
  const next=cloneFamily(family)
  if(!addMilestone(next.world,'first-camp',10,undefined))return {family:next}
  addUnique(next.world.badges,['营地新朋友'])
  addAlbum(
    next.world,'first-camp','⛺','初到萌芽营地',
    '营火、帐篷和豆豆成了冒险开始的地方。',now,
  )
  return {
    family:next,
    event:{id:'first-camp',icon:'⛺',title:'初到萌芽营地',detail:'豆豆记住了和你一起出发的早晨。'},
  }
}

export function recordAdventure(
  family:FamilyState,
  summary:AdventureSummary,
  now=new Date().toISOString(),
):{family:FamilyState;events:GrowthEvent[]}{
  const next=cloneFamily(family)
  const profileId=next.profiles.some(profile=>profile.id===summary.profileId)
    ?summary.profileId!
    :next.activeProfileId
  const events:GrowthEvent[]=[]
  const world=next.world
  addUnique(world.badges,summary.badges.filter(badge=>ADVENTURE_BADGES.includes(badge as typeof ADVENTURE_BADGES[number])))

  const milestones:[string,number,string|undefined,string,string,string,string][]=[
    ['chapter-dodo-home',50,'发现足迹','🦕','豆豆回家啦',
      '你陪着豆豆找到了家人，并把这段冒险带回了营地。','🌿'],
    ['route-bridge',10,'搭桥搭档','🌉','结实的木桥',
      '你挑出三块结实的木板，和大家一起修好了桥。','小小工程师'],
    ['route-stones',10,'铺石帮手','🪨','豆豆的石头路',
      '你请豆豆推动石头，在河谷里铺出了能落脚的路。','最佳搭档'],
    ['team-coop',10,'合作默契','🤝','一起想办法',
      '你和同伴各完成了一件让路变通的事，再一起确认出发。','合作小队'],
  ]
  const selected=new Set<Crossing>(summary.completed)
  for(const [id,xp,skill,icon,title,detail,badge] of milestones){
    const active=id==='chapter-dodo-home'||
      (id==='route-bridge'&&selected.has('bridge'))||
      (id==='route-stones'&&selected.has('stones'))||
      (id==='team-coop'&&summary.coop)
    if(!active)continue
    if(id==='chapter-dodo-home')addUnique(world.discovered,['triceratops'])
    if(id==='chapter-dodo-home'&&world.egg==='locked')world.egg='ready'
    addUnique(world.badges,[badge])
    if(addMilestone(world,id,xp,skill)){
      addAlbum(world,id,icon,title,detail,now)
      events.push({id,icon,title,detail})
    }
  }

  const badge=summary.coop?'同行搭档':'独立探险家'
  const personal=personalBadge(next,profileId,badge)
  if(personal)events.push(personal)
  return {family:next,events}
}

export function hatchEgg(
  family:FamilyState,
  now=new Date().toISOString(),
):{family:FamilyState;ok:boolean;error?:string;event?:GrowthEvent}{
  const next=cloneFamily(family)
  if(next.world.egg==='locked'){
    return {family:next,ok:false,error:'先和豆豆完成一次《豆豆回家》，再把发现的蛋带回营地。'}
  }
  if(next.world.egg==='hatched'){
    return {family:next,ok:false,error:'米粒已经住进伙伴小院啦。'}
  }
  next.world.egg='hatched'
  addUnique(next.world.discovered,['ankylosaurus'])
  addUnique(next.world.badges,['孵化守护者'])
  addMilestone(next.world,'hatch-ankylosaurus',20,'照顾伙伴')
  if(!next.world.companions.some(companion=>companion.id==='ankylosaurus')){
    next.world.companions.push({id:'ankylosaurus',name:'米粒',level:1,xp:0,skills:['发现草叶']})
  }
  const event:GrowthEvent={
    id:'hatch-ankylosaurus',icon:'🐣',title:'米粒破壳啦',
    detail:'你根据温暖草窝、骨甲和尾锤的线索，认出了甲龙宝宝。',
  }
  addAlbum(next.world,event.id,event.icon,event.title,event.detail,now)
  return {family:next,ok:true,event}
}

export function recordExpedition(
  family:FamilyState,
  expedition:ExpeditionState,
  now=new Date().toISOString(),
):{family:FamilyState;event?:GrowthEvent}{
  if(!isExpeditionState(expedition))throw new Error('invalid expedition state')
  const next=cloneFamily(family)
  next.world.expedition=clone(expedition)
  addUnique(
    next.world.discovered,
    expedition.observed.filter(species=>EXPEDITION_SPECIES.some(entry=>entry.id===species)),
  )
  if(!expedition.mainComplete)return {family:next}
  addUnique(next.world.badges,['群岛生态员'])
  if(!addMilestone(next.world,'island-survey',20,'群岛巡访'))return {family:next}
  const event:GrowthEvent={
    id:'island-survey',icon:'🗺️',title:'群岛生态调查',
    detail:'你走遍六个区域，把副栉龙、剑龙和棘龙的生活线索带回了营地。',
  }
  addAlbum(next.world,event.id,event.icon,event.title,event.detail,now)
  return {family:next,event}
}

export function recordTrialRound(
  family:FamilyState,
  trialId:TrialId,
  roundIndex:number,
  stats:TrialStats,
  now=new Date().toISOString(),
):{family:FamilyState;ok:boolean;error?:string;event?:GrowthEvent;completedTrial?:boolean}{
  if(!TRIALS.some(entry=>entry.id===trialId))
    return {family,ok:false,error:'没有找到这套群岛试炼。'}
  if(!Number.isInteger(roundIndex)||roundIndex<0||roundIndex>=TRIAL_ROUND_COUNT)
    return {family,ok:false,error:'试炼关卡编号无效。'}
  const checked=recordTrialRoundProgress(family.world.trials,trialId,roundIndex,stats,now)
  if(checked.error)return {family,ok:false,error:checked.error}
  const next=cloneFamily(family)
  next.world.trials=checked.state
  if(!checked.completedTrial)return {family:next,ok:true,completedTrial:false}
  const award=TRIAL_AWARDS[trialId]
  const eventId=`trial-${trialId}`
  addUnique(next.world.badges,[award.badge])
  let event:GrowthEvent|undefined
  if(addMilestone(next.world,eventId,award.xp,award.skill)){
    addAlbum(
      next.world,
      eventId,
      award.icon,
      award.title,
      award.detail,
      now,
    )
    event={
      id:eventId,
      icon:award.icon,
      title:award.title,
      detail:award.detail,
    }
  }
  return {family:next,ok:true,completedTrial:true,event}
}

export function recordGamehallRound(
  family:FamilyState,
  gameId:GamehallGameId,
  roundIndex:number,
  now=new Date().toISOString(),
):{family:FamilyState;ok:boolean;error?:string;firstRound?:boolean;completedGame?:boolean}{
  if(!gameId||!GAMEHALL_GAMES.some(game=>game.id===gameId))
    return {family,ok:false,error:'没有找到这组家庭游戏。'}
  if(!Number.isInteger(roundIndex)||roundIndex<0||roundIndex>=GAMEHALL_ROUND_COUNT)
    return {family,ok:false,error:'游戏关卡编号无效。'}
  const checked=recordGamehallRoundProgress(family.world.gamehall,gameId,roundIndex,now)
  if(checked.error)return {family,ok:false,error:checked.error}
  const next=cloneFamily(family)
  next.world.gamehall=checked.state
  return {
    family:next,
    ok:true,
    firstRound:checked.firstRound,
    completedGame:checked.completedGame,
  }
}

export function recordActionRound(
  family:FamilyState,
  gameId:ActionGameId,
  roundIndex:number,
  now=new Date().toISOString(),
):{family:FamilyState;ok:boolean;error?:string;firstRound?:boolean;completedGame?:boolean}{
  if(!gameId||!ACTION_GAMES.some(game=>game.id===gameId))
    return {family,ok:false,error:'没有找到这组恐龙运动。'}
  if(!Number.isInteger(roundIndex)||roundIndex<0||roundIndex>=ACTION_GAME_ROUND_COUNT)
    return {family,ok:false,error:'运动关卡编号无效。'}
  const checked=recordActionRoundProgress(family.world.action,gameId,roundIndex,now)
  if(checked.error)return {family,ok:false,error:checked.error}
  const next=cloneFamily(family)
  next.world.action=checked.state
  return {
    family:next,
    ok:true,
    firstRound:checked.firstRound,
    completedGame:checked.completedGame,
  }
}

const CREATION_LIMIT=12
const CREATION_ID=/^creation-[a-z0-9-]+$/i

export function saveCreation(
  family:FamilyState,
  input:{id?:string;title:string;authorId:string;tiles:CreationTile[]},
  now=new Date().toISOString(),
):{family:FamilyState;creation?:CreationLevel;error?:string}{
  const title=input.title.trim()
  if(!title)return {family,error:'请先给作品写一个名字。'}
  if(title.length>24)return {family,error:'作品名字最多 24 个字。'}
  if(!family.profiles.some(profile=>profile.id===input.authorId)){
    return {family,error:'没有找到创作者，作品没有保存。'}
  }
  const checked=validateCreation(input.tiles)
  if(!checked.ok)return {family,error:`地图还没有通过验证：${checked.error??'请检查起点、终点和路线。'}`}
  const next=cloneFamily(family)
  const existingIndex=input.id
    ?next.world.creations.findIndex(creation=>creation.id===input.id)
    : -1
  if(existingIndex>=0&&next.world.creations[existingIndex].authorId!==input.authorId){
    return {family,error:'只有这份作品的创作者可以修改它。'}
  }
  if(existingIndex<0&&next.world.creations.length>=CREATION_LIMIT){
    return {family,error:`一个家庭最多保存 ${CREATION_LIMIT} 份创作作品。`}
  }
  let id=input.id
  if(!id){
    const stamp=Number.isFinite(Date.parse(now))?Date.parse(now).toString(36):'new'
    let suffix=next.world.creations.length+1
    id=`creation-${stamp}-${suffix}`
    while(next.world.creations.some(creation=>creation.id===id))id=`creation-${stamp}-${++suffix}`
  }
  if(!CREATION_ID.test(id))return {family,error:'作品编号格式不正确，作品没有保存。'}
  const creation:CreationLevel=existingIndex>=0
    ?{
        ...next.world.creations[existingIndex],
        title,
        tiles:[...input.tiles],
        updatedAt:now,
      }
    :{
        id,
        title,
        authorId:input.authorId,
        tiles:[...input.tiles],
        createdAt:now,
        updatedAt:now,
        plays:0,
        completions:0,
      }
  if(!isCreationLevel(creation))return {family,error:'作品没有通过完整性检查，保存已取消。'}
  if(existingIndex>=0)next.world.creations[existingIndex]=creation
  else next.world.creations.push(creation)
  return {family:next,creation:clone(creation)}
}

export function recordCreationPlay(
  family:FamilyState,
  id:string,
  profileId:string,
  phase:'start'|'complete',
  now=new Date().toISOString(),
):{family:FamilyState;ok:boolean;error?:string;creation?:CreationLevel}{
  if(!family.profiles.some(profile=>profile.id===profileId)){
    return {family,ok:false,error:'没有找到当前试玩玩家。'}
  }
  const next=cloneFamily(family)
  const index=next.world.creations.findIndex(creation=>creation.id===id)
  if(index<0)return {family,ok:false,error:'没有找到这份家庭作品。'}
  const current=next.world.creations[index]
  if(phase==='start'){
    current.plays+=1
  }else if(phase==='complete'){
    if(current.completions>=current.plays){
      return {family,ok:false,error:'先开始试玩，再记录完成。'}
    }
    current.completions+=1
  }else{
    return {family,ok:false,error:'试玩记录动作不正确。'}
  }
  current.updatedAt=now
  if(!isCreationLevel(current))return {family,ok:false,error:'试玩记录没有通过完整性检查。'}
  return {family:next,ok:true,creation:clone(current)}
}

export function facilityUnlocked(family:FamilyState,id:CampFacility['id']){
  if(id==='campfire')return true
  if(id==='dodo-nest')return family.world.milestones.includes('chapter-dodo-home')
  if(id==='hatch-garden')return family.world.egg!=='locked'
  return family.world.egg==='hatched'
}

export function createBackup(family:FamilyState,now=new Date().toISOString()):FamilyBackup{
  return {format:'dino-wonder-island-backup',version:2,exportedAt:now,data:cloneFamily(family)}
}

function isRecord(value:unknown):value is Record<string,unknown>{
  return typeof value==='object'&&value!==null&&!Array.isArray(value)
}

function isUniqueStringArray(value:unknown,allowed?:readonly string[]):value is string[]{
  if(!Array.isArray(value)||!value.every(item=>typeof item==='string'))return false
  if(allowed&&!value.every(item=>allowed.includes(item)))return false
  return new Set(value).size===value.length
}

function isFiniteNonNegative(value:unknown):value is number{
  return typeof value==='number'&&Number.isFinite(value)&&value>=0
}

export function isAdventureData(value:unknown):value is AdventureData{
  if(!isRecord(value)||value.version!==1)return false
  if(!STAGES.includes(value.stage as Stage)||!DIFFICULTIES.includes(value.difficulty as Difficulty))return false
  if(typeof value.coop!=='boolean'||!ROLE_IDS.includes(value.role as Role))return false
  if(!isUniqueStringArray(value.tracks,TRACKS)||!CROSSINGS.includes(value.method as Crossing))return false
  if(!isUniqueStringArray(value.planks,BOARDS)||value.planks.length>3)return false
  if(!Array.isArray(value.stones)||!value.stones.every(slot=>Number.isInteger(slot)&&slot>=0&&slot<6))return false
  if(new Set(value.stones).size!==value.stones.length)return false
  if(!isUniqueStringArray(value.flipped,BOARDS)||!isUniqueStringArray(value.completed,CROSSINGS))return false
  if(typeof value.inspected!=='boolean'||typeof value.anchored!=='boolean')return false
  if(!Array.isArray(value.badges)||
    !value.badges.every(item=>typeof item==='string'&&ADVENTURE_BADGES.includes(item as typeof ADVENTURE_BADGES[number])))return false
  for(const field of ['helpCount','playTime','helpTime','pauseTime']){
    if(!isFiniteNonNegative(value[field]))return false
  }
  if(!Number.isInteger(value.echoRound)||(value.echoRound as number)<0||(value.echoRound as number)>3)return false
  if(value.stage==='arrived'&&value.echoRound===3)return false
  if(!Number.isInteger(value.mapIndex)||(value.mapIndex as number)<0)return false
  if(!Array.isArray(value.path)||!value.path.every(step=>Number.isInteger(step)&&step>=0))return false
  if(value.childRole!==undefined&&!ROLE_IDS.includes(value.childRole as Role))return false
  if(value.parentRole!==undefined&&!ROLE_IDS.includes(value.parentRole as Role))return false
  if(value.activePlayer!==undefined&&!PLAYERS.includes(value.activePlayer as Player))return false
  if(value.leader!==undefined&&!PLAYERS.includes(value.leader as Player))return false
  if(value.leaderConfirmed!==undefined&&typeof value.leaderConfirmed!=='boolean')return false
  if(value.contributors!==undefined&&
    (!isUniqueStringArray(value.contributors,PLAYERS)||value.contributors.length>2))return false
  if(value.revision!==undefined&&typeof value.revision!=='string')return false
  if(value.positions!==undefined&&(!Array.isArray(value.positions)||
    !value.positions.every(position=>Array.isArray(position)&&position.length===3&&
      position.every(number=>typeof number==='number'&&Number.isFinite(number)))))return false
  if(value.settings!==undefined){
    if(!isRecord(value.settings))return false
    const settings=value.settings
    if(settings.quality!==undefined&&typeof settings.quality!=='string')return false
    if(settings.sound!==undefined&&typeof settings.sound!=='boolean')return false
    if(settings.focus!==undefined&&typeof settings.focus!=='boolean')return false
  }
  return true
}

function isProfile(value:unknown):value is StoredProfile{
  if(!isRecord(value))return false
  return typeof value.id==='string'&&!!value.id&&
    typeof value.name==='string'&&!!value.name.trim()&&value.name.length<=12&&
    PROFILE_KINDS.includes(value.kind as ProfileKind)&&
    typeof value.symbol==='string'&&!!value.symbol&&
    PROFILE_COLORS.includes(value.color as ProfileColor)&&
    Array.isArray(value.badges)&&value.badges.every(badge=>typeof badge==='string')&&
    new Set(value.badges).size===value.badges.length&&
    (value.challenge===undefined||isChallengeProfile(value.challenge))
}

function isCompanion(value:unknown):value is Companion{
  if(!isRecord(value))return false
  return (value.id==='dodo'||value.id==='ankylosaurus')&&
    typeof value.name==='string'&&!!value.name&&
    Number.isInteger(value.level)&&(value.level as number)>=1&&(value.level as number)<=5&&
    isFiniteNonNegative(value.xp)&&
    Array.isArray(value.skills)&&value.skills.every(skill=>typeof skill==='string')&&
    new Set(value.skills).size===value.skills.length
}

function isAlbumEntry(value:unknown):value is AlbumEntry{
  if(!isRecord(value))return false
  return typeof value.id==='string'&&ALBUM_IDS.has(value.id)&&
    typeof value.icon==='string'&&!!value.icon&&
    typeof value.title==='string'&&!!value.title&&
    typeof value.detail==='string'&&!!value.detail&&
    typeof value.date==='string'&&!Number.isNaN(Date.parse(value.date))
}

export function parseFamilyState(value:unknown):{ok:true;family:FamilyState}|{ok:false;error:string}{
  if(!isRecord(value)||value.version!==2)return {ok:false,error:'家庭存档版本不正确。'}
  if(value.routine!==undefined&&!isRoutineSettings(value.routine))
    return {ok:false,error:'家庭存档中的节奏设置已损坏。'}
  if(!Array.isArray(value.profiles)||value.profiles.length<1||value.profiles.length>4||
    !value.profiles.every(isProfile))return {ok:false,error:'家庭存档中的玩家资料不完整。'}
  const rawProfiles=value.profiles as StoredProfile[]
  const profiles:Profile[]=rawProfiles.map(profile=>({
    ...clone(profile),
    challenge:profile.challenge?clone(profile.challenge):createChallengeProfile(),
  }))
  if(new Set(profiles.map(profile=>profile.id)).size!==profiles.length)return {ok:false,error:'家庭存档中有重复玩家。'}
  if(typeof value.activeProfileId!=='string'||
    !profiles.some(profile=>profile.id===value.activeProfileId))return {ok:false,error:'家庭存档缺少当前玩家。'}
  if(!isRecord(value.world))return {ok:false,error:'家庭存档中的共享世界不完整。'}
  const world=value.world
  const gamehall=readGamehallProgress(world.gamehall)
  const action=readActionProgress(world.action)
  if(!isUniqueStringArray(world.milestones,[...MILESTONE_IDS])||
    !isUniqueStringArray(world.badges)||
    !isUniqueStringArray(world.discovered,DISCOVERY_IDS)||
    !['locked','ready','hatched'].includes(world.egg as EggState)||
    !Array.isArray(world.album)||world.album.length>ALBUM_IDS.size||!world.album.every(isAlbumEntry)||
    new Set(world.album.map(entry=>(entry as AlbumEntry).id)).size!==world.album.length||
    !Array.isArray(world.companions)||world.companions.length<1||world.companions.length>2||
    !world.companions.every(isCompanion)||
    new Set(world.companions.map(companion=>(companion as Companion).id)).size!==world.companions.length||
    !world.companions.some(companion=>(companion as Companion).id==='dodo')||
    (world.expedition!==undefined&&!isExpeditionState(world.expedition))||
    (world.trials!==undefined&&!isTrialProgressState(world.trials))||
    !gamehall||
    !action||
    (world.creations!==undefined&&(!Array.isArray(world.creations)||world.creations.length>CREATION_LIMIT||
      !world.creations.every(isCreationLevel)||
      new Set(world.creations.map(creation=>(creation as CreationLevel).id)).size!==world.creations.length||
      !world.creations.every(creation=>(creation as CreationLevel).authorId&&
        profiles.some(profile=>profile.id===(creation as CreationLevel).authorId)))||
    !trialRewardsConsistent(world))){
    return {ok:false,error:'家庭存档中的共享世界已损坏。'}
  }
  if(value.adventure!==null&&value.adventure!==undefined&&!isAdventureData(value.adventure)){
    return {ok:false,error:'家庭存档中的冒险进度已损坏。'}
  }
  const normalizedWorld:FamilyWorld={
    milestones:world.milestones as string[],
    badges:world.badges as string[],
    discovered:world.discovered as string[],
    album:world.album as AlbumEntry[],
    companions:world.companions as Companion[],
    egg:world.egg as EggState,
    expedition:world.expedition===undefined?createExpedition():clone(world.expedition as ExpeditionState),
    creations:world.creations===undefined?[]:clone(world.creations as CreationLevel[]),
    trials:world.trials===undefined?createTrialProgress():clone(world.trials as TrialProgressState),
    gamehall,
    action,
  }
  return {ok:true,family:clone({
    version:2,
    profiles,
    activeProfileId:value.activeProfileId,
    world:normalizedWorld,
    adventure:(value.adventure??null) as AdventureData|null,
    routine:value.routine===undefined?createRoutineSettings():clone(value.routine as RoutineSettings),
  })}
}

export function parseBackup(text:string):{ok:true;family:FamilyState}|{ok:false;error:string}{
  let value:unknown
  try{value=JSON.parse(text)}
  catch{return {ok:false,error:'备份文件不是有效 JSON，当前进度没有变化。'}}
  if(!isRecord(value)||value.format!=='dino-wonder-island-backup')
    return {ok:false,error:'这不是《奇迹龙岛》备份文件，当前进度没有变化。'}
  if(value.version!==2)return {ok:false,error:'备份版本不受支持，需要版本 2，当前进度没有变化。'}
  if(typeof value.exportedAt!=='string'||Number.isNaN(Date.parse(value.exportedAt)))
    return {ok:false,error:'备份导出时间不正确，文件可能已损坏，当前进度没有变化。'}
  const parsed=parseFamilyState(value.data)
  if(!parsed.ok)return {ok:false,error:`${parsed.error}当前进度没有变化。`}
  return parsed
}

export function migrateLegacyAdventure(
  legacy:unknown,
  now=new Date().toISOString(),
):{family?:FamilyState;error?:string}{
  if(!isAdventureData(legacy))return {error:'旧存档格式不完整，无法自动升级。'}
  const normalized=clone(legacy)
  if(normalized.stage==='crossing')normalized.stage='build'
  if(!isAdventureData(normalized))return {error:'旧存档阶段无法安全转换。'}
  let family=createFamily(now)
  addUnique(family.world.badges,normalized.badges)
  if(normalized.stage==='returned'){
    family=recordCampVisit(family,now).family
    family=recordAdventure(family,{
      profileId:family.activeProfileId,
      coop:normalized.coop,
      badges:normalized.badges,
      completed:[...normalized.completed],
    },now).family
  }
  family.adventure=normalized
  return {family}
}
