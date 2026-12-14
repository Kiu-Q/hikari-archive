export const profiles = Object.freeze({
  vrm: Object.freeze({ provider: 'omlx', ttsModel: 'Hikari-Style-Bert-VITS2-MLX' }),
  telegram: Object.freeze({ provider: 'codex', ttsModel: 'Hikari-Fish-Drama-3-MLX' }),
});

export const defaultSpeechUrl = 'http://127.0.0.1:8000';

export function profileName(storage, channel) {
  const saved = storage.getItem(channel === 'telegram' ? 'hikari_telegram_profile' : 'hikari_desktop_profile');
  if (saved === 'vrm' || saved === 'telegram') return saved;
  if (saved === 'omlx') return 'vrm';
  if (saved === 'codex') return 'telegram';
  return channel === 'telegram' ? 'telegram' : 'vrm';
}

export function speechSettings(storage, profile) {
  const style = storage.getItem('tts_model')?.trim();
  const vrmModel = style && ![profiles.telegram.ttsModel, 'HikariTTS2'].includes(style) ? style : profiles.vrm.ttsModel;
  return {
    profile, vrmModel,
    fishModel: storage.getItem('hikari_fish_model')?.trim() || profiles.telegram.ttsModel,
    ttsUrl: storage.getItem('tts_url')?.trim() || defaultSpeechUrl,
    ttsToken: storage.getItem('tts_token') || undefined,
  };
}

export function desktopProfile(storage) {
  const mode = storage.getItem('hikari_desktop_profile');
  if (['codex','hermes','omlx'].includes(mode)) {
    return { provider: mode, ttsModel: storage.getItem('tts_model'), ttsUrl: storage.getItem('tts_url') };
  }
  const profile = profileName(storage, 'vrm');
  const { ttsUrl, vrmModel, fishModel } = speechSettings(storage, profile);
  return { provider: profiles[profile].provider, ttsModel: profile === 'telegram' ? fishModel : vrmModel, ttsUrl };
}

// Retry synthesis only, before any audio is played or posted. Never send a
// Fish emotion annotation to Style-Bert where it would be read aloud.
export async function speakWithProfile(input, options, synthesize) {
  const style = () => synthesize({ ...input, text: input.text.replace(/\[[a-z ]+\]/gi, '').trim() },
    options.vrmModel || profiles.vrm.ttsModel);
  if (options.profile !== 'telegram') return style();
  try {
    const result = await synthesize(input, options.fishModel || profiles.telegram.ttsModel);
    if (!result || result.error || (typeof result === 'object' && (!result.audio || result.audio.byteLength === 0))) {
      throw Error('Empty Fish response');
    }
    return result;
  }
  catch (error) {
    if (error?.name === 'AbortError' || options.signal?.aborted) throw error;
    return style();
  }
}

// The local model is primed for the desktop schema, not Fish annotations.
// Keep its normal Japanese-first field order, with the caption in the user's language.
export const localPhonePrompt = [
  'Reply with one JSON object only. No markdown or voice tags.',
  'First write "text" in natural spoken Japanese with kana (max 450 characters).',
  'Then write "translation", the same reply in the language the user used.',
  'Example: {"text":"おつかれさま。","translation":"辛苦了。"}',
].join('\n');

export function phoneDialogue(content, profile, proactive) {
  if (typeof content !== 'string') throw Error('Empty provider reply');
  const raw = content.trim().replace(/^```(?:json)?\s*([\s\S]+?)\s*```$/i, '$1');
  const value = JSON.parse(raw);
  if (!value || value.error || value.ok === false) throw Error('Provider error');
  if (proactive && (value.skip === true || value.reply === false)) return null;
  if (value.reply === false || value.skip === true) throw Error('Missing dialogue');
  if (profile === 'vrm' && !value.jp_script) {
    const { text, translation } = value;
    return telegramDialogue(JSON.stringify({ text:translation || text, jp_script:text }));
  }
  return telegramDialogue(raw);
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
