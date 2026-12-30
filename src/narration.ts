import { VOICE_MANIFEST } from './voice-manifest'

export const CLIP_GAP_MS=70

export interface VoiceClip {
  file:string
  durationMs:number
}

export type NarrationPlan=
  | {kind:'clips';text:string;parts:string[];clips:VoiceClip[];durationMs:number}
  | {kind:'silent';text:string;durationMs:number}

export function narrationParts(text:string){
  const normalized=text.trim()
  if(!normalized)return []
  return normalized.match(/[^。！？]+[。！？]?/gu)??[]
}

export function planNarration(text:string):NarrationPlan{
  const normalized=text.trim()
  const parts=narrationParts(normalized)
  const clips=parts.map(part=>VOICE_MANIFEST[part])
  if(parts.length&&parts.join('')===normalized&&clips.every(Boolean)){
    return {
      kind:'clips',
      text:normalized,
      parts,
      clips:clips as VoiceClip[],
      durationMs:clips.reduce((total,clip)=>total+clip!.durationMs,0)+CLIP_GAP_MS*Math.max(0,clips.length-1),
    }
  }
  return {kind:'silent',text:normalized,durationMs:Math.max(2200,normalized.length*185+700)}
}
