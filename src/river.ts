import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Viewport } from '@babylonjs/core/Maths/math.viewport'
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera'
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Shapes, V, TAU, pivot } from './geometry'
import { boards, sockets, start, finish, steppingPath, type Adventure, type Board } from './adventure'
import { bank, type Point } from './navigation'
import type { actor } from './characters'

export const riverOrigin={x:bank(4.53)+1.315,z:4.53}
const Z=riverOrigin.z, X=riverOrigin.x
type Character=ReturnType<typeof actor>
const globalPoint=(p:Point)=>({x:X+p.x,z:Z+p.z})

function plank(id:Board){
  const g=new Shapes()
  // Six solid faces with a warm top and darker end grain.
  for(const [normal,across,along] of [
    [V(0,1),V(.428),V(0,0,.87)],
    [V(1),V(0,.086),V(0,0,.87)],
    [V(0,0,1),V(.428),V(0,.086)]
  ]){
    for(const sign of [-1,1]){
      const n=normal.scale(sign)
      const center=n.multiply(V(.428,.086,.87))
      const k=g.positions.length/3
      for(const [u,v] of [[1,1],[-1,1],[-1,-1],[1,-1]]){
        g.vertex(center.add(across.scale(u)).add(along.scale(v)),n,0xec984b,.93+v*.07)
      }
      g.quad(k,k+1,k+2,k+3)
    }
  }
  for(const side of [-1,1]){
    for(const x of [-.31,.31]) g.ball(x,.09,side*.69,.046,.024,.046,0x834628)
    g.stem(V(side*.34,.084,-.56),V(side*.36,.084,.52),.009,.005,0xbd632f,5)
  }
  if(id==='sun'){
    g.ball(0,.1,0,.193,.018,.193,0xffed35,0,20)
    for(let i=0;i<8;i++){
      const a=i*TAU/8, x=Math.cos(a),z=Math.sin(a)
      g.stem(V(x*.22,.105,z*.22),V(x*.32,.105,z*.32),.03,.012,0xffe835)
    }
  }else if(id==='moon'){
    g.ball(0,.1,0,.269,.017,.284,0x92efff,0,22)
    g.ball(.112,.119,.082,.219,.013,.235,0xec984b,0,22)
  }else{
    g.ball(0,.102,0,.196,.015,.301,0x82e52b,0,20)
    g.stem(V(0,.122,-.35),V(0,.122,.21),.022,.009,0x317d2e)
  }
  if(id==='split'){
    const line=[V(-.43,.13,.37),V(.04,.13,.15),V(-.14,.13,.04),V(.43,.13,-.23)]
    for(let i=1;i<line.length;i++)g.stem(line[i-1],line[i],.035,.025,0x612810)
  }
  return g
}

export function river(mat:StandardMaterial, girl:Character, dodo:Character, parent?:Character){
  const root=pivot('过河',undefined,X,0,Z)
  const ropes=new Shapes()
  for(const side of [-1,1]){
    const z=.8*side
    for(const x of [-1.57,1.57]){
      ropes.stem(V(x,-.05,z),V(x,.86,z),.091,.091,0xb56430)
      ropes.ball(x,.86,z,.092,.034,.092,0xf8c682)
      for(const y of [.23,.64,.72])ropes.ball(x,y,z,.11,.047,.11,0xf4ce77)
    }
    ropes.stem(V(-1.55,.17,z),V(1.55,.17,z),.059,.059,0xc4823b)
    for(let i=-4;i<4;i++){
      const pt=(i:number)=>V(i*.39,.49+.012*i*i,z)
      ropes.stem(pt(i),pt(i+1),.026,.026,0xe9ba63)
      if(i%2===0)ropes.stem(pt(i),V(i*.39,.17,z),.018,.018,0xf2bb64)
    }
  }
  const frame=ropes.mesh('绳桥',mat,root)
  const pieces=boards.map(id=>({id,mesh:plank(id).mesh(id,mat,root)}))
  const stones=sockets.map((s,i)=>{
    const g=new Shapes()
    g.ball(0,0,0,.477,.266,.446,0x7e8c95,.02,10)
    g.ball(0,.196,0,.411,.082,.375,0xc7bea2,0,10)
    const mesh=g.mesh('踏石'+i,mat,root)
    mesh.position.set(s.x,0,s.z)
    return mesh
  })
  root.setEnabled(false)
  let elapsed=0, path:Point[]=[], launched=false
  let pending:number[]=[], pushTime=0, readyToWalk=false
  function prepare(){
    root.setEnabled(true)
    girl.stop();dodo.stop()
    girl.pos.set(X-2.65,0,Z-.73)
    dodo.pos.set(X-2.86,0,Z+.87)
    if(parent?.root.isEnabled())parent.pos.set(X-4.1,0,Z+.15)
    girl.root.rotation.set(0,-1.14,0)
    dodo.root.rotation.set(0,-1.07,0)
    if(parent?.root.isEnabled())parent.root.rotation.set(0,-1.2,0)
    pending=[]
    pushTime=0
    readyToWalk=false
    launched=false
    elapsed=0
  }
  function layout(game:Adventure,pushed=-1){
    const bridge=game.method==='bridge'
    frame.setEnabled(bridge)
    for(const {id,mesh} of pieces){
      const i=game.planks.indexOf(id)
      mesh.setEnabled(bridge&&i>=0)
      mesh.position.set((i-1)*.9,.243,0)
      mesh.rotation.z=id==='split'?.19:0
    }
    const active=pending[0]
    pending=pending.filter(i=>game.stones.has(i))
    if(pushed>=0)pending.push(pushed)
    if(pending[0]!==active)pushTime=0
    for(const [i,mesh] of stones.entries()){
      mesh.setEnabled(!bridge&&game.stones.has(i)&&!pending.includes(i))
      if(!pending.includes(i))mesh.position.set(sockets[i].x,0,sockets[i].z)
    }
  }

  function cross(game:Adventure){
    const steps=game.method==='bridge'?[start,finish]:steppingPath(game.stones)!
    path=steps.map(globalPoint)
    readyToWalk=true
    launched=false
  }
  function update(game:Adventure,dt:number,time:number){
    // Fast taps can queue several pushes. Never walk on a stone that is still moving.
    if(pending.length&&game.method==='stones'){
      const i=pending[0],target=sockets[i]
      if(!pushTime)dodo.push(globalPoint(target))
      pushTime+=dt
      const progress=Math.min(1,Math.max(0,(pushTime-.14)/.47))
      const f=(1-progress)**2
      stones[i].setEnabled(true)
      stones[i].position.set(target.x-(target.x+1.72)*f,.105*Math.sin(progress*Math.PI),target.z+(.78-target.z)*f)
      if(progress===1){pending.shift();pushTime=0}
    }
    if(readyToWalk && (game.method==='bridge'||!pending.length)){
      readyToWalk=false
      elapsed=0
      girl.cross([...path,{x:X+3.99,z:Z-.32}])
    }
    if(!readyToWalk)elapsed+=dt
    if(game.stage==='crossing'&&!readyToWalk&&!launched&&elapsed>.93){
      launched=true
      dodo.cross([...path,{x:X+2.17,z:Z-.1}])
      if(parent?.root.isEnabled())parent.cross([...path,{x:X+4.7,z:Z+1.36}])
    }
    for(const who of [girl,dodo,...(parent?.root.isEnabled()?[parent]:[])]){
      who.update(dt,time,1.94)
      if(game.stage==='crossing'){
        const x=who.pos.x-X
        const ramp=Math.min(1,Math.max(0,(1.86-Math.abs(x))/.5))
        who.pos.y=ramp*(game.method==='bridge'?.33:.276+.09*Math.sin((x+.9)*Math.PI/.9)**2)
      }
    }
    if(game.stage==='crossing'&&launched&&!girl.moving&&!dodo.moving&&
       girl.pos.x>X+finish.x&&dodo.pos.x>X+finish.x&&
       (!parent?.root.isEnabled()||(!parent.moving&&parent.pos.x>X+finish.x))){
      girl.greet(.25);dodo.greet(-.25)
      if(parent?.root.isEnabled())parent.greet(.25)
      game.arrive()
    }
  }
  function settle(game:Adventure){
    root.setEnabled(true)
    frame.setEnabled(game.method==='bridge')
    for(const {id,mesh} of pieces){
      const i=game.planks.indexOf(id)
      mesh.setEnabled(game.method==='bridge'&&i>=0)
      mesh.position.set((i-1)*.9,.243,0)
      mesh.rotation.z=id==='split'?.19:0
    }
    for(const [i,mesh] of stones.entries()){
      mesh.setEnabled(game.method==='stones'&&game.stones.has(i))
      mesh.position.set(sockets[i].x,0,sockets[i].z)
    }
    girl.stop();dodo.stop()
    girl.pos.set(X+3.99,0,Z-.32)
    dodo.pos.set(X+2.17,0,Z-.1)
    girl.root.rotation.set(0,-1.12,0);dodo.root.rotation.set(0,-1.0,0)
    if(parent?.root.isEnabled()){
      parent.stop();parent.pos.set(X+4.7,0,Z+1.36);parent.root.rotation.set(0,.4,0)
    }
  }
  function hide(){root.setEnabled(false)}
  // The six tappable targets are projected from the actual stones, including after rotation of the device.
  function frameCamera(camera:FreeCamera,targets:HTMLElement[],stage:Adventure['stage']){
    const aspect=innerWidth/innerHeight
    const done=stage==='arrived'||stage==='reunion'
    const coop=parent?.root.isEnabled()
    const focusWidth=done?5.9:coop?8.6:6.5
    const distance=Math.max(stage==='reunion'?9.7:done?7.5:8.1,focusWidth/(2*Math.tan(camera.fov/2)*aspect))
    const mid=done?X+2.98:X-(coop?1.42:.82)
    const offset=stage==='reunion'?-.36:done?.2:Math.min(1.8,distance*.145)
    camera.position.set(mid,.25+distance*.74,Z-offset-distance*.672)
    camera.setTarget(V(mid,.25,Z-offset))
    if(!targets.length)return
    const view=new Viewport(0,0,innerWidth,innerHeight)
    const transform=camera.getViewMatrix().multiply(camera.getProjectionMatrix())
    const matrix=root.computeWorldMatrix(true)
    const projected=sockets.map(({x,z})=>Vector3.Project(V(x,.19,z),matrix,transform,view))
    const spacing=targets[0].offsetWidth+4
    targets.forEach((button,index)=>{
      const column=index%3
      const middle=projected[index-column+1].x
      const rowCenter=(projected[column].y+projected[column+3].y)/2
      const point=projected[index]
      const left=middle+Math.sign(column-1)*Math.max(Math.abs(point.x-middle),spacing)
      const top=rowCenter+(index<3?-1:1)*Math.max(Math.abs(point.y-rowCenter),spacing/2)
      button.style.left=left+'px'
      button.style.top=top+'px'
    })
  }
  return {prepare,layout,cross,update,frameCamera,settle,hide}
}
