import {Vector3, Quaternion, MathUtils} from 'three'

// The spring solver must see its own previous pose, never the floor pose.
const state=new WeakMap()
export function restoreTail(vrm){
 const chain=state.get(vrm)
 if(!chain?.applied)return
 for(const {joint,spring} of chain.links){
  joint.quaternion.copy(spring)
  joint.updateMatrix()
 }
 chain.applied=false
}

function getChain(vrm){
 let chain=state.get(vrm)
 if(!chain){
  const links=[]
  vrm.scene.traverse(joint=>{
   const match=/^Tail[_ ](\d+)$/.exec(joint.name)
   if(!match)return
   const index=Number(match[1])
   const child=joint.children.find(o=>o.name==='Tail_'+(index+1)||o.name==='Tail '+(index+1))
   if(!child)return
   links.push({joint,index,spring:new Quaternion(),axis:child.position.clone().normalize(),length:child.position.length()})
  })
  chain={links:links.sort((a,b)=>a.index-b.index),applied:false}
  state.set(vrm,chain)
 }
 return chain
}

export function floorTail(vrm){
 const chain=getChain(vrm)
 const {links}=chain
 if(!links.length)return
 const root=links[0].joint
 const height=vrm.scene.worldToLocal(root.getWorldPosition(new Vector3())).y
 const weight=1-MathUtils.smoothstep(height,.29,.93)
 if(!weight)return
 chain.applied=true
 const rotation=vrm.scene.getWorldQuaternion(new Quaternion())
 const parent=root.parent.getWorldQuaternion(new Quaternion())
 const direction=new Vector3(),inverse=new Quaternion(),target=new Quaternion()
 let y=height
 for(const {joint,index,spring,axis,length} of links){
  spring.copy(joint.quaternion)
  // Follow one continuous arc in model space. The simulated positions fluctuate
  // around the contact plane and must not decide which links are grounded.
  const u=(index-1)/(links.length-1)
  const heading=2.35*u
  const slope=MathUtils.clamp((.058-y)/(.073+length),-.91,.7)*Math.min(1,index*.4)
  const flat=Math.sqrt(1-slope*slope)
  direction.set(Math.sin(heading)*flat,slope,Math.cos(heading)*flat)
  y+=slope*length
  direction.applyQuaternion(rotation).applyQuaternion(inverse.copy(parent).invert())
  target.setFromUnitVectors(axis,direction)
  parent.multiply(target)
  joint.quaternion.slerp(target,weight)
  joint.updateMatrix()
 }
}

// Offset only tail bones after physics. Restore the solver state before the next tick.
const twist=new Quaternion(), lateral=new Vector3(0,0,1)
export function swayTail(vrm,time,weight=1){
 const chain=getChain(vrm)
 const phase=time*6*Math.PI/14
 for(const {joint,index,spring} of chain.links){
  spring.copy(joint.quaternion)
  if(index>5)continue
  const angle=weight*(.065+.016*Math.sin(phase-.19*index))
  joint.quaternion.multiply(twist.setFromAxisAngle(lateral,angle))
  joint.updateMatrix()
 }
 chain.applied=true
}
