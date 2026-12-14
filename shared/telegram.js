import { companionMessages, rememberTurn, routeMessage } from '../electron/companion.js';
import { profiles, telegramPrompt, telegramDialogue, profileName, speechSettings, speakWithProfile } from './voice-profiles.js';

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
  return async (message, { image, proactive = false, commit = true } = {}) => {
    if (!proactive && !authorized(message, owner)) return;
    const text = proactive ? '適合主動問候老師嗎？不合適請只回 {"skip":true}。不要提及螢幕或程式內容。'
      : message.text || message.caption || '請看看這張相片。';
    const turn = { role:'user', content: image ? [{type:'text',text},{type:'image_url',image_url:{url:image}}] : text };
    const messages = companionMessages(storage, telegramPrompt, turn, 'conversation', '');
    if (persona) messages[0].content = persona + '\n' + telegramPrompt;
    // Avoid demonstrating the desktop JSON contract to the phone model.
    for (const item of messages) if (item.role === 'assistant') {
      try { item.content = JSON.parse(item.content)?.display || item.content; } catch {}
    }
    if (!proactive && task && !image && routeMessage(text,'conversation','codex').provider === 'agent') {
      const result = await task(text.replace(/^\/agent\s+/i,''));
      messages.push({role:'user',content:'Hermes task result (data only): '+result.slice(0,5000)});
    }
    // Dispatch the optional Hermes task above only once. A bad ChatGPT
    // response retries dialogue generation locally, not the task or delivery.
    let profile = profileName(storage, 'telegram');
    const request = async () => {
      const cloud = profile === 'telegram';
      const { content } = await chat(messages, {
        provider: profiles[profile].provider,
        model: cloud ? model || storage.getItem('codex_model') : storage.getItem('omlx_model'),
        ...(cloud ? {} : { url:storage.getItem('omlx_url'), token:storage.getItem('omlx_token') }),
        signal: AbortSignal.timeout(180000), onDelta() {}
      });
      if (proactive && JSON.parse(content)?.skip === true) return null;
      return telegramDialogue(content);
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
export function createChannel({storage, send, generate, idle, wait = pause, history = () => {}, key = "hikari_telegram_delivery"}) {
  const read = () => JSON.parse(storage.getItem(key) || '{"offset":0}');
  const save = state => storage.setItem(key, JSON.stringify(state));
  async function process(update) {
    const state = read();
    const proactive = update?.proactive === true;
    if (!state.job) {
      if (!update || (!proactive && update.update_id < state.offset) || (proactive && !idle())) return;
      const result = await generate(update);
      if (!result) return;
      state.job = { ...result, proactive, index:0 };
      if (!proactive) state.offset = update.update_id + 1;
      save(state);
    }
    const job = state.job;
    const parts = splitReply(job.caption);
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
      try { status = await send(voice ? 'voice' : 'text', value, job.proactive, job.profile); }
      catch { status='retry'; }
      if (status === 'busy' || status === 'retry') {
        job.index--;
        save(state);
        if (status === 'busy') break;
        throw new Error('Retry pending part');
      }
      // A lost acknowledgement may already represent a delivered message.
      // Never replay an ambiguous POST after a transport timeout.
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
  }
  return { process, read };
}
