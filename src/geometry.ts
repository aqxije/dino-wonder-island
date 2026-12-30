import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'

export const V = (x=0,y=0,z=0) => new Vector3(x,y,z)
export const TAU = Math.PI*2
export function pivot(name:string, parent?:TransformNode,x=0,y=0,z=0) {
  const node = new TransformNode(name)
  if(parent) node.parent=parent
  node.position.set(x,y,z)
  return node
}

// Batch the shapes attached to each moving joint into one vertex-coloured mesh.
export class Shapes {
  positions:number[]=[]
  normals:number[]=[]
  colors:number[]=[]
  indices:number[]=[]
  uvs:number[]=[]
  vertex(p:Vector3,n:Vector3,color:number,shade=1) {
    this.positions.push(p.x,p.y,p.z)
    this.normals.push(n.x,n.y,n.z)
    this.colors.push((color>>16)*shade/255, ((color>>8)&255)*shade/255,(color&255)*shade/255,1)
  }
  quad(a:number,b:number,c:number,d:number) {
    this.indices.push(a,b,c,a,c,d)
  }
  ball(x:number,y:number,z:number,w:number,h:number,d:number,color:number,tilt=0,segments=12) {
    const rows=Math.ceil(segments*.66), start=this.positions.length/3
    const ct=Math.cos(tilt),st=Math.sin(tilt)
    for(let j=0;j<=rows;j++){
      const lat=(j/rows-.5)*Math.PI, v=Math.sin(lat),r=Math.cos(lat)
      for(let i=0;i<segments;i++){
        const u=r*Math.cos(i*TAU/segments),t=r*Math.sin(i*TAU/segments)
        this.vertex(V(x+u*w*ct-v*h*st,y+u*w*st+v*h*ct,z+t*d),
          V(u/w*ct-v/h*st,u/w*st+v/h*ct,t/d).normalize(),color,.91+.09*v)
        const k=start+j*segments+i,next=start+j*segments+(i+1)%segments
        if(j) this.quad(k-segments,next-segments,next,k)
      }
    }
  }
  stem(from:Vector3,to:Vector3,r:number,end:number,color:number,sides=9) {
    const axis=to.subtract(from), len=axis.length()
    axis.normalize()
    const b=Vector3.Cross(axis,Math.abs(axis.y)>.94 ? V(1) : V(0,1)).normalize()
    const c=Vector3.Cross(axis,b)
    const start=this.positions.length/3
    for(let i=0;i<sides;i++){
      const a=TAU*i/sides
      const out=b.scale(Math.cos(a)).add(c.scale(Math.sin(a)))
      const norm=out.add(axis.scale((r-end)/len)).normalize()
      this.vertex(from.add(out.scale(r)),norm,color,.84)
      this.vertex(to.add(out.scale(end)),norm,color)
      const k=start+i*2,next=start+((i+1)%sides)*2
      this.quad(k,k+1,next+1,next)
    }
  }
  mesh(name:string,mat:StandardMaterial,parent?:TransformNode) {
    const mesh=new Mesh(name,mat.getScene())
    const vd=new VertexData()
    vd.positions=this.positions; vd.normals=this.normals; vd.indices=this.indices; vd.colors=this.colors
    if(this.uvs.length) vd.uvs=this.uvs
    vd.applyToMesh(mesh)
    mesh.material=mat
    mesh.receiveShadows=true
    mesh.isPickable=false
    if(parent)mesh.parent=parent
    return mesh
  }
}
