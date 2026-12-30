import {
  isValidRoomCode,
  normalizePlayerName,
  normalizeRoomCode,
  type LanAction,
  type LanActionEnvelope,
  type LanBoard,
  type LanRole,
  type LanSnapshot,
} from './lan'

export interface LanHost {
  profileName:()=>string
  stop:()=>void
  unlock:()=>void
  chime:(notes:number[],duration?:number)=>void
}

export interface LanController {
  open:(code?:string)=>void
  close:()=>void
  isOpen:()=>boolean
}

interface LanSession {
  code:string
  playerId:string
  token:string
  name:string
  inviteBase:string
}

interface RoomResponse {
  code:string
  playerId:string
  token:string
  lanUrls?:string[]
  snapshot:LanSnapshot
}

interface PendingJoin {
  code:string
  key:string
}

const SESSION_KEY='dino-wonder-island-lan-session-v1'
const JOIN_KEY='dino-wonder-island-lan-join-v1'
const ROLE_NAME:Record<LanRole,string>={navigator:'领航员',engineer:'工程师'}
const ROLE_SYMBOL:Record<LanRole,string>={navigator:'🗺️',engineer:'🔨'}
const BOARD_SYMBOL:Record<LanBoard,string>={sun:'☀',leaf:'🍃',moon:'☾',vine:'〰'}
const POLL_MS=1500

const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const randomId=(prefix:string)=>{
  const bytes=new Uint8Array(12)
  if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function')crypto.getRandomValues(bytes)
  else for(let i=0;i<bytes.length;i++)bytes[i]=Math.floor(Math.random()*256)
  return prefix+'-'+Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('')
}
const isSnapshot=(value:unknown):value is LanSnapshot=>{
  if(!value||typeof value!=='object')return false
  const candidate=value as Partial<LanSnapshot>
  return typeof candidate.code==='string'&&typeof candidate.revision==='number'&&
    (candidate.phase==='lobby'||candidate.phase==='playing'||candidate.phase==='complete')&&
    Array.isArray(candidate.players)&&Array.isArray(candidate.slots)&&Array.isArray(candidate.boards)&&
    !!candidate.me&&!!candidate.clue
}
const isRoomResponse=(value:unknown):value is RoomResponse=>{
  if(!value||typeof value!=='object')return false
  const candidate=value as Partial<RoomResponse>
  return typeof candidate.code==='string'&&typeof candidate.playerId==='string'&&
    typeof candidate.token==='string'&&isSnapshot(candidate.snapshot)&&candidate.snapshot.code===candidate.code
}
export function mountLanRoom(host:LanHost):LanController{
  const dialog=byId<HTMLDialogElement>('lanroom')
  const closeButton=byId<HTMLButtonElement>('close-lan')
  const status=byId('lan-status')
  const views={
    entry:byId('lan-entry'),
    lobby:byId('lan-lobby'),
    game:byId('lan-game'),
    complete:byId('lan-complete'),
  }
  const nameInput=byId<HTMLInputElement>('lan-name')
  const codeInput=byId<HTMLInputElement>('lan-code')
  const createButton=byId<HTMLButtonElement>('lan-create')
  const joinButton=byId<HTMLButtonElement>('lan-join')
  const codeDisplay=byId('lan-code-display')
  const inviteInput=byId<HTMLInputElement>('lan-url')
  const copyButton=byId<HTMLButtonElement>('lan-copy')
  const playersBox=byId('lan-players')
  const swapButton=byId<HTMLButtonElement>('lan-swap-role')
  const startButton=byId<HTMLButtonElement>('lan-start')
  const roleLabel=byId('lan-role-label')
  const connection=byId('lan-connection')
  const clueTitle=byId('lan-clue-title')
  const clueList=byId<HTMLUListElement>('lan-clue')
  const slotsBox=byId('lan-slots')
  const message=byId('lan-message')
  const confirmButton=byId<HTMLButtonElement>('lan-confirm')
  const boardTitle=byId('lan-board-title')
  const boardHelp=byId('lan-board-help')
  const boardsBox=byId('lan-boards')
  const completeCopy=byId('lan-complete-copy')
  const newButton=byId<HTMLButtonElement>('lan-new')

  let session:LanSession|null=readSession()
  let snapshot:LanSnapshot|null=null
  let source:EventSource|null=null
  let pollTimer=0
  let retryTimer=0
  let generation=0
  let busy=false
  let connected=false
  let streamReady=false
  let syncing=false
  let active=false
  let pendingJoin:PendingJoin|null=readPendingJoin()

  function readSession(){
    try{
      const raw=sessionStorage.getItem(SESSION_KEY)
      if(!raw)return null
      const value=JSON.parse(raw) as Partial<LanSession>
      if(typeof value.code!=='string'||typeof value.playerId!=='string'||typeof value.token!=='string'||typeof value.name!=='string')return null
      return {
        code:value.code,
        playerId:value.playerId,
        token:value.token,
        name:value.name,
        inviteBase:typeof value.inviteBase==='string'?value.inviteBase:location.origin+'/',
      }
    }catch{
      return null
    }
  }
  function readPendingJoin(){
    try{
      const raw=sessionStorage.getItem(JOIN_KEY)
      if(!raw)return null
      const value=JSON.parse(raw) as Partial<PendingJoin>
      if(typeof value.code!=='string'||!isValidRoomCode(value.code)||
        typeof value.key!=='string'||!value.key||value.key.length>128)return null
      return {code:value.code,key:value.key}
    }catch{
      return null
    }
  }
  function writePendingJoin(next:PendingJoin|null){
    pendingJoin=next
    try{
      if(next)sessionStorage.setItem(JOIN_KEY,JSON.stringify(next))
      else sessionStorage.removeItem(JOIN_KEY)
    }catch{}
  }
  function writeSession(next:LanSession|null){
    session=next
    try{
      if(next)sessionStorage.setItem(SESSION_KEY,JSON.stringify(next))
      else sessionStorage.removeItem(SESSION_KEY)
    }catch{}
  }
  function setStatus(text:string,kind:'info'|'error'|'success'='info'){
    status.hidden=!text
    status.textContent=text
    status.dataset.kind=kind
  }
  function setBusy(value:boolean){
    busy=value
    createButton.disabled=value
    joinButton.disabled=value
    if(snapshot)render()
  }
  function setView(view:'entry'|'lobby'|'game'|'complete'){
    dialog.dataset.view=view
    for(const [name,element] of Object.entries(views))element.hidden=name!==view
  }
  function roomUrl(href:string,code:string){
    const url=new URL(href)
    url.search=''
    url.hash=''
    url.searchParams.set('lan',code)
    return url.toString()
  }
  function inviteUrl(code:string,base=session?.inviteBase??location.origin+'/'){
    return roomUrl(base,code)
  }
  function clearInviteFromAddress(){
    try{
      const url=new URL(location.href)
      if(!url.searchParams.has('lan'))return
      url.searchParams.delete('lan')
      history.replaceState(null,'',url.pathname+url.search+url.hash)
    }catch{}
  }
  function rememberInviteInAddress(code:string){
    try{history.replaceState(null,'',roomUrl(location.href,code))}catch{}
  }
  function clearSession(){
    stopConnection()
    writeSession(null)
    snapshot=null
  }
  function stopConnection(){
    generation++
    connected=false
    streamReady=false
    syncing=false
    if(source){source.close();source=null}
    if(pollTimer){clearInterval(pollTimer);pollTimer=0}
    if(retryTimer){clearTimeout(retryTimer);retryTimer=0}
  }
  function connectionNotice(){
    return /正在重连|连接中断|正在恢复|网络已断开/.test(status.textContent??'')
  }
  function connectionText(next:LanSnapshot|null){
    if(syncing)return '正在同步房间…'
    if(!connected)return '连接中断，正在重连…'
    if(next){
      const partner=next.players.find(player=>!player.isMe)
      if(partner&&!partner.online)return '已连接 · 等待搭档重连'
    }
    return '已连接'
  }
  function updateConnection(){
    connection.textContent=busy?'正在提交操作…':connectionText(snapshot)
    connection.classList.toggle('offline',!connected)
  }

  async function api<T>(path:string,init:RequestInit={}):Promise<T>{
    const response=await fetch(path,{...init,cache:'no-store',headers:{...(init.body?{'Content-Type':'application/json'}:{}),...init.headers}})
    let data:unknown=null
    let parsed=true
    try{data=await response.json()}catch{parsed=false}
    if(!response.ok){
      const error=new Error(
        data&&typeof data==='object'&&'error' in data&&typeof data.error==='string'
          ?data.error
          :response.status===404?'房间不存在或已经结束。'
          :response.status===401||response.status===403?'房间凭证已失效，请重新加入。'
          :'服务暂时没有响应，请稍后再试。'
      ) as Error&{status?:number;data?:unknown}
      error.status=response.status
      error.data=data
      throw error
    }
    if(!parsed||!data||typeof data!=='object'||Array.isArray(data))
      throw new TypeError('服务返回的数据不完整，请重试。')
    return data as T
  }
  function canExpire(error:unknown){
    const statusCode=(error as {status?:number})?.status
    return statusCode===401||statusCode===403||statusCode===404
  }
  function expireRoom(){
    clearSession()
    clearInviteFromAddress()
    showEntry()
    setStatus('房间已结束或当前凭证失效，请重新创建或输入新的房间码。','error')
  }
  function networkMessage(error:unknown){
    if(error instanceof TypeError){
      return error.message.includes('不完整')
        ?error.message
        :'没连上家庭协作服务，请确认电脑上的服务正在运行。'
    }
    return error instanceof Error?error.message:'协作服务暂时没有响应，请稍后再试。'
  }

  function applySnapshot(next:LanSnapshot){
    if(!session||next.code!==session.code)return
    if(snapshot&&next.revision<snapshot.revision)return
    const sameRevision=!!snapshot&&next.revision===snapshot.revision
    const previous=snapshot
    const restored=!connected||syncing
    snapshot=next
    connected=true
    syncing=false
    if(streamReady&&pollTimer){clearInterval(pollTimer);pollTimer=0}
    if(sameRevision){
      if(connectionNotice())setStatus('')
      if(restored)render()
      else updateConnection()
      return
    }
    if(previous?.phase!=='complete'&&next.phase==='complete')host.chime([392,523,659],.16)
    render()
    if(next.phase==='lobby'){
      setStatus(next.message,next.result==='error'?'error':next.result==='success'?'success':'info')
    }else{
      setStatus('')
    }
  }
  async function fetchSnapshot(current:LanSession,silent=false){
    const expected=generation
    try{
      const result=await api<{snapshot:LanSnapshot}>(`/api/lan/rooms/${encodeURIComponent(current.code)}/snapshot?token=${encodeURIComponent(current.token)}`)
      if(!active||generation!==expected||session?.token!==current.token)return false
      if(!isSnapshot(result.snapshot))throw new Error('房间数据格式不正确。')
      applySnapshot(result.snapshot)
      return true
    }catch(error){
      if(!active||generation!==expected||session?.token!==current.token)return false
      if(canExpire(error)){expireRoom();return false}
      connected=false
      updateConnection()
      if(!silent)setStatus('连接中断，正在重连…','info')
      return false
    }
  }
  function startPolling(current:LanSession,expectedGeneration:number){
    if(pollTimer)return
    const tick=()=>{
      if(!active||generation!==expectedGeneration||session?.token!==current.token)return
      void fetchSnapshot(current,true)
    }
    pollTimer=window.setInterval(tick,POLL_MS)
    tick()
  }
  function openEvents(current:LanSession,expectedGeneration:number){
    if(typeof EventSource==='undefined'){
      streamReady=false
      startPolling(current,expectedGeneration)
      return
    }
    const next=new EventSource(`/api/lan/rooms/${encodeURIComponent(current.code)}/events?token=${encodeURIComponent(current.token)}`)
    source=next
    const accept=(event:MessageEvent)=>{
      if(source!==next||generation!==expectedGeneration)return
      try{
        const parsed=JSON.parse(String(event.data)) as unknown
        if(isSnapshot(parsed))applySnapshot(parsed)
      }catch{}
    }
    next.addEventListener('snapshot',accept as EventListener)
    next.onmessage=accept
    next.onopen=()=>{
      if(source!==next||generation!==expectedGeneration)return
      streamReady=true
      connected=false
      syncing=true
      if(connectionNotice())setStatus('')
      if(snapshot)render()
      else updateConnection()
      void fetchSnapshot(current,true)
    }
    next.onerror=()=>{
      if(source!==next||generation!==expectedGeneration)return
      streamReady=false
      syncing=false
      connected=false
      updateConnection()
      if(status.hidden)setStatus('连接中断，正在重连…','info')
      startPolling(current,expectedGeneration)
      if(next.readyState===EventSource.CLOSED&&!retryTimer){
        retryTimer=window.setTimeout(()=>{
          retryTimer=0
          if(!active||generation!==expectedGeneration||session?.token!==current.token)return
          next.close()
          if(source===next)source=null
          openEvents(current,expectedGeneration)
        },3500)
      }
    }
  }
  function connectSession(current:LanSession,initial?:LanSnapshot){
    stopConnection()
    const expected=++generation
    session=current
    active=true
    connected=!!initial
    if(initial&&initial.code===current.code){
      snapshot=initial
      render()
    }else{
      snapshot=null
      showResuming()
    }
    if(!initial)void fetchSnapshot(current)
    openEvents(current,expected)
  }
  function handleOffline(){
    if(!active||!session)return
    generation++
    connected=false
    streamReady=false
    syncing=false
    if(source){source.close();source=null}
    if(pollTimer){clearInterval(pollTimer);pollTimer=0}
    if(retryTimer){clearTimeout(retryTimer);retryTimer=0}
    updateConnection()
    setStatus('网络已断开，正在等待恢复…','info')
  }
  function handleOnline(){
    if(!active||!session)return
    const current=session
    stopConnection()
    const expected=++generation
    connected=false
    void fetchSnapshot(current)
    openEvents(current,expected)
  }
  function saveRoom(response:RoomResponse){
    const loopback=['127.0.0.1','localhost','[::1]'].includes(location.hostname)
    const inviteBase=loopback&&response.lanUrls?.length?response.lanUrls[0]:location.origin+'/'
    const current:LanSession={
      code:response.code,
      playerId:response.playerId,
      token:response.token,
      name:response.snapshot.me.name,
      inviteBase,
    }
    writeSession(current)
    rememberInviteInAddress(response.code)
    connectSession(current,response.snapshot)
  }
  function defaultName(){
    const name=normalizePlayerName(host.profileName())
    nameInput.value=name
    return name
  }
  function showEntry(){
    if(!nameInput.value.trim())defaultName()
    setView('entry')
  }
  function showResuming(){
    if(!session)return
    setView('lobby')
    codeDisplay.textContent=session.code
    inviteInput.value=inviteUrl(session.code)
    playersBox.replaceChildren()
    swapButton.disabled=true
    startButton.disabled=true
    startButton.textContent='正在恢复房间…'
    nameInput.value=session.name
    setStatus('正在恢复房间和座位…','info')
  }

  function buildPlayer(player:LanSnapshot['players'][number]){
    const card=document.createElement('article')
    card.className='lan-player'+(player.isMe?' me':'')+(player.online?'':' offline')
    card.dataset.player=player.id
    const top=document.createElement('div')
    top.className='lan-player-top'
    const name=document.createElement('strong')
    name.textContent=player.name
    const role=document.createElement('span')
    role.className='lan-player-role'
    role.textContent=ROLE_SYMBOL[player.role]+' '+ROLE_NAME[player.role]
    top.append(name,role)
    if(player.isHost){
      const tag=document.createElement('span')
      tag.className='lan-tag'
      tag.textContent='房主'
      top.append(tag)
    }
    if(player.isMe){
      const tag=document.createElement('span')
      tag.className='lan-tag'
      tag.textContent='你'
      top.append(tag)
    }
    const state=document.createElement('div')
    state.className='lan-player-state'
    const dot=document.createElement('i')
    dot.setAttribute('aria-hidden','true')
    state.append(dot,document.createTextNode(player.online?'在线':'暂时离线，座位已保留'))
    card.append(top,state)
    return card
  }
  function renderLobby(next:LanSnapshot){
    codeDisplay.textContent=next.code
    inviteInput.value=inviteUrl(next.code)
    playersBox.replaceChildren(...next.players.map(buildPlayer))
    const twoOnline=next.players.length===2&&next.players.every(player=>player.online)
    swapButton.disabled=!connected||busy||next.players.length!==2
    startButton.disabled=!connected||busy||!next.isHost||!twoOnline
    startButton.textContent=next.isHost
      ?twoOnline?'两位到齐，开始协作':'等待搭档上线'
      :'等待房主开始'
  }
  function renderSlots(next:LanSnapshot){
    const nodes=Array.from({length:3},(_,index)=>{
      const board=next.slots[index]
      const slot=document.createElement('div')
      slot.className='lan-slot'+(board?' filled':'')
      const symbol=document.createElement('b')
      symbol.setAttribute('aria-hidden','true')
      const label=document.createElement('span')
      if(board){
        const info=next.boards.find(candidate=>candidate.id===board)
        symbol.textContent=BOARD_SYMBOL[board]
        label.textContent=info?.label??board
      }else{
        symbol.textContent='?'
        label.textContent='空位'
      }
      slot.append(symbol,label)
      return slot
    })
    slotsBox.replaceChildren(...nodes)
  }
  function renderBoards(next:LanSnapshot){
    const canPlace=next.me.role==='engineer'&&connected&&!busy
    if(next.me.role==='engineer'){
      boardTitle.textContent='木板材料'
      boardHelp.textContent='点选木板，点已放的木板可以取回'
    }else{
      boardTitle.textContent='木板位置'
      boardHelp.textContent='工程师摆好后，这里会同步显示'
    }
    const buttons=next.boards.map(board=>{
      const button=document.createElement('button')
      button.type='button'
      button.className='lan-board'+(next.slots.includes(board.id)?' placed':'')+(board.cracked?' cracked':'')
      button.dataset.board=board.id
      button.disabled=!canPlace
      button.setAttribute('aria-pressed',String(next.slots.includes(board.id)))
      const symbol=document.createElement('b')
      symbol.setAttribute('aria-hidden','true')
      symbol.textContent=BOARD_SYMBOL[board.id]
      const label=document.createElement('span')
      label.textContent=board.label
      button.append(symbol,label)
      if(board.cracked){
        const crack=document.createElement('em')
        crack.className='lan-crack'
        crack.textContent='有裂纹'
        button.append(crack)
        button.setAttribute('aria-label',`${board.label}，有裂纹，点按${next.slots.includes(board.id)?'取回':'摆放'}`)
      }else{
        button.setAttribute('aria-label',`${board.label}，点按${next.slots.includes(board.id)?'取回':'摆放'}`)
      }
      button.onclick=()=>void act({type:'toggle-board',board:board.id})
      return button
    })
    boardsBox.replaceChildren(...buttons)
  }
  function renderGame(next:LanSnapshot){
    roleLabel.textContent=`${ROLE_SYMBOL[next.me.role]} ${ROLE_NAME[next.me.role]}`
    clueTitle.textContent=next.clue.title
    clueList.replaceChildren(...next.clue.lines.map(line=>{
      const item=document.createElement('li')
      item.textContent=line
      return item
    }))
    renderSlots(next)
    renderBoards(next)
    message.textContent=next.message
    message.className='lan-message'+(next.result==='error'?' error':next.result==='success'?' success':'')
    const ready=next.slots.length===3
    confirmButton.disabled=next.me.role!=='navigator'||!connected||busy||!ready
    confirmButton.textContent=next.me.role!=='navigator'
      ?'等待领航员确认'
      :ready?'确认路线':'等待工程师摆满三块木板'
    updateConnection()
  }
  function renderComplete(next:LanSnapshot){
    const names=next.players.map(player=>player.name).join(' 和 ')
    completeCopy.textContent=`${names} 把路线规则和材料观察合在一起，一起把木桥搭稳了。`
    setView('complete')
    setStatus('')
  }
  function render(){
    if(!snapshot)return
    if(snapshot.phase==='lobby'){
      setView('lobby')
      renderLobby(snapshot)
    }else if(snapshot.phase==='playing'){
      setView('game')
      renderGame(snapshot)
    }else{
      renderComplete(snapshot)
    }
    if(snapshot.phase!=='playing'&&status.textContent?.includes('正在恢复')){
      setStatus(snapshot.message,'info')
    }
  }
  async function act(action:LanAction){
    if(!session||!snapshot||busy||!connected)return
    host.unlock()
    const envelope:LanActionEnvelope={
      actionId:randomId('action'),
      expectedRevision:snapshot.revision,
      action,
    }
    setBusy(true)
    setStatus('')
    try{
      const response=await fetch(`/api/lan/rooms/${encodeURIComponent(session.code)}/actions`,{
        method:'POST',
        cache:'no-store',
        headers:{'Content-Type':'application/json','X-Lan-Token':session.token},
        body:JSON.stringify(envelope),
      })
      const data=await response.json().catch(()=>null) as {snapshot?:unknown;error?:string}|null
      if(data&&isSnapshot(data.snapshot))applySnapshot(data.snapshot)
      if(!response.ok){
        const tokenFailure=response.status===401||(response.status===403&&/令牌|凭证/.test(data?.error??''))
        if(tokenFailure){expireRoom();return}
        setStatus(data?.error??'这次操作没有成功，请再试一次。','error')
        if(response.status===409||(response.status>=400&&response.status<500))void fetchSnapshot(session,true)
      }
    }catch{
      connected=false
      updateConnection()
      setStatus('操作提交失败，正在等待连接恢复。','error')
      startPolling(session,generation)
    }finally{
      setBusy(false)
      updateConnection()
    }
  }
  async function createRoom(){
    if(busy)return
    host.unlock()
    setStatus('')
    setBusy(true)
    const name=normalizePlayerName(nameInput.value)
    nameInput.value=name
    try{
      const response=await api<RoomResponse>('/api/lan/rooms',{method:'POST',body:JSON.stringify({name})})
      if(!isRoomResponse(response))throw new TypeError('服务返回的数据不完整，请重试。')
      saveRoom(response)
      host.chime([392,523],.12)
    }catch(error){
      setStatus(networkMessage(error),'error')
    }finally{
      setBusy(false)
    }
  }
  async function joinRoom(){
    if(busy)return
    host.unlock()
    setStatus('')
    const code=normalizeRoomCode(codeInput.value)
    codeInput.value=code
    if(!isValidRoomCode(code)){
      setStatus('请输入完整的 6 位房间码，例如 ABC234。','error')
      return
    }
    setBusy(true)
    const name=normalizePlayerName(nameInput.value)
    nameInput.value=name
    const joinKey=pendingJoin?.code===code?pendingJoin.key:randomId('join')
    writePendingJoin({code,key:joinKey})
    try{
      const response=await api<RoomResponse>(
        `/api/lan/rooms/${encodeURIComponent(code)}/join`,
        {method:'POST',body:JSON.stringify({name,joinKey})},
      )
      if(!isRoomResponse(response))throw new TypeError('服务返回的数据不完整，请重试。')
      saveRoom(response)
      writePendingJoin(null)
      host.chime([330,440],.12)
    }catch(error){
      const statusCode=(error as {status?:number})?.status
      if(typeof statusCode==='number'&&statusCode>=400&&statusCode<500)writePendingJoin(null)
      setStatus(networkMessage(error),'error')
    }finally{
      setBusy(false)
    }
  }
  async function copyInvite(){
    const value=inviteInput.value
    let copied=false
    try{
      if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(value);copied=true}
    }catch{}
    if(!copied){
      inviteInput.focus()
      inviteInput.select()
      inviteInput.setSelectionRange(0,value.length)
      try{copied=document.execCommand('copy')}catch{}
    }
    setStatus(copied?'邀请地址已复制。':'请长按已选中的邀请地址复制。',copied?'success':'info')
  }

  createButton.onclick=()=>void createRoom()
  joinButton.onclick=()=>void joinRoom()
  codeInput.addEventListener('input',()=>{codeInput.value=normalizeRoomCode(codeInput.value)})
  inviteInput.addEventListener('focus',()=>inviteInput.select())
  copyButton.onclick=()=>void copyInvite()
  swapButton.onclick=()=>void act({type:'swap-roles'})
  startButton.onclick=()=>void act({type:'start'})
  confirmButton.onclick=()=>void act({type:'confirm'})
  newButton.onclick=()=>{
    const previousName=session?.name??snapshot?.me.name??''
    clearSession()
    clearInviteFromAddress()
    setStatus('')
    codeInput.value=''
    nameInput.value=previousName||defaultName()
    showEntry()
  }
  closeButton.onclick=()=>dialog.close()
  dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close()})
  dialog.addEventListener('close',()=>{
    active=false
    stopConnection()
    host.stop()
  })
  window.addEventListener('offline',handleOffline)
  window.addEventListener('online',handleOnline)

  return {
    open(code?:string){
      host.stop()
      setStatus('')
      active=true
      if(!dialog.open)dialog.showModal()
      const requested=normalizeRoomCode(code??new URLSearchParams(location.search).get('lan')??'')
      if(session&&(!requested||session.code===requested)){
        nameInput.value=session.name
        connectSession(session)
        return
      }
      stopConnection()
      snapshot=null
      showEntry()
      if(requested)codeInput.value=requested
      if(!nameInput.value.trim())defaultName()
    },
    close(){if(dialog.open)dialog.close()},
    isOpen(){return dialog.open},
  }
}
