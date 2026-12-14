import { desktopProfile } from '../shared/voice-profiles.js';
import {motions,option as motionOption,simple} from '../electron/motion-options.js';
import { createGestureSelector } from '../electron/gesture-policy.js';
import { companionMessages, firstPhrase, rememberTurn, routeMessage } from '../electron/companion.js';
import { splitSpeechSegments } from '../electron/speech-segments.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createReplyTimingRecorder } from '../electron/reply-timing.js';
import { createServices } from '../shared/services.js';
import {
  RESPONSE_INSTRUCTIONS,
  normalizeDialogue,
  normalizeJapaneseText
} from '../electron/agent-response-contract.js';
import { prepareSpeechSegments, cancelSpeechPreparations } from '../electron/speech-segments.js';
import { normalizeScreenshotAttachment, screenshotMessageContent } from '../electron/screenshot-attachment.js';
import { AwarenessController } from '../electron/desktop-awareness-renderer.js';

// Exercise the real API module in the existing monolithic renderer without loading Three.js.
const source = readFileSync(new URL('../electron/app.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const moduleSource = source.slice(source.indexOf('const AgentApiModule ='), source.indexOf('const HistoryModule ='))
  .replaceAll('import.meta.env', 'testEnv');
const eventSource = source.slice(source.indexOf('async function sendEventToAgent('), source.indexOf('// CORE MODULE -'));
const synthesizeSource = source.slice(source.indexOf('function synthesizeSpeech('), source.indexOf('function setupTokenDialog()'));

function harness(reply, speak = async () => {}, awareness = null, { browser = false, environmentContext = "", provider = "hermes", directChat } = {}) {
  const requests = [], history = [], events = [], syntheses = [], presentations = [];
  const storage = new Map([['hikari_provider', provider], ['hikari_desktop_profile', provider]]);
  const window = {
    location: { origin: 'http://hikari.test' },
    electronAPI: browser ? undefined : { awareness }, VRMA_ANIMATION_FILE_NAMES: ['wave_fast.vrma'],
    addLocalHistoryMessage: (role, text, attachment) => history.push({ role, text, ...(attachment ? { attachment } : {}) }),
    lipSyncSystem: {
      startSpeaking: async (text, presentation) => {
        presentations.push(presentation);
        await Promise.all((presentation?.prepared || []).map(item => item.result));
        if (text) {
          await presentation?.beforePlay?.();
          presentation?.onStart?.();
        } else presentation?.onTextOnly?.();
        return speak(text);
      },
      setAgentCommandActive() {},
    },
    startSmoothTransition: async () => { events.push('animation'); return null; },
  };
  const services = createServices({ electronAPI: window.electronAPI, fetchImpl: async (url, options) => {
    requests.push({ ...JSON.parse(options.body), headers: options.headers });
    const content = typeof reply === 'function' ? await reply(requests.at(-1), options, requests.length)
      : Array.isArray(reply) ? reply[Math.min(requests.length - 1, reply.length - 1)] : reply;
    return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
  } });
  services.getHealth = async () => ({ direct: provider });
  if (directChat) services.directChat = directChat;
  services.synthesize = async (input, options = {}) => {
    syntheses.push({ input, signal: options.signal });
    return { audio: new Uint8Array([1]), durationSeconds: 0.1, sampleRate: 24_000, channels: 1 };
  };
  const context = vm.createContext({motions,motionOption,simple,pairedBlink:false,glanceAfterMove(){},idleClips:new WeakSet(),isSitAnimationActive:false,
    agentRequestQueue: [], isAgentRequestInProgress: false, desktopVisible: true, phoneActive: false, desktopProfile,
    window, motions, motionOption, simple, createGestureSelector, createReplyTimingRecorder, document: { getElementById: () => null },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    testEnv: {}, companionMessages, firstPhrase, rememberTurn, routeMessage, splitSpeechSegments,
    RESPONSE_INSTRUCTIONS, normalizeDialogue, normalizeJapaneseText, prepareSpeechSegments, cancelSpeechPreparations,
    normalizeScreenshotAttachment, screenshotMessageContent,
    worldStateStore: { applyPatch() {}, serializeForAgent: () => environmentContext },
    awarenessController: null, isExpectedAwarenessAbort: () => false,
    THREE: { LoopOnce: 2200 },
    logger: { info() {}, warn() {}, error() {} },
    setTimeout: callback => setTimeout(callback, 0),
    clearTimeout, AbortController,
    services,
  });
  const api = vm.runInContext(synthesizeSource + eventSource + moduleSource + '\nAgentApiModule;', context);
  window.sendAgentMessage = api.sendAgentMessage;
  return { api, requests, history, events, syntheses, presentations, window, storage };
}

for (const browser of [false, true]) {
  test(`${browser ? 'web' : 'desktop'} skips touch and drag requests while a direct reply is queued, fetching or speaking`, async () => {
    const reply = '{"text":"わかった！"}';
    let finishRequest, finishSpeech;
    let speechCount = 0;
    const h = harness((_request, _options, index) => index === 1
      ? new Promise(resolve => { finishRequest = resolve; }) : reply,
    () => ++speechCount === 1 ? new Promise(resolve => { finishSpeech = resolve; }) : undefined,
    null, { browser });

    const first = h.api.sendAgentMessage('User touched your head');
    // The second touch arrives before the first queued HTTP call has started.
    assert.equal(await h.api.sendAgentMessage('User touched your arm'), false);
    assert.equal(await h.window.sendEventToAgent('window_drag', 'First drag'), false);
    await tick();
    assert.equal(h.requests.length, 1);
    assert.equal(await h.api.sendAgentMessage('User touched your leg'), false);
    finishRequest(reply);
    await tick();
    assert.equal(h.presentations.length, 1);
    assert.equal(await h.api.sendAgentMessage('User touched your head'), false);
    assert.equal(await h.window.sendEventToAgent('window_drag', 'Second drag'), false);

    const typed = h.api.sendAgentMessage('Ordinary typed message');
    finishSpeech();
    await Promise.all([first, typed]);
    assert.equal(h.requests.length, 2, 'Typed messages still run, without replaying ignored interactions');
    assert.equal(h.window._directAgentRequestsQueued, 0);
    assert.equal(await h.api.sendAgentMessage('User touched your head'), true);
    assert.equal(h.requests.length, 3, 'New touches are accepted after completion');
  });
}

test('failed touch releases the busy state so a later interaction can run', async () => {
  const h = harness((_request, _options, index) => {
    if (index === 1) throw new Error('Simulated request failure');
    return '{"text":"わかった！"}';
  });
  assert.equal(await h.api.sendAgentMessage('User touched your head'), false);
  assert.equal(h.window.isAgentInteractionPending(), false);
  assert.equal(await h.api.sendAgentMessage('User touched your arm'), true);
  assert.equal(h.requests.length, 2);
});

test('pending drag reply blocks both new drag and touch requests through speech completion', async () => {
  const reply = '{"text":"わかった！"}';
  let finishRequest, finishSpeech;
  const h = harness(() => new Promise(resolve => { finishRequest = resolve; }),
    () => new Promise(resolve => { finishSpeech = resolve; }));
  const first = h.window.sendEventToAgent('window_drag', 'Dragged once');
  assert.equal(await h.window.sendEventToAgent('window_drag', 'Dragged twice'), false);
  assert.equal(await h.api.sendAgentMessage('User touched your head'), false);
  finishRequest(reply);
  await tick();
  assert.equal(await h.window.sendEventToAgent('window_drag', 'Dragged during speech'), false);
  assert.equal(await h.api.sendAgentMessage('User touched your arm'), false);
  finishSpeech();
  await first;
  assert.equal(h.requests.length, 1);
  assert.equal(h.window.isAgentInteractionPending(), false);
  const second = h.window.sendEventToAgent('window_drag', 'Dragged after completion');
  finishRequest(reply);
  await tick();
  finishSpeech();
  await second;
  assert.equal(h.requests.length, 2);
});

test('normal chat and awareness use the same functional response protocol', async () => {
  const spoken = [];
  const h = harness('{"text":"先生、おはよう！"}', async (...args) => spoken.push(args), null, { environmentContext: "Current environment" });
  await h.api.sendAgentMessage('早晨');
  const [system, ...turn] = h.requests[0].messages;
  assert.equal(system.role, 'system');
  const systemInstructions = system.content;
  assert.deepEqual(turn, [{ role: 'system', content: 'Current environment' }, { role: 'user', content: '早晨' }]);
  assert.equal(h.requests[0].headers['X-Hermes-Session-Id'], 'hikari-main');
  assert.match(systemInstructions, /natural spoken Japanese/);
  assert.match(systemInstructions, /foreign terms or proper names.*katakana/i);
  assert.match(systemInstructions, /animation/i);
  assert.doesNotMatch(systemInstructions, /Hikari|persona|act as.{0,20}\bhuman|personality|\b(?:my|your)\s+name\b|\bname\s+is\b|introduce yourself/i);
  assert.equal(h.history.at(-1).text, '先生、おはよう！');
  assert.deepEqual(spoken[0], ['先生、おはよう！']);

  const awarenessPrompt = 'Desktop awareness event: the user has been idle.';
  await h.api.sendAgentMessageRaw(awarenessPrompt, { requestType: 'awareness' });
  assert.equal(h.requests[1].headers['X-Hermes-Session-Id'], 'hikari-main');
  assert.deepEqual(h.requests[1].messages, [{ role: 'system', content: 'Current environment' }, { role: 'user', content: awarenessPrompt }]);
});

test('screenshots use the existing chat protocol only for their own turn', async () => {
  const h = harness('{"text":"おはよう！","animation":null,"expression":null}');
  const attachment = { dataUrl: 'data:image/jpeg;base64,/9j/2Q==', thumbnailDataUrl: 'data:image/jpeg;base64,/9j/2Q==', width: 1280, height: 720 };
  assert.equal(await h.api.sendAgentMessage('睇吓畫面', { attachment }), true);
  assert.deepEqual(h.requests[0].messages.map(message => message.role), ['system', 'user']);
  const first = h.requests[0].messages.at(-1);
  assert.equal(first.content[0].text, '睇吓畫面');
  assert.equal(first.content[1].image_url.url, attachment.dataUrl);
  assert.equal(h.history[0].attachment.thumbnailDataUrl, attachment.thumbnailDataUrl);
  await h.api.sendAgentMessage('下一句');
  assert.deepEqual(h.requests[1].messages, [{ role: 'user', content: '下一句' }]);
});

test('background awareness images use one-shot multimodal transport without history or speech', async () => {
  const h = harness('{"reply":false}');
  const attachment = { dataUrl: 'data:image/jpeg;base64,/9j/2Q==', width: 1120, height: 630 };
  await h.api.sendAgentMessageRaw('Awareness event with capture', { requestType: 'awareness', attachment });
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].messages.length, 2);
  assert.deepEqual(h.requests[0].messages.at(-1).content, [
    { type: 'text', text: 'Awareness event with capture' },
    { type: 'image_url', image_url: { url: attachment.dataUrl } }
  ]);
  assert.equal(h.history.length, 0);
  assert.equal(h.presentations.length, 0);
  await h.api.sendAgentMessageRaw('Next awareness event', { requestType: 'awareness' });
  assert.ok(!JSON.stringify(h.requests[1]).includes(attachment.dataUrl));
});

test('silent awareness decisions do not trigger speech', async () => {
  const h = harness('{"reply":false,"text":7}');
  const response = await h.api.sendAgentMessageRaw('Awareness event with capture', {
    requestType: 'awareness',
    attachment: { dataUrl: 'data:image/jpeg;base64,/9j/2Q==', width: 1120, height: 630 },
  });
  assert.equal(JSON.parse(response).reply, false);
  assert.equal(h.requests.length, 1);
  assert.equal(h.history.length, 0);
  assert.equal(h.presentations.length, 0);
  assert.equal(h.syntheses.length, 0);
});

test('automatic awareness capture runs through real transport in one request and presents the Japanese reply', async () => {
  const reply = '{"reply":true,"text":"すすんだね。"}';
  const h = harness(reply);
  let captures = 0;
  const controller = new AwarenessController({
    api: { captureScreen: async () => { captures++; return { dataUrl: 'data:image/jpeg;base64,/9j/2Q==', width: 1120, height: 630 }; } },
    logger: { info() {}, error() {} }, sendAgentMessageRaw: h.api.sendAgentMessageRaw,
    parseAgentResponse: h.api.parseAgentResponse, executeAgentCommand: h.api.executeAgentCommand,
    isAgentBusy: () => false, isSpeaking: () => false,
  });
  controller.enabled = true;
  await controller.analyzeCandidate({ trigger: 'window_changed', priority: 'normal', context: { appName: 'Editor' } });
  assert.equal(captures, 1);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].messages.at(-1).content[1].type, 'image_url');
  assert.match(h.requests[0].messages[0].content, /\{"reply":false\}/);
  assert.doesNotMatch(h.requests[0].messages[0].content, /capture_screen|visual-only/);
  assert.equal(h.presentations.length, 1);
  assert.equal(h.syntheses.length, 1);
  assert.deepEqual(h.history.map(item => [item.role, item.text]), [['agent', 'すすんだね。']]);
});

test('queued screenshot input is copied at enqueue time so later draft edits cannot replace it', async () => {
  const h = harness('{"text":"おはよう！"}');
  const attachment = { dataUrl: 'data:image/jpeg;base64,/9j/2Q==', width: 1280, height: 720 };
  const sending = h.api.sendAgentMessage('畫面', { attachment });
  attachment.dataUrl = 'changed-draft';
  await sending;
  assert.equal(h.requests[0].messages.at(-1).content[1].image_url.url, 'data:image/jpeg;base64,/9j/2Q==');
});

test('phone images use the same Japanese reply and speech path without retransmitting images on later turns', async () => {
  const h = harness('{"text":"おはよう！"}', async () => {}, null, { browser: true });
  const attachment = { dataUrl: 'data:image/jpeg;base64,/9j/2Q==', thumbnailDataUrl: 'data:image/jpeg;base64,/9j/2Q==', width: 100, height: 100 };
  assert.equal(await h.api.sendAgentMessage('睇吓圖片', { attachment }), true);
  assert.deepEqual(h.requests[0].messages.map(message => message.role), ['system', 'user']);
  assert.equal(h.requests[0].messages.at(-1).content[1].image_url.url, attachment.dataUrl);
  assert.equal(h.history[0].attachment.thumbnailDataUrl, attachment.thumbnailDataUrl);
  assert.equal(await h.api.sendAgentMessage('下一句'), true);
  assert.deepEqual(h.requests[1].messages, [{ role: 'user', content: '下一句' }]);
});

test('greeting, touch, conversation, panel events and awareness share one system protocol', async () => {
  const h = harness('{"text":"おはよう！"}');
  const touch = 'User touched your head.';
  const conversation = '早晨';
  const panel = 'The conversation history panel has been manually shown by the user.';
  const awareness = 'Desktop awareness event.';
  await h.api.prepareInitialGreeting();
  await h.api.sendAgentMessage(touch);
  await h.api.sendAgentMessage(conversation);
  await h.api.sendAgentMessageRaw(panel);
  await h.api.sendAgentMessageRaw(awareness, { requestType: 'awareness' });
  const [greeting, ...laterRequests] = h.requests;
  assert.deepEqual(greeting.messages.map(message => message.role), ['system', 'user']);
  assert.match(greeting.messages[0].content, /"text"/);
  assert.deepEqual(laterRequests.map(request => request.messages), [touch, conversation, panel, awareness]
    .map(content => [{ role: 'user', content }]));
});

test('plain Japanese displays and synthesizes with one request', async () => {
  const dialogue = 'おはよう！';
  const spoken = [];
  const h = harness('  ' + dialogue + '  ', async text => spoken.push(text));
  assert.equal(await h.api.sendAgentMessage('早晨'), true);
  assert.equal(h.requests.length, 1);
  assert.deepEqual(spoken, [dialogue]);
  assert.deepEqual(h.syntheses.map(item => item.input.text), [dialogue]);
  assert.equal(h.history.at(-1).text, dialogue);
});

test('a plain Japanese greeting uses the same speech path', async () => {
  const h = harness('おかえり！');
  await h.api.startSession();
  assert.equal(h.requests.length, 1);
  assert.equal(h.presentations.length, 1);
  assert.deepEqual(h.syntheses.map(item => item.input.text), ['おかえり！']);
  assert.equal(h.history.at(-1).text, 'おかえり！');
});

test('initial greeting uses desktop context and the shared response protocol', async () => {
  let contextCalls = 0;
  const h = harness('{"text":"おはよう！"}', async () => {}, {
    getGreetingContext: async () => {
      contextCalls += 1;
      return {
        activeWindow: { appName: 'Safari', windowTitle: 'Morning playlist' },
        mediaPlaybackState: 'playing',
      };
    },
  });

  await h.api.prepareInitialGreeting();

  assert.equal(contextCalls, 1);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].model, 'hikari');
  assert.equal(h.requests[0].messages.length, 2, 'greeting shares the system contract without chat history');
  assert.equal(h.requests[0].messages.at(-1).role, 'user');
  const prompt = h.requests[0].messages.map(item => item.content).join("\n");
  assert.match(prompt, /Open application: Safari/);
  assert.match(prompt, /Open window: Morning playlist/);
  assert.match(prompt, /System media output: Active/);
  assert.match(prompt, /brief, natural greeting that suits the available desktop context/i);
  assert.match(prompt, /prioritize acknowledging it if it would feel socially natural and useful/i);
  assert.match(prompt, /not the actual contents of the window/i);
  assert.match(prompt, /Do not force a reference/i);
  assert.match(prompt, /one JSON command/);
  assert.match(prompt, /foreign terms or proper names.*katakana/i);
  assert.doesNotMatch(prompt, /Hikari|persona|act as.{0,20}\bhuman|personality|\b(?:my|your)\s+name\b|\bname\s+is\b|introduce yourself/i);
  assert.deepEqual(h.history, [], 'the startup greeting must not add chat history');
});

test('initial greeting degrades unavailable desktop context to Unknown', async () => {
  const h = harness('{"text":"おはよう！"}', async () => {}, {
    getGreetingContext: async () => { throw new Error('permission unavailable'); },
  });

  await h.api.prepareInitialGreeting();

  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].messages.length, 2);
  const prompt = h.requests[0].messages.map(item => item.content).join("\n");
  assert.match(prompt, /Open application: Unknown/);
  assert.match(prompt, /Open window: Unknown/);
  assert.match(prompt, /System media output: Unknown/);
  assert.deepEqual(h.history, []);
});

test('Electron greeting starts segmented Japanese synthesis before presentation', async () => {
  const h = harness(JSON.stringify({ text: 'おはよう！\nきょうはどう？' }));

  await h.api.prepareInitialGreeting();

  assert.equal(h.requests.length, 1, 'Electron startup should request its greeting');
  assert.equal(h.requests[0].messages.at(-1).role, 'user');
  assert.equal(h.syntheses.length, 2, 'each line should synthesize before startup presentation');
  assert.deepEqual(h.syntheses[0].input, { text: 'おはよう！', speed: 1 });
  assert.equal(h.presentations.length, 0);

  await h.api.startSession();
  assert.equal(h.syntheses.length, 2, 'presentation should reuse the preparation results');
  assert.equal(h.presentations.length, 1);
  assert.equal(h.presentations[0].prepared[0].result instanceof Promise, true);
});

test('malformed JSON recovers its Japanese dialogue without another request', async () => {
  const h = harness("{'text':'せんせい、おはよう！',}");
  assert.equal(await h.api.sendAgentMessage('おはよう'), true);
  assert.equal(h.requests.length, 1);
  assert.equal(h.history.at(-1).text, 'せんせい、おはよう！');
});

test('explicit silence suppresses chat, panel and greeting speech', async () => {
  for (const reply of ['{"reply":false}', '{"react":false,"text":"むし"}', "{'speak':false,'text':'むし'}"]) {
    const h = harness(reply);
    assert.equal(await h.api.sendAgentMessage('こんにちは'), false);
    await h.window.sendEventToAgent('window_drag', 'Dragged');
    await h.api.startSession();
    assert.equal(h.presentations.length, 0);
    assert.equal(h.syntheses.length, 0);
    assert.equal(h.history.some(item => item.role === 'agent'), false);
  }
});

test('after animation waits for real playback completion promise', async () => {
  let finish;
  const h = harness('', () => new Promise(resolve => { finish = resolve; }));
  const execution = h.api.executeAgentCommand({ text: '先生、おはよう！',
    animation: { file: 'wave_fast.vrma', timing: 'after' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.events, []);
  finish();
  await execution;
  assert.deepEqual(h.events, ['animation']);
});

test('command waits for the after-animation completion event before returning to idle', async () => {
  const h = harness('');
  let finishAnimation, notifyWaiting;
  const waiting = new Promise(resolve => { notifyWaiting = resolve; });
  h.window.startSmoothTransition = async () => ({ id: 'clip' });
  h.window.waitForActionEnd = () => {
    notifyWaiting();
    return new Promise(resolve => { finishAnimation = resolve; });
  };
  h.window.loadIdleLoop = async () => h.events.push('idle');
  const execution = h.api.executeAgentCommand({ text: 'おはよう',
    animation: { file: 'wave_fast.vrma', timing: 'after' } });
  await waiting;
  assert.deepEqual(h.events, []);
  finishAnimation(true);
  await execution;
  assert.deepEqual(h.events, ['idle']);
});

test('reply history, during animation and expression are deferred to audio start', async () => {
  const h = harness('');
  let presentation, finish;
  h.window.lipSyncSystem.startSpeaking = (_text, callbacks) => {
    presentation = callbacks;
    return new Promise(resolve => { finish = resolve; });
  };
  h.window.prepareSpeakingAnimation = async () => {
    h.events.push('prepared');
    return () => h.events.push('during-animation');
  };
  h.window.applyFacialExpression = () => h.events.push('expression');
  const execution = h.api.executeAgentCommand({ text: 'おはよう',
    animation: { file: 'wave_fast.vrma', timing: 'during' }, expression: { name: 'shy' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.history, []);
  assert.deepEqual(h.events, []);
  await presentation.beforePlay();
  assert.deepEqual(h.events, ['prepared']);
  assert.deepEqual(h.history, []);
  presentation.onStart();
  assert.deepEqual(h.history, [{ role: 'agent', text: 'おはよう' }]);
  assert.deepEqual(h.events, ['prepared', 'during-animation', 'expression']);
  finish();
  await execution;
});

test('queued command synthesis starts while an earlier command waits for its animation', async () => {
  const h = harness('');
  let finishAnimation, notifyAnimationWait;
  const animationWait = new Promise(resolve => { notifyAnimationWait = resolve; });
  const firstAnimation = new Promise(resolve => { finishAnimation = resolve; });
  h.window.startSmoothTransition = async () => ({ id: 'clip' });
  h.window.waitForActionEnd = () => {
    notifyAnimationWait();
    return firstAnimation;
  };

  const first = h.api.executeAgentCommand({
    text: '一つ目',
    animation: { file: 'wave_fast.vrma', timing: 'after' }
  });
  await animationWait;
  assert.deepEqual(h.syntheses.map(({ input }) => input.text), ['一つ目']);

  const second = h.api.executeAgentCommand({ text: '二つ目' });
  assert.deepEqual(h.syntheses.map(({ input }) => input.text), ['一つ目', '二つ目'],
    'queued voice should synthesize immediately instead of waiting behind animation playback');
  assert.equal(h.presentations.length, 1, 'the queued command should not start presentation before the earlier animation ends');

  finishAnimation(true);
  await Promise.all([first, second]);
  assert.equal(h.presentations.length, 2);
});

test('history reply closing while a prior command plays skips queued speech, history and animation', async () => {
  let finishFirst, open = true;
  const h = harness('{"text":"おはよう！"}', () => new Promise(resolve => { finishFirst = resolve; }));
  const first = h.api.executeAgentCommand({ text: 'こんにちは！' });
  await tick();
  const historyReply = h.api.executeAgentCommand({ text: 'ひらいた！', animation: { file: 'wave_fast.vrma', timing: 'after' } }, { shouldPresent: () => open });
  open = false;
  finishFirst();
  await Promise.all([first, historyReply]);
  assert.deepEqual(h.history.map(message => message.text), ['こんにちは！']);
  assert.equal(h.presentations.length, 1);
  assert.deepEqual(h.events, []);
});


test('greeting is prepared and presented once even when desktop context never resolves', async () => {
  const h = harness('{"text":"おはよう！"}', async () => {}, {
    getGreetingContext: () => new Promise(() => {}),
  });
  const first = h.api.prepareInitialGreeting();
  assert.equal(h.api.prepareInitialGreeting(), first);
  await first;
  assert.match(h.requests[0].messages.at(-1).content, /Open application: Unknown/);
  await Promise.all([h.api.startSession(), h.api.startSession()]);
  assert.equal(h.requests.length, 1);
  assert.equal(h.syntheses.length, 1);
  assert.equal(h.presentations.length, 1);
});

test('phone Send bypasses a stalled greeting request and discards its eventual reply', async () => {
  let releaseGreeting;
  const h = harness((_request, _options, index) => index === 1
    ? new Promise(resolve => { releaseGreeting = resolve; })
    : '{"text":"わかりました"}', async () => {}, null, { browser: true });
  const prepared = h.api.prepareInitialGreeting();
  const greeting = h.api.startSession();
  await tick();
  assert.equal(h.requests.length, 1);
  const sent = h.api.sendAgentMessage('first phone message');
  assert.equal(await Promise.race([sent, new Promise(resolve => setTimeout(() => resolve('blocked'), 250))]), true);
  releaseGreeting('{"text":"おはよう"}');
  await Promise.all([prepared, greeting]);
  assert.deepEqual(h.history.map(item => item.text), ['first phone message', 'わかりました']);
  assert.equal(h.syntheses.length, 1);
  assert.equal(h.window._directAgentRequestPending, false);
});

test('phone Send interrupts greeting playback awaiting audio permission and preserves a typed draft', async () => {
  const h = harness(['{"text":"おはよう"}', '{"text":"わかりました"}'], async () => {}, null, { browser: true });
  const play = h.window.lipSyncSystem.startSpeaking;
  let releaseSpeech, stopped = 0, resets = 0;
  h.window.resetMessagingPanel = () => { resets++; };
  h.window.lipSyncSystem.startSpeaking = (text, presentation) => text === 'おはよう'
    ? new Promise(resolve => { releaseSpeech = resolve; }) : play(text, presentation);
  h.window.lipSyncSystem.stopSpeaking = () => { stopped++; releaseSpeech(); };
  await h.api.prepareInitialGreeting();
  const greeting = h.api.startSession();
  await tick();
  assert.equal(resets, 0, 'startup greeting must not erase a draft');
  assert.equal(await h.api.sendAgentMessage('my first message'), true);
  await greeting;
  assert.equal(stopped, 1);
  assert.deepEqual(h.history.map(item => item.text), ['my first message', 'わかりました']);
  assert.equal(h.syntheses[0].signal.aborted, true);
});

test('failed command cancels unused speech and releases command ownership for the next reply', async () => {
  const h = harness('');
  const active = [];
  h.window.lipSyncSystem.setAgentCommandActive = value => active.push(value);
  h.window.lipSyncSystem.startSpeaking = async () => { throw new Error('playback failed'); };
  await assert.rejects(h.api.executeAgentCommand({ text: 'おはよう' }), /playback failed/);
  assert.equal(h.syntheses[0].signal.aborted, true);
  assert.equal(active.at(-1), false);
  h.window.lipSyncSystem.startSpeaking = async () => {};
  await h.api.executeAgentCommand({ text: 'もういちど' });
  assert.equal(active.at(-1), false);
});

test('real reply path records one HTTP attempt, synthesis and first speech start under one ID', async () => {
  const h = harness(JSON.stringify({ text: 'おはよう！せんせい！' }));
  await h.api.sendAgentMessage('早晨');
  assert.equal(h.requests.length, 1);
  const records = h.window.hikariReplyTimings.getRecords();
  assert.equal(records.length, 1);
  assert.equal(records[0].status, 'completed');
  assert.equal(records[0].httpAttempts, 1);
  assert.equal(records[0].spans.filter(item => item.stage === 'audio_render').length, 2);
  assert.ok(records[0].totalToSpeechMs >= records[0].agentReplyMs);
  assert.ok(records[0].marks.speech_started >= records[0].marks.first_audio_ready);
  assert.equal(records[0].totalToSpeechMs, records[0].marks.speech_started);
  assert.equal(h.window.hikariReplyTimings.exportJSON().includes('早晨'), false);
});

test('only the Japanese script is spoken and chat uses the translation when available', async () => {
  for (const translation of ['  老師，早晨～  ', undefined, ' ', 42, '字'.repeat(501)]) {
    const text = 'せんせい、おはよう～';
    const spoken = [];
    const h = harness(JSON.stringify({ reply: true, text, translation, expression: 'shy' }),
      async line => spoken.push(line));
    await h.api.sendAgentMessage('早晨');
    assert.deepEqual(spoken, [text]);
    assert.equal(h.syntheses.map(item => item.input.text).join(''), text);
    assert.equal(h.history.at(-1).text, translation === '  老師，早晨～  ' ? '老師，早晨～' : text);
  }
});

test('the voice reads the Japanese name while the message keeps the Chinese name', async () => {
  const h = harness('{"reply":true,"text":"小光だよ","translation":"係小光呀"}');
  await h.api.sendAgentMessage('邊個呀？');
  assert.equal(h.syntheses[0].input.text, 'ヒカリだよ');
  assert.equal(h.history.at(-1).text, '係小光呀');
});

test('direct chat overlaps first phrase with generation, reuses it and isolates background reactions', async () => {
  let finish;
  const calls = [];
  const h = harness(null, undefined, null, { provider: 'omlx', directChat(messages, options) {
    calls.push({ messages, options });
    if (calls.length > 1) return { content: '{"reply":false}' };
    options.onDelta('{"text":"はい。つ');
    return new Promise(resolve => { finish = resolve; });
  } });
  const sending = h.api.sendAgentMessage('hello');
  await tick();
  assert.deepEqual(h.syntheses.map(x => x.input.text), ['はい。']);
  assert.equal(h.presentations.length, 0);
  finish({ content: '{"text":"はい。つぎ！"}', usage: { prompt_tokens: 800 } });
  assert.equal(await sending, true);
  assert.deepEqual(h.syntheses.map(x => x.input.text), ['はい。', 'つぎ！']);
  const record = h.window.hikariReplyTimings.getRecords().at(-1);
  assert.equal(record.tokens.prompt_tokens, 800);
  assert.ok(record.marks.first_audio_render_started <= record.marks.agent_ready);
  await h.api.sendAgentMessageRaw('desktop', { requestType: 'awareness' });
  assert.equal(calls[1].messages.length, 2);
  await h.api.sendAgentMessage('next');
  assert.equal(calls[2].messages[1].content, 'hello');
  assert.equal(h.requests.length, 0);
});

test('Codex receives manual and awareness requests, Hermes uses a dedicated session', async () => {
  const calls = [];
  const h = harness('{"text":"できたよ。"}', undefined, null, {
    provider: 'codex', environmentContext: 'PRIVATE WINDOW',
    directChat(messages, { provider }) {
      calls.push({ provider, messages });
      return { content: '{"text":"おはよう。"}' };
    },
  });
  await h.api.sendAgentMessage('hello');
  assert.equal(calls[0].provider, 'codex');
  assert.doesNotMatch(JSON.stringify(calls[0].messages), /PRIVATE WINDOW/);
  await h.api.sendAgentMessageRaw('desktop', { requestType: 'awareness' });
  assert.equal(calls[1].provider, 'codex');
  assert.match(JSON.stringify(calls[1].messages), /PRIVATE WINDOW/);
  assert.equal(await h.api.sendAgentMessage('/agent check my files'), true);
  assert.equal(h.requests[0].headers['X-Hermes-Session-Id'], 'hikari-tasks');
  assert.equal(h.requests[0].messages.at(-1).content, 'check my files');
  assert.equal(h.requests.length, 1);
});

test('silent direct reply cancels speculative speech and saves no history', async () => {
  const h = harness(null, undefined, null, { provider: 'omlx', directChat(messages, { onDelta }) {
    onDelta('{"text":"はい。つ');
    return { content: '{"text":"はい。つぎ","reply":false}' };
  } });
  assert.equal(await h.api.sendAgentMessage('hello'), false);
  assert.ok(h.syntheses[0].signal.aborted);
  assert.equal(h.presentations.length, 0);
  assert.equal(h.storage.has('hikari_recent_turns'), false);
});

test('desktop Telegram profile falls back only before speech and never retries a cancelled turn',async()=>{
  const calls=[];
  const h=harness(null,undefined,null,{provider:'telegram',directChat:async(_,opts)=>{
    calls.push(opts.provider);
    if (opts.provider==='codex') throw Error('offline');
    return {content:'{"text":"おはよう。"}'};
  }});
  await h.api.sendAgentMessage('hello');
  assert.deepEqual(calls,['codex','omlx']);
  const stop=new AbortController();stop.abort();
  await assert.rejects(h.api.sendAgentMessageRaw('hello',{signal:stop.signal}));
  assert.deepEqual(calls,['codex','omlx','codex']);
});

test('desktop Telegram profile rejects malformed dialogue before any speech, not explicit silence',async()=>{
  const calls=[];
  let cloud='{}';
  const h=harness(null,undefined,null,{provider:'telegram',directChat:async(_,opts)=>{
    calls.push(opts.provider);
    return {content:opts.provider==='codex' ? cloud : '{"text":"おはよう。"}'};
  }});
  await h.api.sendAgentMessage('hello');
  cloud='{"reply":false}';
  await h.api.sendAgentMessage('silent');
  assert.deepEqual(calls,['codex','omlx','codex']);
});
