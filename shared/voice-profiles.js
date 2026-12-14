export const profiles = Object.freeze({
  vrm: Object.freeze({ provider: 'omlx', ttsModel: 'Hikari-Style-Bert-VITS2-MLX' }),
  telegram: Object.freeze({ provider: 'codex', ttsModel: 'Hikari-Fish-Drama-3-MLX' }),
});

export const defaultSpeechUrl = 'http://127.0.0.1:8000';

export function desktopProfile(storage) {
  // Keep manual settings available, but don't inherit a stale cloud or Fish selection.
  const saved = storage.getItem('hikari_provider');
  const mode = storage.getItem('hikari_desktop_profile') ||
    (!saved && storage.getItem('tts_model') ? 'omlx' : 'vrm');
  if (mode === 'codex' || mode === 'hermes' || mode === 'omlx') {
    return { provider: mode, ttsModel: storage.getItem('tts_model'), ttsUrl: storage.getItem('tts_url') };
  }
  return { ...profiles.vrm, ttsUrl: storage.getItem('tts_url')?.trim() || defaultSpeechUrl };
}

const tags = ['softly', 'warmly', 'calmly', 'excited', 'playfully', 'sad', 'surprised',
  'whispering', 'hesitates', 'chuckles', 'laughs', 'sighs', 'gasps', 'nervous laugh'];

export const telegramPrompt = [
  'Return only JSON with "text" (untagged written reply in the user’s language) and "jp_script" (the same meaning in natural spoken Japanese).',
  'Every jp_script MUST start with one Fish Drama voice tag. Choose the tone that fits the situation and Hikari’s feelings.',
  'Use only: ' + tags.map(tag => '[' + tag + ']').join(', ') + '.',
  'Place a second tag immediately before a genuine emotional change only. Never stack tags. Keep reactions subtle, vary delivery, avoid forced laughter.',
  'Use short conversational phrases, Japanese punctuation and kana for ambiguous readings. No stage directions or speaker names. Limit jp_script to 450 characters.',
  'Example: {"text":"辛苦了，先休息一下吧。","jp_script":"[softly] おつかれさま。ちょっと休もうか。"}',
].join('\n');

export function telegramDialogue(content) {
  const { text, jp_script } = JSON.parse(content);
  if (typeof text !== 'string' || typeof jp_script !== 'string') throw new Error('Missing Telegram dialogue');
  const caption = text.replace(/\[[^\]]*\]/g, '').trim();
  const first = /^\[([^\]]+)\]/.exec(jp_script.trim())?.[1].trim().toLowerCase();
  let count = tags.includes(first) ? 0 : 1;
  const script = jp_script.trim().replace(/\[([^\]]*)\]/g, (_, raw) => {
    const tag = raw.trim().toLowerCase();
    if (!tags.includes(tag) || count >= 2) return '';
    count++;
    return '[' + tag + ']';
  }).trim().replace(/(\[[a-z ]+\])\s*\[[a-z ]+\]/g, '$1').replace(/\[[a-z ]+\]$/, '').trim();
  const speech = script.startsWith('[') ? script : '[calmly] ' + script;
  if (!caption || /[\[\]{}]/.test(caption) || caption.length > 1024 || !/[ぁ-んァ-ヶ]/u.test(script) ||
      /[\[\]<>]/.test(script.replace(/\[[a-z ]+\]/g, '')) || [...speech].length > 500) {
    throw new Error('Invalid Telegram dialogue');
  }
  return { caption, speech };
}
