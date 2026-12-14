import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation';

async function pose(name) {
  const bytes = readFileSync(new URL('../electron/assets/VRMA/' + name + '.vrma', import.meta.url));
  const loader = new GLTFLoader().register(parser => new VRMAnimationLoaderPlugin(parser));
  const gltf = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  return gltf.userData.vrmAnimations[0].humanoidTracks;
}
function sample(track, end) {
  return Array.from(track.values.slice(end ? -track.getValueSize() : 0, end ? undefined : track.getValueSize()));
}
function close(a,b) {
  assert.ok(a.every((v,i)=>Math.abs(v-b[i]) < .0001));
}

test('hands by cap brings both thumbs and fingers in then releases them', async()=>{
  const {rotation} = await pose('idle_pantograph');
  for (const side of ['right','left']) {
    for(const joint of ['ThumbMetacarpal','IndexProximal','MiddleProximal','RingProximal','LittleProximal']){
      const t=rotation.get(side+joint);
      assert.ok(t.values.some((v,i)=>i%4!==3 && Math.abs(v)>.005));
      close(sample(t,false),sample(t,true));
    }
  }
});
test('seated hands, elbows and hips match through the transitions and loop',async()=>{
  const [down,seat,up]=await Promise.all(['sit_down','idle_sit','sit_up'].map(pose));
  for(const type of ['translation','rotation']){
    for(const [name,t] of seat[type]){
      close(sample(down[type].get(name),true),sample(t,false));
      close(sample(t,false),sample(t,true));
      close(sample(t,true),sample(up[type].get(name),false));
    }
  }
});
test('V-sign shifts weight and steps, then returns to the original stance',async()=>{
  const {rotation,translation}=await pose('idle_vSign');
  const hips=translation.get('hips');
  assert.ok(hips.values.some((v,i)=>i%3===0 && Math.abs(v)>.08));
  for(const t of [hips,...['hips','spine','leftUpperLeg','leftLowerLeg','rightUpperLeg','rightLowerLeg'].map(n=>rotation.get(n))]){
    close(sample(t,false),sample(t,true));
    assert.ok(t.values.some((v,i)=>Math.abs(v-t.values[i%t.getValueSize()])>.025));
  }
});
