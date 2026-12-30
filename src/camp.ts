import { Shapes, V, TAU, pivot } from './geometry'
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'

export const campCenter = { x: -.65, z: .82 }
export const campStart = { x: -.94, z: -1.69 }
export const campDodoStart = { x: .98, z: -1.36 }
export const campfire = { x: campCenter.x, z: -.56 }

export function camp(mat:StandardMaterial) {
  const root=pivot('萌芽营地',undefined,campCenter.x,0,campCenter.z)
  const props=new Shapes()
  const canvas=new Shapes()
  const embers=new Shapes()

  function face(corners:ReturnType<typeof V>[],color:number){
    const start=canvas.positions.length/3
    const normal=corners[1].subtract(corners[0]).cross(corners[2].subtract(corners[0])).normalize()
    if(normal.y<0)normal.scaleInPlace(-1)
    for(const vertex of corners)canvas.vertex(vertex,normal,color)
    canvas.indices.push(start,start+1,start+2)
    if(corners.length===4)canvas.indices.push(start,start+2,start+3)
  }
  for(const side of [-1,1]){
    for(let strip=0;strip<6;strip++){
      const line=-.43+strip*.35
      const edge=1.8+side*1.47
      face([V(1.8,2.37,line),V(edge,.04,line),V(edge,.04,line+.35),V(1.8,2.37,line+.35)],strip%2?0xffebc1:0xfa7628)
    }
    face([V(1.8,2.37,-.41),V(1.8+side*1.41,0,-.41),V(1.8+side*.76,0,-.42)],0xff983d)
    canvas.stem(V(1.8,2.44,-.47),V(1.8+side*1.5,0,-.47),.048,.07,0x925125)
    canvas.stem(V(1.8,2.42,-.44),V(1.8+side*1.8,0,-.9),.014,.023,0xffda8c)
    const post=-1.62+side*1.46
    for(let row=0;row<8;row++){
      const height=.12+row*.21
      canvas.stem(V(post,height,-.24),V(post,height,1.72),.13,.13,0x814423)
      canvas.ball(post,height,-.24,.118,.118,.035,0xe2a15e)
    }
    face([V(-1.62,2.58,-.52),V(post+side*.25,1.57,-.52),V(post+side*.25,1.57,2),V(-1.62,2.58,2)],0x75a539)
    canvas.stem(V(-1.62,2.58,-.52),V(post+side*.25,1.57,-.52),.092,.092,0x6a351c)
    canvas.ball(-1.62+side*.94,.98,-.32,.263,.308,.06,0xffcf58)
    canvas.stem(V(-1.62+side*.94,.65,-.4),V(-1.62+side*.94,1.3,-.4),.023,.023,0x874827)
  }
  face([V(1.04,0,-.4),V(2.56,0,-.4),V(1.8,2.33,-.4)],0x593528)
  for(let row=0;row<8;row++)canvas.stem(V(-3.07,.12+row*.21,-.11),V(-.17,.12+row*.21,-.11),.13,.13,0xb16a36)
  face([V(-3.11,1.58,-.22),V(-.12,1.58,-.22),V(-1.62,2.55,-.22)],0xa75d2c)
  face([V(-2.01,0,-.3),V(-2.01,1.32,-.3),V(-1.23,1.32,-.3),V(-1.23,0,-.3)],0x61321d)
  canvas.ball(-1.36,.64,-.34,.06,.06,.052,0xffcb48)
  canvas.stem(V(-2.53,1.92,.96),V(-2.53,2.88,.96),.19,.18,0x77665b)
  for(let flag=0;flag<8;flag++){
    const left=-1.6+flag*.425
    const height=2.7-.47*Math.sin(flag*Math.PI/8)
    const next=2.7-.47*Math.sin((flag+1)*Math.PI/8)
    canvas.stem(V(left,height,-.57),V(left+.425,next,-.57),.016,.016,0x6e5028)
    face([V(left,height,-.57),V(left+.405,next,-.57),V(left+.2,height-.36,-.57)],[0xffae16,0x10baa9,0xf76a43][flag%3])
  }

  // Stones, crossed logs and flames around the campfire.
  for(let i=0;i<12;i++){
    const angle=TAU*i/12
    embers.ball(Math.cos(angle)*.34,.075,Math.sin(angle)*.34,.115,.09,.11,i%2?0x8d978e:0xaab0a2,0,8)
  }
  embers.stem(V(-.22,.16,0),V(.22,.18,0),.048,.048,0x75462b,8)
  embers.stem(V(0,.16,-.22),V(0,.18,.22),.048,.048,0x855033,8)
  embers.ball(0,.28,0,.11,.25,.105,0xff902c,0,14)
  embers.ball(.035,.31,0,.061,.16,.062,0xffe15a,0,12)
  embers.ball(-.06,.25,0,.05,.14,.052,0xffb33b,0,12)

  // Signpost, crates and a mossy rock keep the camp readable as a home base.
  props.stem(V(-1.25,0,.46),V(-1.25,.94,.46),.06,.05,0x87512e,9)
  props.ball(-1.25,.88,.43,.37,.15,.055,0xf4c26d,0,16)
  props.ball(.05,.19,-.94,.2,.19,.2,0xc68b4d,0,14)
  props.stem(V(-.11,.2,-1.09),V(.21,.2,-.79),.025,.025,0x87512e,6)
  props.ball(.63,.22,1.06,.23,.21,.19,0x8c9a8b,0,12)
  props.ball(.68,.35,1.04,.17,.08,.14,0x7db23e,0,10)

  const tent=canvas.mesh('帐篷和木屋',mat,root)
  const fire=embers.mesh('营火',mat,root)
  fire.position.z=campfire.z-campCenter.z
  const wood=props.mesh('营地道具',mat,root)
  return { root, tent, fire, wood }
}
