import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLIP_GAP_MS, narrationParts, planNarration } from '../src/narration.ts'
import { VOICE_MANIFEST, VOICE_PROFILE } from '../src/voice-manifest.ts'

const root=process.cwd()
const lines=JSON.parse(readFileSync(join(root,'scripts/voice-lines.json'),'utf8'))

describe('打包中文女声与字幕文本',()=>{
  it('全部朗读句都有独立的非空 MP3，不使用关键词猜测',()=>{
    expect(VOICE_PROFILE).toMatch(/Qwen3-TTS.*0\.6B CustomVoice/)
    expect(VOICE_PROFILE).toContain('Vivian')
    expect(lines).toHaveLength(166)
    expect(new Set(lines).size).toBe(lines.length)
    expect(Object.keys(VOICE_MANIFEST)).toHaveLength(lines.length)
    for(const line of lines){
      const clip=VOICE_MANIFEST[line]
      expect(clip,line).toBeDefined()
      expect(clip.durationMs).toBeGreaterThan(500)
      expect(clip.durationMs).toBeLessThan(12000)
      const file=join(root,'public',clip.file.replace(/^\//,''))
      expect(existsSync(file),file).toBe(true)
      expect(statSync(file).size,file).toBeGreaterThan(1000)
      const header=readFileSync(file).subarray(0,2)
      expect(header[0],file).toBe(0xff)
      expect(header[1]&0xe0,file).toBe(0xe0)
    }
  })

  it('每句话都按原标点、原顺序映射，连续句恰等于完整字幕',()=>{
    for(const line of lines){
      const plan=planNarration(line)
      expect(plan.kind,line).toBe('clips')
      if(plan.kind==='clips'){
        expect(plan.text).toBe(line)
        expect(plan.parts.join('')).toBe(line)
        expect(plan.clips).toHaveLength(1)
        expect(plan.clips[0]).toEqual(VOICE_MANIFEST[line])
      }
    }
    const combined='三趾印旁有干树皮。点左上角判断路线！'
    const parts=narrationParts(combined)
    expect(parts).toEqual(['三趾印旁有干树皮。','点左上角判断路线！'])
    const plan=planNarration(combined)
    expect(plan.kind).toBe('clips')
    if(plan.kind==='clips'){
      expect(plan.parts.join('')).toBe(combined)
      expect(plan.durationMs).toBe(
        plan.clips.reduce((total,clip)=>total+clip.durationMs,0)+CLIP_GAP_MS,
      )
    }
  })

  it('未知文本保持原字幕并安静降级，不会借用别的音频',()=>{
    const text='这是一句尚未录制的测试提示。'
    expect(planNarration(text)).toEqual({
      kind:'silent',
      text,
      durationMs:Math.max(2200,text.length*185+700),
    })
  })
})
