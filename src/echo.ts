import type { Adventure } from './adventure'
import { chime, narrate, stopVoice } from './sounds'

const colors=['#e18032','#20987d','#568ad0']
const notes=[330,440,554]
const labels=['太阳','树叶','月亮']
const symbols=['☀','❧','☾']

export function echo(game:Adventure,save:()=>void,reunite:()=>void){
  const dialog=document.querySelector<HTMLDialogElement>('#echo')!
  const keys=document.querySelector<HTMLElement>('#echo-keys')!
  const cue=document.querySelector<HTMLElement>('#cue')!
  const info=document.querySelector<HTMLElement>('#echo-info')!
  const replay=document.querySelector<HTMLButtonElement>('#listen')!
  const buttons=labels.map((label,index)=>{
    const button=document.createElement('button')
    button.style.backgroundColor=colors[index]
    button.setAttribute('aria-label',label)
    button.textContent=symbols[index]
    button.onclick=()=>answer(index)
    keys.append(button)
    return button
  })
  let position=0
  let timer=0
  let sequence:number[]=[]
  function display(){
    cue.replaceChildren(...sequence.map((note,index)=>{
      const item=document.createElement('span')
      const visible=index<position||game.difficulty==='easy'
      item.textContent=visible?symbols[note]:'·'
      item.style.color=visible?colors[note]:'#967554'
      return item
    }))
  }
  function listen(){
    stopVoice()
    position=0
    display()
    replay.disabled=true
    buttons.forEach(button=>button.disabled=true)
    info.textContent='仔细听，也可以看亮起的图案'
    let index=0
    function play(){
      buttons.forEach(button=>button.classList.remove('sounding'))
      if(index===sequence.length){
        replay.disabled=false
        buttons.forEach(button=>button.disabled=false)
        info.textContent='轮到你了，照着顺序回答吧！'
        return
      }
      const note=sequence[index++]
      buttons[note].classList.add('sounding')
      chime([notes[note]],.45)
      timer=window.setTimeout(play,750)
    }
    play()
  }
  function round(instruction='听听远处的叫声，记住闪光的顺序'){
    position=0
    const patterns=[[0,1,2,0,2],[2,0,2,1,0,1],[1,2,0,1,0,2,1]]
    const length={easy:2,normal:3,advanced:4}[game.difficulty]+game.echoRound
    sequence=patterns[game.echoRound].slice(0,length)
    document.querySelector('#echo-title')!.textContent='山谷回声 · '+(game.echoRound+1)+' / 3'
    replay.disabled=false
    buttons.forEach(button=>{button.disabled=true;button.classList.remove('sounding')})
    info.textContent=instruction
    display()
  }
  function answer(note:number){
    chime([notes[note]],.27)
    if(note!==sequence[position]){
      info.textContent='再听一遍吧。已经找到的回声还在！'
      position=0
      display()
      return
    }
    position++
    display()
    info.textContent='听对了！再接下一声。'
    if(position!==sequence.length)return
    game.echoRound++
    if(game.echoRound===3){
      game.badges.add('记忆达人')
      dialog.close()
      reunite()
    }else{
      save()
      round()
    }
  }
  dialog.onclose=()=>{clearTimeout(timer);stopVoice()}
  document.querySelector<HTMLButtonElement>('#back-echo')!.onclick=()=>dialog.close()
  replay.onclick=listen
  return ()=>{
    round('跟着叫声和闪光，按顺序回答，帮豆豆找到妈妈。')
    dialog.showModal()
    narrate('跟着叫声和闪光，按顺序回答，帮豆豆找到妈妈。')
  }
}
