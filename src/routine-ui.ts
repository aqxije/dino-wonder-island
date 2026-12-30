import {
  BREAK_MINUTE_OPTIONS,
  DAILY_MINUTE_OPTIONS,
  SESSION_MINUTE_OPTIONS,
  createRoutineUsage,
  finishRoutineSession,
  normalizeRoutineUsage,
  routineSummary,
  startRoutineSession,
  tickRoutine,
  type RoutineBreakMinutes,
  type RoutineDailyMinutes,
  type RoutineNotice,
  type RoutineSessionMinutes,
  type RoutineSettings,
  type RoutineUsage,
} from './routine'
import { setFamilyRoutine, type FamilyState } from './family'

export const ROUTINE_STORAGE_KEY='dino-wonder-island-routine-v1'

type CommitResult={ok:true}|{ok:false;error:string}
type StatusKind='info'|'error'|'success'

export interface RoutineHost {
  family:()=>FamilyState
  commit:(next:FamilyState)=>CommitResult
  status:(text:string,kind?:StatusKind)=>void
}

export interface RoutineController {
  canBeginActivity:()=>boolean
  beginActivity:()=>boolean
  tick:(seconds:number)=>void
  finishSession:(silent?:boolean)=>void
  renderSettings:(container:HTMLElement)=>void
  refreshVisible:()=>void
  usage:()=>RoutineUsage
}

const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const NOTICE_TITLES:Record<RoutineNotice['kind'],string>={
  'session-limit':'该休息一下啦',
  'daily-limit':'今天玩得很充实',
  break:'休息时间',
  'daily-blocked':'今天的建议时长到了',
  'next-session-blocked':'今天先玩到这里',
}

function minuteOptions(values:readonly number[],current:number){
  return values.map(value=>`<option value="${value}" ${value===current?'selected':''}>${
    value===0?'不设置':`${value} 分钟`
  }</option>`).join('')
}

export function mountRoutine(host:RoutineHost):RoutineController{
  const notice=byId('routine-notice')
  const noticeTitle=byId('routine-notice-title')
  const noticeText=byId('routine-notice-text')
  const noticeClose=byId<HTMLButtonElement>('routine-notice-close')
  let memoryUsage=createRoutineUsage()
  let summaryElement:HTMLElement|null=null
  let lastSummaryMarkup=''
  let returnFocus:HTMLElement|null=null

  function settings(){
    return host.family().routine
  }

  function loadUsage(){
    let raw:string|null=null
    try{
      raw=localStorage.getItem(ROUTINE_STORAGE_KEY)
    }catch{
      memoryUsage=normalizeRoutineUsage(memoryUsage,Date.now())
      return memoryUsage
    }
    if(raw===null){
      memoryUsage=normalizeRoutineUsage(memoryUsage,Date.now())
      return memoryUsage
    }
    try{
      memoryUsage=normalizeRoutineUsage(JSON.parse(raw),Date.now())
      return memoryUsage
    }catch{
      memoryUsage=createRoutineUsage(Date.now())
      saveUsage(memoryUsage)
      return memoryUsage
    }
  }

  function saveUsage(next:RoutineUsage){
    memoryUsage=next
    try{localStorage.setItem(ROUTINE_STORAGE_KEY,JSON.stringify(next))}catch{}
  }

  function hideNotice(restoreFocus=true){
    const target=returnFocus
    returnFocus=null
    notice.classList.remove('show')
    notice.classList.remove('in-dialog')
    notice.classList.remove('home-layer')
    try{
      if('hidePopover' in notice&&(notice as HTMLElement&{matches:(selector:string)=>boolean}).matches(':popover-open')){
        ;(notice as HTMLElement&{hidePopover?:()=>void}).hidePopover?.()
      }
    }catch{}
    if(notice.parentElement!==document.body)document.body.append(notice)
    const targetDialog=target?.closest('dialog')
    const targetAvailable=!!target?.isConnected&&!target.matches(':disabled')&&
      (!targetDialog||targetDialog.open)&&!target.closest('[inert]')
    if(restoreFocus&&targetAvailable)target.focus({preventScroll:true})
  }

  function placeNoticeForTopLayer(){
    try{
      if((notice as HTMLElement&{matches:(selector:string)=>boolean}).matches(':popover-open')){
        ;(notice as HTMLElement&{hidePopover?:()=>void}).hidePopover?.()
      }
    }catch{}
    const openDialogs=[...document.querySelectorAll<HTMLDialogElement>('dialog[open]')]
    const currentDialog=openDialogs.at(-1)
    const host=currentDialog??document.body
    if(currentDialog)currentDialog.prepend(notice)
    else if(notice.parentElement!==document.body)document.body.append(notice)
    notice.classList.toggle('in-dialog',!!currentDialog)
    notice.classList.toggle('home-layer',!currentDialog&&document.getElementById('home')?.hidden===false)
    if(!currentDialog)try{
      if(typeof (notice as HTMLElement&{showPopover?:()=>void}).showPopover==='function'){
        ;(notice as HTMLElement&{showPopover:()=>void}).showPopover()
      }
    }catch{}
  }

  function showNotice(item:RoutineNotice,focus=false,restoreTo:HTMLElement|null=null){
    noticeTitle.textContent=NOTICE_TITLES[item.kind]
    noticeText.textContent=item.message
    notice.dataset.kind=item.kind
    if(focus)returnFocus=restoreTo
    notice.classList.remove('show')
    placeNoticeForTopLayer()
    notice.classList.add('show')
    if(focus)noticeClose.focus({preventScroll:true})
  }

  function showNotices(items:RoutineNotice[],focus=false){
    if(!items.length)return
    const last=items[items.length-1]
    showNotice({
      ...last,
      message:items.map(item=>item.message).join(' '),
    },focus)
  }

  function updateSummary(){
    if(!summaryElement||!summaryElement.isConnected)return
    const current=loadUsage()
    const summary=routineSummary(current,settings(),Date.now())
    const markup=`
      <strong>${summary.stateLabel}</strong>
      <span>今日 ${summary.todayMinutes} 分钟 · 本场 ${summary.sessionMinutes} 分钟 · 已开始 ${summary.sessionsToday} 场</span>
      ${summary.breakActive?`<small>休息倒计时约 ${summary.breakRemainingMinutes} 分钟</small>`:''}`
    if(markup===lastSummaryMarkup)return
    lastSummaryMarkup=markup
    summaryElement.innerHTML=markup
  }

  function refreshVisible(){
    updateSummary()
  }

  function saveSettings(form:HTMLFormElement){
    const next:RoutineSettings={
      sessionMinutes:Number((form.querySelector('#routine-session') as HTMLSelectElement).value) as RoutineSessionMinutes,
      dailyMinutes:Number((form.querySelector('#routine-daily') as HTMLSelectElement).value) as RoutineDailyMinutes,
      breakMinutes:Number((form.querySelector('#routine-break') as HTMLSelectElement).value) as RoutineBreakMinutes,
      allowNextSession:(form.querySelector('#routine-next') as HTMLInputElement).checked,
    }
    const result=setFamilyRoutine(host.family(),next)
    if(!result.ok){
      host.status(result.error??'节奏设置没有保存。','error')
      return
    }
    const committed=host.commit(result.family)
    if(!committed.ok){
      host.status(committed.error,'error')
      return
    }
    host.status('家庭节奏建议已保存，下次判断和当前提醒会使用这些设置。','success')
    updateSummary()
  }

  function beginActivity(){
    const result=startRoutineSession(loadUsage(),settings(),Date.now())
    saveUsage(result.usage)
    updateSummary()
    if(!result.allowed){
      const trigger=document.activeElement instanceof HTMLElement&&document.activeElement!==noticeClose
        ?document.activeElement
        :null
      if(result.notice)showNotice(result.notice,true,trigger)
      return false
    }
    hideNotice(false)
    return true
  }

  function canBeginActivity(){
    const result=startRoutineSession(loadUsage(),settings(),Date.now())
    if(result.allowed)return true
    const trigger=document.activeElement instanceof HTMLElement&&document.activeElement!==noticeClose
      ?document.activeElement
      :null
    if(result.notice)showNotice(result.notice,true,trigger)
    return false
  }

  function tick(seconds:number){
    const result=tickRoutine(loadUsage(),settings(),seconds,Date.now())
    saveUsage(result.usage)
    if(result.notices.length)showNotices(result.notices)
    updateSummary()
  }

  function finishSession(silent=false){
    const before=loadUsage()
    const result=finishRoutineSession(before,settings(),Date.now())
    saveUsage(result.usage)
    updateSummary()
    if(silent)return
    if(result.notice)showNotice(result.notice)
    else if(before.sessionActive)host.status('这一场已经结束，可以稍后再开始。','success')
    else host.status('当前没有进行中的游玩场次，无需强制休息。','info')
  }

  function renderSettings(container:HTMLElement){
    const current=settings()
    container.innerHTML=`
      <section class="routine-panel">
        <div class="routine-intro">
          <p class="growth-kicker">家庭节奏</p>
          <h3>把游玩和休息安排得舒服一点</h3>
          <p>这些是保存在本机的家长建议。到达建议时长时只做温和提醒，不中断正在完成的一步，也不上传网络。</p>
        </div>
        <form id="routine-form" class="routine-form">
          <label>单次建议时长
            <select id="routine-session">${minuteOptions(SESSION_MINUTE_OPTIONS,current.sessionMinutes)}</select>
          </label>
          <label>每日建议时长
            <select id="routine-daily">${minuteOptions(DAILY_MINUTE_OPTIONS,current.dailyMinutes)}</select>
          </label>
          <label>场间休息提醒
            <select id="routine-break">${minuteOptions(BREAK_MINUTE_OPTIONS,current.breakMinutes)}</select>
          </label>
          <label class="routine-check">
            <input id="routine-next" type="checkbox" ${current.allowNextSession?'checked':''}>
            <span>一轮游玩结束后，今天允许再开始一场</span>
          </label>
          <div class="routine-actions">
            <button type="submit" id="routine-save" class="go">保存节奏建议</button>
            <button type="button" id="routine-finish">结束这一场并开始休息</button>
          </div>
        </form>
        <div id="routine-summary" class="routine-summary" role="status" aria-live="polite"></div>
        <p class="routine-foot">建议只决定提醒与新一场是否开放；当前进度始终保存。需要暂停时仍可从右上角打开暂停菜单。</p>
      </section>`
    summaryElement=container.querySelector<HTMLElement>('#routine-summary')
    lastSummaryMarkup=''
    const form=container.querySelector<HTMLFormElement>('#routine-form')!
    form.onsubmit=event=>{
      event.preventDefault()
      saveSettings(form)
    }
    container.querySelector<HTMLButtonElement>('#routine-finish')!.onclick=()=>finishSession()
    updateSummary()
  }

  noticeClose.onclick=()=>hideNotice(true)
  notice.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      event.preventDefault()
      hideNotice(true)
    }
  })
  document.addEventListener('close',event=>{
    if(event.target===notice.parentElement&&notice.classList.contains('show')){
      placeNoticeForTopLayer()
    }
  },true)
  document.addEventListener('toggle',event=>{
    if(event.target instanceof HTMLDialogElement&&event.target.open&&notice.classList.contains('show')){
      placeNoticeForTopLayer()
    }
  },true)

  return {
    canBeginActivity,
    beginActivity,
    tick,
    finishSession,
    renderSettings,
    refreshVisible,
    usage:loadUsage,
  }
}
