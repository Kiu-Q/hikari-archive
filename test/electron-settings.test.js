import { profiles, desktopProfile } from '../shared/voice-profiles.js';
import { gestures } from '../electron/gesture-policy.js';
import { DEFAULT_PERSONA } from '../electron/companion.js';
import { DEFAULT_CHAT_URL, DEFAULT_CHAT_MODEL } from '../shared/direct-chat.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import { ATTENTION_CONFIG } from '../electron/local-attention.js';
import { VoiceAddressingGate } from '../electron/voice-addressing.js';
import { isWebAnimationAllowed } from '../shared/web-mode-policy.js';
import { createBrowserImageComposer } from '../shared/browser-image-composer.js';
import { MusicSway } from '../electron/music-sway.js';
import { completeStandingIdleClip } from '../shared/standing-idle.js';
import { VRMA_FILE_NAMES, IDLE_VRMA_FILE_NAMES } from '../electron/animation-catalog.js';

const source = readFileSync(new URL('../electron/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../electron/index.html', import.meta.url), 'utf8');
const webHtml = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const section = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
const angleSetter = section('    function setMouseLookMaxAngle(', '    function setEnvironmentLookTarget(');

function harness(saved = {}, { browser = false } = {}) {
  const storage = new Map(Object.entries(saved)), elements = new Map(), speeds = [], motionChanges = [];
  for (const match of (browser ? webHtml : html).matchAll(/<([a-z][a-z0-9-]*)[^>]*\bid="([^"]+)"[^>]*>/g)) {
    const markup = match[0];
    elements.set(match[2], {
      value: /\bvalue="([^"]*)"/.exec(markup)?.[1] || '',
      checked: /\bchecked\b/.test(markup), disabled: /\bdisabled\b/.test(markup),
      textContent: '', style: {}, listeners: {},
      addEventListener(name, callback) { this.listeners[name] = callback; },
      removeAttribute(name) { delete this[name]; },
      click() { this.listeners.click?.(); },
    });
  }
  const context = vm.createContext({
    profiles, desktopProfile, DEFAULT_PERSONA, DEFAULT_CHAT_URL, DEFAULT_CHAT_MODEL, THREE, gestures, ATTENTION_CONFIG, VRMA_FILE_NAMES, IDLE_VRMA_FILE_NAMES, EYE_FOLLOW_STORAGE_KEY: 'electron_eye_follow_degrees',
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    document: { getElementById: id => elements.get(id), addEventListener() {} },
    window: { electronAPI: browser ? undefined : {codexAccount: async () => false}, _internalLipSync: { setSpeakingSpeed: speed => speeds.push(speed) } },
    logger: { info() {}, warn() {}, error() {} }, noteDirectHikariInteraction() {},
    setupLightControls() {},
    screenshotComposer: null,
    isWebAnimationAllowed,
    createBrowserImageComposer,
    CoreModule: { refreshAnimationSettings: key => motionChanges.push(key) },
  });
  vm.runInContext(angleSetter + '\nCoreModule.setMouseLookMaxAngle = setMouseLookMaxAngle;', context);
  vm.runInContext(section('const animationToggleKeys =', '// Expose globally so CoreModule can access'), context);
  vm.runInContext(section('function setupWebSocketUrlInput()', '/**\n * Setup token configuration dialog'), context);
  vm.runInContext(section('function setupUIEventListeners()', '/**\n * Setup light brightness controls') + '\nsetupUIEventListeners();', context);
  return { context, elements, storage, speeds, motionChanges,
    input(id, value) { const element = elements.get(id); element.value = value; element.listeners.input({ target: element }); },
    toggle(id, checked) { const element = elements.get(id); element.checked = checked; element.listeners.change(); },
  };
}

test('Eye follow uses the complete advertised range and keeps thumb, label and saved value synchronized', () => {
  const h = harness({ electron_eye_follow_degrees: '35' });
  assert.equal(h.elements.get('eyeFollowSlider').value, '35');
  assert.equal(h.elements.get('eyeFollowValue').textContent, '35Â°');
  h.input('eyeFollowSlider', '45');
  assert.equal(vm.runInContext('mouseLookMaxYaw', h.context), Math.PI / 4);
  assert.equal(h.storage.get('electron_eye_follow_degrees'), '45');
  h.input('eyeFollowSlider', '90');
  assert.equal(h.elements.get('eyeFollowSlider').value, '45');
  assert.equal(h.elements.get('eyeFollowValue').textContent, '45Â°');
  h.input('eyeFollowSlider', '0');
  assert.equal(vm.runInContext('mouseLookMaxYaw', h.context), 0);
});

test('web settings restore gaze and speed, and expose only browser-safe animation toggles', () => {
  const h = harness({ electron_eye_follow_degrees: '35', electron_speaking_speed: '1.5', desktop_cursor_gaze_enabled: 'false' }, { browser: true });
  assert.equal(h.elements.get('eyeFollowSlider').value, '35');
  assert.equal(h.elements.get('desktopCursorGazeToggle').checked, false);
  h.input('eyeFollowSlider', '45');
  assert.equal(h.storage.get('electron_eye_follow_degrees'), '45');
  h.input('speakingSpeedSlider', '1.8');
  assert.deepEqual(h.speeds, [1.8]);
  h.toggle('anim-wave_fast', false);
  assert.equal(vm.runInContext("isAnimationUrlEnabled('wave_fast.vrma')", h.context), false);
  assert.equal(vm.runInContext("isAnimationUrlEnabled('walk.vrma')", h.context), false);
  assert.equal(vm.runInContext("isAnimationUrlEnabled('sit_down.vrma')", h.context), false);
  assert.equal(h.elements.has('anim-walk'), false);
  assert.equal(h.elements.has('voiceListeningToggle'), false);
});

test('lighting controls update renderer lights and restore bounded saved intensities', () => {
  const h = harness({ hikari_light_keyLight: '2.1', hikari_light_ambientLight: 'invalid' }, { browser: true });
  const lights = Object.fromEntries(['keyLight', 'fillLight', 'rimLight', 'topLight', 'ambientLight'].map(id => [id, { intensity: 0 }]));
  Object.assign(h.context, lights);
  vm.runInContext('CoreModule.getLightIntensity = getLightIntensity; CoreModule.setLightIntensity = setLightIntensity;', h.context);
  vm.runInContext(section('function setupLightControls()', '/**\n * Setup toggle buttons') + '\nsetupLightControls();', h.context);
  assert.equal(h.elements.get('keyLightSlider').value, '2.1');
  assert.equal(h.elements.get('ambientLightSlider').value, '0');
  h.input('keyLightSlider', '1.7');
  assert.equal(lights.keyLight.intensity, 1.7);
  assert.equal(h.storage.get('hikari_light_keyLight'), '1.7');
  h.input('fillLightSlider', '9');
  assert.equal(lights.fillLight.intensity, 3);
  h.input('ambientLightSlider', '-1');
  assert.equal(lights.ambientLight.intensity, 0);
});

test('speaking speed saves and restores, including edits before the speech system is ready', () => {
  const h = harness({ electron_speaking_speed: '1.5' });
  assert.equal(h.elements.get('speakingSpeedSlider').value, '1.5');
  assert.equal(h.elements.get('speakingSpeedValue').textContent, '1.5x');
  h.input('speakingSpeedSlider', '1.8');
  assert.deepEqual(h.speeds, [1.8]);
  h.context.window._internalLipSync = null;
  h.input('speakingSpeedSlider', '0.7');
  assert.equal(h.storage.get('electron_speaking_speed'), '0.7');
  assert.equal(h.elements.get('speakingSpeedValue').textContent, '0.7x');
});

test('Electron settings list the idle and conversation VRMA assets', () => {
  const files = readdirSync(new URL('../electron/assets/VRMA/', import.meta.url)).filter(file => file.endsWith('.vrma')).sort();
  assert.deepEqual([...VRMA_FILE_NAMES].sort(), files);
  const h = harness();
  const interactionKeys = ['touch', 'drag', 'history_panel'];
  const toggleKeys = Array.from(vm.runInContext('animationToggleKeys', h.context));
  const checkboxKeys = Array.from(html.matchAll(/id="anim-([^"]+)"/g), match => match[1]);
  assert.equal(new Set(checkboxKeys).size, checkboxKeys.length, 'Every checkbox ID must be unique');
  assert.deepEqual(checkboxKeys.sort(), toggleKeys.sort());
  const idleFiles = files.filter(file => file.startsWith('idle'));
  assert.deepEqual([...IDLE_VRMA_FILE_NAMES].sort(), idleFiles);
  assert.deepEqual(toggleKeys.filter(key => !interactionKeys.includes(key)).map(key => `${key}.vrma`).sort(), [...idleFiles, ...Object.keys(gestures)].sort());
});

test('each idle VRMA toggle persists, restores, and controls its file independently', () => {
  for (const file of IDLE_VRMA_FILE_NAMES) {
    const key = file.replace(/\.vrma$/, '');
    const h = harness();
    h.toggle(`anim-${key}`, false);
    for (const candidate of VRMA_FILE_NAMES) {
      assert.equal(vm.runInContext(`isAnimationUrlEnabled('VRMA/${candidate}')`, h.context), candidate !== file);
    }
    const restored = harness({ animation_settings: h.storage.get('animation_settings') });
    assert.equal(restored.elements.get(`anim-${key}`).checked, false);
    assert.equal(vm.runInContext(`isAnimationUrlEnabled('VRMA/${file}')`, restored.context), false);
    restored.toggle(`anim-${key}`, true);
    assert.equal(vm.runInContext(`isAnimationUrlEnabled('VRMA/${file}')`, restored.context), true);
  }
});

test('Electron animation picker lists only idle files while retaining the full runtime catalog', async () => {
  const h = harness();
  const options = [];
  h.elements.set('animationSelect', { innerHTML: '', appendChild: option => options.push(option) });
  h.context.document.createElement = () => ({});
  h.context.window.VRMA_ANIMATION_URLS = VRMA_FILE_NAMES.map(file => `VRMA/${file}`);
  h.context.getVRMAFileName = url => url.split('/').pop();
  vm.runInContext(section('    async function populateAnimationDropdown()', '    function updateDropdownReferences()'), h.context);
  await vm.runInContext('populateAnimationDropdown()', h.context);
  assert.deepEqual(options.map(option => option.value).sort(), IDLE_VRMA_FILE_NAMES.map(file => `VRMA/${file}`).sort());
  assert.equal(h.context.window.VRMA_ANIMATION_URLS.length, VRMA_FILE_NAMES.length);
});

test('Sit and Walk preserve legacy preferences and use the renamed toggle after saving', () => {
  const h = harness({ animation_settings: JSON.stringify({ sit: false, walk: false }) });
  for (const key of ['idle_sit', 'idle_walk']) {
    assert.equal(h.elements.get(`anim-${key}`).checked, false);
    assert.equal(vm.runInContext(`isAnimationUrlEnabled('VRMA/${key}.vrma')`, h.context), false);
    h.toggle(`anim-${key}`, true);
    assert.equal(vm.runInContext(`isAnimationUrlEnabled('VRMA/${key}.vrma')`, h.context), true);
  }
  const restored = harness({ animation_settings: h.storage.get('animation_settings') });
  assert.equal(restored.elements.get('anim-idle_sit').checked, true);
  assert.equal(restored.elements.get('anim-idle_walk').checked, true);
  const explicit = harness({ animation_settings: JSON.stringify({ sit: false, walk: false, idle_sit: true, idle_walk: true }) });
  assert.equal(explicit.elements.get('anim-idle_sit').checked, true);
  assert.equal(explicit.elements.get('anim-idle_walk').checked, true);
});

test('removed non-idle file settings cannot disable startup or other automatic clips', () => {
  const nonIdleFiles = VRMA_FILE_NAMES.filter(file => !file.startsWith('idle') && !Object.hasOwn(gestures, file));
  const saved = Object.fromEntries(nonIdleFiles.map(file => [file.replace(/\.vrma$/, ''), false]));
  const h = harness({ animation_settings: JSON.stringify(saved) });
  for (const file of nonIdleFiles) {
    assert.equal(h.elements.has(`anim-${file.replace(/\.vrma$/, '')}`), false);
    assert.equal(vm.runInContext(`isAnimationUrlEnabled('${file}')`, h.context), true);
  }
});

test('all Motion checkboxes persist their value and control their animation filename/reaction', () => {
  const h = harness();
  for (const key of vm.runInContext('animationToggleKeys', h.context)) {
    h.toggle(`anim-${key}`, false);
    assert.equal(vm.runInContext(`isAnimationUrlEnabled('VRMA/${key}.vrma')`, h.context), false);
    assert.equal(JSON.parse(h.storage.get('animation_settings'))[key], false);
    assert.equal(h.motionChanges.at(-1), key);
  }
  assert.equal(vm.runInContext("isAnimationUrlEnabled('hang.vrma')", h.context), false);
  h.toggle('anim-idle_loop', true);
  assert.equal(vm.runInContext("isAnimationEnabled('idle_loop')", h.context), true);
});

test('drag and history reaction toggles restore saved values and can be re-enabled', () => {
  const h = harness({ animation_settings: JSON.stringify({ drag: false, history_panel: false }) });
  assert.equal(h.elements.get('anim-drag').checked, false);
  assert.equal(h.elements.get('anim-history_panel').checked, false);
  assert.equal(vm.runInContext("isAnimationUrlEnabled('VRMA/hang.vrma')", h.context), false);
  h.toggle('anim-drag', true);
  h.toggle('anim-history_panel', true);
  assert.equal(vm.runInContext("isAnimationUrlEnabled('VRMA/hang.vrma')", h.context), true);
  assert.equal(JSON.parse(h.storage.get('animation_settings')).history_panel, true);
});

test('disabling Drag keeps window dragging functional while skipping hang animation and reaction', async () => {
  const h = harness({ animation_settings: JSON.stringify({ drag: false }) });
  const listeners = {}, poses = [], states = [], reactions = [];
  h.context.window.addEventListener = (name, handler) => { listeners[name] = handler; };
  let idleReturns = 0;
  h.context.document.addEventListener = (name, handler) => { listeners[name] = handler; };
  h.context.document.querySelector = () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, right: 300, bottom: 450 }) });
  Object.assign(h.context, {
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setTimeout() {},
    sendEventToAgent: (...args) => reactions.push(args),
  });
  h.context.window.electronAPI.getWindowPosition = async () => ({ x: 100, y: 100 });
  h.context.window.startSmoothTransition = async url => { poses.push(url); return null; };
  h.context.window.loadIdleLoop = () => { idleReturns++; };
  h.context.window.isAnimationEnabled = key => vm.runInContext(`isAnimationEnabled(${JSON.stringify(key)})`, h.context);
  h.context.CoreModule.setWindowDragging = value => states.push(value);
  vm.runInContext(section('function setupWindowDragging()', '/**\n * Setup UI event listeners') + '\nsetupWindowDragging();', h.context);
  const begin = async () => {
    listeners.mousedown({ button: 0, clientX: 100, clientY: 100, screenX: 200, screenY: 200, target: { closest: () => null } });
    await Promise.resolve();
    listeners.mousemove({ clientX: -50, clientY: 100, screenX: 50, screenY: 200, preventDefault() {} });
    assert.equal(h.context.window.isWindowDragging, true);
    listeners.mouseup();
    await Promise.resolve();
  };
  await begin();
  assert.deepEqual(poses, []); assert.deepEqual(reactions, []);
  assert.deepEqual(states, [true, false]); assert.equal(idleReturns, 1);
  h.toggle('anim-drag', true);
  await begin();
  assert.equal(poses.length, 1); assert.match(poses[0], /hang\.vrma$/);
  assert.equal(reactions[0][0], 'window_drag');
  h.context.window.isAgentInteractionPending = () => true;
  await begin();
  assert.equal(reactions.length, 1, 'Dragging while busy must not request another reaction');
  assert.deepEqual(states.slice(-2), [true, false], 'Window dragging still starts and ends while busy');
});

test('connection Save and Enter update or clear the exact keys used by requests', () => {
  const h = harness({ websocket_url: 'http://localhost:8643', Hermes_token: 'test-token' });
  const url = h.elements.get('websocketUrlInput'), token = h.elements.get('tokenInput');
  assert.equal(url.value, 'http://localhost:8643');
  url.value = ' http://localhost:12345 ';
  token.value = ' changed-test-token ';
  url.listeners.keypress({ key: 'Enter' });
  assert.equal(h.storage.get('websocket_url'), 'http://localhost:12345');
  assert.equal(h.storage.get('Hermes_token'), 'changed-test-token');
  url.value = ''; token.value = '';
  h.elements.get('saveConnectBtn').click();
  assert.equal(h.storage.has('websocket_url'), false);
  assert.equal(h.storage.has('Hermes_token'), false);
});

test('oMLX settings restore, trim, and clear all three fields on Save or Enter', () => {
  const saved = { tts_url: 'http://localhost:8000', tts_token: 'saved-token', tts_model: 'saved-model' };
  const h = harness(saved);
  const fields = [
    ['tts_url', h.elements.get('ttsUrlInput'), 'https://tts.example'],
    ['tts_token', h.elements.get('ttsTokenInput'), 'new-token'],
    ['tts_model', h.elements.get('ttsModelInput'), 'new-model'],
  ];
  for (const [key, input, value] of fields) {
    assert.equal(input.value, saved[key]);
    input.value = ` ${value} `;
  }
  h.elements.get('saveConnectBtn').click();
  for (const [key, input, value] of fields) {
    assert.equal(h.storage.get(key), value);
    input.value = '   ';
    input.listeners.keypress({ key: 'Enter' });
    assert.equal(h.storage.has(key), false);
  }
});

test('cursor/environment opt-outs are restored before renderer initialization', () => {
  const h = harness({ desktop_cursor_gaze_enabled: 'false', environment_reactions_enabled: 'false' });
  assert.equal(h.elements.get('desktopCursorGazeToggle').checked, false);
  assert.equal(h.elements.get('environmentReactionsToggle').checked, false);
});

test('Eye follow changes the actual world target and zero disables automatic eye rotation', () => {
  const h = harness();
  const head = new THREE.Object3D(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 800 / 600, 0.1, 20);
  scene.add(head);
  camera.position.set(0, 0, 5); camera.updateMatrixWorld();
  const lookAt = { yaw: 10, pitch: 5,
    getLookAtWorldPosition: output => head.getWorldPosition(output),
    getLookAtWorldQuaternion: output => output.identity(), getFaceFrontQuaternion: output => output.identity(),
  };
  Object.assign(h.context, { camera, currentVrm: { scene, humanoid: { getRawBoneNode: () => head }, lookAt },
    localOwnsMotion: true, mouseLookActive: true, environmentLookActive: false,
    renderer: { domElement: { getBoundingClientRect: () => ({ left: 0, right: 800, top: 0, bottom: 600, width: 800, height: 600 }) } },
  });
  for (const name of ['mouseLookDesired', 'mouseLookCurrent', 'mouseLookHeadPosition', 'mouseLookHeadScreenPosition', 'mouseLookForward', 'mouseLookRight', 'mouseLookUp']) h.context[name] = new THREE.Vector3();
  h.context.mouseLookClientPosition = new THREE.Vector2(800, 300);
  h.context.mouseLookPointer = new THREE.Vector2();
  h.context.mouseLookHeadQuaternion = new THREE.Quaternion();
  h.context.mouseLookFaceQuaternion = new THREE.Quaternion();
  h.context.mouseLookTarget = new THREE.Object3D();
  vm.runInContext(section('    function updateMouseLook(', '    /**\n     * Handle window resize'), h.context);
  h.input('eyeFollowSlider', '20');
  vm.runInContext('updateMouseLook(0.05);', h.context);
  const at20 = h.context.mouseLookDesired.x;
  h.input('eyeFollowSlider', '45');
  vm.runInContext('updateMouseLook(0.05);', h.context);
  assert.ok(h.context.mouseLookDesired.x > at20 * 2);
  assert.equal(lookAt.autoUpdate, true);
  h.input('eyeFollowSlider', '0');
  vm.runInContext('updateMouseLook(0.05);', h.context);
  assert.equal(lookAt.target, null);
  assert.equal(lookAt.autoUpdate, false);
  assert.ok(lookAt.yaw < 10);
});

test('disabled animations are blocked before loading, and idle-loop opt-out pauses the base pose', async () => {
  const h = harness();
  let loads = 0;
  const idleClip = {}, idleClips = new WeakSet([idleClip]);
  const action = { paused: false, getClip: () => idleClip, setEffectiveTimeScale() {} };
  Object.assign(h.context, {
    currentVrm: {}, currentAction: action, idleClips, idleExpressionClips: new WeakSet(), updateIdleExpression() {}, statusDiv: { textContent: '' },
    CONFIG: { T_OFFSET: 0.5, TRANSITION_TIME: 0.5 }, isWindowDragging: false,
    loader: { loadAsync: async () => { loads++; return { userData: { vrmAnimations: [{}] } }; } },
    getVRMAUrl: file => file, createVRMAnimationClip: () => idleClip, completeStandingIdleClip,
    blendToAnimation: async () => action,
    idleActions: new Set(), musicSway: new MusicSway(), getMusicMotionOptions: () => ({ enabled: false }),
  });
  vm.runInContext(section('    function updateMusicIdleLoop(', '    function animate()'), h.context);
  h.context.window.isAnimationUrlEnabled = url => vm.runInContext(`isAnimationUrlEnabled(${JSON.stringify(url)})`, h.context);
  h.context.window.isAnimationEnabled = key => vm.runInContext(`isAnimationEnabled(${JSON.stringify(key)})`, h.context);
  vm.runInContext(section('    async function startSmoothTransition(', '    function blendToAnimation('), h.context);
  h.toggle('anim-react_nod', false);
  assert.equal(await vm.runInContext("startSmoothTransition('react_nod.vrma')", h.context), null);
  assert.equal(await vm.runInContext("prepareSpeakingAnimation('react_nod.vrma')", h.context), null);
  assert.equal(loads, 0);
  vm.runInContext(section('    async function loadIdleLoop(', '    async function loadVRMA('), h.context);
  h.toggle('anim-idle_loop', false);
  assert.equal(await vm.runInContext('loadIdleLoop()', h.context), true);
  assert.equal(action.paused, true);
  h.toggle('anim-idle_loop', true);
  await vm.runInContext('loadIdleLoop()', h.context);
  assert.equal(action.paused, false);
});

test('voice settings save wake words/follow-up and serialize microphone start/stop; failures restore Off', async () => {
  const h = harness();
  let releaseStart, failStart = false, stopped = 0;
  Object.assign(h.context, {
    voiceAddressingGate: new VoiceAddressingGate(), voicePerception: null, awarenessController: null,
    worldStateStore: { applyPatch() {} }, updateHikariState() {}, setTimeout, clearTimeout,
    VoicePerception: class {
      async start() { if (failStart) throw new Error('test permission denial'); await new Promise(resolve => { releaseStart = resolve; }); }
      async stop() { stopped++; }
    },
  });
  h.context.window.electronAPI.voice = { setEnabled: async () => ({ stt: { available: true } }) };
  vm.runInContext(section("        const voiceToggle = document.getElementById('voiceListeningToggle');", "        window.addEventListener('beforeunload'"), h.context);
  const wake = h.elements.get('wakeWordInput'), followUp = h.elements.get('voiceFollowUpToggle');
  wake.value = '  å°å?  '; wake.listeners.change();
  assert.equal(h.storage.get('voice_wake_word'), 'å°å?');
  assert.deepEqual(Array.from(h.context.voiceAddressingGate.wakeWords), ['å°å?']);
  followUp.checked = true; followUp.listeners.change();
  assert.equal(h.context.voiceAddressingGate.followUpDurationMs, 5000);
  followUp.checked = false; followUp.listeners.change();
  assert.equal(h.context.voiceAddressingGate.followUpDurationMs, 0);
  const voice = h.elements.get('voiceListeningToggle');
  voice.checked = true;
  const starting = voice.listeners.change();
  assert.equal(voice.disabled, true);
  await new Promise(resolve => setImmediate(resolve));
  releaseStart(); await starting;
  assert.equal(voice.disabled, false);
  assert.equal(h.storage.get('voice_listening_enabled'), 'true');
  voice.checked = false; await voice.listeners.change();
  assert.equal(stopped, 1);
  assert.equal(h.storage.get('voice_listening_enabled'), 'false');
  failStart = true; voice.checked = true; await voice.listeners.change();
  assert.equal(voice.checked, false);
  assert.equal(voice.disabled, false);
  assert.equal(h.storage.get('voice_listening_enabled'), 'false');
});
