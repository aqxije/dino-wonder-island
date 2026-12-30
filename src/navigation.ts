export type Point = { x:number, z:number }
export const distance=(a:Point,b:Point)=>Math.hypot(b.x-a.x,b.z-a.z)
export const bank=(z:number)=>4.2+.7*Math.sin(.65*z-.4)
export const obstacles = [
  {x:-3.7,z:.65,r:.84,kind:'rock'}, {x:2.95,z:1.25,r:.68,kind:'rock'},
  {x:-1.4,z:4.95,r:.86,kind:'tree'}, {x:-5.55,z:3.95,r:.94,kind:'tree'},
  {x:1.68,z:6.15,r:.58,kind:'rock'}, {x:-5,z:-3.5,r:.87,kind:'tree'}
]
// The low timber slopes up from the left trunk into the fork.
// Cover the section below head height, including its two supporting ends.
const solids = [...obstacles,
  {x:-5.48,z:4.75,r:.61}, {x:-4.84,z:5.24,r:.55},
  {x:-4.17,z:5.76,r:.50}, {x:-3.54,z:5.66,r:.41}, {x:-2.88,z:5.47,r:.38}
]
export function clear(p:Point){
  return p.z>=-4.6 && p.z<=7.1 && p.x>=-6.4 && p.x<=bank(p.z)-.63 &&
    solids.every(o=>distance(o,p)>o.r+.43)
}
export function straight(a:Point,b:Point) {
  // Exact closest point on the route for each solid obstacle.
  const dx=b.x-a.x,dz=b.z-a.z
  for(const o of solids) {
    const f=Math.max(0,Math.min(1,((o.x-a.x)*dx+(o.z-a.z)*dz)/(dx*dx+dz*dz||1)))
    if(Math.hypot(a.x+f*dx-o.x,a.z+f*dz-o.z)<=o.r+.43)return false
  }
  const steps=Math.ceil(distance(a,b)/.075)
  for(let i=1;i<=steps;i++)
    if(a.x+dx*i/steps>bank(a.z+dz*i/steps)-.63) return false
  return clear(b)
}
// Search the small clearing only when a tap cannot be reached in a straight line.
export function route(from:Point,to:Point):Point[] {
  if(straight(from,to))return [to]
  const queue=[{x:from.x,z:from.z,parent:-1}], visited=new Set<number>()
  let best=0,remaining=distance(from,to)
  for(let i=0;i<queue.length;i++){
    const p=queue[i],d=distance(p,to)
    if(d<remaining){best=i; remaining=d}
    if(d<.3 && straight(p,to)){best=queue.push({...to,parent:i})-1;break}
    for(let u=-1;u<=1;u++) for(let v=-1;v<=1;v++){
      if(!u&&!v)continue
      const q={x:p.x+u*.25,z:p.z+v*.25,parent:i}
      const key=Math.round(q.x*4)*128+Math.round(q.z*4)
      if(visited.has(key)||!clear(q)||!straight(p,q)) continue
      visited.add(key);queue.push(q)
    }
  }
  const path:Point[]=[]
  while(best>0){
    path.unshift({x:queue[best].x,z:queue[best].z})
    best=queue[best].parent
  }
  const result:Point[]=[]
  for(let i=0;i<path.length;){
    let j=path.length-1
    while(j>i&&!straight(result.at(-1)??from,path[j]))j--
    result.push(path[j]);i=j+1
  }
  return result
}

// When both stop, prefer a clear spot beside the explorer in screen space.
export function restingPlace(player:Point,pet:Point,yaw:number) {
  const lateral=(pet.x-player.x)*Math.cos(yaw)+(pet.z-player.z)*Math.sin(yaw)
  if(Math.abs(lateral)>1.19)return
  const side=lateral>=0?1:-1
  for(const offset of [0,.55,-.55]) for(const sign of [side,-side]){
    const dir=yaw+offset
    const target={x:player.x+sign*1.72*Math.cos(dir),z:player.z+sign*1.72*Math.sin(dir)}
    if(clear(target)&&straight(pet,target)&&straight(player,target))return target
  }
}
