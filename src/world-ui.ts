import {
  EXPEDITION_EDGES,
  EXPEDITION_REGIONS,
  EXPEDITION_SIDE_QUESTS,
  EXPEDITION_SPECIES,
  EXPEDITION_WEATHER_ORDER,
  advanceExpeditionWeather,
  assignRandomTask,
  completeExpeditionTask,
  destinationsFrom,
  expeditionRegionById,
  expeditionSpeciesById,
  expeditionWeatherById,
  observeHere,
  solveExpeditionTask,
  travelExpedition,
  type ExpeditionRegionId,
  type ExpeditionState,
  type ExpeditionStep,
  type ExpeditionTask,
} from './world'
import { cloneFamily, recordExpedition, type FamilyState } from './family'

type CommitResult={ok:true}|{ok:false;error:string}

export interface WorldHost {
  family:()=>FamilyState
  commit:(next:FamilyState)=>CommitResult
  stop:()=>void
  chime:(notes:number[],duration?:number)=>void
}

export interface WorldController {
  open:()=>void
  close:()=>void
  isOpen:()=>boolean
}

const escapeHTML=(value:string)=>value.replace(/[&<>"']/g,character=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
}[character]!))
const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const seedNow=()=>{
  if(typeof crypto!=='undefined'&&'getRandomValues' in crypto)return crypto.getRandomValues(new Uint32Array(1))[0]
  return (Date.now()^Math.floor(performance.now()*1000))>>>0
}
const stepText=(step:ExpeditionStep)=>{
  if(step==='wait')return '等下一段天气'
  return `前往${expeditionRegionById(step.slice(7) as ExpeditionRegionId).name}`
}

export function mountWorldBook(host:WorldHost):WorldController{
  const dialog=byId<HTMLDialogElement>('worldbook')
  const closeButton=byId<HTMLButtonElement>('close-worldbook')
  const weatherBox=byId('world-weather')
  const progressBox=byId('world-progress')
  const regionPanel=byId('world-region-panel')
  const connections=byId('world-connections')
  const map=byId('world-map')
  const waitButton=byId<HTMLButtonElement>('world-wait')
  const observeButton=byId<HTMLButtonElement>('world-observe')
  const sideQuests=byId('world-sidequests')
  const taskPanel=byId('world-task-panel')
  const taskBody=byId('world-task-body')
  const newTaskButton=byId<HTMLButtonElement>('world-new-task')
  const hintButton=byId<HTMLButtonElement>('world-task-hint')
  const completeButton=byId<HTMLButtonElement>('world-complete-task')
  const status=byId('worldbook-status')
  let hintIndex=0
  let message=''
  let messageKind:'info'|'error'|'success'='info'

  const expedition=()=>host.family().world.expedition
  const setStatus=(text:string,kind:'info'|'error'|'success'='info')=>{
    message=text;messageKind=kind
    status.hidden=!text;status.textContent=text;status.dataset.kind=kind
  }
  const commitExpedition=(next:ExpeditionState)=>({
    next,
    ...recordExpedition(host.family(),next,new Date().toISOString()),
  })
  const save=(next:ExpeditionState)=>{
    const result=commitExpedition(next)
    const committed=host.commit(result.family)
    if(!committed.ok){setStatus(committed.error,'error');return {ok:false as const,error:committed.error}}
    return {ok:true as const,event:result.event}
  }
  const neighborState=(state:ExpeditionState)=>{
    const allowed=new Set(destinationsFrom(state.region,state.weather))
    const neighbors=new Map<ExpeditionRegionId,{allowed:boolean}>()
    for(const edge of EXPEDITION_EDGES){
      if(edge.a!==state.region&&edge.b!==state.region)continue
      const other=edge.a===state.region?edge.b:edge.a
      neighbors.set(other,{allowed:allowed.has(other)})
    }
    return neighbors
  }
  const renderWeather=(state:ExpeditionState)=>{
    const weather=expeditionWeatherById(state.weather),day=1+Math.floor(state.weatherStep/4)
    weatherBox.innerHTML=`<span class="world-weather-icon" aria-hidden="true">${weather.icon}</span><div><small>第 ${day} 天 · 天气段 ${state.weatherStep+1}</small><strong>${weather.name}</strong><p>${weather.effect}</p></div>`
    dialog.dataset.weather=state.weather
    waitButton.textContent=`等下一段天气 · ${expeditionWeatherById(EXPEDITION_WEATHER_ORDER[(EXPEDITION_WEATHER_ORDER.indexOf(state.weather)+1)%EXPEDITION_WEATHER_ORDER.length]).name}`
  }
  const renderProgress=(state:ExpeditionState)=>{
    const visited=state.visited.length,total=EXPEDITION_REGIONS.length
    const observed=state.observed.length
    const quests=state.sideQuests.length
    progressBox.innerHTML=`<small>群岛生态调查 · ${state.mainComplete?'已完成':'进行中'}</small>
      <strong>${visited} / ${total} 区 · ${observed} / 3 物种</strong>
      <div class="world-progress-bar" aria-label="群岛区域访问进度"><i style="width:${Math.round(visited/total*100)}%"></i></div>
      <p>🧭 已访 ${visited} 区 · 🦕 新物种 ${observed}/3 · 📜 支线 ${quests}/${EXPEDITION_SIDE_QUESTS.length}</p>`
  }
  const renderMap=(state:ExpeditionState)=>{
    const neighbors=neighborState(state)
    map.innerHTML=EXPEDITION_REGIONS.map(region=>{
      const current=region.id===state.region
      const next=neighbors.get(region.id)
      const visited=state.visited.includes(region.id)
      const disabled=current||!next?.allowed
      const tag=current?'当前位置':next?.allowed?'可以前往':next?'天气暂不通行':visited?'曾在远处看到':'尚未通过道路到达'
      return `<button type="button" class="world-region-card ${current?'current':''} ${visited?'visited':''} ${next?.allowed?'reachable':''}" data-region-travel="${region.id}" ${disabled?'disabled':''}>
        <span>${region.icon}</span><strong>${region.name}</strong><small>${tag}</small>
      </button>`
    }).join('')
    connections.innerHTML=[...neighbors.entries()].map(([id,{allowed}])=>{
      const region=expeditionRegionById(id)
      return `<button type="button" class="world-path" data-region-travel="${id}" ${allowed?'':'disabled'}>
        <span>${region.icon}</span><span>${region.name}${allowed?'':''}<small>${allowed?'现在可通行':'等待合适天气'}</small></span>
      </button>`
    }).join('')
  }
  const renderRegion=(state:ExpeditionState)=>{
    const region=expeditionRegionById(state.region)
    const native=EXPEDITION_SPECIES.find(species=>species.region===region.id)
    const observed=native?state.observed.includes(native.id):false
    observeButton.disabled=!native||observed
    observeButton.textContent=!native?'这里没有新物种':observed?'已经记录下来':'安静观察并记录'
    observeButton.hidden=false
    regionPanel.innerHTML=`<span>${region.icon}</span><div><p class="growth-kicker">当前区域</p><h3>${region.name}</h3><p>${region.summary}</p></div>
      <p class="world-ecology">🌿 生态线索：${region.ecology}</p>
      ${native?`<article class="world-species-card ${observed?'found':''}">
        <span>${native.icon}</span><div><small>${observed?'已发现':'待观察'} · ${native.category}</small><h4>${native.name}</h4><p>${native.weatherClue}</p></div>
      </article>`:'<p class="world-empty-note">这一站没有新的恐龙观察对象，可以从相邻道路继续探索或回访。</p>'}`
  }
  const renderQuests=(state:ExpeditionState)=>{
    sideQuests.innerHTML=EXPEDITION_SIDE_QUESTS.map(quest=>{
      const done=state.sideQuests.includes(quest.id)
      const species=expeditionSpeciesById(quest.species)
      const status=done?'✔':state.region!==quest.region?'去看看':species.idealWeather===state.weather?'可记录':'待天气'
      return `<article class="world-quest ${done?'done':''}"><span>${quest.icon}</span><div><small>${done?'已完成':'支线观察'}</small><h4>${quest.title}</h4><p>${quest.detail}</p></div><b>${status}</b></article>`
    }).join('')
  }
  const taskReady=(state:ExpeditionState,task:ExpeditionTask|null)=>{
    if(!task)return false
    const remaining=solveExpeditionTask(state,{region:task.region,species:task.species,weather:task.weather})
    return remaining?.length===0
  }
  const renderTask=(state:ExpeditionState)=>{
    const task=state.activeTask
    hintButton.hidden=!task
    completeButton.hidden=!task
    newTaskButton.disabled=!!task
    newTaskButton.textContent=task?'先完成当前线索':'生成今日随机任务'
    hintButton.disabled=!task
    completeButton.disabled=!taskReady(state,task)
    completeButton.textContent=task?(taskReady(state,task)?'记录这次发现':'还需到达目标区域与天气'):'完成任务后生成新线索'
    if(!task){
      taskBody.innerHTML=`<div class="world-empty-note"><span>🧭</span><h4>随机任务等待生成</h4><p>系统会先验证一条可走路线，再交给你一张跨区观察任务。</p></div>`
      hintButton.textContent='给一点路线提示'
      return
    }
    const region=expeditionRegionById(task.region),species=expeditionSpeciesById(task.species),weather=expeditionWeatherById(task.weather)
    const remaining=solveExpeditionTask(state,{region:task.region,species:task.species,weather:task.weather})??[]
    const shown=remaining.slice(0,Math.min(hintIndex,remaining.length)).map(step=>`<li>${escapeHTML(stepText(step))}</li>`).join('')
    hintButton.textContent=hintIndex>=remaining.length?'提示已经看全':'再给一点路线提示'
    taskBody.innerHTML=`<div class="world-random-task ${taskReady(state,task)?'ready':''}">
      <div class="world-task-meta"><span>${region.icon} ${region.name}</span><span class="weather-badge">${weather.icon} ${weather.name}</span><span>${species.icon} ${species.name}</span><span>已验证有解</span></div>
      <p class="world-task-goal"><strong>${task.title}</strong></p>
      <p class="world-task-clue">${task.clue}</p>
      <p class="world-task-progress">${taskReady(state,task)?'目标已经对上了，可以记录观察。':`还需走到 ${region.name}，并在${weather.name}时记录。`}</p>
      ${shown?`<ol class="world-hint">${shown}</ol>`:''}
    </div>`
  }
  const render=()=>{
    const state=expedition()
    renderWeather(state);renderProgress(state);renderMap(state);renderRegion(state);renderQuests(state);renderTask(state)
    dialog.dataset.region=state.region
    dialog.dataset.state=state.mainComplete?'complete':'active'
    dialog.dataset.task=state.activeTask?.id??''
    if(message){status.hidden=false;status.textContent=message;status.dataset.kind=messageKind}else status.hidden=true
  }
  const afterAction=(state:ExpeditionState,text:string)=>{
    hintIndex=0
    const savedEvent=save(state)
    if(!savedEvent.ok){render();return}
    setStatus(savedEvent.event?`${text} 群岛生态调查完成，成长手册记下了新发现。`:text,'success')
    render()
  }
  map.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-region-travel]')
    if(!button||button.disabled)return
    const result=travelExpedition(expedition(),button.dataset.regionTravel as ExpeditionRegionId)
    if(!result.ok){setStatus(result.error??'现在去不了那里。','error');render();return}
    const next=new Set(result.state.visited)
    const arrived=next.size>expedition().visited.length
    afterAction(result.state,`${arrived?'第一次抵达':'再次来到'}${expeditionRegionById(result.state.region).name}。天气是${expeditionWeatherById(result.state.weather).name}。`)
  })
  connections.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-region-travel]')
    if(!button||button.disabled)return
    const result=travelExpedition(expedition(),button.dataset.regionTravel as ExpeditionRegionId)
    if(!result.ok){setStatus(result.error??'现在去不了那里。','error');render();return}
    afterAction(result.state,`来到${expeditionRegionById(result.state.region).name}。天气是${expeditionWeatherById(result.state.weather).name}。`)
  })
  waitButton.onclick=()=>{
    host.stop();const next=advanceExpeditionWeather(expedition())
    afterAction(next,`天气变成了${expeditionWeatherById(next.weather).name}。可以回访旧区域，也可以看看新路线是否开放。`)
  }
  observeButton.onclick=()=>{
    const before=expedition();const result=observeHere(before)
    if(result.error||!result.observed){setStatus(result.error??'这里暂时没有可记录的发现。','info');render();return}
    host.chime([392,523],.14)
    const species=expeditionSpeciesById(result.observed)
    afterAction(result.state,`记录了${species.name}。${before.weather===species.idealWeather?'这份天气线索也同步进了支线观察。':'换到它的理想天气再来看看，支线条件会更完整。'}`)
  }
  newTaskButton.onclick=()=>{
    const result=assignRandomTask(expedition(),seedNow())
    if(result.error||!result.task){setStatus(result.error??'暂时不能生成任务。','error');render();return}
    hintIndex=0
    const saved=save(result.state)
    setStatus(saved.ok?'随机任务已生成并确认存在可行路线。':'随机任务已生成，但当前进度没有保存成功。',saved.ok?'info':'error')
    render()
  }
  hintButton.onclick=()=>{
    const state=expedition();if(!state.activeTask)return
    const remaining=solveExpeditionTask(state,{region:state.activeTask.region,species:state.activeTask.species,weather:state.activeTask.weather})??[]
    hintIndex=Math.min(remaining.length,hintIndex+1)
    setStatus(remaining.length===0?'目标已经对上，可以记录观察了。':`路线提示 ${hintIndex}/${remaining.length}：${stepText(remaining[hintIndex-1])}。`,'info')
    render()
  }
  completeButton.onclick=()=>{
    const before=expedition();const result=completeExpeditionTask(before)
    if(!result.ok||!result.species){setStatus(result.error??'先到达目标区域，并等到指定天气。','error');render();return}
    host.chime([330,440,554],.16)
    const species=expeditionSpeciesById(result.species)
    afterAction(result.state,`完成随机观察，记录了${species.name}。下一张任务可以继续生成。`)
  }
  closeButton.onclick=()=>dialog.close()
  dialog.addEventListener('close',()=>{setStatus('');host.stop()})
  dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close()})
  return {
    open(){host.stop();setStatus('');hintIndex=0;render();if(!dialog.open)dialog.showModal()},
    close(){if(dialog.open)dialog.close()},
    isOpen(){return dialog.open},
  }
}
