import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { authorized } from '../shared/telegram.js';
import { profiles } from '../shared/voice-profiles.js';

export function opus(wav) {
  const bin = ['/opt/homebrew/bin/ffmpeg','/usr/local/bin/ffmpeg'].find(existsSync) || 'ffmpeg';
  return new Promise((resolve,reject) => {
    const child = spawn(bin,['-loglevel','error','-i','pipe:0','-ac','1','-c:a','libopus','-b:a','48k','-f','ogg','pipe:1'],
      {timeout:30000,stdio:['pipe','pipe','ignore']});
    const parts = [];
    child.stdout.on('data',b=>parts.push(b));
    child.stdin.on('error',reject);
    child.on('error',reject);
    child.on('close',code=>{
      const data = Buffer.concat(parts);
      if (code || !data.includes('OpusHead')) reject(new Error('Voice encoding failed'));
      else resolve(data);
    });
    child.stdin.end(Buffer.from(wav));
  });
}

export function telegramTransport({ owner, key, voice, idle, fetchImpl=fetch }) {
  if (!/^[1-9]\d*$/.test(owner) || !/^\d+:[\w-]+$/.test(key)) throw Error('Invalid bot settings');
  const base = 'https://api.telegram.org/';
  let stopped = false, polling = false;
  let retryVoice;
  async function api(method, params, timeout=45000) {
    const body = params instanceof FormData ? params : new URLSearchParams(params);
    let result;
    try {
      const response = await fetchImpl(base+'bot'+key+'/'+method,{
        method:'POST',body,redirect:'error',signal:AbortSignal.timeout(timeout)});
      result = await response.json();
    } catch { throw Error('Telegram connection failed'); }
    if (!result.ok) {
      if ([409,401,403].includes(result.error_code)) stopped=true;
      const error = Error('Telegram rejected request');
      error.retry = result.error_code === 429 || result.error_code >= 500;
      error.delay = result.parameters?.retry_after;
      throw error;
    }
    return result.result;
  }
  async function photo(file_id) {
    const {file_path,file_size} = await api('getFile',{file_id});
    const max = 6*1024*1024;
    if (!/^photos\/[\w-]+\.jpe?g$/i.test(file_path) || file_size > max) throw Error('Invalid photo');
    const res = await fetchImpl(base+'file/bot'+key+'/'+file_path,{redirect:'error',signal:AbortSignal.timeout(30000)});
    if (!res.ok) throw Error('Photo unavailable');
    const parts=[]; let length=0;
    for await (const chunk of res.body) {
      if ((length+=chunk.length)>max) throw Error('Oversize photo');
      parts.push(chunk);
    }
    const data=Buffer.concat(parts);
    if (data[0]!==255 || data[1]!==216) throw Error('Invalid JPEG');
    return 'data:image/jpeg;base64,'+data.toString('base64');
  }
  return {
    stop() { stopped=true; retryVoice=undefined; },
    async start() {
      if ((await api('getWebhookInfo',{})).url) { stopped=true; throw Error('Webhook active'); }
      return owner;
    },
    async next(offset) {
      if (polling || stopped || !Number.isSafeInteger(offset) || offset<0) throw Error('Polling unavailable');
      polling=true;
      try {
        const [update]=await api('getUpdates',{offset,limit:1,timeout:25,allowed_updates:'["message"]'});
        if (!update) return null;
        const {update_id,message}=update;
        if (!authorized(message,owner)) return {update_id};
        if (message.photo?.at(-1)?.file_size>6*1024*1024) return {update_id};
        const image=message.photo ? await photo(message.photo.at(-1).file_id) : undefined;
        return {update_id,message,image};
      } finally {polling=false;}
    },
    async send(kind,value,proactive,speech) {
      if (stopped) throw Error('Bot disabled');
      if (kind==='typing') return api('sendChatAction',{chat_id:owner,action:'typing'},5000);
      if (!['voice','text'].includes(kind) || typeof value!=='string' || value.length>4096) throw Error('Invalid delivery');
      const body=new FormData();
      body.set('chat_id',owner);
      const cached=retryVoice;
      retryVoice=undefined;
      let encoded;
      if (kind==='voice') {
        try {
          if (speech?.retry && cached?.value===value) encoded=cached.encoded;
          else {
            const {audio}=await voice.speak({text:value,speed:1},profiles.telegram.ttsModel,speech);
            encoded=await opus(audio);
          }
        } catch (error) {
          return error?.name==='AbortError' || stopped ? 'failed' : 'retry-voice';
        }
        body.set('voice',new Blob([encoded],{type:'audio/ogg'}),'Hikari.ogg');
      } else body.set('text',value);
      if (stopped) return 'failed';
      if (proactive && !idle()) return 'busy';
      try { await api(kind==='voice'?'sendVoice':'sendMessage',body); return 'sent'; }
      catch(error) {
        if (error.retry) {
          if (error.delay) await new Promise(r=>setTimeout(r,Math.min(300,error.delay)*1000));
          if (stopped) return 'failed';
          if (encoded && speech?.canRetry) retryVoice={value,encoded};
          return 'retry';
        }
        if (stopped) return 'failed';
        return 'unknown';
      }
    },
    get stopped(){return stopped;}
  };
}
