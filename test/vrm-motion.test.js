import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationMixer, Box3, LoopOnce, PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation';
import { createVRMAnimationClip } from '../electron/animation-clips.js';
import { getDesktopAvatarFraming } from '../electron/avatar-framing.js';
import { phonePose } from '../electron/phone-pose.js';
import { createWalkMotion, fitWalkClip, walkPath } from '../electron/walk-motion.js';

// Use the actual desktop rig and retargeted tracks. Textures are irrelevant
// to joint transforms, so Node doesn't need a DOM, GPU or image decoder.
let vrm, mixer, camera;
const loader = new GLTFLoader()
  .register(parser => new VRMLoaderPlugin(parser))
  .register(parser => new VRMAnimationLoaderPlugin(parser));
async function load(path) {
  const bytes = readFileSync(new URL('../electron/assets/' + path, import.meta.url));
  return (await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')).userData;
}
async function clip(name) {
  const { vrmAnimations } = await load('VRMA/' + name + '.vrma');
  return createVRMAnimationClip(vrmAnimations[0], vrm);
}
const raw = name => vrm.humanoid.getRawBoneNode(name);
const normalized = name => vrm.humanoid.getNormalizedBoneNode(name);
const position = node => node.getWorldPosition(new Vector3());

before(async () => {
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  vrm = (await load('VRM/sample.vrm')).vrm;
  vrm.scene.rotation.y = Math.PI;
  mixer = new AnimationMixer(vrm.scene);
  const { targetY, distance } = getDesktopAvatarFraming(new Box3().setFromObject(vrm.scene), 30);
  camera = new PerspectiveCamera(30, 600 / 900, .1, 20);
  camera.position.set(0, targetY, distance);
  camera.updateMatrixWorld();
});

test('a short message still glances, draws, holds, types, pockets and restores the live idle', async () => {
  const idle = mixer.clipAction(await clip('idle_loop')).play();
  const pose = phonePose();
  pose.setActive(true);
  pose.setActive(false);
  let lastWrist, lastPhone, drawHeight, stowHeight;
  const taps = [];
  for (let frame = 0; frame < 360; frame++) {
    mixer.update(1/60);
    const base = normalized('rightUpperArm').quaternion.clone();
    pose.update(vrm, 1/60);
    vrm.humanoid.update();
    const phone = vrm.scene.getObjectByName('PocketPhone');
    const wrist = position(raw('rightHand'));
    if (lastWrist) assert.ok(lastWrist.distanceTo(wrist) < .035, 'no wrist jump');
    lastWrist = wrist;
    if (phone.visible) {
      if (lastPhone) assert.ok(lastPhone.distanceTo(position(phone)) < .035, 'no prop jump');
      lastPhone = position(phone);
    }
    if (frame === 26) {
      assert.ok(!phone.visible && normalized('head').rotation.x < -.3 && normalized('head').rotation.y < -.2);
      assert.ok(vrm.lookAt.pitch > 15 && vrm.lookAt.yaw < -8);
    }
    if (frame === 58) drawHeight = position(phone).y;
    if (frame > 140 && frame < 193) {
      assert.ok(phone.visible && position(phone).y > drawHeight + .27);
      assert.ok(phone.worldToLocal(position(raw('head'))).z > .2, 'screen faces the reader');
      const right = phone.worldToLocal(wrist.clone());
      const left = phone.worldToLocal(position(raw('leftHand')));
      assert.ok(Math.abs(right.x - .07) < .002 && Math.abs(left.x + .07) < .002);
      taps.push(phone.worldToLocal(position(raw('rightThumbDistal'))).z);
    }
    if (frame === 255) { assert.ok(phone.visible); stowHeight = position(phone).y; }
    pose.restore();
    assert.ok(normalized('rightUpperArm').quaternion.equals(base));
  }
  assert.ok(Math.max(...taps) - Math.min(...taps) > .01, 'thumb taps, not a frozen hold');
  assert.ok(stowHeight < drawHeight + .05);
  assert.equal(pose.busy, false);
  assert.equal(vrm.scene.getObjectByName('PocketPhone').visible, false);
  assert.ok(idle.isRunning());
  idle.stop();
});

test('long reply keeps both hands up and thumb taps active through the next poll', () => {
  const pose = phonePose();
  const tick = () => { pose.update(vrm, 1/60); vrm.humanoid.update(); pose.restore(); };
  pose.setActive(true);
  for (let frame=0; frame<600; frame++) tick();
  const held = position(raw('rightHand'));
  for (let beat=0; beat<5; beat++) {
    if (beat===2) pose.setActive(false);
    if (beat===3) pose.setActive(true);
    const taps=[];
    for (let i=0;i<24;i++) {
      tick();
      assert.ok(position(raw('rightHand')).distanceTo(held)<.002);
      taps.push(position(raw('rightThumbDistal')).z);
    }
    assert.ok(Math.max(...taps)-Math.min(...taps)>.005,'typing must not pause during handoff');
  }
  pose.setActive(false);
  for(let i=0;i<160;i++) tick();
  assert.equal(pose.busy,false);
});

test('renewed activity reverses stowing and holds until release', () => {
  const pose = phonePose();
  const tick = () => { pose.update(vrm, 1/60); vrm.humanoid.update(); pose.restore(); };
  pose.setActive(true);
  for (let i = 0; i < 300; i++) tick();
  const held = position(raw('rightHand'));
  pose.setActive(false);
  for (let i = 0; i < 65; i++) tick();
  const lowering = position(raw('rightHand'));
  assert.ok(held.y - lowering.y > .08);
  pose.setActive(true);
  tick();
  assert.ok(position(raw('rightHand')).distanceTo(lowering) < .03);
  for (let i = 0; i < 300; i++) tick();
  assert.ok(position(raw('rightHand')).distanceTo(held) < .002);
  pose.setActive(false);
  for (let i = 0; i < 150; i++) tick();
  assert.equal(pose.busy, false);
});

for (const sign of [-1, 1]) {
  test('retargeted walk keeps the supporting foot planted at 30/60 fps, direction ' + sign, async () => {
    const walk = await clip('idle_walk');
    fitWalkClip(walk, vrm, camera, 600, 900);
    assert.ok(Math.abs(walk.duration - 130/30) < .001);
    let previousTravel;
    for (const fps of [30, 60]) {
      const action = mixer.clipAction(walk).setLoop(LoopOnce).setEffectiveTimeScale(1.22).play();
      action.clampWhenFinished = true;
      let x = 0, prevX = 0, prevFeet, samples = 0;
      const motion = createWalkMotion({vrm, action, camera, width: 600, sign, room: 900, move: dx => { x = dx; }});
      for (let frame = 0; frame < fps * 4 && !action.paused; frame++) {
        mixer.update(1/fps);
        vrm.humanoid.update();
        motion.step(vrm, action, false);
        const feet = ['rightFoot', 'leftFoot'].map(name => position(raw(name)).project(camera).x * 300);
        assert.ok(sign * (x - prevX) >= 0 && Math.abs(x - prevX) < 500/fps);
        if (action.time > 1.3 && action.time < walk.duration - 1.3) {
          const planted = feet.map((p, i) => sign * (p - prevFeet[i]));
          assert.ok(Math.abs(Math.min(...planted) + sign * (x - prevX)) <= 1);
          samples++;
        }
        prevFeet = feet;
        prevX = x;
      }
      assert.ok(samples > fps && action.paused);
      assert.equal(await motion.done, true);
      assert.equal(vrm.scene.rotation.y, Math.PI);
      assert.ok(sign * x > 570 && sign * x < 660);
      if (previousTravel) assert.ok(Math.abs(previousTravel - x) < 3);
      previousTravel = x;
      action.stop();
      mixer.update(0);
      vrm.humanoid.update();
    }
  });
}

test('walk respects secondary work area, pauses and yields to a drag', async () => {
  const { sign, room } = walkPath({ x: -1120, width: 600 }, { availLeft: -1200, availWidth: 1200 });
  assert.deepEqual({ sign, room }, { sign: 1, room: 520 });
  const walk = await clip('idle_walk');
  fitWalkClip(walk, vrm, camera, 600, room);
  assert.ok(Math.abs(walk.duration - 2.6) < .001);
  const action = mixer.clipAction(walk).play();
  const moves = [];
  const motion = createWalkMotion({vrm, action, camera, width: 600, sign, room, move: dx => moves.push(dx)});
  mixer.update(.55);
  vrm.humanoid.update();
  motion.step(vrm, action, false);
  const count = moves.length;
  assert.notEqual(vrm.scene.rotation.y, Math.PI);
  motion.step(vrm, action, false);
  assert.equal(moves.length, count);
  motion.step(vrm, action, true);
  assert.equal(await motion.done, false);
  assert.equal(vrm.scene.rotation.y, Math.PI);
  action.stop();
});

test('the desktop clip cache binds both startup animations and the standing loop to the live rig', async () => {
  for (const file of ['start_1standUp', 'start_2turnAround', 'idle_loop']) {
    const { vrmAnimations: [data] } = await load('VRMA/' + file + '.vrma');
    const bound = createVRMAnimationClip(data, vrm);
    assert.ok(bound.duration > 0 && bound.tracks.length > 0, file);
    assert.equal(createVRMAnimationClip(data, vrm), bound, 'reuse bound tracks for ' + file);
  }
});
