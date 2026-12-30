import { describe, expect, it } from 'vitest'
import { clear, distance, obstacles, route, restingPlace, straight, type Point } from '../src/navigation'

function verify(start:Point,goal:Point) {
  const steps=route(start,goal)
  expect(steps.length).toBeGreaterThan(0)
  let a=start
  for(const b of steps){
    const n=Math.ceil(distance(a,b)/.01)
    for(let i=1;i<=n;i++){
      const p={x:a.x+(b.x-a.x)*i/n,z:a.z+(b.z-a.z)*i/n}
      if(!clear(p))throw new Error('Intersection '+JSON.stringify({a,b,p}))
    }
    a=b
  }
  return a
}
describe('迷雾森林通行',()=>{
  const start={x:-.86,z:-1.58}
  it('直达空地',()=>expect(route(start,{x:0,z:0})).toHaveLength(1))
  it('绕过树和岩石，沿每段检查净空',()=>{
    for(const o of obstacles) {
      // Trees on the southern edge and rocks on the northern edge need an east/west approach.
      if(o.x===-5.55)continue
      const horizontal=o.z< -3||o.z>6
      const dx=horizontal?1.36:0, dz=horizontal?0:1.6
      const a={x:o.x-dx,z:o.z-dz}, b={x:o.x+dx,z:o.z+dz}
      expect(clear(a)&&clear(b)).toBe(true)
      expect(verify(a,b)).toEqual(b)
    }
  })
  it('倒木下方不能直穿，路线绕开相连的树干',()=>{
    const p={x:-3.5,z:4.4}, q={x:-6.17,z:6.08}
    expect(clear({x:-4.52,z:5.48})).toBe(false)
    expect(straight(p,q)).toBe(false)
    expect(verify(p,q)).toEqual(q)
  })
  it('伙伴停到侧面，避免遮住队长',()=>{
    const p={x:0,z:0}
    for(const yaw of [-1,0,1]){
      const pet={x:Math.sin(yaw)*1.4,z:-Math.cos(yaw)*1.4}
      const spot=restingPlace(p,pet,yaw)!
      expect(clear(spot)).toBe(true)
      expect(Math.abs(spot.x*Math.cos(yaw)+spot.z*Math.sin(yaw))).toBeGreaterThan(1.19)
    }
  })
  it('点到溪水、树干或边界外，停在可走区域',()=>{
    for(const goal of [...obstacles,{x:5,z:3},{x:-12,z:0}])expect(clear(verify(start,goal))).toBe(true)
  })
  it('来自不同方向的跟随路线不会穿过树石',()=>{
    const points=[start,{x:-5.9,z:1.62},{x:2.3,z:-2},{x:-3.1,z:6.9},{x:.5,z:3.1}]
    for(const p of points)for(const q of points)if(p!==q)expect(verify(p,q)).toEqual(q)
  })
})
