import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {Bone,Group,PerspectiveCamera,OrthographicCamera,Vector3,BufferGeometry,Float32BufferAttribute} from 'three';
import {alignFloor} from '../shared/canvas-floor.js';
import {swayTail,restoreTail,floorTail} from '../shared/tail-floor.js';

test('every spoken line has a valid face, including incomplete or neutral replies',()=>{
 const source=readFileSync(new URL('../electron/app.js',import.meta.url),'utf8');
 const choose=vm.runInNewContext('('+source.slice(source.indexOf('    function replyExpression('),source.indexOf('    async function executeAgentCommandNow('))+')');
 for(const [text,expression,name] of [['ん',null,'calm'],['えっ',{name:'neutral'},'surprised'],['ありがとう','bogus','happy'],['こんにちは',{name:'wink'},'wink']]){
  const face=choose({text,expression});
  assert.equal(face.name,name);
  assert.equal(face.timing,'during');
 }
});

test('bottom alignment follows the animated support point and never accumulates',()=>{
 const scene=new Group(),mesh=new Group();
 mesh.isSkinnedMesh=true;
 mesh.material={name:'Clo_Shoes'};
 mesh.geometry=new BufferGeometry().setAttribute('position',new Float32BufferAttribute([0,0,0],3));
 mesh.applyBoneTransform=(_,v)=>v;
 scene.add(mesh);
 for(const camera of [new PerspectiveCamera(35,1,.01,12),new OrthographicCamera(-1,1,1,-1,.01,12)]){
  camera.position.set(0,1,4);
  for(const y of [0,.5,-.7,-.7]){
   mesh.position.y=y;
   alignFloor(scene,camera,800);
   assert.ok(Math.abs(new Vector3(0,y,0).project(camera).y+.995)<1e-6);
   assert.equal(scene.position.y,0);
  }
 }
});

test('sway is local and reversible, seated chain ignores simulated jitter',()=>{
 const vrm={scene:new Group()},hips=new Bone();
 vrm.scene.add(hips);
 let parent=hips;
 for(let i=1;i<=17;i++){
  const b=new Bone();b.name='Tail_'+i;b.position.y=i===1?.2:-.04;
  parent.add(b);parent=b;
 }
 const tip=()=>parent.getWorldPosition(new Vector3());
 const start=tip();
 swayTail(vrm,1);
 const left=tip();
 restoreTail(vrm);
 assert.ok(start.distanceTo(tip())<1e-7);
 swayTail(vrm,3);
 assert.ok(left.distanceTo(tip())>.02);
 assert.equal(hips.quaternion.w,1);
 restoreTail(vrm);
 floorTail(vrm);
 const rest=tip();
 restoreTail(vrm);
 hips.children[0].rotation.z=.3;
 floorTail(vrm);
 assert.ok(rest.distanceTo(tip())<1e-6);
});
