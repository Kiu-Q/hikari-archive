import {Matrix4,Vector3} from 'three'

const cache=new WeakMap()
const projection=new Matrix4(),point=new Vector3()
function contacts(scene){
 if(cache.has(scene))return cache.get(scene)
 const meshes=[]
 scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)})
 const feet=meshes.filter(o=>/Clo_Shoes|Clo_Skirt|Misc_Tail/.test((o.material[0]||o.material).name))
 const parts=(feet.length?feet:meshes).map(mesh=>{
  const {index,attributes}=mesh.geometry
  const indices=index?[...new Set(index.array)]:Array.from({length:attributes.position.count},(_,i)=>i)
  return {mesh,indices}
 })
 cache.set(scene,parts)
 return parts
}

// Frame the actual deformed support points, including the seated hem.
// A projection offset leaves the rig, spring simulation and orbit target untouched.
export function alignFloor(scene,camera,height){
 camera.updateProjectionMatrix()
 if(!scene||height<1)return
 camera.updateMatrixWorld()
 scene.updateMatrixWorld()
 let bottom=Infinity
 for(const {mesh,indices} of contacts(scene)){
  if(!mesh.visible)continue
  projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld)
  const position=mesh.geometry.attributes.position
  for(const i of indices){
   point.fromBufferAttribute(position,i)
   mesh.applyBoneTransform(i,point)
   point.applyMatrix4(projection)
   if(point.z>=-1&&point.z<=1&&point.y<bottom)bottom=point.y
  }
 }
 if(!Number.isFinite(bottom))return
 const shift=(-1+4/height)-bottom
 if(camera.isPerspectiveCamera)camera.projectionMatrix.elements[9]-=shift
 else camera.projectionMatrix.elements[13]+=shift
 camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
}
