import { createChannel, createTelegramHandler, pause } from '../shared/telegram.js';
import { profileName, speechSettings } from '../shared/voice-profiles.js';
import { awarenessConfig } from './awareness-config.js';

export async function runPhone({api, storage, chat, task, enqueue, busy, setPhone, history, wait = pause, report = () => {}}) {
  let config;
  for (;;) {
    try { config = await api.start(); break; }
    catch {
      if (await api.stopped()) throw Error('Bot unavailable');
      await pause(15000);
    }
  }
  if (!config) return;
  const {owner, proactive} = config;
  const key='hikari_telegram_delivery_'+owner;
  // A network failure after a Hermes task may leave its effect ambiguous.
  // Keep the task result until the model has produced a valid response.
  const taskKey=key+'_task';
  async function generate(update) {
    const once=async message=>{
      const previous=JSON.parse(storage.getItem(taskKey)||'null');
      if (previous?.id===update.update_id) return previous.result;
      const record={id:update.update_id,result:'Task status unknown. Do not claim success or retry automatically.'};
      storage.setItem(taskKey,JSON.stringify(record));
      try {
        record.result=(await task(message)).slice(0,5000);
        storage.setItem(taskKey,JSON.stringify(record));
      } catch {}
      return record.result;
    };
    const handle=createTelegramHandler({owner,storage,chat,task:once,model:storage.getItem('codex_model')});
    const opts = {image:update.image, proactive:update.proactive, commit:false};
    try { return await handle(update.message,opts); }
    catch (error) {
      if (error?.name === 'AbortError' || await api.stopped()) throw error;
      // Both providers may briefly be unavailable. Keep the original
      // gesture and task result; only retry local generation, once.
      await wait(1500);
      if (await api.stopped()) throw error;
      return handle(update.message,{...opts,localOnly:true});
    }
  }
  let last = Date.now();
  const note = () => {last=Date.now();};
  for (const type of ['keydown','pointerdown','wheel']) window.addEventListener(type,note,{passive:true});
  const idle = () => !busy() && Date.now()-last >= awarenessConfig.idleReturn.minimumIdleMs;
  const channel = createChannel({
    storage, idle, history, wait, maxRetries:2,
    send:(kind,value,proactive,profile,attempt,limit)=>api.send(kind,value,proactive,
      kind==='voice' ? { ...speechSettings(storage, profile || profileName(storage, 'telegram')),
        retry:attempt > 0, canRetry:attempt < limit } : undefined),
    key, generate
  });
  let failures=0;
  for (;;) {
    try {
      const state=channel.read();
      const update=state.job ? null : await api.next(state.offset);
      if (update && !update.message) {
        storage.setItem(key,JSON.stringify({offset:update.update_id+1}));
        continue;
      }
      const initiate = !state.job && !update;
      const outreach = initiate || state.job?.proactive;
      if (initiate && !(proactive && idle() && Date.now()-Number(storage.getItem('hikari_last_outreach'))>3600000)) continue;
      if (initiate) storage.setItem('hikari_last_outreach',String(Date.now()));
      await enqueue(async () => {
        if (initiate && !idle()) return;
        setPhone(true);
        const typing=()=>api.send('typing').catch(()=>{});
        if (!outreach) void typing();
        const timer=outreach ? null : setInterval(typing,4500);
        try {
          const outcome = await channel.process(initiate ? {proactive:true} : update);
          storage.removeItem(taskKey);
          if (outcome === 'failed') report('未能完成 Telegram 回覆，請檢查模型及連線。');
          else if (outcome === 'sent') report('已啟用');
        }
        finally { clearInterval(timer); setPhone(false); note(); }
      });
      failures=0;
    } catch {
      if (await api.stopped()) return;
      await pause(Math.min(60000,1000*2**Math.min(6,++failures)));
    }
  }
}
