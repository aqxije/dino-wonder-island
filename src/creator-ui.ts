import {
  CREATION_TILES,
  createBlankCreation,
  createExampleCreation,
  creationTileInfo,
  moveCreationPlay,
  setCreationTile,
  startCreationPlay,
  validateCreation,
  type CreationDraft,
  type CreationDirection,
  type CreationLevel,
  type CreationPlayState,
  type CreationTile,
} from './creator'
import {
  cloneFamily,
  recordCreationPlay,
  saveCreation,
  type FamilyState,
} from './family'

type CommitResult={ok:true}|{ok:false;error:string}
type CreatorMode='edit'|'library'|'play'

export interface CreatorHost {
  family:()=>FamilyState
  commit:(next:FamilyState)=>CommitResult
  stop:()=>void
  chime:(notes:number[],duration?:number)=>void
}

export interface CreatorController {
  open:()=>void
  close:()=>void
  isOpen:()=>boolean
}

const escapeHTML=(value:string)=>value.replace(/[&<>"']/g,character=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
}[character]!))
const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const newCreationId=()=>{
  if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function'){
    const bytes=crypto.getRandomValues(new Uint8Array(8))
    return `creation-${Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('')}`
  }
  return `creation-${Date.now()}-${Math.random().toString(36).slice(2,9)}`
}
export const CREATOR_SOLUTION_EXAMPLE=['right','right','right','right','right','right'] as const

export function mountCreator(host:CreatorHost):CreatorController{
  const dialog=byId<HTMLDialogElement>('creator')
  const closeButton=byId<HTMLButtonElement>('close-creator')
  const modes=byId('creator-modes')
  const editView=byId('creator-edit')
  const libraryView=byId('creator-library')
  const playView=byId('creator-play')
  const nameInput=byId<HTMLInputElement>('creator-name')
  const palette=byId('creator-palette')
  const editGrid=byId('creator-grid')
  const gallery=byId('creator-gallery')
  const playTitle=byId('creator-play-title')
  const playAuthor=byId('creator-play-author')
  const playGrid=byId('creator-play-grid')
  const playStatus=byId('creator-play-status')
  const playControls=byId('creator-play-controls')
  const status=byId('creator-status')
  let mode:CreatorMode='edit'
  let selectedTool:CreationTile='ground'
  let draft:CreationDraft=createExampleCreation()
  let playing:{level:CreationLevel;state:CreationPlayState;completed:boolean}|null=null
  let message=''
  let messageKind:'info'|'error'|'success'='info'

  const family=()=>host.family()
  const active=()=>{
    const current=family()
    return current.profiles.find(profile=>profile.id===current.activeProfileId)??current.profiles[0]
  }
  const profileName=(id:string)=>family().profiles.find(profile=>profile.id===id)
  const setStatus=(text:string,kind:'info'|'error'|'success'='info',target:HTMLElement=status)=>{
    if(target===status){message=text;messageKind=kind;status.hidden=!text;status.textContent=text;status.dataset.kind=kind}
    else{target.hidden=!text;target.textContent=text;target.dataset.kind=kind}
  }
  const persist=(result:{family:FamilyState;error?:string})=>{
    if(result.error){setStatus(result.error,'error');return false}
    const committed=host.commit(result.family)
    if(!committed.ok){setStatus(committed.error,'error');return false}
    return true
  }
  const renderMode=()=>{
    dialog.dataset.mode=mode
    if(modes)modes.hidden=mode==='play'
    editView.hidden=mode!=='edit'
    libraryView.hidden=mode!=='library'
    playView.hidden=mode!=='play'
    for(const button of modes.querySelectorAll<HTMLButtonElement>('button[data-creator-mode]')){
      const chosen=button.dataset.creatorMode===mode
      button.classList.toggle('active',chosen)
      button.setAttribute('aria-selected',String(chosen))
    }
    if(mode==='edit')renderEdit()
    else if(mode==='library')renderLibrary()
    else renderPlay()
  }
  const renderPalette=()=>{
    palette.innerHTML=CREATION_TILES.map(tile=>`<button type="button" class="${selectedTool===tile.id?'active':''}" data-tool="${tile.id}" aria-pressed="${selectedTool===tile.id}" title="${escapeHTML(tile.hint)}">
      <span>${tile.icon}</span><strong>${escapeHTML(tile.label)}</strong>
    </button>`).join('')
  }
  const renderEdit=()=>{
    nameInput.value=draft.title
    renderPalette()
    editGrid.innerHTML=draft.tiles.map((tile,index)=>{
      const info=creationTileInfo(tile)
      const col=index%7+1,row=Math.floor(index/7)+1
      return `<button type="button" class="creator-cell tile-${tile}" data-cell="${index}" aria-label="第 ${row} 行第 ${col} 列，${info.label}">${info.icon}</button>`
    }).join('')
    if(message)setStatus(message,messageKind)
  }
  const renderLibrary=()=>{
    const creations=[...family().world.creations].reverse()
    gallery.innerHTML=creations.length
      ?creations.map(level=>{
          const author=profileName(level.authorId)
          const own=level.authorId===active().id
          const validation=validateCreation(level.tiles)
          return `<article class="creator-card">
            <h3>${escapeHTML(level.title)}</h3>
            <div class="creator-card-meta"><span>${escapeHTML(author?.symbol??'👤')} ${escapeHTML(author?.name??'家庭创作者')}</span><span>${validation.steps??0} 步可解</span><span>试玩 ${level.plays} 次</span><span>完成 ${level.completions} 次</span></div>
            <div class="creator-card-preview">${level.tiles.map(tile=>`<i class="${tile}"></i>`).join('')}</div>
            <div class="creator-card-actions">
              <button type="button" data-play-creation="${escapeHTML(level.id)}" class="go">试玩</button>
              ${own?`<button type="button" data-edit-creation="${escapeHTML(level.id)}">编辑</button>`:''}
            </div>
          </article>`
        }).join('')
      :'<div class="creator-gallery-empty"><span>🧩</span><h3>还没有家庭关卡</h3><p>在「编辑关卡」搭一条机关路线并保存，另一位家庭成员就能在这里试玩。</p></div>'
  }
  const renderPlay=()=>{
    if(!playing){playGrid.innerHTML='';playTitle.textContent='试玩';return}
    const level=playing.level,state=playing.state,profile=active()
    const author=profileName(level.authorId)
    const leaves=level.tiles.reduce<number[]>((list,tile,index)=>{if(tile==='leaf')list.push(index);return list},[])
    playTitle.textContent=`${level.title} · ${profile.symbol} ${profile.name}试玩`
    playAuthor.textContent=`创作者：${author?.symbol??'👤'} ${author?.name??'家庭成员'}`
    playGrid.innerHTML=level.tiles.map((tile,index)=>{
      const collected=tile==='leaf'&&state.collected.includes(index)
      let icon=collected?'·':creationTileInfo(tile).icon
      let extra=''
      if(index===state.position){icon=`<span class="creator-token">${profile.symbol}</span>`;extra+=' player-here'}
      if(tile==='bridge')extra+=state.switchOn?' bridge-open':' bridge-closed'
      if(tile==='switch'&&state.switchOn)extra+=' active'
      if(tile==='goal'&&state.completed)icon='🎉'
      if(collected)extra+=' collected'
      return `<div class="creator-cell play-cell tile-${tile}${extra}" data-play-cell="${index}" aria-label="${creationTileInfo(tile).label}${index===state.position?'，玩家所在':''}">${icon}</div>`
    }).join('')
    const notice=state.completed?`完成啦！收集 ${state.collected.length}/${leaves.length} 片叶子，共走 ${state.steps} 步。`:state.notice??`叶片 ${state.collected.length}/${leaves.length} · ${state.switchOn?'机关桥已启动':'踩到⚡开关启动机关桥'}`
    setStatus(notice,state.completed?'success':state.notice?'error':'info',playStatus)
    for(const button of playControls.querySelectorAll<HTMLButtonElement>('button[data-move]')){
      button.disabled=state.completed
    }
  }
  const beginPlay=(id:string)=>{
    const current=family()
    const level=current.world.creations.find(item=>item.id===id)
    if(!level){setStatus('没有找到这份家庭关卡。','error');return}
    const now=new Date().toISOString()
    const result=recordCreationPlay(current,id,current.activeProfileId,'start',now)
    if(!persist(result))return
    playing={level:structuredClone(level),state:startCreationPlay(level.tiles),completed:false}
    mode='play';setStatus('');renderMode()
  }
  const move=(direction:CreationDirection)=>{
    if(!playing||playing.completed)return
    const next=moveCreationPlay(playing.state,playing.level.tiles,direction)
    playing.state=next
    if(next.completed&&!playing.completed){
      playing.completed=true
      const current=family()
      const result=recordCreationPlay(current,playing.level.id,current.activeProfileId,'complete',new Date().toISOString())
      if(!persist(result)){setStatus('关卡已完成，但试玩记录没有保存成功。','error',playStatus);return}
      host.chime([392,523,659],.16)
    }
    renderPlay()
  }
  const loadExisting=()=>{
    const now=new Date().toISOString()
    const result=saveCreation(family(),{id:draft.id,title:draft.title,authorId:active().id,tiles:draft.tiles},now)
    if(!persist(result)||!result.creation)return
    draft={id:result.creation.id,title:result.creation.title,tiles:[...result.creation.tiles]}
    mode='library';setStatus(`已保存「${result.creation.title}」，其他家庭成员可以试玩。`,'success');renderMode()
  }

  editGrid.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-cell]')
    if(!button)return
    draft=setCreationTile(draft,selectedTool,Number(button.dataset.cell))
    setStatus(`已放置${creationTileInfo(selectedTool).label}。`,'info');renderEdit()
  })
  palette.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-tool]')
    if(!button)return
    selectedTool=button.dataset.tool as CreationTile
    renderPalette()
    setStatus(`当前工具：${creationTileInfo(selectedTool).label}。${creationTileInfo(selectedTool).hint}`,'info')
  })
  nameInput.addEventListener('input',()=>{draft={...draft,title:nameInput.value};if(messageKind==='error')setStatus('')})
  byId<HTMLButtonElement>('creator-example').onclick=()=>{
    draft=createExampleCreation();selectedTool='ground';setStatus('已放入示例关卡：沿草地向右，先收叶片，再过开关桥。','info');renderEdit()
  }
  byId<HTMLButtonElement>('creator-blank').onclick=()=>{
    draft=createBlankCreation();selectedTool='start';setStatus('新画布已铺好草地。先放起点和终点，再添加路线。','info');renderEdit()
  }
  byId<HTMLButtonElement>('creator-validate').onclick=()=>{
    const check=validateCreation(draft.tiles)
    if(!check.ok){setStatus(check.error??'这份关卡暂时还不能通过。','error');return}
    setStatus(`验证通过：最少 ${check.steps} 步完成，收齐全部叶片后可到达终点。`,'success')
  }
  byId<HTMLButtonElement>('creator-save').onclick=()=>loadExisting()
  gallery.addEventListener('click',event=>{
    const playButton=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-play-creation]')
    if(playButton){beginPlay(playButton.dataset.playCreation!);return}
    const editButton=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-edit-creation]')
    if(editButton){
      const level=family().world.creations.find(item=>item.id===editButton.dataset.editCreation)
      if(!level)return
      draft={id:level.id,title:level.title,tiles:[...level.tiles]}
      selectedTool='ground';mode='edit';setStatus(`正在编辑「${level.title}」。修改后可重新验证并保存。`,'info');renderMode()
    }
  })
  modes.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-creator-mode]')
    if(!button)return
    mode=button.dataset.creatorMode==='library'?'library':'edit'
    setStatus('');renderMode()
  })
  playControls.addEventListener('click',event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-move]')
    if(button)move(button.dataset.move as CreationDirection)
  })
  byId<HTMLButtonElement>('creator-play-restart').onclick=()=>{
    if(!playing)return
    if(playing.completed){
      const result=recordCreationPlay(family(),playing.level.id,active().id,'start',new Date().toISOString())
      if(!persist(result))return
    }
    playing.state=startCreationPlay(playing.level.tiles);playing.completed=false;setStatus('');renderPlay()
  }
  byId<HTMLButtonElement>('creator-play-back').onclick=()=>{
    playing=null;mode='library';setStatus('');renderMode()
  }
  dialog.addEventListener('keydown',event=>{
    if(mode!=='play'||!playing)return
    const direction:Partial<Record<string,CreationDirection>>={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',w:'up',s:'down',a:'left',d:'right',W:'up',S:'down',A:'left',D:'right'}
    const chosen=direction[event.key]
    if(!chosen)return
    event.preventDefault();move(chosen)
  })
  closeButton.onclick=()=>dialog.close()
  dialog.addEventListener('close',()=>{playing=null;setStatus('');host.stop()})
  dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close()})
  return {
    open(){
      host.stop();setStatus('');playing=null
      if(family().world.creations.length)mode='library'
      else{draft=createExampleCreation();mode='edit'}
      if(!dialog.open)dialog.showModal()
      renderMode()
    },
    close(){if(dialog.open)dialog.close()},
    isOpen(){return dialog.open},
  }
}
