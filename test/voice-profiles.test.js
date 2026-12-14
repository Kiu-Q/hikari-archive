import test from 'node:test';
import assert from 'node:assert/strict';
import { desktopProfile, telegramDialogue, profiles } from '../shared/voice-profiles.js';
import { createTelegramHandler } from '../tools/telegram.mjs';

test('VRM ignores stale chat and TTS settings, preserves explicit manual mode', () => {
  const data = { hikari_provider: 'codex', tts_model: profiles.telegram.ttsModel };
  const storage = { getItem: key => data[key] };
  assert.deepEqual(desktopProfile(storage), { provider: 'omlx', ttsModel: 'Hikari-Style-Bert-VITS2-MLX', ttsUrl: 'http://127.0.0.1:8000' });
  data.hikari_desktop_profile = 'codex';
  assert.equal(desktopProfile(storage).provider, 'codex');
  assert.equal(desktopProfile(storage).ttsModel, data.tts_model);
});

test('Telegram keeps tags in speech and requires private owner, separate ChatGPT prompt and Fish model', async () => {
  const calls = [];
  const handle = createTelegramHandler({ owner: '42', storage: {values:new Map(),getItem(k){return this.values.get(k)},setItem(k,v){this.values.set(k,v)}}, chat: async messages => {
    calls.push(messages);
    assert.match(messages[0].content, /jp_script MUST start/);
    return { content: JSON.stringify({ text: '[softly] 晚安', jp_script: '[softly] おやすみ。[chuckles] またね。' }) };
  }, services: { async synthesize(input, opts) {
    assert.equal(input.text, '[softly] おやすみ。[chuckles] またね。');
    assert.equal(opts.ttsModel, 'Hikari-Fish-Drama-3-MLX');
    return { audio: 'wav' };
  } } });
  const message = { chat: { type: 'private', id: 42 }, from: { id: 42 }, text: '晚安' };
  assert.equal(await handle({ ...message, from: { id: 55 } }), undefined);
  assert.equal(await handle({ ...message, chat: { type: 'group', id: 42 } }), undefined);
  assert.equal(calls.length, 0);
  assert.deepEqual(await handle(message), { caption: '晚安', audio: 'wav' });
  await handle(message);
  assert.equal(calls[1].length, 4);
});

test('Telegram repairs missing or unsupported cues and rejects empty scripts', () => {
  const speak = jp_script => telegramDialogue(JSON.stringify({ text: 'Hi', jp_script })).speech;
  assert.equal(speak('おはよう'), '[calmly] おはよう');
  assert.equal(speak('[weird] おはよう'), '[calmly] おはよう');
  assert.equal(speak('[Softly][laughs] おはよう'), '[softly] おはよう');
  assert.throws(() => speak('[laughs]'));
  assert.throws(() => speak('hello'));
});
