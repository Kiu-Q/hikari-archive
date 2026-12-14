import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServices } from '../shared/services.js';
import { fetchLocalChat } from '../shared/local-chat.js';
import { readDirectChat } from '../shared/direct-chat.js';
import { telegramTransport } from '../electron/telegram-main.js';
import { createProfileVoice } from '../electron/profile-voice.js';
import { runPhone } from '../electron/telegram-renderer.js';

// Run the shipping preload and main IPC registrations, not a second adapter.
// Only the IPC bus, provider endpoints and clock are test doubles.
function bridge({ botFetch, omlx, codexChat }) {
  const handlers = new Map();
  const ipcRenderer = new EventEmitter();
  const ipcMain = new EventEmitter();
  ipcMain.handle = (name, handler) => handlers.set(name,handler);
  const sender = new EventEmitter();
  sender.mainFrame = {send:(...args)=>ipcRenderer.emit(args[0],{},...args.slice(1))};
  const event = { sender, senderFrame:sender.mainFrame };
  ipcRenderer.invoke = (name,...args)=>handlers.get(name)(event,...structuredClone(args));
  ipcRenderer.send = (name,...args)=>ipcMain.emit(name,event,...args);
  let electronAPI;
  const contextBridge = {exposeInMainWorld:(_,api)=>{electronAPI=api;}};
  const file = name=>readFileSync(new URL('../electron/'+name+'.js',import.meta.url),'utf8');
  vm.runInNewContext(file('preload'), {require:()=>({contextBridge,ipcRenderer})});
  const src=file('main');
  const read=async path=>JSON.stringify(path.endsWith('model_settings.json') ? {models:{
    'my-local-model':{model_alias:'Qwen4'}, 'Hikari-Style-Bert-VITS2-MLX':{model_alias:'HikariTTS0'},
    'Hikari-Fish-Drama-3-MLX':{model_alias:'HikariTTS2'}
  }} : {auth:{api_key:'fixture'}});
  const main = src.slice(src.indexOf('function secureHandler('),src.indexOf('let awarenessService'))+
    src.slice(src.indexOf('const chatRequests ='),src.indexOf('\n});',src.indexOf("ipcMain.on('hermes:cancel-chat'"))+4);
  vm.runInNewContext('let bot;\n'+main,{
    ipcMain, process:{env:{}}, isMainRenderer:()=>true, AbortController, AbortSignal, codexChat,
    phoneSettings:{current:()=>({owner:'42',key:'1:dummy',enabled:true})},
    createProfileVoice:()=>createProfileVoice({fetchImpl:omlx,read}),
    telegramTransport:opts=>telegramTransport({...opts,fetchImpl:botFetch}),
    fetchLocalChat:(messages,opts)=>fetchLocalChat(messages,opts,omlx,read), readDirectChat
  });
  return electronAPI;
}

function audio() {
  const wav=Buffer.alloc(3244);
  wav.write('RIFF');wav.writeUInt32LE(3236,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(3200,40);
  return new Response(wav,{headers:{'content-type':'audio/wav'}});
}

for (const mode of ['cloud error','broken JSON','empty result','Fish error','terminal failure','cancel']) {
  test('Telegram renderer → preload → main → oMLX → Opus → transport: '+mode,{timeout:10000},async()=>{
    const data=new Map(Object.entries({
      hikari_desktop_profile:'vrm',hikari_telegram_profile:'telegram',codex_model:'saved-cloud',
      omlx_model:'my-local-model',tts_model:'HikariTTS0',hikari_fish_model:'HikariTTS2',tts_url:'http://127.0.0.1:8000/v1'
    }));
    const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
    const calls=[],edges=[],posts=[],errors=[],waits=[],history=[];
    let active=false, polled=0, tasks=0, texts=0, voices=0, local=0, confirmed=false;
    const check=(cond,msg)=>{if(!cond)errors.push(msg);};
    const electronAPI=bridge({
      codexChat:async(_,opts)=>{
        calls.push(opts.model);
        check(active,'not holding during cloud request');
        if(mode==='cancel')throw new DOMException('cancelled','AbortError');
        if(mode==='cloud error')throw Error('unavailable');
        if(mode==='broken JSON')return {content:'{"text":1}'};
        if(mode==='empty result')return {content:''};
        if(mode==='terminal failure')return {error:'capacity'};
        return {content:'{"text":"早晨","jp_script":"[softly] おはよう。"}'};
      },
      omlx:async(url,init)=>{
        const payload=JSON.parse(init.body);
        calls.push(payload.model);
        check(active && init.redirect==='error' && init.headers.Authorization==='Bearer fixture','invalid local call');
        if(url.endsWith('/chat/completions')) {
          check(payload.messages[0].content.includes('"translation"') && !payload.messages[0].content.includes('jp_script'),'wrong contract');
          if(++local === 1 || mode==='terminal failure')return Response.json({error:'loading'},{status:503});
          return Response.json({choices:[{message:{content:'{"reply":true,"text":"おはよう。","translation":"早晨"}'}}]});
        }
        check(url==='http://127.0.0.1:8000/v1/audio/speech','wrong speech endpoint');
        if(payload.model==='HikariTTS2')return Response.json({error:'bad alias'});
        check(payload.input==='おはよう。','Fish annotation leaked');
        return audio();
      },
      botFetch:async(url,{body})=>{
        const method=url.split('/').at(-1);
        const ok=result=>Response.json({ok:true,result});
        if(method==='getWebhookInfo')return ok({});
        if(method==='getUpdates'){
          if(polled++){
            check(body.get('offset')==='18','wrong update offset');
            return Response.json({ok:false,error_code:401});
          }
          return ok([{update_id:17,message:{chat:{id:42,type:'private'},from:{id:42},text:'/agent check'}}]);
        }
        check(active,'released before Telegram acknowledgement');
        if(method==='sendChatAction')return ok(true);
        posts.push(method);
        if(method==='sendMessage'){
          check(body.get('text')==='早晨','wrong caption');
          if(!texts++)return Response.json({ok:false,error_code:429});
        } else {
          const bytes=Buffer.from(await body.get('voice').arrayBuffer());
          check(bytes.includes('OpusHead'),'not Opus');
          if(!voices++)return Response.json({ok:false,error_code:503});
          confirmed=true;
        }
        return ok({message_id:1});
      }
    });
    const services=createServices({electronAPI});
    globalThis.window={addEventListener(){}};
    try {
      await runPhone({api:electronAPI.core,storage,enqueue:work=>work(),busy:()=>false,
        task:async()=>{tasks++;return 'complete'},chat:(...args)=>services.directChat(...args),
        setPhone:value=>{active=value;edges.push(value);},
        history:(_,text)=>{check(confirmed,'history before send');history.push(text);},
        wait:async ms=>{check(active,'released during backoff');waits.push(ms);}});
    } finally {delete globalThis.window;services.dispose();}
    assert.deepEqual(errors,[]);
    assert.equal(tasks,1);
    assert.deepEqual(edges,[true,false]);
    assert.equal(polled,2);
    if(mode==='cancel'||mode==='terminal failure') {
      assert.deepEqual(calls,mode==='cancel'?['saved-cloud']:['saved-cloud','Qwen4','Qwen4']);
      assert.deepEqual(posts,[]);assert.deepEqual(history,[]);
    } else {
      assert.deepEqual(calls,mode==='Fish error'?['saved-cloud','HikariTTS2','HikariTTS0']:['saved-cloud','Qwen4','Qwen4','HikariTTS0']);
      assert.equal(waits.filter(n=>n===1000).length,2);
      assert.deepEqual(posts,['sendMessage','sendMessage','sendVoice','sendVoice']);
      assert.deepEqual(history,['早晨']);
    }
  });
}

for (const status of ['retry','unknown']) test('voice '+status+' does not replay accepted text or leave a pending pose', async()=>{
  const data=new Map(), posts=[], edges=[], events=[];
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const api={
    start:async()=>({owner:'42'}),
    stopped:async()=>true,
    next:async offset=>{
      if (offset) throw Error('done');
      return {update_id:17,message:{chat:{id:42,type:'private'},from:{id:42},text:'hi'}};
    },
    send:async kind=>{if(kind!=='typing')posts.push(kind);return kind==='voice'?status:'sent';}
  };
  globalThis.window={addEventListener(){}};
  try {
    await runPhone({api,storage,enqueue:work=>work(),busy:()=>false,wait:async()=>{},
      chat:async()=>({content:'{"text":"晚安","jp_script":"おやすみ。"}'}),
      setPhone:value=>edges.push(value), report:value=>events.push(value)});
  } finally {delete globalThis.window;}
  assert.deepEqual(posts,status==='retry'?['text','voice','voice','voice']:['text','voice']);
  assert.deepEqual(edges,[true,false]);
  assert.match(events[0],/未能/);
  assert.deepEqual(JSON.parse(data.get('hikari_telegram_delivery_42')),{offset:18});
});
