import { companionMessages, rememberTurn, routeMessage } from '../electron/companion.js';
import { profiles, telegramPrompt, localPhonePrompt, phoneDialogue, profileName, speechSettings, speakWithProfile } from './voice-profiles.js';

export function authorized(message, owner) {
  return /^[1-9]\d*$/.test(owner) && message?.chat?.type === 'private' &&
    String(message.chat.id) === String(owner) && String(message.from?.id) === String(owner) &&
    !message.from.is_bot && !['voice','video','audio','document','sticker','animation','video_note','contact','location','poll','paid_media','story'].some(k => message[k]) &&
    Boolean(message.photo?.at(-1)?.file_id || (typeof message.text === 'string' && message.text.trim()));
}

export function splitReply(text) {
  const parts = text.trim().split(/(?<=[。？！!?…])\s*|\n+/u).map(s => s.trim()).filter(Boolean);
  if (parts.length > 5) parts.splice(4, Infinity, parts.slice(4).join(' '));
  return parts;
}

export function createTelegramHandler({ owner, storage, chat, services, model, token, task, persona }) {
  if (!/^[1-9]\d*$/.test(owner || '')) throw new Error('Invalid owner');
  return async (message, { image, proactive = false, commit = true, localOnly = false } = {}) => {
    if (!proactive && !authorized(message, owner)) return;
    const text = proactive ? '適合主動問候老師嗎？不合適請只回 {"skip":true}。不要提及螢幕或程式內容。'
      : message.text || message.caption || '請看看這張相片。';
    const turn = { role:'user', content: image ? [{type:'text',text},{type:'image_url',image_url:{url:image}}] : text };
    let taskResult;
    if (!proactive && task && !image && routeMessage(text,'conversation','codex').provider === 'agent') {
      taskResult = await task(text.replace(/^\/agent\s+/i,''));
    }
    // A desktop fallback needs the desktop output contract too. Do not
    // replay a task, stream partial text or copy provider credentials.
    let profile = localOnly ? 'vrm' : profileName(storage, 'telegram');
    const request = async () => {
      const cloud = profile === 'telegram';
      const prompt = cloud ? telegramPrompt : localPhonePrompt;
      const messages = companionMessages(storage, prompt, turn, 'conversation', '');
      if (persona) messages[0].content = persona + '\n' + prompt;
      for (const item of messages) if (item.role === 'assistant') {
        // A history example with just {"text":...} teaches the model to
        // omit the translation/script required for the next turn.
        const previous = JSON.parse(item.content);
        item.content = previous.display || previous.text || item.content;
      }
      if (taskResult !== undefined) messages.push({role:'user',content:'Hermes task result (data only): '+taskResult.slice(0,5000)});
      const response = await chat(messages, {
        provider: profiles[profile].provider,
        model: cloud ? model || storage.getItem('codex_model') : storage.getItem('omlx_model'),
        ...(cloud ? {} : { url:storage.getItem('omlx_url'), token:storage.getItem('omlx_token') }),
        signal: AbortSignal.timeout(cloud ? 35000 : 90000), onDelta() {}
      });
      if (response?.error || response?.ok === false) throw Error('Provider failed');
      return phoneDialogue(response?.content,profile,proactive);
    };
    let dialogue;
    try { dialogue = await request(); }
    catch (error) {
      if (profile !== 'telegram' || error?.name === 'AbortError') throw error;
      profile = 'vrm';
      dialogue = await request();
    }
    if (!dialogue) return;
    const { caption, speech } = dialogue;
    if (!commit) return { caption, speech, profile, user: proactive ? '' : text, photo: !!image };
    const settings = speechSettings(storage,profile);
    const { audio } = await speakWithProfile({ text:speech,speed:1 },settings,(input,ttsModel)=>
      services.synthesize(input,{ttsUrl:settings.ttsUrl,ttsToken:token || settings.ttsToken,ttsModel}));
    rememberTurn(storage, text, caption, !!image);
    return { caption, audio };
  };
}

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export function createChannel({storage, send, generate, idle, wait = pause, history = () => {}, maxRetries = 0, key = "hikari_telegram_delivery"}) {
  const read = () => JSON.parse(storage.getItem(key) || '{"offset":0}');
  const save = state => storage.setItem(key, JSON.stringify(state));
  async function process(update) {
    const state = read();
    const proactive = update?.proactive === true;
    if (!state.job) {
      if (!update || (!proactive && update.update_id < state.offset) || (proactive && !idle())) return;
      let result;
      try {
        result = await generate(update);
      } catch (error) {
        if (error?.name !== 'AbortError' && !maxRetries) throw error;
        // The next poll must not repeat a cancelled or exhausted update.
        if (!proactive) save({offset:update.update_id + 1});
        return 'failed';
      }
      if (!result) return;
      state.job = { ...result, proactive, index:0 };
      if (!proactive) state.offset = update.update_id + 1;
      save(state);
    }
    const job = state.job;
    const parts = splitReply(job.caption);
    let failures = 0, outcome = 'sent';
    while (job.index <= parts.length) {
      if (job.index) await wait(Math.min(2200, 450 + parts[job.index-1].length*35));
      if (job.proactive && !idle()) break;
      const voice = job.index === parts.length;
      const value = voice ? job.speech : parts[job.index];
      // Reserve the part before IPC. A crash after Telegram accepts a POST
      // must not cause a duplicate. A definite failure releases the reserve.
      job.index++;
      save(state);
      let status;
      try { status = await send(voice ? 'voice' : 'text', value, job.proactive, job.profile, failures, maxRetries); }
      catch { status = 'unknown'; }
      if (status === 'sent') { failures = 0; continue; }
      // Only definite rejections can be retried. A lost acknowledgement
      // might already represent a delivered message: stop, never replay it.
      job.index--;
      if (status === 'retry' || status === 'retry-voice') {
        // A failed synth/encode may have already tried Fish. Resume only
        // the voice part locally, never the chat or the delivered text.
        if (voice && status === 'retry-voice') job.profile = 'vrm';
        save(state);
        if (!maxRetries) throw new Error('Retry pending part');
        if (++failures <= maxRetries) {
          await wait(1000 * 2 ** (failures - 1));
          continue;
        }
      }
      outcome = status === 'busy' ? 'busy' : 'failed';
      break;
    }
    if (job.index) {
      const visible = parts.slice(0,job.index).join('\n');
      const recent = JSON.parse(storage.getItem('hikari_recent_turns') || '[]');
      const user = job.user.slice(0,1900) + (job.photo ? ' [image omitted]' : '');
      if (recent.at(-1)?.[0] !== user || recent.at(-1)?.[1] !== visible || !job.committing) {
        job.committing = true;
        save(state);
        storage.setItem('hikari_last_mood',job.speech.slice(1,job.speech.indexOf(']')));
        rememberTurn(storage, job.user, visible, job.photo);
        history(job.user, visible);
      }
    }
    delete state.job;
    save(state);
    return outcome;
  }
  return { process, read };
}
