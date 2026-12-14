import {motions,option as motionOption,simple,pickIdleFace,idleWeight} from '../electron/motion-options.js';
import { createWalkMotion, walkPath } from '../electron/walk-motion.js';
import { OrthographicCamera, Object3D } from 'three';
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { IDLE_VRMA_FILE_NAMES } from '../electron/animation-catalog.js';

const source = readFileSync(new URL('../electron/app.js', import.meta.url), 'utf8');
const section = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));

function harness(file, { enabled = true, x = 100 } = {}) {
  const clips = [], positions = [], waits = [], events = [];
  let elapsed = 0;
  const feet = { rightFoot: new Object3D(), leftFoot: new Object3D() };
  const context = vm.createContext({walkPath, createWalkMotion, camera: new OrthographicCamera(-300, 300, 300, -300), motions,motionOption,simple,pickIdleFace,idleWeight,pairedBlink:false,glanceAfterMove(){},idleClips:new WeakSet(),isSitAnimationActive:false,
    currentVrm: { scene: { rotation: { y: 0.2 } }, humanoid: { getRawBoneNode: name => feet[name], resetNormalizedPose() {} } },
    currentAction: null, currentMixer: { uncacheAction() {} },
    isPlayingSequence: false, isPlayingWalkSequence: false, isWindowDragging: false,
    isTransitioning: false, isSitAnimationActive: false, idleSuspended: false,
    currentIdleTimeout: null, walkMotion: null,
    statusDiv: {}, animationSelect: { value: `VRMA/${file}`, addEventListener(_name, handler) { this.change = handler; } },
    logger: { info() {}, warn() {}, error() {} },
    window: {
      electronAPI: {
        getWindowBounds: async () => ({ x, y: 50, width: 600 }),
        setWindowPosition: async (x, y) => positions.push({ x, y }),
      },
      screen: { width: 1920 },
      isAnimationEnabled: key => !['idle_sit', 'idle_walk'].includes(key) || enabled,
      isAnimationUrlEnabled: url => !url.endsWith(file) || enabled,
      hideAllPanels: () => events.push('hide-panels'),
      hideMessagingPanel: () => events.push('hide-messaging'),
    },
    HistoryModule: { hideHistoryPanel: () => events.push('hide-history') },
    sendEventToAgent: type => events.push(type),
    CONFIG: { RANDOM_IDLE_MIN_DELAY: 20000, RANDOM_IDLE_MAX_DELAY: 40000,
      WALK_TIME_SCALE: 1.22 },
    THREE: { LoopOnce: 2200, LoopRepeat: 2201 }, IDLE_VRMA_FILE_NAMES,
    VRMA_ANIMATION_URLS: [`VRMA/${file}`], getVRMAFileName: url => url.split('/').pop(),
    getVRMAUrl: name => `VRMA/${name}`,
    Math: { random: () => 0, floor: Math.floor, min: Math.min, round: Math.round, PI: Math.PI },
    performance: { now: () => elapsed },
    requestAnimationFrame: callback => { elapsed += 100; callback(); },
    setTimeout: (callback, delay) => { waits.push(delay); callback(); return 1; }, clearTimeout() {},
    startSmoothTransition: async (url, options) => {
      const action = { enabled: true, time: 0, stop() {}, getClip: () => ({ duration: 4 }), setEffectiveTimeScale(value) { this.timeScale = value; } };
      context.currentAction = action; clips.push({ url, options, action }); return action;
    },
    waitForActionEnd: async () => events.push('clip-finished'),
    loadIdleLoop: async () => { events.push('idle-loop'); return true; },
    scheduleRandomIdle: () => events.push('schedule-idle'),
  });
  vm.runInContext(section('    async function runElectronWalkSequence(', '    async function startAutomaticSequence('), context);
  vm.runInContext(section('    async function playRandomIdle(', '    // ANIMATION DROPDOWN HANDLING'), context);
  vm.runInContext(section('    function setupAnimationDropdown()', '    // INITIALIZATION') + '\nsetupAnimationDropdown();', context);
  function frame(t, dx) {
    context.currentAction.time = t;
    feet.rightFoot.position.x = dx;
    feet.leftFoot.position.x = -dx;
    context.walkMotion.step(context.currentVrm, context.currentAction, false);
  }
  return { context, clips, positions, waits, events, frame };
}

for (const manual of [false, true]) {
  const entry = manual ? 'picker' : 'random idle';
  test(`${entry} plays the full Sit procedure with the renamed idle asset`, async () => {
    const h = harness('idle_sit.vrma');
    await (manual ? h.context.animationSelect.change() : h.context.playRandomIdle());
    assert.deepEqual(h.clips.map(clip => clip.url), ['VRMA/sit_down.vrma', 'VRMA/idle_sit.vrma', 'VRMA/sit_up.vrma']);
    assert.deepEqual(h.clips.map(clip => clip.options.loopMode), [2200, 2201, 2200]);
    assert.ok(h.waits.includes(20000), 'hold the sitting loop before standing up');
    assert.equal(h.events.filter(event => event === 'clip-finished').length, 2);
    assert.ok(h.events.includes('idle-loop'));
  });

  for (const x of [100, 1100]) {
    test(`${entry} walks from x=${x}, turns back, and returns to idle`, async () => {
      const h = harness('idle_walk.vrma', { x });
      const done = manual ? h.context.animationSelect.change() : h.context.playRandomIdle();
      await new Promise(resolve => setImmediate(resolve));
      h.frame(1.3, 100);
      assert.ok(Math.abs(h.context.currentVrm.scene.rotation.y - .2) > 1.5);
      h.frame(2.7, -200);
      h.frame(4, 0);
      await done;
      assert.equal(h.clips.length, 1, 'keep a single walking clip across both turns and the walking leg');
      assert.ok(h.clips.every(clip => clip.url === 'VRMA/idle_walk.vrma' && clip.options.loopMode === 2200 && clip.action.timeScale === 1.22));
      assert.deepEqual(h.positions.at(-1), { x: x < 660 ? x + 600 : x - 600, y: 50 });
      assert.ok(Math.abs(h.context.currentVrm.scene.rotation.y - 0.2) < 1e-10);
      assert.equal(h.context.isPlayingWalkSequence, false);
      assert.equal(h.context.idleSuspended, false);
      assert.ok(h.events.includes('idle-loop'));
      assert.ok(h.events.includes('schedule-idle'));
    });
  }

  for (const file of ['idle_sit.vrma', 'idle_walk.vrma']) {
    test(`${entry} does not start disabled ${file}`, async () => {
      const h = harness(file, { enabled: false });
      await (manual ? h.context.animationSelect.change() : h.context.playRandomIdle());
      assert.equal(h.clips.length, 0);
      assert.equal(h.positions.length, 0);
    });
  }
}

test('the Walk procedure itself respects its renamed toggle', async () => {
  const h = harness('idle_walk.vrma', { enabled: false });
  await h.context.runElectronWalkSequence('VRMA/idle_walk.vrma');
  assert.equal(h.clips.length, 0);
  assert.equal(h.positions.length, 0);
  assert.equal(h.context.isPlayingWalkSequence, false);
});
