import assert from 'node:assert/strict';
import test from 'node:test';
import { gestures, createGestureSelector } from '../electron/gesture-policy.js';
import { IDLE_VRMA_FILE_NAMES } from '../electron/animation-catalog.js';
import { RESPONSE_INSTRUCTIONS } from '../electron/agent-response-contract.js';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation';

const files = Object.keys(gestures);
for (const [key, text] of Object.entries({ nod: 'うん、そうだね', right: '右かな', no: 'ううん', glance: 'どこかな', volunteer: 'ヒカリがやるよ', unwind: 'ねむい' })) {
  test('gesture cue, prompt and standing rig for ' + key, async () => {
    const file = 'react_' + key + '.vrma';
    assert.ok(RESPONSE_INSTRUCTIONS.includes(file));
    assert.ok(!IDLE_VRMA_FILE_NAMES.includes(file));
    const choose = createGestureSelector();
    assert.equal(choose({ text }, files, () => false, 1), null);
    assert.equal(choose({ text }, files, () => true, 2).file, file);
    assert.equal(choose({ text }, files, () => true, 3), null);
    const bytes = readFileSync(new URL('../electron/assets/VRMA/' + file, import.meta.url));
    const loader = new GLTFLoader().register(parser => new VRMAnimationLoaderPlugin(parser));
    const gltf = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
    const clip = gltf.userData.vrmAnimations[0];
    assert.ok(clip.duration > 1 && clip.duration < 5);
    assert.equal(clip.humanoidTracks.translation.size, 0);
    for (const [bone, track] of clip.humanoidTracks.rotation) {
      assert.doesNotMatch(bone, /hips|leg|foot/i);
      assert.ok(track.values.every(Number.isFinite));
    }
  });
}
test('explicit motion wins and silent or unrelated replies get no gesture', () => {
  const choose = createGestureSelector();
  const animation = { file: 'wave_fast.vrma', timing: 'after' };
  assert.equal(choose({ reply: false, text: 'ごめん' }, files, () => true), null);
  assert.equal(choose({ text: 'おやすみ' }, files, () => true), null);
  assert.equal(choose({ animation, text: 'ごめん' }, files, () => true), animation);
});

test('direct requests override repetitive guesses, with opt-outs and a cooldown', () => {
  const select = createGestureSelector();
  const pick = (message, now, enabled = () => true) =>
    select({ text: 'えっ', animation: { file: 'react_nod.vrma' } }, files, enabled, now, message)?.file;
  assert.equal(pick('', 1), 'react_nod.vrma');
  assert.equal(pick('', 15000), undefined);
  assert.equal(pick('唔想做功課就搖下頭啦', 16000), 'react_no.vrma');
  assert.equal(pick('唔好搖頭', 17000), undefined);
  assert.equal(pick('舉手！', 18000, () => false), undefined);
  assert.equal(pick('扮眼瞓啦', 19000), 'react_unwind.vrma');
});
