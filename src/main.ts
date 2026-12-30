import './style.css'
import { Engine } from '@babylonjs/core/Engines/engine'
import { Scene } from '@babylonjs/core/scene'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight'
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator'
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent'
import '@babylonjs/core/Culling/ray'
import { Shapes, V, TAU } from './geometry'
import { actor } from './characters'
import { forest, prints } from './forest'
import { Adventure, type Difficulty } from './adventure'
import { river, riverOrigin } from './river'
import { workshop } from './workshop'
import { camp, campStart, campDodoStart, campfire } from './camp'
import { echo } from './echo'
import { mergeActionProgress } from './action'
import { mountChallenge, renderChallengeRecord } from './challenge-ui'
import { mountWorldBook } from './world-ui'
import { mountCreator } from './creator-ui'
import { mountLanRoom } from './lan-ui'
import { mountTrials } from './trials-ui'
import { mountGamehall } from './gamehall-ui'
import { mountActionPark } from './action-ui'
import { mountRoutine } from './routine-ui'
import { unlock, chime, narrate as speak, soundSetting, stopVoice } from './sounds'
import { distance, clear, straight, restingPlace } from './navigation'
import { coopGuide, playerName, roleClue, roleList, roleName, type CoopGuideStep } from './roles'
import {
  CAMP_FACILITIES,
  COMPENDIUM_ENTRIES,
  FAMILY_STORAGE_KEY,
  LEGACY_ADVENTURE_KEY,
  LEGACY_BACKUP_KEY,
  PREIMPORT_BACKUP_KEY,
  activeProfile,
  addProfile,
  cloneFamily,
  createBackup,
  createFamily,
  facilityUnlocked,
  hatchEgg,
  isAdventureData,
  migrateLegacyAdventure,
  parseBackup,
  parseFamilyState,
  profileKindName,
  recordAdventure,
  recordCampVisit,
  selectProfile,
  type AdventureData,
  type AdventureSettings,
  type FamilyState,
  type GrowthEvent,
  type ProfileKind,
} from './family'

const byId=(id:string)=>document.getElementById(id)!
const githubPagesHost=location.hostname.endsWith('.github.io')
if(githubPagesHost)byId('home-lan').hidden=true
const canvas=byId('world') as HTMLCanvasElement
const menu=byId('menu') as HTMLDialogElement
const story=byId('story') as HTMLDialogElement
const home=byId('home')
const quality=byId('quality') as HTMLSelectElement
const soundSelect=byId('sound') as HTMLSelectElement
const focusSelect=byId('focus-mode') as HTMLSelectElement
const difficultySelect=byId('difficulty') as HTMLSelectElement
const team=byId('team')
const roleButton=byId('role') as HTMLButtonElement
const teamRole=byId('team-role') as HTMLButtonElement
const teamLeader=byId('team-leader') as HTMLButtonElement
const teamNote=byId('team-note') as HTMLButtonElement
const teamGuideTitle=byId('team-guide-title')
const teamGuideCopy=byId('team-guide-copy')
const rolePicker=byId('role-picker') as HTMLDialogElement
const roleBook=byId('role-book') as HTMLDialogElement
const growth=byId('growth') as HTMLDialogElement
const growthBody=byId('growth-body')
const growthStatus=byId('growth-status')
const growthTabs=byId('growth-tabs')
const growthButton=byId('growth-button') as HTMLButtonElement
const loading=byId('loading'),tip=byId('tip')
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n))
const escapeHTML=(value:string)=>value.replace(/[&<>"']/g,character=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
}[character]!))
const context=canvas.getContext('webgl2',{antialias:true,stencil:false,alpha:false})
if(!context){
  loading.textContent='无法开启三维画面，请使用支持 WebGL 2 的浏览器并启用硬件加速。'
  throw new Error('WebGL 2 unavailable')
}
const engine=new Engine(context,true,{stencil:false, preserveDrawingBuffer:false})
const scene=new Scene(engine)
scene.skipPointerMovePicking=true
scene.clearColor=new Color4(.63,.87,.84,1)
scene.fogMode=Scene.FOGMODE_LINEAR
scene.fogColor=new Color3(.58,.82,.74)
scene.fogStart=10.8;scene.fogEnd=24
const camera=new FreeCamera('跟随',V(),scene)
camera.minZ=.1;camera.maxZ=49
const fill=new HemisphericLight('天光',V(0,1,-.21),scene)
fill.diffuse=new Color3(.94,.98,1)
fill.groundColor=new Color3(.72,.54,.44)
fill.intensity=.71
const sun=new DirectionalLight('阳光',V(-.51,-1,.37),scene)
sun.position=V(8,16,-6)
sun.intensity=.73;sun.diffuse=new Color3(1,.935,.765)
sun.shadowMinZ=1;sun.shadowMaxZ=42;sun.shadowFrustumSize=23
const mat=new StandardMaterial('绘本',scene)
mat.specularColor=new Color3(.045,.045,.04)
mat.backFaceCulling=false
const world=forest(scene,mat),campSite=camp(mat)
const girl=actor(mat,false),dodo=actor(mat,true)
const parent=actor(mat,false,{parent:true}),adult=actor(mat,true,{adult:true})
const visitor=actor(mat,true)
visitor.root.scaling.setAll(.58)
visitor.pos.set(-3.42,0,3.15)
visitor.root.rotation.y=-.61
visitor.root.setEnabled(false)
const visitorParts=new Set(visitor.root.getChildMeshes())
parent.root.scaling.setAll(1.07);adult.root.scaling.setAll(1.52)
parent.root.setEnabled(false);adult.root.setEnabled(false)
girl.pos.set(campStart.x,0,campStart.z);dodo.pos.set(campDodoStart.x,0,campDodoStart.z)
girl.root.rotation.y=.2;dodo.root.rotation.y=-.35
// A soft contact patch remains visible even when dynamic shadows are off.
const shadowMat=new StandardMaterial('脚底阴影',scene)
shadowMat.disableLighting=true
shadowMat.emissiveColor=new Color3(.13,.057,.01)
shadowMat.backFaceCulling=false
shadowMat.alpha=.63
const shadow=new Shapes()
for(let i=0;i<32;i++){
  const angle=TAU*i/32
  for(const r of [.001,.46,1]){
    shadow.vertex(V(r*Math.sin(angle),.022,r*Math.cos(angle)),V(0,1,0),0xffffff)
    shadow.colors[shadow.colors.length-1]=1-r
  }
  for(let j=0;j<2;j++){
    const k=i*3+j,next=((i+1)%32)*3+j
    shadow.quad(k,k+1,next+1,next)
  }
}
for(const person of [girl,dodo,parent,adult]){
  const mesh=shadow.mesh('落影',shadowMat,person.root)
  mesh.hasVertexAlpha=true
  mesh.scaling.set(
    person===girl?.58:person===dodo?.83:person===adult?.53:.55,
    1,
    person===girl?.48:person===dodo?1.04:person===adult?.68:.58
  )
}
const shade=new ShadowGenerator(1024,sun)
shade.usePercentageCloserFiltering=true;shade.filteringQuality=ShadowGenerator.QUALITY_LOW
shade.bias=.001;shade.normalBias=.023;shade.darkness=.18
for(const m of [world.rocks,world.trees,campSite.tent,campSite.fire,campSite.wood,
  ...girl.root.getChildMeshes(),...dodo.root.getChildMeshes(),
  ...parent.root.getChildMeshes(),...adult.root.getChildMeshes()]){
  if(m.name!=='落影')shade.addShadowCaster(m,false)
}
for(const {mesh,x,z} of world.trunkMeshes)if(Math.abs(x)<7&&z<8)shade.addShadowCaster(mesh,false)
function resize(){
  const q=quality.selectedIndex, aspect=innerWidth/innerHeight
  const limit=[850,1440,1920,2560][q]
  engine.setHardwareScalingLevel(Math.max(1/devicePixelRatio,Math.max(innerWidth,innerHeight)/limit))
  engine.resize()
  camera.fov=clamp(.79/Math.min(1,aspect*1.38),.79,1.25)
  scene.shadowsEnabled=q>0
  if(shade.mapSize!==(q>=2?2048:1024))shade.mapSize=q>=2?2048:1024
}
resize()
window.addEventListener('resize',resize)
quality.onchange=resize

type StoredSettings=AdventureSettings
type StoredSave=AdventureData
type GrowthTab='camp'|'book'|'album'|'routine'|'record'|'save'
let revision:string|undefined
let started=false,soundOn=true,focusOn=false
let menuMode:'pause'|'settings'='pause'
let storyNext:()=>void=()=>{}
let family:FamilyState=createFamily()
let storageBlocked:string|null=null
let growthMode:'home'|'pause'|'camp'='home'
let growthTab:GrowthTab='camp'
let growthNotice={text:'',kind:'info' as 'info'|'error'|'success'}
let pendingImport:FamilyState|null=null
let pendingImportSource:'file'|'rollback'|null=null
let pendingImportBaseRaw:string|null=null
let lastGrowthEvents:GrowthEvent[]=[]
let reopenPauseAfterGrowth=false
const game=new Adventure()
const crossing=river(mat,girl,dodo,parent)
const ui=workshop(game,crossing,{
  enter:enterRiver,
  persist:saveGame,
  narrate:speak,
  sync:syncUI,
  toTitle:goTitle,
})
ui.book.onclose=()=>{keys.clear();pointers.clear()}

const ring=new Shapes()
for(let i=0;i<42;i++){
  const a=i*TAU/42
  ring.ball(.32*Math.cos(a),.039,.32*Math.sin(a),.031,.012,.031,0xfffa9d,0,5)
}
const marker=ring.mesh('目的地',mat)
marker.setEnabled(false)
const dinoParts=new Set(dodo.root.getChildMeshes().filter(m=>m.name!=='落影'))
const girlParts=new Set(girl.root.getChildMeshes().filter(m=>m.name!=='落影'))
const parentParts=new Set(parent.root.getChildMeshes().filter(m=>m.name!=='落影'))
const echoBook=byId('echo') as HTMLDialogElement
const listenForFamily=echo(game,saveGame,findFamily)
let angle=0,pitch=.49,zoom=7.6,time=0,follow=0,hideAt=7
const center=V((campStart.x+campDodoStart.x)*.5,.83,(campStart.z+campDodoStart.z)*.5)
const walkingStage=()=>game.stage==='camp'||game.stage==='trail'||game.stage==='returned'
const selectedDifficulty=():Difficulty=>{
  const value=difficultySelect.value
  return value==='easy'||value==='advanced'?value:'normal'
}

function loadFamily():FamilyState{
  try{
    const raw=localStorage.getItem(FAMILY_STORAGE_KEY)
    if(raw){
      try{
        const saved=parseFamilyState(JSON.parse(raw))
        if(saved.ok)return saved.family
      }catch{}
      storageBlocked='检测到成长存档损坏，已暂停自动保存，避免覆盖原档。请在「家庭与存档」导入有效备份。'
      return createFamily()
    }
    const legacyRaw=localStorage.getItem(LEGACY_ADVENTURE_KEY)
    if(legacyRaw){
      try{
        const migrated=migrateLegacyAdventure(JSON.parse(legacyRaw))
        if(migrated.family){
          const serialized=JSON.stringify(migrated.family)
          const checked=parseFamilyState(JSON.parse(serialized))
          if(checked.ok){
            if(!localStorage.getItem(LEGACY_BACKUP_KEY))localStorage.setItem(LEGACY_BACKUP_KEY,legacyRaw)
            localStorage.setItem(FAMILY_STORAGE_KEY,serialized)
            const readBack=localStorage.getItem(FAMILY_STORAGE_KEY)
            const verified=readBack?parseFamilyState(JSON.parse(readBack)):null
            if(verified?.ok)return verified.family
          }
        }
      }catch{}
      storageBlocked='旧版存档升级失败，原档仍保留。请释放浏览器存储空间后重试，或导入有效备份。'
      return createFamily()
    }
  }catch{
    storageBlocked='浏览器本地存储暂时不可用，当前进度只能保留在本页。'
  }
  return createFamily()
}
function writeFamilyValue(next:FamilyState){
  try{
    const serialized=JSON.stringify(next)
    localStorage.setItem(FAMILY_STORAGE_KEY,serialized)
    const readBack=localStorage.getItem(FAMILY_STORAGE_KEY)
    const checked=readBack?parseFamilyState(JSON.parse(readBack)):null
    if(!checked?.ok)return {ok:false as const,error:'保存后读回校验失败，原存档仍保留。'}
    return {ok:true as const}
  }catch{
    return {ok:false as const,error:'保存失败，当前进度仍在本页。请检查浏览器存储空间后重试。'}
  }
}
function writeFamily(){
  if(storageBlocked)return {ok:false as const,error:storageBlocked}
  return writeFamilyValue(family)
}
function latestFamilyForAction():FamilyState|null{
  let raw:string|null
  try{raw=localStorage.getItem(FAMILY_STORAGE_KEY)}
  catch{return cloneFamily(family)}
  if(raw===null)return cloneFamily(family)
  try{
    const parsed=parseFamilyState(JSON.parse(raw))
    return parsed.ok?parsed.family:null
  }catch{return null}
}
function readSave():StoredSave|null{
  return family.adventure&&isAdventureData(family.adventure)?family.adventure:null
}
function newRevision(){
  if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function'){
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('')
  }
  return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)
}
function refreshContinue(){
  const button=byId('continue-game') as HTMLButtonElement
  const saved=readSave()
  button.hidden=!saved
  if(saved)button.textContent=saved.stage==='returned'?'继续看看结局':'继续冒险'
}
function saveGame(){
  if(!started)return false
  if(storageBlocked)return saveFailure(storageBlocked)
  const snapshot=game.snapshot()
  if(snapshot.stage==='crossing')snapshot.stage='build'
  const positions=walkingStage()?[girl,dodo,parent].map(character=>[character.pos.x,character.pos.z,character.root.rotation.y]):undefined
  const data:StoredSave={...snapshot,positions,revision:newRevision(),settings:{quality:String(quality.selectedIndex),sound:soundOn,focus:focusOn}}
  let storedFamily:FamilyState|null=null
  try{
    const raw=localStorage.getItem(FAMILY_STORAGE_KEY)
    if(raw){
      const stored=parseFamilyState(JSON.parse(raw))
      if(!stored.ok)return saveFailure(storageBlocked??'存档读回失败，当前进度保留在本页。')
      storedFamily=stored.family
      const remoteRevision=stored.family.adventure?.revision
      if(remoteRevision!==undefined&&remoteRevision!==revision){
        return saveFailure('另一页有更新的存档。当前进度保留在本页，未覆盖新档。')
      }
    }
  }catch{
    return saveFailure('本地存档读取失败，当前进度保留在本页。')
  }
  const previous=family.adventure
  const previousAction=family.world.action
  if(storedFamily){
    family.world.action=mergeActionProgress(storedFamily.world.action,family.world.action)
  }
  family.adventure=data
  const written=writeFamily()
  if(!written.ok){
    family.adventure=previous
    family.world.action=previousAction
    return saveFailure(written.error)
  }
  revision=data.revision
  byId('save-error').hidden=true
  refreshContinue()
  return true
}
function saveFailure(text:string){
  const notice=byId('save-error')
  const container=growth.open?growth:menu.open?menu:story.open?story:document.body
  container.append(notice)
  notice.hidden=false
  notice.textContent=text
  return false
}
family=loadFamily()
function applySettings(settings?:StoredSettings){
  if(settings){
    const qualityIndex=Number(settings.quality)
    if(Number.isInteger(qualityIndex)&&qualityIndex>=0&&qualityIndex<=3)quality.selectedIndex=qualityIndex
    soundSelect.value=settings.sound===false?'off':'on'
    focusSelect.value=settings.focus?'on':'off'
  }
  soundOn=soundSelect.value==='on'
  focusOn=focusSelect.value==='on'
  soundSetting(soundOn,focusOn||!started)
  resize()
  world.flow.setEnabled(!focusOn)
}
function syncProfileUI(){
  const profile=activeProfile(family)
  byId('home-profile-name').textContent=`${profile.symbol} ${profile.name}`
  byId('home-profile').setAttribute('aria-label',`当前玩家 ${profile.name}，打开家庭档案`)
  growthButton.setAttribute('aria-label',`打开成长手册，当前玩家 ${profile.name}`)
}
function setGrowthStatus(text:string,kind:'info'|'error'|'success'='info'){
  growthNotice={text,kind}
  growthStatus.hidden=!text
  growthStatus.textContent=text
  growthStatus.dataset.kind=kind
}
function commitFamily(next:FamilyState){
  const previous=family
  let candidate=next
  try{
    const raw=localStorage.getItem(FAMILY_STORAGE_KEY)
    if(raw){
      const stored=parseFamilyState(JSON.parse(raw))
      if(stored.ok){
        candidate={
          ...next,
          world:{
            ...next.world,
            action:mergeActionProgress(stored.family.world.action,next.world.action),
          },
        }
      }
    }
  }catch{}
  family=candidate
  const written=writeFamily()
  if(!written.ok){
    family=previous
    return {ok:false as const,error:written.error}
  }
  syncProfileUI()
  return {ok:true as const}
}
const challengeUI=mountChallenge({
  family:()=>family,
  commit:commitFamily,
  stop:stopVoice,
  unlock,
  chime,
})
const worldUI=mountWorldBook({
  family:()=>family,
  commit:commitFamily,
  stop:stopVoice,
  chime,
})
const creatorUI=mountCreator({
  family:()=>family,
  commit:commitFamily,
  stop:stopVoice,
  chime,
})
const lanUI=mountLanRoom({
  profileName:()=>activeProfile(family).name,
  stop:stopVoice,
  unlock,
  chime,
})
const trialsUI=mountTrials({
  family:()=>family,
  commit:commitFamily,
  stop:stopVoice,
  unlock,
  chime,
})
const gamehallUI=mountGamehall({
  family:()=>family,
  commit:commitFamily,
  stop:stopVoice,
  unlock,
  chime,
})
const actionUI=mountActionPark({
  family:()=>family,
  latestFamily:latestFamilyForAction,
  commit:commitFamily,
  stop:stopVoice,
  unlock,
  chime,
})
const routineUI=mountRoutine({
  family:()=>family,
  commit:commitFamily,
  status:setGrowthStatus,
})
const stageLabels:Record<string,string>={
  camp:'萌芽营地',trail:'迷雾森林',build:'翡翠河谷',crossing:'正在过河',
  arrived:'河谷对岸',reunion:'一家团聚',returned:'已经回营',
}
function growthMeter(companion:{xp:number;level:number}){
  return companion.level>=5?100:Math.round((companion.xp%40)/40*100)
}
function renderCamp(){
  const dodo=family.world.companions.find(companion=>companion.id==='dodo')!
  const friends=family.world.companions.filter(companion=>companion.id!=='dodo')
  const xpLeft=dodo.level>=5?0:40-dodo.xp%40
  const egg=family.world.egg
  const eggCard=egg==='locked'
    ?'<article class="growth-card locked"><span class="growth-icon">🥚</span><div><h3>孵化的线索还在路上</h3><p>和豆豆完成一次《豆豆回家》后，会把发现带萌芽营地。</p><button disabled>等待新发现</button></div></article>'
    :egg==='ready'
      ?'<article class="growth-card ready"><span class="growth-icon">🥚</span><div><h3>带回营地的一枚新蛋</h3><p>看看纹路和发现地留下的线索，为它选一个合适的环境。</p><button id="open-hatch" class="go">观察线索并孵化</button></div></article>'
      :'<article class="growth-card ready"><span class="growth-icon">🐣</span><div><h3>米粒已经住进伙伴小院</h3><p>米粒喜欢观察草叶和石头。它和图鉴、相册里的故事会一直保留。</p></div></article>'
  growthBody.innerHTML=`
    <section class="growth-grid">
      <article class="growth-card companion-feature">
        <span class="growth-icon">🦕</span>
        <div class="growth-card-copy">
          <p class="growth-kicker">伙伴豆豆</p>
          <h3>${escapeHTML(dodo.name)} · 等级 ${dodo.level}</h3>
          <p>谢谢你陪豆豆一起发现、想办法和回家。</p>
          <div class="growth-meter" aria-label="豆豆成长进度"><i style="width:${growthMeter(dodo)}%"></i></div>
          <small>${dodo.level>=5?'已经积累了很多默契':`再积累 ${xpLeft} 点默契，豆豆就会更了解你。`}</small>
          <div class="growth-chips">${dodo.skills.map(skill=>`<span>${escapeHTML(skill)}</span>`).join('')}</div>
        </div>
      </article>
      ${friends.map(friend=>`
        <article class="growth-card companion-feature">
          <span class="growth-icon">🛡️</span>
          <div class="growth-card-copy">
            <p class="growth-kicker">新伙伴</p>
            <h3>${escapeHTML(friend.name)} · 等级 ${friend.level}</h3>
            <p>从草窝里的蛋长大，喜欢在伙伴小院寻找特别的草叶。</p>
            <div class="growth-chips">${friend.skills.map(skill=>`<span>${escapeHTML(skill)}</span>`).join('')}</div>
          </div>
        </article>`).join('')}
      ${eggCard}
    </section>
    <h3 class="growth-section-title">萌芽营地</h3>
    <section class="facility-grid">
      ${CAMP_FACILITIES.map(facility=>{
        const open=facilityUnlocked(family,facility.id)
        return `<article class="facility-card ${open?'unlocked':'locked'}">
          <span>${facility.icon}</span>
          <div><h4>${facility.name}</h4><p>${open?facility.effect:`解锁条件：${facility.requirement}`}</p></div>
          <b>${open?'已开放':'待发现'}</b>
        </article>`
      }).join('')}
    </section>`
  byId('open-hatch')?.addEventListener('click',renderHatch)
}
function renderHatch(){
  if(family.world.egg!=='ready'){growthTab='camp';renderGrowth();return}
  growthBody.innerHTML=`
    <section class="hatch-view">
      <button id="hatch-back">← 回到营地</button>
      <p class="growth-kicker">孵化观察</p>
      <h3>为这枚蛋选一个合适的环境</h3>
      <div class="clue-cards">
        <article><span>🌿</span><p>它来自温暖、干燥的白垩纪陆地。</p></article>
        <article><span>🛡️</span><p>长大后，背上会长出坚硬的骨甲。</p></article>
        <article><span>🔨</span><p>尾巴末端像一把小锤子。</p></article>
      </div>
      <p class="hatch-question">哪一种照顾方式最合适？</p>
      <div class="hatch-choices">
        <button data-habitat="warm"><strong>🌞 温暖草窝</strong><small>软叶铺地，阳光温暖又干燥</small></button>
        <button data-habitat="water"><strong>🌊 清凉水边</strong><small>整天泡在水里，四周湿漉漉</small></button>
        <button data-habitat="snow"><strong>❄️ 高高雪山</strong><small>只有冰雪，风吹得很冷</small></button>
      </div>`
  growthBody.scrollTop=0
  byId('hatch-back').onclick=()=>{
    growthTab='camp';setGrowthStatus('');renderGrowth();growthBody.scrollTop=0
  }
  for(const button of growthBody.querySelectorAll<HTMLButtonElement>('[data-habitat]')){
    button.onclick=()=>{
      if(button.dataset.habitat!=='warm'){
        setGrowthStatus('再看看骨甲和尾锤的线索。甲龙宝宝需要温暖、干燥的草窝。','error')
        return
      }
      const result=hatchEgg(family)
      if(!result.ok){setGrowthStatus(result.error??'现在还孵化不了。','error');return}
      const committed=commitFamily(result.family)
      if(!committed.ok){setGrowthStatus(committed.error,'error');return}
      if(started&&campSite.root.isEnabled()){dodo.greet(-angle);chime([392,523,659],.18)}
      growthTab='camp'
      setGrowthStatus('米粒破壳啦！图鉴、相册和伙伴小院都记下了这一刻。','success')
      renderGrowth()
      growthBody.scrollTop=0
    }
  }
}
function renderCompendium(){
  const found=new Set(family.world.discovered)
  growthBody.innerHTML=`
    <div class="growth-intro">
      <strong>已发现 ${found.size} / ${COMPENDIUM_ENTRIES.length}</strong>
      <p>浅色卡片记录真实古生物知识，绿色卡片记录奇迹龙岛上的伙伴故事。</p>
    </div>
    <section class="compendium-grid">
      ${COMPENDIUM_ENTRIES.map(entry=>{
        const open=found.has(entry.id)
        return open
          ?`<article class="compendium-card found">
              <div class="compendium-title"><span>${entry.icon}</span><div><small>${entry.category}</small><h3>${entry.title}</h3></div></div>
              <p class="fact"><b>真实知识</b>${entry.fact}</p>
              <p class="fantasy"><b>岛屿故事</b>${entry.fantasy}</p>
            </article>`
          :`<article class="compendium-card secret">
              <div class="compendium-title"><span>❔</span><div><small>尚未发现</small><h3>神秘伙伴</h3></div></div>
              <p>解锁线索：${entry.unlock}</p>
            </article>`
      }).join('')}
    </section>`
}
function renderAlbum(){
  const entries=[...family.world.album].reverse()
  growthBody.innerHTML=entries.length
    ?`<div class="growth-intro"><strong>共享相册 · ${entries.length} 个时刻</strong><p>这里保存大家共同经历的发现，切换玩家后仍然会看见。</p></div>
      <section class="album-list">${entries.map(entry=>{
        const date=new Date(entry.date)
        const label=Number.isNaN(date.getTime())?'冒险日':date.toLocaleDateString('zh-CN')
        return `<article class="album-card">
          <span class="album-icon">${entry.icon}</span>
          <div><time>${label}</time><h3>${escapeHTML(entry.title)}</h3><p>${escapeHTML(entry.detail)}</p></div>
        </article>`
      }).join('')}</section>`
    :`<div class="growth-empty"><span>📖</span><h3>相册还空着</h3><p>第一次走进萌芽营地后，这里会留下大家的共同记忆。</p></div>`
}
function renderPendingImport(){
  if(!pendingImport)return ''
  const profileNames=pendingImport.profiles.map(profile=>`${profile.symbol} ${profile.name}`).join('、')
  const stage=pendingImport.adventure?stageLabels[pendingImport.adventure.stage]:'没有进行中的冒险'
  const challengeRecords=pendingImport.profiles.reduce((total,profile)=>total+profile.challenge.history.length,0)
  const expedition=pendingImport.world.expedition
  return `<section class="import-confirm" role="group" aria-label="确认导入">
    <h4>${pendingImportSource==='rollback'?'恢复上一份存档？':'导入这份备份？'}</h4>
    <p>将替换当前家庭世界、个人档案和冒险进度。确认前会先保留当前存档副本。</p>
    <ul>
      <li>玩家：${escapeHTML(profileNames)}</li>
      <li>相册：${pendingImport.world.album.length} 个 · 图鉴：${pendingImport.world.discovered.length} / ${COMPENDIUM_ENTRIES.length} · 挑战记录：${challengeRecords} 条</li>
      <li>冒险：${stage} · 群岛：${expedition.visited.length} / 6 区、${expedition.observed.length} / 3 物种 · 家庭关卡：${pendingImport.world.creations.length} 份</li>
    </ul>
    <div class="actions"><button id="cancel-import">取消</button><button id="confirm-import" class="go">确认覆盖导入</button></div>
  </section>`
}
function renderSave(){
  const canManage=!started
  const rollbackRaw=localStorage.getItem(PREIMPORT_BACKUP_KEY)
  let rollbackReady=false
  if(rollbackRaw){
    try{rollbackReady=parseFamilyState(JSON.parse(rollbackRaw)).ok}catch{}
  }
  growthBody.innerHTML=`
    <section class="save-section">
      <div class="save-heading"><div><p class="growth-kicker">家庭档案</p><h3>选择今天一起冒险的玩家</h3></div><span>${family.profiles.length} / 4</span></div>
      <div class="profile-grid">
        ${family.profiles.map(profile=>`<button class="profile-card ${profile.color} ${profile.id===family.activeProfileId?'active':''}"
          data-profile="${escapeHTML(profile.id)}" ${canManage?'':'disabled'} aria-pressed="${profile.id===family.activeProfileId}">
          <span>${profile.symbol}</span><strong>${escapeHTML(profile.name)}</strong>
          <small>${profileKindName(profile.kind)} · ${profile.badges.length} 枚个人徽章 · ${profile.challenge.history.length} 条挑战记录</small>
        </button>`).join('')}
      </div>
      ${canManage
        ?`<form id="profile-form" class="profile-form">
            <label>新玩家名字<input id="profile-name" maxlength="12" autocomplete="off" placeholder="最多 12 个字"></label>
            <label>身份<select id="profile-kind"><option value="child">孩子</option><option value="adult">大人</option></select></label>
            <button type="submit">添加玩家</button>
          </form>`
        :'<p class="save-note">冒险进行中会保留本局归属。回到标题后可以切换或添加玩家。</p>'}
    </section>
    <section class="save-section">
      <div class="save-heading"><div><p class="growth-kicker">本地备份</p><h3>导出、导入和恢复</h3></div></div>
      <p class="save-note">备份是保存在本机的 JSON 文件，不会上传网络。导入前会先显示内容摘要并再次确认。</p>
      <div class="actions save-actions">
        <button id="export-backup">导出备份文件</button>
        <button id="import-backup" ${canManage?'':'disabled'}>选择备份文件</button>
        <button id="restore-rollback" ${canManage&&rollbackReady?'':'disabled'}>恢复上一份存档</button>
      </div>
      <input id="backup-file" type="file" accept=".json,application/json" hidden>
      ${renderPendingImport()}
    </section>
    <section class="save-section save-facts">
      <p><b>共享世界</b> 营地设施、豆豆和米粒、图鉴、群岛探索、家庭关卡与相册会随家庭存档一起保存。</p>
      <p><b>个人档案</b> 玩家名字、个人徽章、挑战偏好与行为记录只记在当前选择的玩家名下。</p>
      <p><b>旧档升级</b> v0.4 原档会保留副本，冒险进度和职业分工完整迁入新存档。</p>
    </section>`

  for(const button of growthBody.querySelectorAll<HTMLButtonElement>('[data-profile]')){
    button.onclick=()=>{
      const next=selectProfile(family,button.dataset.profile!)
      const committed=commitFamily(next)
      if(!committed.ok){setGrowthStatus(committed.error,'error');return}
      setGrowthStatus(`现在由${activeProfile(family).name}准备冒险。`,'success')
      renderSave()
    }
  }
  const form=byId('profile-form') as HTMLFormElement|null
  if(form)form.onsubmit=event=>{
    event.preventDefault()
    const name=(byId('profile-name') as HTMLInputElement).value
    const kind=(byId('profile-kind') as HTMLSelectElement).value as ProfileKind
    const result=addProfile(family,{name,kind})
    if(result.error||!result.profile){setGrowthStatus(result.error??'未能添加玩家。','error');return}
    const committed=commitFamily(result.family)
    if(!committed.ok){setGrowthStatus(committed.error,'error');return}
    setGrowthStatus(`已添加${result.profile.name}，并切换为当前玩家。`,'success')
    renderSave()
  }
  byId('export-backup').onclick=()=>{
    const backup=createBackup(family)
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'})
    const href=URL.createObjectURL(blob)
    const link=document.createElement('a')
    link.href=href
    link.download=`dino-wonder-island-backup-${backup.exportedAt.slice(0,10)}.json`
    document.body.append(link);link.click();link.remove()
    window.setTimeout(()=>URL.revokeObjectURL(href),1000)
    setGrowthStatus('备份文件已生成，请保存到你信任的本机位置。','success')
  }
  byId('import-backup').onclick=()=>{
    const input=byId('backup-file') as HTMLInputElement
    input.value=''
    input.click()
  }
  const fileInput=byId('backup-file') as HTMLInputElement
  fileInput.onchange=async()=>{
    const file=fileInput.files?.[0]
    if(!file)return
    if(file.size>2_000_000){
      pendingImport=null;pendingImportSource=null
      setGrowthStatus('备份文件超过 2 MB，当前进度没有变化。','error')
      renderSave();return
    }
    const text=await file.text()
    fileInput.value=''
    const parsed=parseBackup(text)
    if(!parsed.ok){
      pendingImport=null;pendingImportSource=null
      setGrowthStatus(parsed.error,'error')
      renderSave();return
    }
    pendingImport=cloneFamily(parsed.family)
    pendingImportSource='file'
    pendingImportBaseRaw=localStorage.getItem(FAMILY_STORAGE_KEY)
    setGrowthStatus('备份内容有效。请核对下方摘要，再决定是否覆盖导入。','info')
    renderSave()
  }
  byId('restore-rollback').onclick=()=>{
    if(!rollbackRaw)return
    try{
      const parsed=parseFamilyState(JSON.parse(rollbackRaw))
      if(!parsed.ok){setGrowthStatus(parsed.error,'error');return}
      pendingImport=cloneFamily(parsed.family)
      pendingImportSource='rollback'
      pendingImportBaseRaw=localStorage.getItem(FAMILY_STORAGE_KEY)
      setGrowthStatus('已读取上一份存档。核对摘要后再确认恢复。','info')
      renderSave()
    }catch{setGrowthStatus('上一份存档无法读取，当前进度没有变化。','error')}
  }
  byId('cancel-import')?.addEventListener('click',()=>{
    pendingImport=null;pendingImportSource=null
    setGrowthStatus('已取消导入，当前进度没有变化。','info')
    renderSave()
  })
  byId('confirm-import')?.addEventListener('click',confirmPendingImport)
}
function confirmPendingImport(){
  if(!pendingImport)return
  let diskRaw:string|null=null
  try{diskRaw=localStorage.getItem(FAMILY_STORAGE_KEY)}
  catch{setGrowthStatus('无法读取当前存档，导入未开始。','error');return}
  if(diskRaw!==pendingImportBaseRaw){
    pendingImport=null;pendingImportSource=null
    setGrowthStatus('另一页刚刚更新了存档。已取消导入，没有覆盖新进度。','error')
    renderSave();return
  }
  const rollback=diskRaw??JSON.stringify(family)
  try{localStorage.setItem(PREIMPORT_BACKUP_KEY,rollback)}
  catch{setGrowthStatus('没有空间保留旧存档副本，导入未开始。','error');return}
  const next=cloneFamily(pendingImport)
  const written=writeFamilyValue(next)
  if(!written.ok){
    try{localStorage.setItem(FAMILY_STORAGE_KEY,rollback)}catch{}
    setGrowthStatus(`${written.error} 当前存档已恢复。`,'error')
    return
  }
  family=next
  storageBlocked=null
  revision=family.adventure?.revision
  trialsUI.reset()
  gamehallUI.reset()
  actionUI.reset()
  routineUI.refreshVisible()
  pendingImport=null;pendingImportSource=null
  refreshContinue();syncProfileUI()
  setGrowthStatus('备份已恢复。上一份存档保留在「恢复上一份存档」中。','success')
  renderSave()
}
function renderGrowth(){
  const profile=activeProfile(family)
  byId('growth-sub').textContent=growthMode==='home'
    ?`${profile.symbol} ${profile.name}今天准备去哪里？`
    :'冒险暂停时会保留当前进度。'
  for(const button of growthTabs.querySelectorAll<HTMLButtonElement>('button')){
    const active=button.dataset.tab===growthTab
    button.classList.toggle('active',active)
    button.setAttribute('aria-selected',String(active))
  }
  if(growthNotice.text||storageBlocked){
    const blocked=storageBlocked&&!growthNotice.text
    setGrowthStatus(blocked?storageBlocked!:growthNotice.text,blocked?'error':growthNotice.kind)
  }else growthStatus.hidden=true
  if(growthTab==='camp')renderCamp()
  else if(growthTab==='book')renderCompendium()
  else if(growthTab==='album')renderAlbum()
  else if(growthTab==='routine')routineUI.renderSettings(growthBody)
  else if(growthTab==='record')growthBody.innerHTML=renderChallengeRecord(profile)
  else renderSave()
}
function openGrowth(mode:'home'|'pause'|'camp',tab:GrowthTab='camp'){
  if(story.open||rolePicker.open||roleBook.open||echoBook.open||challengeUI.isOpen()||worldUI.isOpen()||creatorUI.isOpen()||lanUI.isOpen()||trialsUI.isOpen()||gamehallUI.isOpen()||actionUI.isOpen())return
  stopVoice();tip.style.opacity='0'
  if(menu.open)menu.close()
  growthMode=mode
  growthTab=tab
  reopenPauseAfterGrowth=mode==='pause'
  pendingImport=null;pendingImportSource=null
  growthNotice={text:'',kind:'info'}
  if(!growth.open)growth.showModal()
  renderGrowth()
  growthBody.scrollTop=0
}
function closeGrowth(){
  pendingImport=null;pendingImportSource=null
  if(growth.open)growth.close()
}
let coopGuideStep:CoopGuideStep=1
let coopGuideContext=''
function currentCoopContext(){
  return `${game.stage}:${game.method}`
}
function renderCoopGuide(){
  const guide=coopGuide(coopGuideStep,{
    stage:game.stage,
    activePlayer:game.activePlayer,
    role:game.role,
    leader:game.leader,
  })
  const title=`第 ${guide.step} 步 · ${guide.title}`
  if(teamGuideTitle.textContent!==title)teamGuideTitle.textContent=title
  if(teamGuideCopy.textContent!==guide.copy)teamGuideCopy.textContent=guide.copy
  team.dataset.step=String(guide.step)
}
function setCoopStep(step:CoopGuideStep){
  coopGuideStep=step
  renderCoopGuide()
}
function syncUI(){
  const visible=started&&game.coop&&(game.stage==='camp'||game.stage==='trail'||game.stage==='build')
  team.hidden=!visible
  if(!visible){coopGuideContext='';coopGuideStep=1;return}
  const context=currentCoopContext()
  if(context!==coopGuideContext){
    coopGuideContext=context
    coopGuideStep=1
  }
  const who=playerName(game.activePlayer)
  const other=playerName(game.activePlayer==='child'?'parent':'child')
  roleButton.textContent=`① 当前：${who} · 换人`
  roleButton.setAttribute('aria-label',`第 1 步：当前由${who}操作，点击换给${other}`)
  teamRole.textContent=`② 职业：${roleName(game.role)}`
  teamRole.setAttribute('aria-label',`第 2 步：${who}的职业是${roleName(game.role)}，点击选择`)
  teamNote.textContent='③ 分工笔记'
  teamNote.setAttribute('aria-label',`第 3 步：查看${who}的${roleName(game.role)}分工线索`)
  teamLeader.textContent=`④ 队长：${playerName(game.leader)}`
  teamLeader.setAttribute('aria-label',`第 4 步：当前小队长是${playerName(game.leader)}，点击交接`)
  renderCoopGuide()
}
function switchPlayer(){
  if(!game.coop)return
  game.switchPlayer()
  setCoopStep(2)
  syncUI();saveGame()
  const text=`现在由${roleName(game.role)}操作。`
  if(!byId('workshop').hidden)ui.say(text);else message(text)
}
function showRolePicker(){
  if(!game.coop)return
  stopVoice();tip.style.opacity='0'
  setCoopStep(2)
  byId('role-title').textContent=`${playerName(game.activePlayer)}选择职业`
  byId('role-copy').textContent=`第 2 步 · 给${playerName(game.activePlayer)}选分工。选好后点“③ 分工笔记”查看线索。`
  const options=byId('role-options')
  options.replaceChildren(...roleList.map(info=>{
    const button=document.createElement('button')
    button.id='role-opt-'+info.id
    button.dataset.role=info.id
    button.classList.toggle('chosen',game.role===info.id)
    button.innerHTML=`<strong>${info.symbol} ${info.name}</strong><small>${info.hint}</small>`
    button.onclick=()=>{
      game.setPlayerRole(game.activePlayer,info.id)
      setCoopStep(3)
      rolePicker.close();syncUI();saveGame()
      const text=`现在由${info.name}操作。`
      if(game.stage==='build'&&!byId('workshop').hidden)ui.say(text);else message(text)
    }
    return button
  }))
  if(!rolePicker.open)rolePicker.showModal()
}
function openRoleNote(){
  if(!game.coop)return
  const stage=game.stage==='build'||game.stage==='arrived'?'build':'trail'
  const other=playerName(game.activePlayer==='child'?'parent':'child')
  byId('role-book-title').textContent=`第 3 步 · ${playerName(game.activePlayer)}的${roleName(game.role)}线索`
  const text=roleClue(game.role,stage,game.method)
  byId('role-book-text').textContent=text
  byId('role-book-foot').textContent=`把这条线索说给${other}听。另一位需要分工时，再从 ① 换人开始；双方都准备好后看 ④ 队长。`
  setCoopStep(4)
  if(!roleBook.open)roleBook.showModal()
  speak(text)
}
function hidePanels(){
  coopGuideContext=''
  coopGuideStep=1
  byId('workshop').hidden=true
  byId('sockets').hidden=true
  byId('finish').hidden=true
  byId('depart').hidden=true
  byId('anchor').hidden=true
  byId('leader-go').hidden=true
  byId('help').hidden=true
  growthButton.hidden=true
  team.hidden=true
}

function placeCamp(){
  visitor.root.setEnabled(false)
  campSite.root.setEnabled(true)
  crossing.hide()
  adult.root.setEnabled(false)
  parent.root.setEnabled(game.coop)
  girl.stop();dodo.stop();adult.stop()
  if(parent.root.isEnabled())parent.stop()
  girl.pos.set(campStart.x,0,campStart.z);dodo.pos.set(campDodoStart.x,0,campDodoStart.z)
  if(parent.root.isEnabled())parent.pos.set(campStart.x-1.32,0,campStart.z+.18)
  girl.root.rotation.set(0,.2,0);dodo.root.rotation.set(0,-.35,0)
  if(parent.root.isEnabled())parent.root.rotation.set(0,.28,0)
  angle=0;pitch=.49;zoom=7.6;follow=0;hideAt=0
  center.set((campStart.x+campDodoStart.x)*.5,.83,(campStart.z+campDodoStart.z)*.5)
  marker.setEnabled(false);hidePanels()
  byId('look').hidden=false;byId('reset').hidden=false;byId('pause').hidden=false
  growthButton.hidden=false
  byId('tip').hidden=false;byId('task').textContent=game.stage==='returned'?'故事完成':'萌芽营地'
  byId('count').hidden=true
  const journal=byId('journal') as HTMLButtonElement
  journal.disabled=true;journal.classList.remove('ready')
  byId('depart').hidden=game.stage==='returned'
  world.flow.setEnabled(!focusOn)
  syncUI();view()
}
function placeForest(){
  visitor.root.setEnabled(true)
  campSite.root.setEnabled(false)
  crossing.hide();adult.root.setEnabled(false);parent.root.setEnabled(game.coop)
  girl.stop();dodo.stop()
  if(parent.root.isEnabled())parent.stop()
  girl.pos.set(-.86,0,-1.58);dodo.pos.set(1.02,0,-1.50)
  if(parent.root.isEnabled())parent.pos.set(-2.19,0,-1.05)
  girl.root.rotation.set(0,-.47,0);dodo.root.rotation.set(0,.55,0)
  if(parent.root.isEnabled())parent.root.rotation.set(0,-.22,0)
  angle=0;pitch=.49;zoom=8.1;follow=0;hideAt=0
  center.set(0,.77,.12)
  marker.setEnabled(false);hidePanels()
  byId('look').hidden=false;byId('reset').hidden=false;byId('pause').hidden=false
  byId('tip').hidden=false
  const journal=byId('journal') as HTMLButtonElement
  journal.disabled=false;byId('count').hidden=false;ui.record()
  byId('help').hidden=false
  world.flow.setEnabled(!focusOn)
  syncUI();view()
}
function enterRiver(){
  visitor.root.setEnabled(false)
  campSite.root.setEnabled(false)
  marker.setEnabled(false)
  keys.clear();pointers.clear()
  adult.root.setEnabled(false);parent.root.setEnabled(game.coop)
  byId('look').hidden=true;byId('reset').hidden=true;byId('tip').hidden=true;byId('depart').hidden=true
  const journal=byId('journal') as HTMLButtonElement
  journal.disabled=true;byId('count').hidden=true
  saveGame();syncUI()
}
function prepareRiver(){
  visitor.root.setEnabled(false)
  campSite.root.setEnabled(false)
  adult.root.setEnabled(false);parent.root.setEnabled(game.coop)
  byId('look').hidden=true;byId('reset').hidden=true;byId('tip').hidden=true;byId('depart').hidden=true
  const journal=byId('journal') as HTMLButtonElement
  journal.disabled=true;byId('count').hidden=true
  ui.begin()
  syncUI()
}
function showArrived(){
  visitor.root.setEnabled(false)
  campSite.root.setEnabled(false)
  hidePanels()
  marker.setEnabled(false)
  parent.root.setEnabled(game.coop)
  const journal=byId('journal') as HTMLButtonElement
  journal.disabled=true
  byId('count').hidden=true
  crossing.settle(game)
  adult.root.setEnabled(false)
  dodo.greet(-.35);girl.greet(.25)
  chime([392,494,587])
  byId('look').hidden=true;byId('reset').hidden=true;byId('tip').hidden=true;byId('depart').hidden=true
  ui.arrived()
  syncUI()
}
function endingText(){
  const route=game.completed.size===2?'既搭了桥又摆出了石头路':game.completed.has('bridge')?'修好了木桥':'摆出了一条石头路'
  const badges=[...game.badges].map(badge=>`你还获得了${badge}。`).join('')
  return `你观察了两种足迹，${route}，还用回声找到了妈妈！${badges}`
}
function showStory(title:string,text:string,label:string,next:()=>void){
  tip.style.opacity='0'
  story.classList.toggle('reunion',game.stage==='reunion')
  byId('story-exit').hidden=game.stage!=='reunion'
  view()
  scene.render()
  byId('story-title').textContent=title
  byId('story-text').textContent=text
  byId('story-action').textContent=label
  storyNext=next
  if(!story.open)story.showModal()
  speak(text)
}
function showEnding(){
  showStory('豆豆回家啦！',endingText(),'在营地休息',()=>{
    tip.textContent=lastGrowthEvents.length
      ?'欢迎回到萌芽营地！点右上角的成长手册，看看新记下的发现。'
      :'欢迎回到萌芽营地！豆豆今天很开心。'
    tip.style.opacity='1'
    hideAt=time+Math.max(4.5,speak(tip.textContent)/1000+1.1)
    saveGame()
  })
}
function findFamily(){
  if(game.stage==='arrived')game.reunite()
  if(game.stage!=='reunion')return
  hidePanels()
  campSite.root.setEnabled(false)
  parent.root.setEnabled(game.coop)
  crossing.settle(game)
  byId('look').hidden=true
  byId('reset').hidden=true
  tip.hidden=true
  byId('count').hidden=true
  byId('task').textContent='一家团聚'
  adult.root.setEnabled(true)
  adult.pos.set(riverOrigin.x+2.18,0,riverOrigin.z+2.42)
  adult.root.rotation.set(0,-.55,0)
  girl.root.rotation.set(0,.43,0)
  dodo.root.rotation.set(0,-.2,0)
  adult.greet(.25);dodo.greet(-.35);girl.greet(.25)
  chime([196,247,330,494,659],.25)
  saveGame()
  showStory('找到家人啦！','豆豆和妈妈团聚了。一起回萌芽营地吧！','带豆豆回营',returnCamp)
}
function returnCamp(){
  if(game.stage!=='reunion')return
  const issue=game.returnCamp()
  if(issue){message(issue);return}
  const result=recordAdventure(family,{
    profileId:family.activeProfileId,
    coop:game.coop,
    badges:[...game.badges],
    completed:[...game.completed],
  })
  const committed=commitFamily(result.family)
  lastGrowthEvents=committed.ok?result.events:[]
  placeCamp()
  saveGame()
  showEnding()
}
function startNew(coop:boolean){
  const existing=readSave()
  if(existing){
    if(!routineUI.canBeginActivity())return
    if(!window.confirm('开始新的故事会覆盖本章进度，成长手册会保留。确定吗？'))return
  }
  if(!routineUI.beginActivity())return
  revision=existing?.revision
  game.reset({coop,difficulty:selectedDifficulty()})
  lastGrowthEvents=[]
  const visit=recordCampVisit(family)
  if(visit.event)commitFamily(visit.family)
  started=true;home.hidden=true
  unlock();soundSetting(soundOn,focusOn)
  if(story.open)story.close()
  placeCamp()
  showStory('豆豆回家','清晨的萌芽营地，豆豆正焦急地寻找家人。看看营火，和豆豆打个招呼，准备好就出发吧！','出发',()=>{
    tip.textContent='看看营火和豆豆，准备好了就点「出发寻找线索」。'
    tip.style.opacity='1'
    hideAt=time+Math.max(4.5,speak(tip.textContent)/1000+1.1)
    saveGame()
  })
  saveGame()
}
function continueGame(){
  const stored=readSave()
  if(!stored)return
  if(!routineUI.beginActivity())return
  if(story.open)story.close()
  const data:StoredSave={...stored}
  revision=stored.revision
  if(data.stage==='crossing')data.stage='build'
  game.restore(data)
  started=true;home.hidden=true
  unlock();applySettings()
  if(game.stage==='camp'){placeCamp();message('继续在营地准备出发吧。')}
  else if(game.stage==='trail'){placeForest();message('继续寻找森林里的足迹吧。')}
  else if(game.stage==='build'){prepareRiver()}
  else if(game.stage==='arrived')showArrived()
  else if(game.stage==='reunion')findFamily()
  else if(game.stage==='returned'){placeCamp();showEnding()}
  if(walkingStage()&&Array.isArray(data.positions)){
    const group=[girl,dodo,parent]
    data.positions.slice(0,group.length).forEach((pose,index)=>{
      if(!Array.isArray(pose)||pose.length!==3||!pose.every(Number.isFinite))return
      const [east,north,rotation]=pose
      if(!clear({x:east,z:north}))return
      group[index].pos.set(east,0,north)
      group[index].root.rotation.y=rotation
    })
    center.set((girl.pos.x+dodo.pos.x)/2,.77,(girl.pos.z+dodo.pos.z)/2+1.24)
    view()
  }
  saveGame()
}
function goTitle(){
  if(!saveGame())return
  routineUI.finishSession(true)
  stopVoice();soundSetting(soundOn,true)
  keys.clear();pointers.clear()
  reopenPauseAfterGrowth=false
  if(story.open)story.close();if(ui.book.open)ui.book.close();if(menu.open)menu.close()
  if(rolePicker.open)rolePicker.close();if(roleBook.open)roleBook.close();if(growth.open)growth.close()
  challengeUI.close();worldUI.close();creatorUI.close();lanUI.close();trialsUI.close();gamehallUI.close();actionUI.close()
  started=false;home.hidden=false
  hidePanels();refreshContinue()
}
function openSettings(){
  if(story.open||rolePicker.open||roleBook.open||echoBook.open||growth.open||challengeUI.isOpen()||worldUI.isOpen()||creatorUI.isOpen()||lanUI.isOpen()||trialsUI.isOpen()||gamehallUI.isOpen()||actionUI.isOpen())return
  menuMode='settings'
  byId('menu-title').textContent='设置'
  byId('menu-copy').textContent='调整画质、旁白和专注模式，随时可以回来。'
  byId('perf').textContent=''
  byId('menu-growth').hidden=true
  byId('to-title').hidden=true
  byId('resume').textContent='关闭设置'
  if(!menu.open)menu.showModal()
}
function view(){
  if(walkingStage()){
    camera.position.set(center.x+zoom*Math.sin(angle)*Math.cos(pitch),center.y+zoom*Math.sin(pitch),center.z-zoom*Math.cos(angle)*Math.cos(pitch))
    camera.setTarget(center)
  }else{
    crossing.frameCamera(camera,game.stage==='build'&&game.method==='stones'?ui.dots:[],game.stage)
  }
  for(const {mesh,x,z,r} of world.trunkMeshes){
  if(!walkingStage()){
      mesh.setEnabled(z>8.4||x<.8||x>12.6)
      continue
    }
    const dx=x-center.x,dz=z-center.z
    const front=dx*Math.sin(angle)-dz*Math.cos(angle)
    const lateral=dx*Math.cos(angle)+dz*Math.sin(angle)
    mesh.setEnabled(front<.8||Math.abs(lateral)>r+2.05)
  }
}
view()
function message(s:string){
  tip.textContent=s;tip.style.opacity='1'
  hideAt=time+Math.max(4.2,speak(s)/1000+1.1)
}
function hello(){
  if(!walkingStage())return
  girl.stop(); dodo.stop();marker.setEnabled(false)
  if(parent.root.isEnabled())parent.stop()
  dodo.greet(-angle);girl.greet(-angle);message('豆豆开心地摇了摇尾巴！')
  chime([165,208,165],.22)
  if(parent.root.isEnabled())parent.greet(-angle)
}
function examine(){
  if(game.stage==='camp'||game.stage==='returned'){
    if(distance(girl.pos,campfire)<2.35)message('营火暖暖的，豆豆好奇地摇着尾巴。准备好了就出发吧！')
    else message('营火在营地中间，走近看看吧。')
    return
  }
  if(game.stage!=='trail')return
  const footprint=prints.reduce((a,b)=>distance(girl.pos,a)<distance(girl.pos,b)?a:b)
  if(distance(footprint,girl.pos)>2.6){
  message('走近岔路上的脚印，再仔细看看吧。')
    return
  }
  marker.position.set(footprint.x,0,footprint.z);marker.setEnabled(true)
  game.tracks.add(footprint.type)
  chime([523,659])
  ui.record()
  const clue=footprint.type==='三趾印'?'三趾印旁有干树皮。':'圆脚印里有水珠。'
  message(clue+(game.tracks.size===2?'点左上角判断路线！':'再去看看另一串。'))
  saveGame()
}
byId('look').onclick=examine
byId('reset').onclick=()=>{angle=0;pitch=.49;zoom=walkingStage()&&(game.stage==='camp'||game.stage==='returned')?7.6:8.1;view()}
const keys=new Set<string>()
function showPauseMenu(){
  menuMode='pause'
  keys.clear();pointers.clear()
  byId('menu-title').textContent='休息一下'
  byId('menu-copy').innerHTML='点击地面移动，拖动画面转动视角。<br>滚轮或双指缩放，放大镜观察足迹。'
  byId('perf').textContent=Math.round(engine.getFps())+' FPS · '+engine.getRenderWidth()+' × '+engine.getRenderHeight()
  byId('to-title').hidden=false
  byId('menu-growth').hidden=false
  byId('menu-growth').onclick=()=>openGrowth('pause','camp')
  byId('resume').textContent='继续探险'
  stopVoice();soundSetting(soundOn,true)
  if(!menu.open)menu.showModal()
}
function pause(){
  if(!started||menu.open||ui.book.open||story.open||echoBook.open||rolePicker.open||roleBook.open||growth.open||challengeUI.isOpen()||worldUI.isOpen()||creatorUI.isOpen()||lanUI.isOpen()||trialsUI.isOpen()||gamehallUI.isOpen()||actionUI.isOpen())return
  saveGame()
  showPauseMenu()
}
byId('pause').onclick=pause
byId('resume').onclick=()=>{menu.close();if(menuMode==='pause'&&started)saveGame()}
byId('to-title').onclick=goTitle
byId('story-exit').onclick=goTitle
byId('new-game').onclick=()=>startNew(false)
byId('coop-game').onclick=()=>startNew(true)
byId('continue-game').onclick=continueGame
byId('home-settings').onclick=openSettings
byId('home-challenge').onclick=()=>{if(!routineUI.beginActivity())return;unlock();challengeUI.open()}
byId('home-world').onclick=()=>{if(!routineUI.beginActivity())return;unlock();worldUI.open()}
byId('home-trials').onclick=()=>{if(!routineUI.beginActivity())return;unlock();trialsUI.open()}
byId('home-gamehall').onclick=()=>{if(!routineUI.beginActivity())return;unlock();gamehallUI.open()}
byId('home-action').onclick=()=>{if(!routineUI.beginActivity())return;unlock();actionUI.open()}
byId('home-creator').onclick=()=>{if(!routineUI.beginActivity())return;unlock();creatorUI.open()}
byId('home-lan').onclick=()=>{if(!routineUI.beginActivity())return;unlock();lanUI.open()}
byId('world-trials').onclick=()=>{
  if(!routineUI.beginActivity())return
  worldUI.close();unlock();trialsUI.open()
}
byId('home-growth').onclick=()=>openGrowth('home','camp')
byId('home-profile').onclick=()=>openGrowth('home','save')
growthButton.onclick=()=>openGrowth('camp','camp')
byId('close-growth').onclick=closeGrowth
growthTabs.onclick=event=>{
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-tab]')
  if(!button)return
  growthTab=button.dataset.tab as GrowthTab
  setGrowthStatus('')
  renderGrowth()
  growthBody.scrollTop=0
}
byId('depart').onclick=()=>{
  if(game.stage!=='camp')return
  game.startTrail();placeForest()
  message('看看岔路两边，哪串脚印沾着水珠？')
  saveGame()
}
byId('role').onclick=switchPlayer
teamRole.onclick=showRolePicker
teamLeader.onclick=()=>{
  if(!game.coop)return
  setCoopStep(4)
  game.toggleLeader();syncUI();saveGame()
  if(game.stage==='build'&&!byId('workshop').hidden)ui.refresh()
  const text=`现在由${playerName(game.leader)}当小队长。`
  if(game.stage==='build'&&!byId('workshop').hidden)ui.say(text);else message(text)
}
teamNote.onclick=openRoleNote
byId('close-role-picker').onclick=()=>rolePicker.close()
byId('close-role-book').onclick=()=>roleBook.close()
rolePicker.oncancel=e=>e.preventDefault()
roleBook.onclose=()=>stopVoice()
byId('find-family').onclick=listenForFamily
byId('story-action').onclick=()=>{stopVoice();const next=storyNext;story.close();next()}
story.oncancel=e=>e.preventDefault()
menu.onclose=()=>{soundSetting(soundOn,!started||focusOn)}
growth.onclose=()=>{
  pendingImport=null;pendingImportSource=null
  if(reopenPauseAfterGrowth&&started){
    reopenPauseAfterGrowth=false
    showPauseMenu()
  }
}
for(const setting of [quality,soundSelect,focusSelect])setting.onchange=()=>{
  applySettings()
  if(soundOn)unlock()
  soundSetting(soundOn,true)
  try{localStorage.setItem('dino-settings',JSON.stringify({quality:String(quality.selectedIndex),sound:soundOn,focus:focusOn}))}catch{}
  saveGame()
}
window.onkeydown=e=>{
  if(!started||menu.open||ui.book.open||story.open||echoBook.open||rolePicker.open||roleBook.open||growth.open||challengeUI.isOpen()||worldUI.isOpen()||creatorUI.isOpen()||lanUI.isOpen()||trialsUI.isOpen()||gamehallUI.isOpen()||actionUI.isOpen())return
  if(e.key==='Escape'){e.preventDefault();pause();return}
  if(!walkingStage())return
  if(e.code==='Space'&&!e.repeat&&e.target===document.body)hello()
  keys.add(e.code)
}
window.onkeyup=e=>keys.delete(e.code)
window.onblur=()=>keys.clear()

function tap(x:number,y:number){
  const hit=scene.pick(x,y,m=>m.isEnabled()&&(m===world.floor||dinoParts.has(m)||girlParts.has(m)||parentParts.has(m)||visitorParts.has(m)||m===campSite.fire))
  if(!hit?.pickedPoint||!hit.pickedMesh)return
  if(visitorParts.has(hit.pickedMesh)){
    visitor.greet(-angle)
    game.badges.add('森林访客')
    message('发现了树下的小三角龙！它在倒下的树旁停下了。')
    chime([185,233,294])
    saveGame()
    return
  }
  if(hit.pickedMesh===campSite.fire){examine();return}
  if(dinoParts.has(hit.pickedMesh)||girlParts.has(hit.pickedMesh)||parentParts.has(hit.pickedMesh)){hello();return}
  if(!walkingStage())return
  const p=hit.pickedPoint
  const aim=girl.go({x:clamp(p.x,-6.4,4.5),z:clamp(p.z,-4.6,game.stage==='trail'?7.1:-.94)})
  if(!aim){marker.setEnabled(false);message('走到小径上试试吧。')}else{
    marker.position.set(aim.x,0,aim.z);marker.setEnabled(true)
    if(distance(p,aim)>.73)message('这里走不过去，绕着试试吧。')
    else hideAt=0
  }
}
const pointers=new Map<number,{x:number,y:number}>()
let travel=0
function separation(){
  const [a,b]=[...pointers.values()]
  return Math.hypot(a.x-b.x,a.y-b.y)
}
canvas.onpointerdown=e=>{
  if(!walkingStage()||story.open||menu.open||ui.book.open||rolePicker.open||roleBook.open||growth.open||challengeUI.isOpen()||worldUI.isOpen()||creatorUI.isOpen()||lanUI.isOpen()||trialsUI.isOpen()||gamehallUI.isOpen()||actionUI.isOpen())return
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});travel=pointers.size===1?0:50
}
canvas.onpointermove=e=>{
  const p=pointers.get(e.pointerId)
  if(!p)return
  const dx=e.clientX-p.x,dy=e.clientY-p.y
  const old=pointers.size===2?separation():0
  p.x=e.clientX;p.y=e.clientY
  travel+=Math.hypot(dx,dy)
  if(old)zoom=clamp(zoom*old/Math.max(1,separation()),5.4,11)
  else if(travel>6){
    angle=clamp(angle-dx*.005,-1.22,1.22)
    pitch=clamp(pitch+dy*.004,.32,1.06)
  }
  view()
}
canvas.onpointerup=e=>{
  if(pointers.delete(e.pointerId)&&travel<7)tap(e.clientX,e.clientY)
}
canvas.onpointercancel=e=>pointers.delete(e.pointerId)
canvas.onwheel=e=>{if(!walkingStage())return;e.preventDefault();zoom=clamp(zoom+e.deltaY*.006,5.4,11);view()}
canvas.oncontextmenu=e=>e.preventDefault()

const held=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
function update(dt:number){
  time+=dt
  if(!focusOn){
    world.flow.position.z=.33*Math.sin(time*1.4)
    world.flow.position.x=.05*Math.cos(time*2)
    campSite.fire.scaling.y=1+.04*Math.sin(time*8)
  }else{
    campSite.fire.scaling.y=1
  }
  if(game.stage==='build'||game.stage==='crossing'||game.stage==='arrived'){
    const wasCrossing=game.stage==='crossing'
    crossing.update(game,dt,time)
    if(adult.root.isEnabled())adult.update(dt,time,1.7)
    if(wasCrossing&&game.stage==='arrived')showArrived()
    view()
    return
  }
  if(!walkingStage()){view();return}
  if(game.stage==='trail'&&!focusOn)visitor.update(dt,time,1)
  const x=held('KeyD','ArrowRight')-held('KeyA','ArrowLeft')
  const z=held('KeyW','ArrowUp')-held('KeyS','ArrowDown')
  if(x||z){
    const step=(keys.has("ShiftLeft")?4.25:2.57)*dt/Math.hypot(x,z)
    const p={x:girl.pos.x+step*(x*Math.cos(angle)-z*Math.sin(angle)),z:girl.pos.z+step*(x*Math.sin(angle)+z*Math.cos(angle))}
    if(clear(p)&&(game.stage==='trail'||p.z<=-.94))girl.go(p)
    else girl.stop()
    marker.setEnabled(false);hideAt=0
  }
  girl.update(dt,time,keys.has('ShiftLeft')?4.25:2.57)
  const gap=distance(dodo.pos,girl.pos)
  follow-=dt
  if(gap>1.97 && follow<=0){
    follow=.24
    dodo.go({x:girl.pos.x,z:girl.pos.z},true)
  }
  if(gap<1.43 && dodo.following && straight(dodo.pos,girl.pos)){
    dodo.stop()
    dodo.facePlayer(girl.pos)
  }
  if(!girl.moving && !dodo.moving && follow<=0 && pointers.size===0){
    const target=restingPlace(girl.pos,dodo.pos,angle)
    if(target)dodo.go(target)
    follow=.2
  }
  if(parent.root.isEnabled()){
    const parentGap=distance(parent.pos,girl.pos)
    if(parentGap>2.1&&!parent.moving)parent.go({x:girl.pos.x,z:girl.pos.z},true)
    if(parentGap<1.5&&parent.moving&&parent.following&&straight(parent.pos,girl.pos))parent.stop()
    parent.update(dt,time,3.15)
  }
  const walking=dodo.moving
  dodo.update(dt,time,gap>3.35?5.2:3.02)
  if(walking&&!dodo.moving)dodo.facePlayer(girl.pos)
  if(marker.isEnabled()&&distance(girl.pos,marker.position)<.13)marker.setEnabled(false)
  if(time>hideAt)tip.style.opacity='0'
  const f=1-Math.exp(-dt*4)
  const lead=Math.min(1.55,zoom*.18)*Math.cos(pitch)
  center.x+=((girl.pos.x+dodo.pos.x)*.5-lead*Math.sin(angle)-center.x)*f
  center.z+=((girl.pos.z+dodo.pos.z)*.5+lead*Math.cos(angle)-center.z)*f
  view()
}
syncProfileUI()
refreshContinue()
try{applySettings(JSON.parse(localStorage.getItem('dino-settings')||'null')??readSave()?.settings)}catch{applySettings()}
scene.executeWhenReady(()=>{
  scene.render()
  performance.mark('forest-first-render')
  loading.style.display='none'
  engine.runRenderLoop(()=>{
    if(document.hidden||!started)return
    const seconds=Math.min(engine.getDeltaTime()/1000,1)
    if(menu.open||growth.open)game.pauseTime+=seconds
    else if(ui.givingHelp)game.helpTime+=seconds
    else if(!story.open&&game.stage!=='returned')game.playTime+=seconds
    if(menu.open||ui.book.open||story.open||echoBook.open||rolePicker.open||roleBook.open||growth.open||challengeUI.isOpen()||worldUI.isOpen()||creatorUI.isOpen()||lanUI.isOpen()||trialsUI.isOpen()||gamehallUI.isOpen()||actionUI.isOpen())return
    update(Math.min(seconds,.08))
    scene.render()
  })
})
const lanInvite=new URLSearchParams(location.search).get('lan')
if(lanInvite&&routineUI.beginActivity()){unlock();lanUI.open(lanInvite)}
let routineTickAt=performance.now()
window.setInterval(()=>{
  const now=performance.now()
  const elapsed=Math.min(5,Math.max(0,(now-routineTickAt)/1000))
  routineTickAt=now
  const playing=!document.hidden&&(
    (started&&!menu.open&&!growth.open&&!actionUI.isOpen())||
    challengeUI.isOpen()||worldUI.isOpen()||creatorUI.isOpen()||lanUI.isOpen()||trialsUI.isOpen()||gamehallUI.isOpen()||
    (actionUI.isOpen()&&!actionUI.isPaused())
  )
  if(playing)routineUI.tick(elapsed)
  else routineUI.refreshVisible()
},1000)
window.addEventListener('beforeunload',()=>saveGame())
window.addEventListener('pagehide',()=>routineUI.finishSession(true))
document.addEventListener('visibilitychange',()=>{
  routineTickAt=performance.now()
  if(document.hidden)saveGame()
})
if(import.meta.env.PROD){
  const offlineHost=['127.0.0.1','localhost','[::1]'].includes(location.hostname)
  if(offlineHost&&'serviceWorker' in navigator){
    navigator.serviceWorker.register('/sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
      byId('offline').textContent='首章已缓存，可以离线继续'
    }).catch(()=>{byId('offline').textContent='缓存未就绪，请保持本机服务开启'})
  }else{
    if('serviceWorker' in navigator)navigator.serviceWorker.getRegistrations?.().then(regs=>Promise.all(regs.map(reg=>reg.unregister()))).catch(()=>{})
    byId('offline').textContent=githubPagesHost?'在线版本已就绪，进度保存在本机浏览器':'局域网模式，请保持电脑上的服务开启'
  }
}
