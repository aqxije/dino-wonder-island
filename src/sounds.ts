import { CLIP_GAP_MS, planNarration } from './narration'

let context:AudioContext|undefined
let ambient:GainNode|undefined
let enabled=true
let voiceAudio:HTMLAudioElement|undefined
let voiceToken=0
let voiceTimer=0

export function unlock(){
  if(!enabled||!window.AudioContext)return
  context??=new AudioContext()
  void context.resume()
  if(ambient)return
  ambient=context.createGain()
  ambient.gain.value=0
  ambient.connect(context.destination)
  const noise=context.createBuffer(1,context.sampleRate*3,context.sampleRate)
  const samples=noise.getChannelData(0)
  for(let index=0;index<samples.length;index++)samples[index]=Math.random()*2-1
  const water=context.createBufferSource(),filter=context.createBiquadFilter()
  water.buffer=noise
  water.loop=true
  filter.frequency.value=780
  water.connect(filter).connect(ambient)
  water.start()
}

export function soundSetting(on:boolean,quiet:boolean){
  enabled=on
  if(ambient&&context)ambient.gain.setTargetAtTime(on&&!quiet?.036:0,context.currentTime,.1)
  if(!on)stopVoice()
}

export function chime(notes:number[],duration=.16){
  if(!context||!enabled)return
  const audio=context
  notes.forEach((note,index)=>{
    const osc=audio.createOscillator(),volume=audio.createGain()
    const at=audio.currentTime+index*duration
    osc.type=note<260?'triangle':'sine'
    osc.frequency.setValueAtTime(note,at)
    osc.frequency.linearRampToValueAtTime(note*(note<260?1.32:1.01),at+duration*.58)
    volume.gain.setValueAtTime(0,at)
    volume.gain.linearRampToValueAtTime(.09,at+.02)
    volume.gain.exponentialRampToValueAtTime(.0001,at+duration*1.46)
    osc.connect(volume).connect(audio.destination)
    osc.start(at);osc.stop(at+duration*1.5)
  })
}

export function stopVoice(){
  voiceToken++
  window.clearTimeout(voiceTimer)
  if(voiceAudio){
    voiceAudio.onended=null
    voiceAudio.onerror=null
    voiceAudio.pause()
    voiceAudio.removeAttribute('src')
    voiceAudio.load()
    voiceAudio=undefined
  }
  delete document.documentElement.dataset.voiceText
  delete document.documentElement.dataset.voiceMode
  delete document.documentElement.dataset.voiceFiles
  document.documentElement.dataset.voiceState='idle'
}

function setVoiceState(state:'playing'|'ended'|'silent'){
  document.documentElement.dataset.voiceState=state
}

function playClipPlan(plan:Extract<ReturnType<typeof planNarration>,{kind:'clips'}>,token:number){
  let index=0
  const next=()=>{
    if(token!==voiceToken)return
    if(index>=plan.clips.length){setVoiceState('ended');return}
    const clip=plan.clips[index++]
    const audio=new Audio(clip.file)
    audio.preload='auto'
    audio.volume=.9
    voiceAudio=audio
    let failed=false
    const fallback=()=>{
      if(failed||token!==voiceToken)return
      failed=true
      voiceAudio=undefined
      document.documentElement.dataset.voiceMode='silent'
      setVoiceState('silent')
    }
    audio.onended=()=>{
      if(token!==voiceToken||failed)return
      if(index<plan.clips.length)voiceTimer=window.setTimeout(next,CLIP_GAP_MS)
      else setVoiceState('ended')
    }
    audio.onerror=fallback
    void audio.play().then(()=>{if(token===voiceToken&&!failed)setVoiceState('playing')}).catch(fallback)
  }
  next()
}

export function narrate(text:string){
  const plan=planNarration(text)
  if(!plan.text)return 0
  stopVoice()
  if(!enabled)return plan.durationMs
  const token=voiceToken
  document.documentElement.dataset.voiceText=plan.text
  document.documentElement.dataset.voiceMode=plan.kind
  if(plan.kind==='clips'){
    document.documentElement.dataset.voiceFiles=plan.clips.map(clip=>clip.file).join('|')
    playClipPlan(plan,token)
  }else{
    document.documentElement.dataset.voiceMode='silent'
    setVoiceState('silent')
  }
  return plan.durationMs
}
