import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import type { Scene } from '@babylonjs/core/scene'
import { Shapes, V, TAU } from './geometry'
import { bank, obstacles } from './navigation'

export const prints = [
  ...Array.from({length:7},(_,i)=>({x:-.43-i*.54,z:.4+i*.59,type:'三趾印' as const})),
  ...Array.from({length:6},(_,i)=>({x:.55+i*.46,z:.68+i*.66,type:'圆脚印' as const}))
]
export function forest(scene:Scene,mat:StandardMaterial){
  let seed=12451
  function rand(){ seed=seed*16807%2147483647;return seed/2147483647 }
  const choose=(list:number[])=>list[Math.floor(rand()*list.length)]
  const {sin,cos,abs}=Math
  const size=1536,scale=size/32
  const soil=new StandardMaterial('落叶小径',scene)
  soil.backFaceCulling=false
  soil.specularColor=Color3.Black()
  const tex=new DynamicTexture('forest',size,scene,true)
  const ctx=tex.getContext() as CanvasRenderingContext2D
  // Paint a continuous sand-to-fern transition in world coordinates.
  const img=ctx.createImageData(size,size)
  const mix=(a:number,b:number,t:number)=>a+(b-a)*t
  for(let j=0;j<size;j++){
    const z=j/scale-12
    for(let i=0;i<size;i++){
      const x=i/scale-16,k=(j*size+i)*4
      const dirt=abs(x-.24*sin(z*2))-(z<0?0:Math.min(.84*z,5))
      const branch=z>0?abs(dirt):dirt
      const grain=rand()-.5
      const noise=.26*sin(x*2+cos(z*4))+.12*cos(z*7+x*4)+.05*sin(z*12+x*7)+grain*.23
      const t=Math.min(1,Math.max(0,(branch-(z<.8?2.1:1.03)+noise+.38)*1.46))
      const light=1+.055*sin(x*3+cos(z*2))+.046*sin(x*2+z*5)+grain*.078
      const damp=Math.min(1,Math.abs(x-bank(z)-1.32)/1.36)
      const bright=(light-.12*Math.min(1,abs(x)/6))*(.55+.45*damp)
      img.data[k]=mix(248,145+noise*55,t)*bright
      img.data[k+1]=mix(188,191+noise*26,t)*bright
      img.data[k+2]=mix(116,66,t)*bright
      img.data[k+3]=255
    }
  }
  ctx.putImageData(img,0,0)
  ctx.scale(scale,scale);ctx.translate(16,12)
  function oval(x:number,z:number,w:number,h:number,a:number,c:string){
    ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(x,z,w,h,a,0,TAU);ctx.fill()
  }
  function shade(x:number,z:number,r:number){
    const grad=ctx.createRadialGradient(x,z,0,x,z,r)
    grad.addColorStop(0,'#18332ece');grad.addColorStop(1,'#18332e00')
    ctx.fillStyle=grad;ctx.fillRect(x-r,z-r,r*2,r*2)
  }
  for(let i=0;i<14000;i++){
    const x=rand()*24-12,z=rand()*20-7
    oval(x,z,.018+rand()**3*.074,.014+rand()*.02,rand()*TAU,rand()>.55?'#fff4aa42':'#80391520')
  }
  for(const {x,z,type} of prints){
    ctx.save();ctx.translate(x,z);ctx.rotate(type==='圆脚印'?-.55:.71)
    for(const [offset,c] of [[-.025,'#ffe5a6'],[0,'#904a29'],[.028,'#65321d']] as const){
      oval(0,offset,.143,type==='圆脚印'?.166:.109,0,c)
      if(type==='三趾印')for(let i=-1;i<=1;i++)oval(.113*i,.104+offset,.059,.138,-i*.63,c)
    }
    ctx.restore()
  }
  // Broken canopy light, baked into the path rather than additional shadow casters.
  for(let i=0;i<145;i++){
    const x=rand()*20-10,z=rand()*16-6,r=.4+rand()*1.6
    const grad=ctx.createRadialGradient(x,z,0,x,z,r)
    grad.addColorStop(0,i%3?'#12433c46':'#fff4bd51')
    grad.addColorStop(1,i%3?'#12433c00':'#fff4bd00')
    ctx.fillStyle=grad;ctx.fillRect(x-r,z-r,r*2,r*2)
  }
  const green=new Shapes(),stone=new Shapes(),wood=new Shapes()
  const trunkMeshes:{mesh:ReturnType<Shapes["mesh"]>,x:number,z:number,r:number}[]=[]
  function rock(x:number,z:number,r:number){
    const h=r*(.58+rand()*.37)
    stone.ball(x,.01,z,r,h,r*.86,choose([0x7c877b,0x919790,0x808987,0xa39b80]),rand()*.6-.3,8)
    if(rand()<.7)stone.ball(x-.11*r,h*.67,z-.03*r,r*.74,h*.37,r*.67,0x81a535,-.1,8)
    shade(x,z,r*1.66)
  }
  function bush(x:number,z:number,r:number,y=0,count=10){
    if(x>6.35 && x<10.8 && Math.abs(z-4.53)<2.14)z+=z<4.53?-2.48:2.48
    // Each curved leaf has a central ridge, changing colour from base to tip.
    for(let i=0;i<count;i++){
      const a=i*2.4+rand()*.65,dx=cos(a),dz=sin(a)
      const length=r*(.49+rand()*.68),height=r*(.45+rand()*.71),width=length*(.13+rand()*.11)
      const color=choose([0x2d9960,0x83cb3d,0xb3db32,0x33ad65,0x59b934,0x388957])
      for(let j=0;j<=5;j++){
        const f=j/5,w=width*sin(f*Math.PI)**.73
        const k=green.positions.length/3
        for(let t=-1;t<=1;t++){
          green.vertex(V(x+dx*f*length+dz*t*w,y+height*f*(1.95-1.44*f)-abs(t)*w*.42,z+dz*f*length-dx*t*w),
            V(dx*(f-.61)*2+dz*t*.41,1,dz*(f-.61)*2-dx*t*.41).normalize(),color,(.51+.52*f)*(t===0?1.19:1))
        }
        if(j){green.quad(k-3,k-2,k+1,k);green.quad(k-2,k-1,k+2,k+1)}
      }
    }
    if(y===0)shade(x,z,r*.93)
  }
  function tree(x:number,z:number,r:number){
    if(x>7&&Math.abs(z-4.53)<2.25)x+=3.4
    const g=new Shapes(),dx=rand()*1.8-.9
    const bark=choose([0x824425,0x663625,0x8e5330,0x6c4935])
    g.stem(V(x,-.07,z),V(x+dx*.32,2.8,z),r,r*.58,bark,12)
    g.stem(V(x+dx*.32,2.79,z),V(x+dx,11,z-.4),r*.585,r*.47,bark,12)
    for(let i=0;i<7;i++){
      const a=i*TAU/7,c=cos(a),s=sin(a)
      g.stem(V(x+c*r*.53,.91*r,z+s*r*.53),V(x+c*r*1.78,-.08,z+s*r*1.78),r*.37,r*.07,bark)
      g.stem(V(x+c*r*.89,0,z+s*r*.89),V(x+dx*.32+c*r*.52,2.92,z+s*r*.52),r*.125,r*.064,0x623923,6)
      if(i%2===0)g.stem(V(x+dx*.38,3+i*.18,z),V(x+c*2,5+i*.18,z+s*2),r*.41,.105,bark)
    }
    for(let i=0;i<7;i++)g.ball(x+rand()*4-2,5.7+rand()*3,z+rand()*3-1.5,1.5+r,.99,1.9,choose([0x296953,0x47933c,0x96bc32]),0,8)
    for(let j=0;j<6;j++){
      const theta=j*1.05
      g.stem(V(x+r*.66*cos(theta),.1,z+r*.66*sin(theta)),V(x+dx*.25+r*.59*cos(theta+.34),2.28,z+r*.59*sin(theta+.34)),r*.14,r*.012,0x613d26,5)
    }
    const mesh=g.mesh('古树',mat)
    trunkMeshes.push({mesh,x,z,r})
    shade(x,z,r*2.4)
    for(let i=0;i<4;i++)bush(x+cos(i*2)*r,z+sin(i*2)*r,.52+rand()*.58)
  }
  for(let i=0;i<29;i++)tree(rand()*32-16,9+rand()*14,.42+rand()*1.16)
  for(const s of [-1,1])for(let i=0;i<13;i++)tree(s*(8.4+rand()*3),i*1.77-9,.52+rand()*.86)
  for(const o of obstacles)(o.kind==='tree'?tree:rock)(o.x,o.z,o.r)
  for(let i=0;i<92;i++){
    const x=rand()*26-13,z=rand()*19-7
    if(z>7.5||x<-6.9||x>7.3||z< -5.3)bush(x,z,.54+rand()*1.22)
  }
  for(let i=0;i<108;i++){
    const z=rand()*14-5,x=rand()*14-7
    if(abs(abs(x)-Math.max(0,z*.81))<(z<.8?2.35:1.35) || x>bank(z)-.5)continue
    bush(x,z,.15+rand()*.26,0,6)
    if(i%3===0)rock(x+.34,z,.08+.08*rand())
  }
  for(let i=0;i<950;i++){
    const x=rand()*19-9.5,z=rand()*17-6
    if(abs(abs(x)-Math.max(0,z*.81))<(z<.8?2.24:1.14)+rand()*.48 || (x>bank(z)-.12&&x<bank(z)+2.62))continue
    for(let t=-1;t<2;t++){
      const k=green.positions.length/3,h=.07+rand()*.19,c=choose([0xb5db3d,0x7eae27,0xe2e563,0x5c9e48])
      green.vertex(V(x-.035,0,z),V(0,1,0),c,.52)
      green.vertex(V(x+t*.12,h,z+t*.07),V(.1,1,.1),c,1.21)
      green.vertex(V(x+.035,0,z),V(0,1,0),c,.52)
      green.indices.push(k,k+1,k+2)
    }
  }
  // Fallen tree frames the left fork.
  wood.stem(V(-6.2,.24,4.2),V(-4.1,2.28,5.8),.67,.41,0x704225,13)
  wood.stem(V(-4.14,2.25,5.8),V(-1.5,2.83,5.14),.46,.28,0x6c3f25,13)
  for(let i=0;i<12;i++)bush(-4.14+i*.237,5.8-.058*i,.54,2.5+.048*i,6)
  for(let i=0;i<17;i++)bush(-6+i*.293,5.47,.74,2.42+.16*sin(i*.21),9)
  for(const [x,z] of [[-1.85,4.55],[-.6,5.3],[-5.25,4.2],[3.55,1.86],[-4,.27],[-4.38,-1.6],[3.91,-1.35],[-5.35,1.6]]){
    bush(x,z,1.13);bush(x+.28,z-.29,.74)
  }
  for(let i=0;i<9;i++){
    const x=-4+i*.25
    const low=1.29+rand()
    wood.stem(V(x,2.43,5.32),V(x+.1,low,5.22),.026,.012,0x59932c)
    for(let y=low;y<2.48;y+=.15)green.ball(x+.09,y,5.19,.075,.152,.049,0x71b738,(rand()-.5)*1.6,6)
  }
  for(const [x,z] of [[-3.45,.05],[2.55,.94],[-2.28,4.5],[-4.95,3.53],[2.35,-2.6],[-3,-2.4]]){
    for(let i=0;i<3;i++){
      const h=.165+rand()*.194,px=x+.29*i,pz=z-.18*rand()
      green.stem(V(px,0,pz),V(px,h,pz),.068,.049,0xffe0a6)
      green.ball(px,h,pz,h*.68,h*.48,h*.68,0xfe552c)
      for(let j=0;j<5;j++)green.ball(px+cos(j*1.26)*h*.43,h*1.341,pz+sin(j*1.26)*h*.43,.037,.02,.037,0xffedb9,0,6)
    }
    bush(x-.28,z,.68)
  }
  for(let i=0;i<52;i++){
    const x=rand()*13-7,z=rand()*11-3.8
    if(abs(abs(x)-Math.max(0,z*.83))<(z<.8?2.52:1.4)||x>bank(z)-.39)continue
    const h=.19+rand()*.23
    green.stem(V(x,0,z),V(x,h,z),.016,.012,0x609f21,5)
    for(let j=0;j<5;j++)green.ball(x+cos(j*1.26)*.067,h,z+sin(j*1.26)*.067,.061,.046,.061,i%2?0xffecab:0xff9a2a,0,6)
    green.ball(x,h+.032,z,.05,.05,.05,0xff9c00,0,6)
  }
  const water=new Shapes()
  for(let i=0;i<=160;i++){
    const z=-10+i*.175,x=bank(z),k=water.positions.length/3
    for(let j=0;j<=10;j++){
      const f=j/10
      water.vertex(V(x+2.63*f,.017,z),V(0,1,0),j===0||j===10?0x97ffe9:j===1||j===9?0x36e7df:0x0ab6c6,.94+.06*rand())
      if(i&&j)water.quad(k+j-12,k+j-11,k+j,k+j-1)
    }
    if(i%3===0 && Math.abs(z-4.53)>1.32){
      rock(x+.03,z,.18+rand()*.25);rock(x+2.61,z,.28+rand()*.31)
      if(i%6===0)bush(x+2.7,z,.47+rand())
    }
  }

  water.mesh('溪流',mat)
  const ripple=new Shapes()
  for(let i=0;i<120;i++){
    const z=rand()*21-8,x=bank(z)+.39+rand()*1.9
    const k=ripple.positions.length/3,c=choose([0xbafffd,0x60faff,0x32d5eb]),r=.04+rand()*.165
    for(const [u,v] of [[-r,0],[0,.024],[r,0],[0,-.024]])ripple.vertex(V(x+u,.034,z+v),V(0,1,0),c)
    ripple.quad(k,k+1,k+2,k+3)
  }
  const flow=ripple.mesh('水纹',mat)
  const ground=new Shapes()
  for(const [x,z] of [[-16,-12],[16,-12],[16,20],[-16,20]]){
    ground.vertex(V(x,0,z),V(0,1,0),0xffffff);ground.uvs.push(x/32+.5,(z+12)/32)
  }
  ground.quad(0,1,2,3)
  tex.update(false)
  soil.diffuseTexture=tex
  const floor=ground.mesh('地面',soil)
  floor.isPickable=true
  const rocks=stone.mesh('岩石',mat),trees=wood.mesh('倒木',mat),foliage=green.mesh('蕨类',mat)
  return {floor,flow,rocks,trees,foliage,trunkMeshes}
}
