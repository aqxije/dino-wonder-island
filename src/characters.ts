import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { pivot, Shapes, V } from './geometry'
import { distance, route, type Point } from './navigation'

const cream=0xffdf88, mint=0x81d684, spot=0x3c9b69, ivory=0xfff1c9
const skin=0xffbc80, hair=0x442536, boot=0x713719, teal=0x11afa4
const sides=[-1,1]
export interface ActorOptions {
  adult?: boolean
  parent?: boolean
}
export function actor(mat:StandardMaterial,dino:boolean,options:ActorOptions={}) {
  // Local forward is -Z. Feet are planted at y=0.
  const adult=!!options.adult&&dino
  const parent=!!options.parent&&!dino
  const mainColor=adult?0x70b87c:mint
  const bellyColor=adult?0xe9dc8e:cream
  const spotColor=adult?0x2d8059:spot
  const hornColor=adult?0xfff4d5:ivory
  const shieldColor=adult?0x5ea970:0x6ebf72
  const shieldEdge=adult?0x80ca82:0x90d982
  const orange=adult?0xf58d2d:0xff8d2c
  const shirtColor=parent?0x3474b3:teal
  const scarfColor=parent?0x3e7ab0:0xf7701d
  const skinColor=parent?0xf0b58a:skin
  const hairColor=parent?0x3d2c24:hair
  const bootColor=parent?0x5a4838:boot
  const root=pivot(dino?(adult?'成年三角龙':'豆豆'):(parent?'家长':'探险家'))
  const spine=pivot('身体',root)
  const head=pivot('头',spine,0,dino?1.01:1.45,dino?-.46:0)
  const eyes=pivot('眨眼',head,0,dino?.035:0,0)
  const torso=new Shapes(),face=new Shapes(),gaze=new Shapes()
  const legs:{leg:TransformNode,side:number}[]=[],arms:{arm:TransformNode,s:number}[]=[]
  const tail=pivot('尾巴',spine,0,.58,.39)
  if(dino){
    torso.ball(0,.61,.1,.48,.5,.73,mainColor,0,22)
    torso.ball(0,.52,-.03,.44,.41,.59,bellyColor)
    const tip=new Shapes()
    tip.stem(V(),V(0,-.07,.6),.31,.13,mainColor,16)
    tip.stem(V(0,-.07,.59),V(0,.09,1),.135,.025,mainColor,16)
    tip.ball(0,-.07,.59,.13,.13,.13,mainColor)
    tip.mesh('尾巴',mat,tail)
    for(const s of sides)for(let i=0;i<4;i++){
      const z=.03+i*.175
      torso.ball(s*.23,1.04-.7*(z-.07)**2,z,.085,.041,.082,spotColor,-s*.45)
      torso.ball(s*.424,.81-.6*(z-.07)**2,z,.04,.06,.062,spotColor)
    }
    // Curved scalloped frill with orange teardrops on both faces.
    face.ball(0,.2,.24,.756,.704,.166,shieldColor,0,26)
    for(let i=-4;i<=4;i++){
      const a=i*.444,x=Math.sin(a),y=Math.cos(a)
      face.ball(x*.632,.2+y*.59,.235,.201,.224,.141,shieldEdge,-a,18)
      for(const s of sides)
        face.ball(x*.63,.2+y*.59,.235+s*.128,.091,.134,.032,orange,-a,16)
    }
    face.ball(0,.01,-.036,.572,.554,.465,mainColor,0,26)
    face.ball(0,-.213,-.322,.475,.282,.315,bellyColor,0,22)
    face.ball(0,-.30,-.592,.152,.102,.036,0x652a22)
    face.ball(0,-.333,-.619,.098,.052,.018,0xff8276)
    face.ball(0,-.174,-.463,.352,.169,.18,bellyColor,0,20)
    for(const s of sides){
      face.stem(V(s*.286,.36,-.265),V(s*.414,.695,-.405),.121,.021,hornColor,18)
      face.ball(s*.414,.695,-.405,.022,.022,.022,hornColor)
      face.ball(s*.293,.244,-.378,.104,.029,.023,0x477249,-.28*s)
      face.ball(s*.12,-.142,-.643,.028,.022,.018,0x8c5724)
      face.ball(s*.399,-.118,-.403,.056,.028,.012,0xffab68)
      face.ball(s*.436,-.055,-.336,.026,.026,.02,spotColor)
    }
    face.stem(V(0,-.076,-.542),V(0,.124,-.633),.087,.018,hornColor,16)
  }else{
    torso.ball(0,.89,0,.262,.326,.193,shirtColor,0,18)
    torso.ball(0,.646,0,.258,.155,.185,0x995626)
    torso.ball(0,1.12,0,.302,.094,.221,scarfColor)
    torso.stem(V(0,1.12,-.23),V(.09,.92,-.28),.081,.018,0xff8425)
    torso.ball(0,.883,.218,.265,.311,.147,0xe68b21,0,18)
    torso.ball(0,.988,.304,.256,.153,.097,0xffb538)
    for(const s of sides){
      torso.stem(V(s*.158,1.12,-.12),V(s*.22,.75,-.108),.04,.037,0xd47926)
      torso.ball(s*.121,.878,.369,.035,.067,.026,bootColor)
      torso.ball(s*.121,.879,.395,.026,.027,.009,0xffd255)
    }
    face.ball(0,.003,.069,.473,.467,.439,hairColor,0,24)
    face.ball(0,0,-.08,.426,.408,.394,skinColor,0,26)
    face.ball(0,-.128,-.447,.085,.055,.014,0x8e3724)
    face.ball(0,-.055,-.476,.035,.026,.018,skinColor)
    face.ball(-.135,.21,-.407,.231,.102,.063,hairColor,.51,18)
    face.ball(.195,.231,-.386,.187,.096,.053,hairColor,-.68,18)
    for(const s of sides){
      face.ball(s*.327,.112,-.25,.11,.23,.106,hairColor,.32*s)
      face.ball(s*.397,-.072,-.074,.076,.097,.078,skinColor)
      face.ball(s*.253,-.086,-.381,.076,.036,.023,0xff8870)
      face.ball(s*.168,.13,-.428,.069,.015,.016,hairColor,-.14*s)
    }
    for(let i=-3;i<=3;i++){
      const x=Math.sin(i*.49),z=Math.cos(i*.49)
      face.ball(x*.364,-.107,z*.3+.056,.123,.227,.125,hairColor,-.18*x)
    }
    // Stitched brim, turquoise ribbon and a double leaf pin.
    face.ball(0,.336,0,.668,.063,.631,0xf5b64c,0,32)
    face.ball(0,.351,0,.643,.059,.612,0xffdc80,0,32)
    face.ball(0,.403,0,.481,.331,.46,0xffca60,0,28)
    face.stem(V(0,.386,0),V(0,.493,0),.489,.474,0x12af9c,32)
    face.ball(.345,.495,-.32,.062,.145,.035,0x80cc3b,-.8)
    face.ball(.283,.476,-.38,.045,.106,.029,0xbde138,.3)
    face.ball(.298,.43,-.39,.054,.052,.03,0xf88624)
  }
  torso.mesh('躯干',mat,spine)
  face.mesh('脸',mat,head)
  for(const s of sides){
    const x=s*(dino?.227:.166),z=dino?-.425:-.411,r=dino?.135:.082
    gaze.ball(x,0,z,r,1.23*r,r*.46,0xfffdf6,0,18)
    gaze.ball(x-s*r*.11,.002,z-r*.3,.809*r,1.08*r,.45*r,0x713811,0,18)
    gaze.ball(x-s*r*.12,.016,z-r*.57,.662*r,.818*r,.29*r,0x261922,0,18)
    gaze.ball(x-r*.3,r*.44,z-.834*r,.248*r,.257*r,.091*r,0xffffff)
    gaze.ball(x+r*.18,-r*.26,z-.835*r,.106*r,.11*r,.046*r,0xffecbe)
    if(!dino){
      const arm=pivot('手臂',spine,s*.25,1.036,0),piece=new Shapes()
      piece.ball(s*.045,-.12,0,.112,.148,.112,shirtColor,s*.23)
      piece.stem(V(s*.06,-.17,0),V(s*.105,-.39,-.01),.074,.063,skinColor)
      piece.ball(s*.105,-.39,-.01,.082,.092,.081,skinColor)
      piece.mesh('手',mat,arm)
      arms.push({arm,s})
    }
    for(const row of dino?[-1,1]:[0]){
      const leg=pivot('腿',spine,s*(dino?.305:.131),.59,row*.39)
      const part=new Shapes()
      if(dino){
        part.ball(0,-.192,0,.176,.359,.19,mainColor,0,16)
        part.ball(0,-.457,-.025,.194,.138,.211,mainColor,0,16)
        for(let toe=-1;toe<=1;toe++) part.ball(toe*.09,-.516,-.193+.026*Math.abs(toe),.047,.061,.047,hornColor)
      }else{
        part.stem(V(),V(0,-.439,0),.082,.068,skinColor)
        part.stem(V(),V(0,-.134,0),.119,.124,0xbc7841,14)
        part.stem(V(0,-.304,0),V(0,-.431,0),.082,.078,ivory)
        part.ball(0,-.461,0,.102,.119,.112,bootColor)
        part.ball(0,-.49,-.061,.117,.095,.167,0x93421d)
        part.ball(0,-.555,-.061,.121,.039,.172,0x512934)
        part.ball(0,-.44,-.128,.079,.02,.019,0xffc144)
      }
      part.mesh('脚',mat,leg)
      legs.push({leg,side:s*(row||1)})
    }
  }
  gaze.mesh('眼睛',mat,eyes)
  let following=false,lookAt:number|undefined,pushing=0
  let path:Point[]=[],phase=0,stride=0,greeting=0
  const pos=root.position
  return {
    root,pos,
    get moving(){return path.length>0},
    get following(){return following},
    go(target:Point,follow=false){lookAt=undefined;path=route(pos,target);following=follow;return path.at(-1)},
    // Only the validated river path can leave the forest navigation area.
    cross(points:Point[]){path=points;following=false;lookAt=undefined;greeting=0},
    stop(){path=[];following=false;lookAt=undefined;pushing=0;greeting=0},
    greet(yaw:number){greeting=1.6;lookAt=yaw},
    push(target:Point){
      lookAt=Math.atan2(pos.x-target.x,pos.z-target.z)
      pushing=.5
    },
    facePlayer(p:Point){lookAt=Math.atan2(pos.x-p.x,pos.z-p.z)},
    update(dt:number,time:number,speed:number){
      const dest=path[0],gap=dest?distance(pos,dest):0
      let delta=0
      if(dest){
        const angle=Math.atan2(pos.x-dest.x,pos.z-dest.z)
        const turn=angle-root.rotation.y
        root.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*Math.min(1,dt*13)
        delta=Math.min(gap,speed*dt)
        if(gap>0){pos.x+=(dest.x-pos.x)*delta/gap;pos.z+=(dest.z-pos.z)*delta/gap}
        if(gap<=delta){path.shift();if(!path.length)following=false}
      }else if(lookAt!==undefined){
        const diff=lookAt-root.rotation.y
        root.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*Math.min(1,dt*6)
      }
      pushing=Math.max(0,pushing-dt)
      const shove=Math.sin(pushing*2*Math.PI)
      head.position.z=(dino?-.46:0)-shove*.14
      greeting=Math.max(0,greeting-dt)
      const joy=Math.sin(greeting/1.6*Math.PI)
      stride+=((delta>0?1:0)-stride)*Math.min(dt*14,1)
      phase+=delta*(dino?6.1:5.4)
      for(const {leg,side} of legs){
        leg.rotation.x=stride*side*Math.sin(phase)*(dino?.46:.556)
        leg.position.y=.59+.062*stride*Math.max(0,side*Math.cos(phase))
      }
      for(const {arm,s} of arms){
        arm.rotation.x=-s*stride*.68*Math.sin(phase)
        arm.rotation.z=s*joy*(1.95+Math.sin(time*13)*.28)
      }
      spine.position.y=.012*Math.sin(time*3)+stride*.036*Math.abs(Math.sin(phase))+joy*.125*Math.abs(Math.sin(time*8))
      spine.rotation.z=.035*stride*Math.sin(phase)
      head.rotation.z=.038*Math.sin(time*2)+joy*.24
      head.rotation.x=.18-.49*shove+.038*Math.cos(phase*2)*stride+.036*Math.sin(time*2.8)+joy*Math.sin(time*10)*.18
      tail.rotation.y=Math.sin(time*4)*(.32+.36*joy)
      eyes.scaling.y=Math.min(1,.04+Math.abs((time+(dino?0:1))%3.77-1.8)*11)
    }
  }
}
