import test from 'node:test';
import assert from 'node:assert/strict';
import {telegramDialogue} from '../shared/voice-profiles.js';
import {createTelegramHandler, createChannel, authorized, splitReply} from '../shared/telegram.js';
import {rememberTurn,companionMessages} from '../electron/companion.js';
import {telegramTransport} from '../electron/telegram-main.js';
const owner='42';
const msg={chat:{type:'private',id:42},from:{id:42},text:'下一章？'};
const photo={...msg,text:undefined,photo:[{file_id:'id'}],caption:'在哪裏？'};
const store=()=>({items:new Map(),getItem(k){return this.items.get(k)},setItem(k,v){this.items.set(k,v)}});
const wait=async()=>{};
const result={caption:'晚安！明天見。',speech:'[softly] おやすみ。',user:msg.text};
test('reject Han only, repair missing first cue, limit to two, strip stacked cues',()=>{
 const parse=jp_script=>telegramDialogue(JSON.stringify({text:'[softly] 晚安',jp_script}));
 assert.throws(()=>parse('辛苦了'));
 assert.equal(parse('おはよう。[excited] やった！[sad] またね。').speech.match(/\[/g).length,2);
 assert.throws(()=>parse('あ'.repeat(500)));
 assert.equal(splitReply('一！二。三！四！五！六！').length,5);
});
test('filters before getFile and limits downloads to private owner photos',async()=>{
 for (const extra of [{from:{id:0}},{from:{id:42,is_bot:true}},{voice:{}},{document:{}},{text:' '},{chat:{type:'group',id:42}}])
   assert.equal(authorized({...msg,...extra},owner),false);
 const calls=[]; let message={...photo,from:{id:7}};
 const transport=telegramTransport({owner,key:'1:dummy',fetchImpl:async url=>{
   calls.push(url.split('/').pop());
   if(url.endsWith('.jpg'))return new Response(Buffer.from([255,216,255,217]));
   return Response.json({ok:true,result:url.endsWith('getFile')?{file_path:'photos/a.jpg'}:[{message,update_id:1}]});
 }});
 assert.deepEqual(await transport.next(0),{update_id:1});
 assert.deepEqual(calls,['getUpdates']);
 message=photo;
 assert.match((await transport.next(2)).image,/^data:image\/jpeg;base64,/);
});
test('desktop → Telegram photo → restarted desktop shares recent turns and mood without tags or image bytes',async()=>{
 const storage=store();
 rememberTurn(storage,'記住第六章未溫','六章だね',false,'第六章');
 const handle=createTelegramHandler({storage,owner,chat:async(messages,opts)=>{
   assert.equal(opts.provider,'codex');
   assert.match(JSON.stringify(messages),/第六章未溫/);
   assert.equal(messages.at(-1).content[0].text,'在哪裏？');
   assert.equal(messages.at(-1).content[1].type,'image_url');
   return {content:JSON.stringify({text:result.caption,jp_script:result.speech})};
 }});
 const channel=createChannel({storage,wait,generate:()=>handle(photo,{image:'data:image/jpeg;base64,AA',commit:false}),send:async()=> 'sent'});
 await channel.process({update_id:17});
 const restored=store();restored.items=new Map(storage.items);
 const prompt=JSON.stringify(companionMessages(restored,'protocol',{role:'user',content:'你好'},'conversation',''));
 assert.match(prompt,/明天見/);assert.match(prompt,/softly/);assert.doesNotMatch(prompt,/data:image|\[softly\]|jp_script/);
 assert.equal(JSON.parse(restored.getItem('hikari_recent_turns')).length,2);
});
test('persist partial delivery, retry remaining part, suppress replay',async()=>{
 const storage=store(),calls=[];let attempts=0;
 const make=()=>createChannel({storage,wait,generate:async()=>{attempts++;return result},send:async(k,v)=>{
   calls.push(v);return calls.length===2?'retry':'sent';
 }});
 await assert.rejects(make().process({update_id:1}));
 await make().process(null);await make().process({update_id:1});
 assert.deepEqual(calls,['晚安！','明天見。','明天見。',result.speech]);assert.equal(attempts,1);
});
test('recheck proactive idle after generation and each part, accept incoming while busy',async()=>{
 let available=false,generated=0,sent=0;
 const channel=createChannel({storage:store(),wait,idle:()=>available,generate:async()=>{generated++;available=false;return result},send:async()=>{sent++;return 'sent'}});
 await channel.process({proactive:true});assert.equal(generated,0);
 available=true;await channel.process({proactive:true});assert.equal(sent,0);
 await channel.process({update_id:22});assert.equal(sent,3);
});
test('refuse existing webhook or parallel long poll',async()=>{
 let release;
 const bot=telegramTransport({owner,key:'1:dummy',fetchImpl:()=>new Promise(r=>release=r)});
 const pending=bot.next(0);
 await assert.rejects(bot.next(0));
 release(Response.json({ok:true,result:[]}));await pending;
 const start=bot.start(); release(Response.json({ok:true,result:{url:'active'}}));
 await assert.rejects(start);assert.equal(bot.stopped,true);
});

test('owner message waits behind desktop work, queues following desktop turn, and releases phone pose',async()=>{
 const {runPhone}=await import('../electron/telegram-renderer.js');
 const storage=store(), events=[];
 storage.removeItem=k=>storage.items.delete(k);
 const api={
   start:async()=>({owner,proactive:false}),
   next:async offset=>{if(offset) throw Error('stop test');return {update_id:17,message:msg}},
   send:async kind=>{events.push(kind);return 'sent'},stopped:async()=>true
 };
 globalThis.window={addEventListener(){}};
 let queue=Promise.resolve().then(()=>{rememberTurn(storage,'第六章','はい',false);events.push('desktop')});
 try {
  await runPhone({api,storage,enqueue(fn){queue=queue.then(fn);return queue},busy:()=>true,
   setPhone:v=>events.push(v),history:()=>events.push('history'),
   chat:async messages=>{
    assert.match(JSON.stringify(messages),/第六章/);
    return {content:'{"text":"晚安","jp_script":"[softly] おやすみ。"}'};
   }});
  await queue.then(()=>events.push('desktop again'));
  assert.deepEqual(events,['desktop',true,'typing','text','voice','history',false,'desktop again']);
  assert.equal(JSON.parse(storage.getItem('hikari_recent_turns')).length,2);
 } finally {delete globalThis.window}
});
test('sendVoice uses one Opus file and never sends a separate caption or document',async()=>{
 const {existsSync,readFileSync}=await import('node:fs');
 const wav=new URL('../out/telegram.wav',import.meta.url);
 const fixture=Buffer.alloc(3244);
 fixture.write('RIFF');fixture.writeUInt32LE(3236,4);fixture.write('WAVEfmt ',8);
 fixture.writeUInt32LE(16,16);fixture.writeUInt16LE(1,20);fixture.writeUInt16LE(1,22);
 fixture.writeUInt32LE(16000,24);fixture.writeUInt32LE(32000,28);fixture.writeUInt16LE(2,32);
 fixture.writeUInt16LE(16,34);fixture.write('data',36);fixture.writeUInt32LE(3200,40);
 let sent=0;
 const bot=telegramTransport({owner,key:'1:dummy',idle:()=>true,
  voice:{speak:async (input,model)=>{
   assert.equal(model,'Hikari-Fish-Drama-3-MLX');assert.equal(input.text,result.speech);
   return {audio:existsSync(wav)?readFileSync(wav):fixture};
  }},
  fetchImpl:async(url,{body})=>{
   assert.ok(url.endsWith('/sendVoice'));assert.equal(body.get('chat_id'),owner);
   assert.equal(body.get('caption'),null);
   const voice=body.get('voice');
   assert.equal(voice.type,'audio/ogg');assert.ok(Buffer.from(await voice.arrayBuffer()).includes('OpusHead'));
   sent++;return Response.json({ok:true,result:{}});
  }});
 assert.equal(await bot.send('voice',result.speech,false),'sent');assert.equal(sent,1);
});
