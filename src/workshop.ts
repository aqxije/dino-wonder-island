import { Adventure, boards, names, type Board, type Track } from './adventure'
import type { river } from './river'
import { mapCount, maps } from './migration'
import { chime, stopVoice } from './sounds'

const get=(id:string)=>document.getElementById(id)!
const svg=(content:string)=>'<svg viewBox="0 0 60 60" aria-hidden="true">'+content+'</svg>'
const icons={
  sun:svg('<g fill="#ffbf14" stroke="#a5510c" stroke-width="2.7"><circle cx="30" cy="30" r="16"/><path d="M30 3v6m0 42v6M3 30h6m42 0h6M11 11l5 5m28 28 5 5m0-38-5 5M16 44l-5 5" stroke-width="5" stroke-linecap="round"/></g>'),
  moon:svg('<path fill="#90e4ff" stroke="#206193" stroke-width="3" d="M37 7a23 23 0 1 0 16 33C32 48 18 22 37 7Z"/>'),
  leaf:svg('<path d="M12 47C0 12 29 16 50 6c4 25-5 50-38 41Z" fill="#9dd644" stroke="#346531" stroke-width="3"/><path d="M5 55 39 21M21 39V26m4 9h12" stroke="#346531" stroke-linecap="round" stroke-width="4"/>'),
  stone:svg('<path d="M6 48 3 35 15 13 41 9 56 27 54 44 34 53Z" fill="#75939a" stroke="#414f54" stroke-width="3"/><path d="M5 35 16 14 40 11 50 23 30 33Z" fill="#d9ddc1"/>'),
  toe:svg('<path fill="#814123" d="M9 29Q-1 5 13 14L24 25Q21 0 30 2T36 25L47 14Q61 5 51 29C43 39 45 54 30 54S17 39 9 29"/>'),
  round:svg('<ellipse cx="30" cy="30" rx="21" ry="24" fill="#814123"/><path d="M15 20Q27 2 44 19" fill="none" stroke="#5f2c19" stroke-width="3"/>')
}
const back=svg('<path d="M10 7Q15 34 9 53M28 15Q23 26 29 47M49 5Q40 28 49 55" stroke="#98522a" stroke-width="3" fill="none"/>')
const crack=svg('<path d="M3 14 35 26 22 33 57 48" fill="none" stroke="#542612" stroke-width="6"/>')
const prompts={
  trail:['看看岔路两边，泥地上的形状一样吗？','一串有尖尖，另一串是圆的。走近它们，分别按放大镜。','先观察两种脚印，然后在记录里选通往小溪的那一种。'],
  bridge:['先检查木板背面。裂开的木板撑不住豆豆。','翻回正面，拿三块完好的板。月亮不能放在开头。','试着把太阳和树叶放在前两格，顺序可以交换。'],
  stones:['看一看两岸之间有几处缺口。','点水中的加号，让豆豆推石头。点减号可以取回。','先在靠岸的地方放一块，再沿同一排，放第二块。']
}

export interface WorkshopHooks {
  enter:()=>void
  persist:()=>void
  narrate:(text:string)=>void
  sync:()=>void
  toTitle:()=>void
}

export function workshop(game:Adventure,riverScene:ReturnType<typeof river>,hooks:WorkshopHooks){
  const book=get('book') as HTMLDialogElement
  const page=get('page'),feedback=get('feedback'),journal=get('journal') as HTMLButtonElement
  const sockets=get('sockets'),materials=get('materials')
  const dots:HTMLButtonElement[]=[]
  let flipped=false
  let givingHelp=false
  function open(title:string,content:string,map=false){
    book.classList.toggle('map-book',map)
    get('page-title').textContent=title
    page.innerHTML=content
    get('tip').style.opacity='0'
    feedback.style.opacity='0'
    if(!book.open)book.showModal()
  }
  get('close-book').onclick=()=>{stopVoice();book.close()}
  book.addEventListener('cancel',stopVoice)
  book.addEventListener('close',()=>{givingHelp=false;feedback.style.opacity='1'})
  function say(text:string){
    feedback.textContent=text
    hooks.narrate(text)
  }

  function record(){
    const ready=game.tracks.size===2
    get('count').textContent=game.tracks.size+'/2'
    get('task').textContent=ready?'判断路线':'寻找足迹'
    journal.classList.toggle('ready',ready)
  }
  function chart(){
    const map=maps[game.mapIndex]
    const tiles=map.rows.join('')
    const progress=game.mapIndex+1+' / '+mapCount(game.difficulty)
    const guide='从脚印出发，上下左右走，避开深水，捡到所有叶子再到小旗。遇到死路可以退一步。'
    open(map.title+' · '+progress,
      '<p class="book-cue">'+guide+'</p>'+
      '<div id="map-grid"></div><p id="map-info" role="status"></p>'+
      '<div class="actions"><button id="undo">退一步</button><button id="restart-map">重新走</button></div>',true)
    const grid=get('map-grid')
    grid.style.gridTemplateColumns='repeat('+map.rows[0].length+',1fr)'
    const cells=Array.from(tiles,(tile,index)=>{
      const button=document.createElement('button')
      button.type='button'
      button.id='cell-'+index
      button.className=tile==='#'?'water':''
      button.onclick=()=>{
        const before=game.mapIndex
        const error=game.walkMap(index)
        if(error){
          const info=get('map-info')
          info.textContent=error
          info.classList.remove('error')
          void info.offsetWidth
          info.classList.add('error')
          button.classList.remove('wrong')
          void button.offsetWidth
          button.classList.add('wrong')
          window.setTimeout(()=>button.classList.remove('wrong'),420)
          hooks.narrate(error)
          return
        }
        chime(tile==='*'?[440,660]:[330],.09)
        if(game.stage==='build'){stopVoice();book.close();hooks.enter();begin();return}
        hooks.persist()
        if(before!==game.mapIndex)chart()
        else draw()
      }
      grid.append(button)
      return button
    })
    function draw(){
      const visited=new Set(game.path)
      const current=game.path.at(-1)!
      const todo=Array.from(tiles).filter((tile,index)=>tile==='*'&&!visited.has(index)).length
      get('map-info').classList.remove('error')
      get('map-info').textContent=todo?'还要找 '+todo+' 片叶子':'找齐了，向小旗出发！'
      cells.forEach((button,index)=>{
        const tile=tiles[index]
        const symbol=tile==='#'?'≈':tile==='F'?'⚑':tile==='*'?icons.leaf:''
        const nearby=!visited.has(index)&&tile!=='#'&&
          Math.abs(index%map.rows[0].length-current%map.rows[0].length)+Math.abs(Math.floor(index/map.rows[0].length)-Math.floor(current/map.rows[0].length))===1
        button.innerHTML=visited.has(index)?icons.toe:symbol
        button.classList.toggle('visited',visited.has(index))
        button.classList.toggle('current',current===index)
        button.classList.toggle('nearby',nearby)
        button.setAttribute('aria-label',(nearby?'可以走，':'')+(Math.floor(index/map.rows[0].length)+1)+'行'+(index%map.rows[0].length+1)+'列'+
          (current===index?'脚印':visited.has(index)?'走过':tile==='#'?'深水':tile==='F'?'终点':tile==='*'?'树叶':'小路'))
      })
    }
    get('undo').onclick=()=>{if(game.path.length>1)game.path.pop();draw();hooks.persist()}
    get('restart-map').onclick=()=>{game.path=[0];draw();hooks.persist()}
    draw()
    hooks.narrate(guide)
  }
  function notebook(){
    const ready=game.tracks.size===2
    const guide=ready?'哪串脚印通往河边？三趾印旁有树皮，圆脚印里有水珠。':'走近不同的脚印，点放大镜观察。'
    const clue=(type:Track,id:'toe'|'round',info:string)=>
      '<button id="'+id+'" '+(ready?'':'disabled')+'>'+icons[id]+type+
      '<small>'+(game.tracks.has(type)?info:'还没观察')+'</small></button>'
    open(ready?'哪串脚印通往河边？':'豆豆的足迹本',
      '<p class="book-cue">'+guide+'</p><div class="cards">'+clue('三趾印','toe','干泥，旁边有树皮')+
      clue('圆脚印','round','湿泥，里面有水珠')+'</div><div role="status" class="status" id="verdict"></div>')
    hooks.narrate(guide)
    function choose(track:Track){
      const issue=game.choose(track)
      if(issue==='地图'){chart();return}
      if(issue){get('verdict').textContent=issue;hooks.narrate(issue);return}
      stopVoice();book.close();hooks.enter();begin()
    }
    get('toe').onclick=()=>choose('三趾印')
    get('round').onclick=()=>choose('圆脚印')
  }
  journal.onclick=notebook

  function begin(){
    get('workshop').hidden=false;get('finish').hidden=true
    get('reset').hidden=true;get('look').hidden=true;get('tip').hidden=true
    get('depart').hidden=true;get('help').hidden=false
    get('count').hidden=true;journal.disabled=true
    journal.classList.remove('ready')
    riverScene.prepare()
    changeMethod()
    hooks.sync()
  }
  function changeMethod(){
    const bridge=game.method==='bridge'
    flipped=false
    get('task').textContent=bridge?'一起修桥':'豆豆铺石'
    get('switch').textContent=bridge?'换成铺石':'换成修桥'
    get('flip').hidden=!bridge
    get('rules').textContent=bridge?'看图纸':'看步距'
    get('anchor').hidden=!game.coop
    get('leader-go').hidden=!game.coop
    sockets.hidden=bridge
    render()
    const opening=game.difficulty==='easy'
      ? (bridge?'图纸说：月亮不排第一，太阳和树叶相邻。':'让三块石头连成一条安全的路。')
      : game.difficulty==='advanced'
        ? (bridge?'把桥修好，带豆豆过河。':'让豆豆安全走到对岸。')
        : (bridge?'先看图纸，再翻面检查。可以试试和家人分工！':'点水中的加号推石头，点减号收回。')
    say(opening)
  }
  get('switch').onclick=()=>{
    const problem=game.setMethod(game.method==='bridge'?'stones':'bridge')
    if(problem){say(problem);return}
    changeMethod()
    hooks.persist();hooks.sync()
  }
  function makeBoard(piece:Board){
    const button=document.createElement('button')
    const index=game.planks.indexOf(piece)
    const damaged=piece==='split'&&game.flipped.has(piece)
    button.id='board-'+piece
    button.classList.toggle('placed',index>=0)
    button.classList.toggle('reverse',flipped)
    button.setAttribute('aria-label',flipped?(damaged?'有裂纹':'完好'):(index>=0?'取回':'放置')+names[piece]+(damaged?'裂板':'板'))
    button.setAttribute('aria-pressed',String(index>=0))
    button.innerHTML=flipped?(damaged?crack:back):(icons[piece==='split'?'leaf':piece]+(damaged?'<i>'+crack+'</i>':''))
    if(index>=0)button.innerHTML+='<span class="order">'+(index+1)+'</span>'
    button.onclick=()=>{
      if(flipped){
        say(damaged?'这块板裂开了，记住它的位置。':'背面完好。翻回正面就能搭桥了。')
        return
      }
      const issue=game.toggleBoard(piece)
      render()
      say(issue||(index>=0?'取回了木板，其他木板向前补位。':
        game.planks.length===3?'摆好了！看看大家能不能安全通过。':'点下一块木板搭桥，点已用的板取回。'))
      hooks.persist();hooks.sync()
    }
    return button
  }
  get('flip').onclick=()=>{
    if(!flipped){
      const problem=game.inspectBoards()
      if(problem){say(problem);return}
    }
    flipped=!flipped
    render()
    say(flipped?'哪块木板有裂纹？翻回去，选完好的木板。':'裂纹已标出，避开这块板。')
    hooks.persist();hooks.sync()
  }
  for(let i=0;i<6;i++){
    const dot=document.createElement('button')
    dot.id='stone-'+i
    dot.onclick=()=>{
      const remove=game.stones.has(i)
      const problem=game.toggleStone(i)
      if(problem){say(problem);hooks.sync();return}
      render(remove?-1:i)
      say(remove?'石头已取回，可以换个位置。':game.stones.size===3?'每一步都够近吗？试着走到对岸。':'再找一个离它近的落脚点。')
      hooks.persist();hooks.sync()
    }
    sockets.append(dot);dots.push(dot)
  }
  function render(push=-1){
    const focused=(document.activeElement as HTMLElement|null)?.id
    riverScene.layout(game,push)
    if(game.method==='bridge'){
      get('flip').textContent=flipped?'翻回正面':'翻面检查'
      materials.replaceChildren(...boards.map(makeBoard))
      if(focused?.startsWith('board-'))get(focused).focus()
    }else{
      materials.innerHTML='<div class="supply">'+icons.stone+'余 '+(3-game.stones.size)+' 块</div>'
      dots.forEach((button,i)=>{
        const placed=game.stones.has(i)
        button.textContent=placed?'−':'+'
        button.classList.toggle('filled',placed)
        button.setAttribute('aria-label',(placed?'收回':'推入')+(i<3?'上排':'下排')+(i%3+1)+'号石')
      })
    }
    get('anchor').textContent=game.anchored?'已确认 ✓':(game.method==='bridge'?'固定桥端':'确认路线')
    get('anchor').setAttribute('aria-pressed',String(game.anchored))
    get('leader-go').textContent=game.leaderConfirmed?'队长已确认 ✓':'队长确认出发'
    get('leader-go').setAttribute('aria-pressed',String(game.leaderConfirmed))
  }
  get('rules').onclick=()=>{
    if(game.method==='bridge'){
      const guide='月亮不能排第一，太阳和树叶紧挨着。'
      open('领航员的图纸','<div class="sequence">'+icons.moon+' ≠ 第一格</div>'+
        '<div class="sequence">'+icons.sun+' ↔ '+icons.leaf+'</div><p class="book-cue">'+guide+'</p>')
      hooks.narrate(guide)
    }else{
      const guide='豆豆只能跨到旁边一列，两块石头不能一上一下。'
      open('豆豆能跨多远？','<div class="sequence">'+icons.stone+' ↔ '+icons.stone+'</div><p class="book-cue">'+guide+'</p>')
      hooks.narrate(guide)
    }
  }
  get('anchor').onclick=()=>{
    const problem=game.anchor()
    if(problem){say(problem);return}
    say(game.method==='bridge'?'桥端固定好了，试着过河吧！':'路线确认好了，试着过河吧！')
    render();hooks.persist();hooks.sync()
  }
  get('leader-go').onclick=()=>{
    const problem=game.confirmLeader()
    if(problem){say(problem);return}
    say('小队长确认出发了！现在可以一起过河。')
    render();hooks.persist();hooks.sync()
  }
  get('check').onclick=()=>{
    const problem=game.tryCross()
    if(problem){say(problem);return}
    stopVoice()
    riverScene.cross(game)
    get('workshop').hidden=true;sockets.hidden=true;get('help').hidden=true;get('anchor').hidden=true;get('leader-go').hidden=true
    get('task').textContent='去对岸！'
    hooks.sync();hooks.persist()
  }
  get('help').onclick=()=>{
    givingHelp=true
    game.helpCount+=1
    hooks.persist()
    const topic=game.stage==='trail'?'trail':game.method
    const lines=prompts[topic]
    let step=0
    function next(){
      const demo=step===lines.length
      const sample=topic==='bridge'?[icons.sun,icons.leaf,icons.moon]:
        topic==='stones'?[icons.stone,icons.stone,icons.stone]:[icons.toe,icons.round]
      const description=topic==='bridge'?'太阳、完好的树叶、月亮。现在换你来试！':
        topic==='stones'?'在上排从左到右各推一块，沿直线过河。':'两边都观察后，点「判断路线」，选湿泥里的圆脚印。'
      const sequence='<div class="sequence">'+sample.map((icon,i)=>
        '<span class="demo" style="animation-delay:'+i*.52+'s">'+icon+'</span>').join(' → ')+'</div>'
      const dots=lines.map((_,index)=>{
        const className=demo||index<step?'done':index===step?'current':''
        return '<span class="'+className+'"></span>'
      }).join('')
      const progress='<div class="hint-progress"><strong>'+
        (demo?'完整示范':'第 '+(step+1)+' / '+lines.length+' 步')+
        '</strong><span class="hint-dots" aria-hidden="true">'+dots+'</span></div>'
      const buttonText=demo?'我来试试':step===lines.length-1?'还是没头绪？看豆豆示范':'看下一条提示（'+(step+2)+'/'+lines.length+'）'
      open(demo?'豆豆示范':'豆豆的小提示 · '+(step+1)+' / '+lines.length,
        progress+(demo?sequence:'')+'<p>'+ (demo?description:lines[step])+
        '</p><button class="go" id="next-hint">'+buttonText+'</button>')
      hooks.narrate(demo?description:lines[step])
      const nextButton=get('next-hint') as HTMLButtonElement
      nextButton.onclick=()=>{if(demo){stopVoice();book.close()}else {step++;next()}}
      nextButton.focus({preventScroll:true})
    }
    next()
  }
  function arrived(){
    get('task').textContent='翡翠河谷'
    get('finish').hidden=false
    get('finish-title').textContent='一起到对岸啦！'
    get('discovery').textContent=game.completed.size===2?'两种办法都成功了！ · 奇思妙想':
      game.method==='bridge'?'你找到了结实的木板 · 小小工程师':'你和豆豆铺出了石头路 · 最佳搭档'
    get('find-family').hidden=false
    get('another').hidden=false
    get('replay').hidden=false
    get('replay').textContent='回到标题'
    get('another').textContent=game.method==='bridge'?'再试铺石':'再试修桥'
    get('help').hidden=true;get('anchor').hidden=true
    get('leader-go').hidden=true
    hooks.sync();hooks.persist()
  }
  get('another').onclick=()=>{
    const issue=game.setMethod(game.method==='bridge'?'stones':'bridge')
    if(issue){say(issue);return}
    hooks.enter()
    get('help').hidden=false
    begin()
    hooks.persist();hooks.sync()
  }
  get('replay').onclick=()=>hooks.toTitle()
  return {book,record,arrived,dots,begin,say,refresh:render,get givingHelp(){return givingHelp&&book.open}}
}
