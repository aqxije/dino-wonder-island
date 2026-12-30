import {
  CHALLENGE_DIMENSIONS,
  CHALLENGE_LIBRARY,
  CHALLENGE_LEVELS,
  OBSERVATION_STATIONS,
  buildChallengeTask,
  buildObservationStation,
  effectiveChallengeLevel,
  recordChallenge,
  type ChallengeActivityId,
  type ChallengeChoice,
  type ChallengeDimension,
  type ChallengeId,
  type ChallengeLevel,
  type ChallengePreferences,
  type ChallengeTask,
  type ObservationStationId,
} from './challenge'
import { cloneFamily, type FamilyState, type Profile } from './family'

type ViewMode='task'|'station'
type TaskPhase='preview'|'answer'|'complete'
type CommitResult={ok:true}|{ok:false;error:string}

export interface ChallengeHost {
  family:()=>FamilyState
  commit:(next:FamilyState)=>CommitResult
  stop:()=>void
  unlock:()=>void
  chime:(notes:number[],duration?:number)=>void
}

export interface ChallengeController {
  open:()=>void
  close:()=>void
  refresh:()=>void
  isOpen:()=>boolean
}

const escapeHTML=(value:string)=>value.replace(/[&<>"']/g,character=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
}[character]!))

const levelLabel=(id:ChallengeLevel)=>CHALLENGE_LEVELS.find(level=>level.id===id)?.label??id
const dimensionLabel=(id:ChallengeDimension)=>CHALLENGE_DIMENSIONS.find(dimension=>dimension.id===id)?.label??id
const dimensionIcon=(id:ChallengeDimension)=>CHALLENGE_DIMENSIONS.find(dimension=>dimension.id===id)?.icon??'✨'

function nowISO(){return new Date().toISOString()}
function newId(){
  if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function'){
    const bytes=crypto.getRandomValues(new Uint8Array(8))
    return `challenge-${Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('')}`
  }
  return `challenge-${Date.now()}-${Math.random().toString(36).slice(2,10)}`
}
function nextSeed(){
  if(typeof crypto!=='undefined'&&'getRandomValues' in crypto)return crypto.getRandomValues(new Uint32Array(1))[0]
  return (Date.now()^Math.floor(performance.now()*1000))>>>0
}
function sceneMarkup(items:ChallengeTask['preview']){
  return items.map(item=>`<article class="challenge-scene-item" data-scene="${escapeHTML(item.id)}">
    <span aria-hidden="true">${escapeHTML(item.icon)}</span>
    <strong>${escapeHTML(item.label)}</strong>
    ${item.detail?`<small>${escapeHTML(item.detail)}</small>`:''}
  </article>`).join('')
}
function choiceMarkup(choices:ChallengeChoice[]){
  return choices.map(choice=>`<button type="button" class="challenge-choice" data-choice="${escapeHTML(choice.id)}">
    <span aria-hidden="true">${escapeHTML(choice.icon)}</span>
    <strong>${escapeHTML(choice.label)}</strong>
    ${choice.detail?`<small>${escapeHTML(choice.detail)}</small>`:''}
  </button>`).join('')
}

export function renderChallengeRecord(profile:Profile):string{
  const {preferences,history}=profile.challenge
  const count=(key:'independent'|'attempts'|'hintStep')=>history.reduce((total,record)=>{
    if(key==='independent')return total+(record.independent?1:0)
    if(key==='attempts')return total+Math.max(0,record.attempts-1)
    return total+record.hintStep
  },0)
  const dimensionCounts=CHALLENGE_DIMENSIONS.map(dimension=>{
    const total=history.filter(record=>record.dimension===dimension.id).length
    return {dimension,total}
  }).filter(item=>item.total>0).sort((a,b)=>b.total-a.total)
  const activeDimensions=CHALLENGE_DIMENSIONS.filter(dimension=>preferences.byDimension[dimension.id])
  const recent=[...history].reverse().slice(0,8)
  const titleFor=(id:ChallengeActivityId)=>
    CHALLENGE_LIBRARY.find(entry=>entry.id===id)?.title??
    OBSERVATION_STATIONS.find(entry=>entry.id===id)?.title??id
  const iconFor=(id:ChallengeActivityId)=>
    CHALLENGE_LIBRARY.find(entry=>entry.id===id)?.icon??
    OBSERVATION_STATIONS.find(entry=>entry.id===id)?.icon??'✨'
  return `
    <div class="growth-intro record-intro">
      <strong>${escapeHTML(profile.symbol)} ${escapeHTML(profile.name)}的行为记录</strong>
      <p>只记录本机的选择、尝试、提示和完成方式，不打分，也不判断能力或专注力。</p>
    </div>
    <div class="growth-intro">
      <strong>挑战偏好 · ${escapeHTML(levelLabel(preferences.level))}</strong>
      <p>${preferences.locked?'已手动锁定。自动建议不会改变下一题。':'未锁定。只在完成一题后影响下一题。'}${activeDimensions.length?` 已单独设置：${activeDimensions.map(dimension=>`${dimension.icon} ${dimension.label} ${levelLabel(preferences.byDimension[dimension.id]!)}`).map(escapeHTML).join('、')}。`:' 各方向跟随总等级。'}</p>
    </div>
    <section class="record-summary-grid" aria-label="行为摘要">
      <article class="record-summary-card"><strong>${history.length}</strong><span>🎯 完成活动</span></article>
      <article class="record-summary-card"><strong>${count('independent')}</strong><span>🧭 独立完成</span></article>
      <article class="record-summary-card"><strong>${history.filter(record=>record.hintStep>0).length}</strong><span>💡 查看提示</span></article>
      <article class="record-summary-card"><strong>${count('attempts')}</strong><span>↩️ 再次尝试</span></article>
    </section>
    ${dimensionCounts.length
      ?`<section class="record-dimensions"><article><strong>${dimensionCounts[0].dimension.icon} ${dimensionCounts[0].total}</strong><span>最近常选 · ${dimensionCounts[0].dimension.label}</span></article>${dimensionCounts.slice(1,3).map(item=>`<article><strong>${item.dimension.icon} ${item.total}</strong><span>${item.dimension.label}记录</span></article>`).join('')}</section>`
      :''}
    <h3 class="growth-section-title">最近行为</h3>
    ${recent.length
      ?`<section class="record-list">${recent.map(record=>{
          const date=new Date(record.at)
          const dateLabel=Number.isNaN(date.getTime())?'最近':date.toLocaleDateString('zh-CN')
          const method=record.mode==='station'
            ?'完成一次观察'
            :record.independent?'自己完成':record.attempts>1?'再次尝试后完成':'看提示后完成'
          return `<article class="record-item">
            <span>${iconFor(record.challengeId)}</span>
            <div><h4>${escapeHTML(titleFor(record.challengeId))}<span class="record-tag">${escapeHTML(levelLabel(record.level))}</span></h4>
              <p>${method}${record.attempts>1?` · 尝试 ${record.attempts} 次`:''}${record.hintStep>0?` · 用到第 ${record.hintStep} 条提示`:''} · ${escapeHTML(dimensionLabel(record.dimension))}</p></div>
            <time>${dateLabel}</time>
          </article>`
        }).join('')}</section>`
      :`<div class="growth-empty"><span>🧭</span><h3>还没有挑战记录</h3><p>回到标题页打开“专注挑战”，完成一题或观察站后，这里会记下实际发生的选择。</p></div>`}
    <p class="record-note">这些记录保存在本机家庭存档中。它们描述选择与操作，不用于给孩子贴能力标签，也不采集摄像头、麦克风或生物特征。</p>`
}

export function mountChallenge(host:ChallengeHost):ChallengeController{
  const dialog=document.getElementById('challenge') as HTMLDialogElement
  const closeButton=document.getElementById('close-challenge') as HTMLButtonElement
  const modeButtons=document.getElementById('challenge-modes') as HTMLElement
  const levelSelect=document.getElementById('challenge-level') as HTMLSelectElement
  const lockInput=document.getElementById('challenge-lock') as HTMLInputElement
  const dimensionBox=document.getElementById('challenge-dimensions') as HTMLElement
  const home=document.getElementById('challenge-home') as HTMLElement
  const library=document.getElementById('challenge-library') as HTMLElement
  const stationList=document.getElementById('challenge-station-list') as HTMLElement
  const taskBox=document.getElementById('challenge-task') as HTMLElement
  const status=document.getElementById('challenge-status') as HTMLElement
  const plan=document.getElementById('challenge-plan') as HTMLElement
  library.classList.add('challenge-library-grid')
  stationList.classList.add('challenge-station-grid')
  let mode:ViewMode='task'
  let current:ChallengeTask|null=null
  let phase:TaskPhase='answer'
  let openedAt=0
  let attempts=0
  let hintStep=0
  let revealed=1
  let selectedSequence:number[]=[]
  let completed=false
  let lastMessage=''
  let lastMessageKind:'info'|'error'|'success'='info'

  const profile=()=>{
    const family=host.family()
    return family.profiles.find(item=>item.id===family.activeProfileId)??family.profiles[0]
  }
  const setStatus=(text:string,kind:'info'|'error'|'success'='info')=>{
    lastMessage=text;lastMessageKind=kind
    status.hidden=!text;status.textContent=text;status.dataset.kind=kind
  }
  const persistPreferences=(next:ChallengePreferences)=>{
    const family=host.family()
    const active=profile()
    const copy=cloneFamily(family)
    const target=copy.profiles.find(item=>item.id===active.id)
    if(!target)return false
    target.challenge.preferences=next
    const committed=host.commit(copy)
    if(!committed.ok){setStatus(committed.error,'error');renderSettings();return false}
    renderSettings()
    return true
  }
  const renderSettings=()=>{
    const active=profile()
    const preferences=active.challenge.preferences
    levelSelect.innerHTML=CHALLENGE_LEVELS.map(level=>`<option value="${level.id}">${escapeHTML(level.label)}</option>`).join('')
    levelSelect.value=preferences.level
    lockInput.checked=preferences.locked
    dimensionBox.innerHTML=CHALLENGE_DIMENSIONS.map(dimension=>`<label>
      <span>${dimension.icon} ${dimension.label}</span>
      <select data-dimension="${dimension.id}" aria-label="${dimension.label}分项难度">
        <option value="">跟随总等级</option>
        ${CHALLENGE_LEVELS.map(level=>`<option value="${level.id}">${escapeHTML(level.label)}</option>`).join('')}
      </select>
    </label>`).join('')
    for(const select of dimensionBox.querySelectorAll<HTMLSelectElement>('select[data-dimension]')){
      const dimension=select.dataset.dimension as ChallengeDimension
      select.value=preferences.byDimension[dimension]??''
    }
    dialog.dataset.locked=String(preferences.locked)
    dialog.dataset.level=preferences.level
    dialog.dataset.profile=active.id
    plan.textContent=preferences.locked
      ?'已手动锁定：自动建议不会改变下一题等级。'
      :'偏好只会在下一题生效，当前题保持不变。'
  }
  const renderMode=()=>{
    current=null;phase='answer';completed=false;openedAt=0;attempts=0;hintStep=0;revealed=1;selectedSequence=[]
    taskBox.hidden=true;taskBox.innerHTML=''
    if(home)home.hidden=false
    if(library)library.hidden=mode!=='task'
    if(stationList)stationList.hidden=mode!=='station'
    for(const button of modeButtons.querySelectorAll<HTMLButtonElement>('button[data-mode]')){
      const active=button.dataset.mode===mode
      button.classList.toggle('active',active)
      button.setAttribute('aria-pressed',String(active))
      button.setAttribute('aria-selected',String(active))
    }
    dialog.dataset.mode=mode
    dialog.dataset.state='home'
    delete dialog.dataset.challenge
    delete dialog.dataset.taskLevel
    delete dialog.dataset.taskMode
    delete dialog.dataset.recommendedLevel
    renderLibrary()
  }
  const renderLibrary=()=>{
    const preferences=profile().challenge.preferences
    library.innerHTML=CHALLENGE_LIBRARY.map(entry=>{
      const level=effectiveChallengeLevel(preferences,entry.dimension)
      return `<button type="button" class="challenge-card" data-challenge="${entry.id}">
        <span>${entry.icon}</span>
        <strong>${escapeHTML(entry.title)}</strong>
        <small>${dimensionIcon(entry.dimension)} ${escapeHTML(dimensionLabel(entry.dimension))} · ${escapeHTML(levelLabel(level))}</small>
        <p>${escapeHTML(entry.summary)}</p>
      </button>`
    }).join('')
    stationList.innerHTML=OBSERVATION_STATIONS.map(entry=>`<button type="button" class="challenge-card station-card" data-station="${entry.id}">
      <span>${entry.icon}</span>
      <strong>${escapeHTML(entry.title)}</strong>
      <small>观察站 · 无倒计时 · 无连续奖励</small>
      <p>${escapeHTML(entry.summary)}</p>
    </button>`).join('')
    if(!current){taskBox.hidden=true;home.hidden=false}
  }
  const startTask=(id:ChallengeId|ObservationStationId)=>{
    host.unlock()
    const active=profile()
    const preferences=active.challenge.preferences
    const seed=nextSeed()
    if(mode==='station'){
      const entry=OBSERVATION_STATIONS.find(item=>item.id===id as ObservationStationId)
      if(!entry)return
      current=buildObservationStation(entry.id,effectiveChallengeLevel(preferences,entry.dimension),seed)
    }else{
      const entry=CHALLENGE_LIBRARY.find(item=>item.id===id as ChallengeId)
      if(!entry)return
      current=buildChallengeTask(entry.id,effectiveChallengeLevel(preferences,entry.dimension),seed)
    }
    current.seed=seed
    openedAt=performance.now();attempts=0;hintStep=0;selectedSequence=[];completed=false
    revealed=1
    phase=current.kind==='memory'||current.mode==='station'?'preview':'answer'
    home.hidden=true;library.hidden=true;stationList.hidden=true;taskBox.hidden=false
    setStatus('')
    dialog.dataset.state='active';dialog.dataset.challenge=current.id;dialog.dataset.taskLevel=current.level;dialog.dataset.taskMode=current.mode
    renderTask()
  }
  const hintMarkup=()=>{
    if(!current||completed)return ''
    const text=hintStep>0?current.hints[hintStep-1]:''
    return `<div class="challenge-actions">
      <button type="button" id="challenge-hint" class="challenge-small">${hintStep>=current.hints.length?'提示已展开':'再给一点提示'}</button>
      <button type="button" id="challenge-home-btn" class="challenge-small">回任务库</button>
    </div>${text?`<p class="challenge-hint">${escapeHTML(text)}</p>`:''}`
  }
  const answerArea=()=>{
    if(!current)return ''
    if(current.kind==='sequence'){
      const symbol=['●','▲','◆']
      const sequence=current.sequence??[]
      const notes=current.tones??[330,440,554]
      return `<div class="challenge-echo">
        <p>先听一遍，再按顺序点亮同样的符号。</p>
        <div class="challenge-sequence">${sequence.map(tone=>`<span class="challenge-note" data-tone="${tone}" aria-hidden="true">${symbol[tone]}</span>`).join('')}</div>
        <button type="button" id="challenge-play-sequence" class="go">▷ 听一遍回声</button>
        <div class="challenge-sequence-answer" aria-label="已选择的回声">${selectedSequence.map(tone=>`<span>${symbol[tone]}</span>`).join('')||'<span>？</span>'}</div>
        <div class="challenge-sequence">${current.preview.map((choice,index)=>`<button type="button" data-tone="${index}" class="challenge-note" aria-label="${escapeHTML(choice.label)}">${choice.icon}</button>`).join('')}</div>
        <button type="button" id="challenge-submit-sequence" class="go" ${selectedSequence.length===sequence.length?'':'disabled'}>确认顺序</button>
      </div>`
    }
    return `<div class="challenge-choices">${choiceMarkup(current.choices)}</div>`
  }
  const renderTask=()=>{
    if(!current)return
    const preview=current.preview
    let body=''
    if(phase==='preview'&&current.kind==='memory'){
      body=`<section class="challenge-panel">
        <p class="challenge-phase">先安静看清楚，记住它们的位置。</p>
        <div class="challenge-scene">${sceneMarkup(preview)}</div>
        <button type="button" id="challenge-remember" class="go">我记住了，开始作答</button>
      </section>`
    }else if(phase==='preview'&&current.mode==='station'){
      const visible=preview.slice(0,revealed)
      const ready=revealed>=preview.length
      body=`<section class="challenge-panel station-panel">
        <p class="challenge-phase">望远镜里的森林很安静。慢慢看，没有倒计时。</p>
        <div class="challenge-scene station-scene">${sceneMarkup(visible)}</div>
        ${ready?`<div class="challenge-choices">${choiceMarkup(current.choices)}</div>`:`<button type="button" id="challenge-observe" class="go">继续安静观察</button>`}
      </section>`
    }else{
      const scene=current.kind==='memory'
        ? sceneMarkup(current.after??preview)
        : sceneMarkup(preview)
      body=`<section class="challenge-panel">
        ${scene?`<div class="challenge-scene">${scene}</div>`:''}
        <p class="challenge-prompt">${escapeHTML(current.prompt)}</p>
        ${answerArea()}
      </section>`
    }
    const completeMarkup=completed?`<div class="challenge-result">
      <p>${current.mode==='station'?'观察已经记下。这次不改难度，也不增加连续奖励。':'这次选择已经记入你的行为记录。'}</p>
      <div class="actions">
        <button type="button" id="challenge-next" class="go">${current.mode==='station'?'看下一处观察':'下一题'}</button>
        <button type="button" id="challenge-back-home">回任务库</button>
      </div>
    </div>`:''
    taskBox.innerHTML=`
      <div class="challenge-task-head">
        <div>
          <p class="challenge-kicker">${dimensionIcon(current.dimension)} ${escapeHTML(dimensionLabel(current.dimension))} · ${escapeHTML(levelLabel(current.level))}</p>
          <h3>${escapeHTML(current.title)}</h3>
        </div>
        <span class="challenge-progress">${current.mode==='station'?'观察站':'专注任务'}</span>
      </div>
      <p class="challenge-goal">${escapeHTML(current.goal)}</p>
      ${completed?'':hintMarkup()}
      ${completeMarkup||body}
      <p class="challenge-footnote">${current.mode==='station'?'没有计时、闪烁或连续奖励。':'提示不会扣正常完成记录，速度不会单独触发降级。'}</p>`
    bindTask()
    if(lastMessage){status.hidden=false;status.textContent=lastMessage;status.dataset.kind=lastMessageKind}else status.hidden=true
  }
  const recordAndFinish=()=>{
    if(!current||completed)return
    const active=profile()
    const durationMs=Math.max(0,Math.round(performance.now()-openedAt))
    const record={
      id:newId(),
      challengeId:current.id,
      mode:current.mode,
      dimension:current.dimension,
      level:current.level,
      seed:current.seed,
      attempts,
      hintStep,
      independent:attempts===1&&hintStep===0,
      durationMs,
      at:nowISO(),
    }
    const result=recordChallenge(active.challenge,record)
    const family=host.family()
    const copy=cloneFamily(family)
    const target=copy.profiles.find(item=>item.id===active.id)
    if(!target){setStatus('没有找到当前玩家，挑战结果没有保存。','error');return}
    target.challenge=result.profile
    const committed=host.commit(copy)
    if(!committed.ok){setStatus(committed.error,'error');return}
    completed=true;phase='complete'
    dialog.dataset.state='complete';dialog.dataset.recordCount=String(result.profile.history.length)
    dialog.dataset.recommendedLevel=result.nextLevel
    if(current.mode==='task')host.chime([392,523],.14)
    setStatus(
      current.mode==='station'
        ?'观察记录已保存。它只陈述看到和选择的事实。'
        :result.adjusted
          ?`记录已保存。下一道${dimensionLabel(current.dimension)}题将使用“${levelLabel(result.nextLevel)}”。`
          :'记录已保存。当前题保持原样，下一题仍按你的偏好生成。',
      'success',
    )
    renderTask()
  }
  const wrong=()=>{
    setStatus('这次还不符合线索，再看看画面，可以换一个选择或查看提示。','info')
    renderTask()
  }
  const bindTask=()=>{
    const homeButton=document.getElementById('challenge-home-btn')??document.getElementById('challenge-back-home')
    homeButton?.addEventListener('click',()=>{current=null;renderMode()})
    document.getElementById('challenge-hint')?.addEventListener('click',()=>{
      if(!current||completed)return
      const before=hintStep
      hintStep=Math.min(current.hints.length,hintStep+1)
      setStatus(hintStep>before?`已展开第 ${hintStep} 条提示。`:'提示已经全部展开。','info')
      renderTask()
    })
    document.getElementById('challenge-remember')?.addEventListener('click',()=>{phase='answer';renderTask()})
    document.getElementById('challenge-observe')?.addEventListener('click',()=>{
      if(!current)return
      revealed=Math.min(current.preview.length,revealed+1)
      renderTask()
    })
    document.getElementById('challenge-play-sequence')?.addEventListener('click',()=>{
      if(!current?.sequence)return
      host.unlock()
      const notes=current.tones??[330,440,554]
      host.chime(current.sequence.map(tone=>notes[tone]),.24)
    })
    for(const button of taskBox.querySelectorAll<HTMLButtonElement>('[data-choice]')){
      button.addEventListener('click',()=>{
        if(!current||completed)return
        attempts++
        if(button.dataset.choice===current.answer)recordAndFinish()
        else wrong()
      })
    }
    for(const button of taskBox.querySelectorAll<HTMLButtonElement>('[data-tone]')){
      button.addEventListener('click',()=>{
        if(!current||completed)return
        const tone=Number(button.dataset.tone)
        if(selectedSequence.length>=(current.sequence?.length??0))return
        host.unlock();host.chime([(current.tones??[330,440,554])[tone]],.18)
        selectedSequence.push(tone);renderTask()
      })
    }
    document.getElementById('challenge-submit-sequence')?.addEventListener('click',()=>{
      const expected=current?.sequence
      if(!expected||completed)return
      attempts++
      if(selectedSequence.length===expected.length&&selectedSequence.every((tone,index)=>tone===expected[index]))recordAndFinish()
      else{
        selectedSequence=[];wrong()
      }
    })
    document.getElementById('challenge-next')?.addEventListener('click',()=>{
      if(!current)return
      if(current.mode==='station'){
        const index=OBSERVATION_STATIONS.findIndex(item=>item.id===current!.id)
        const next=OBSERVATION_STATIONS[(index+1)%OBSERVATION_STATIONS.length]
        startTask(next.id)
      }else{
        const index=CHALLENGE_LIBRARY.findIndex(item=>item.id===current!.id)
        const next=CHALLENGE_LIBRARY[(index+1)%CHALLENGE_LIBRARY.length]
        startTask(next.id)
      }
    })
  }

  modeButtons.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-mode]')
    if(!button)return
    mode=button.dataset.mode==='station'?'station':'task'
    renderMode()
  })
  levelSelect.addEventListener('change',()=>{
    host.unlock()
    const next=profile().challenge.preferences
    persistPreferences({...next,level:levelSelect.value as ChallengeLevel})
    setStatus('新难度将从下一题开始使用，当前题不会被改写。','info')
    renderLibrary()
  })
  lockInput.addEventListener('change',()=>{
    host.unlock()
    const next=profile().challenge.preferences
    persistPreferences({...next,locked:lockInput.checked})
    setStatus(lockInput.checked?'已手动锁定。自动建议不会改变下一题等级。':'已解除锁定。后续只会在记录完成后调整下一题。','info')
    renderLibrary()
  })
  dimensionBox.addEventListener('change',event=>{
    const select=(event.target as HTMLElement).closest<HTMLSelectElement>('select[data-dimension]')
    if(!select)return
    host.unlock()
    const dimension=select.dataset.dimension as ChallengeDimension
    const next={...profile().challenge.preferences,byDimension:{...profile().challenge.preferences.byDimension}}
    if(select.value)next.byDimension[dimension]=select.value as ChallengeLevel
    else delete next.byDimension[dimension]
    persistPreferences(next)
    setStatus('分项难度已更新，只用于之后生成的新题。','info')
    renderLibrary()
  })
  library.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-challenge]')
    if(button)startTask(button.dataset.challenge as ChallengeId)
  })
  stationList.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-station]')
    if(button)startTask(button.dataset.station as ObservationStationId)
  })
  closeButton.addEventListener('click',()=>dialog.close())
  dialog.addEventListener('close',()=>{current=null;completed=false;setStatus('');host.stop()})
  dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close()})

  return {
    open(){
      host.stop();setStatus('');mode='task';current=null;renderSettings();renderMode()
      if(!dialog.open)dialog.showModal()
    },
    close(){if(dialog.open)dialog.close()},
    refresh(){if(dialog.open){renderSettings();if(current)renderTask();else renderMode()}},
    isOpen(){return dialog.open},
  }
}
