import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTelegramHandler } from '../shared/telegram.js';
import { desktopProfile, profileName, speechSettings, speakWithProfile } from '../shared/voice-profiles.js';
import { createProfileVoice } from '../electron/profile-voice.js';
const storage=()=>({values:new Map(),getItem(k){return this.values.get(k)},setItem(k,v){this.values.set(k,v)}});
const message={chat:{type:'private',id:42},from:{id:42},text:'/agent check'};
const valid={content:JSON.stringify({text:'晚安',jp_script:'[softly] おやすみ。'})};
test('pairs are independent; both model overrides work',()=>{
  const s=storage();
  assert.equal(profileName(s,'vrm'),'vrm');
  assert.equal(profileName(s,'telegram'),'telegram');
  s.setItem('hikari_desktop_profile','telegram');
  s.setItem('hikari_telegram_profile','vrm');
  s.setItem('hikari_fish_model','fish');
  s.setItem('tts_model','bert');
  assert.equal(desktopProfile(s).provider,'codex');
  assert.equal(desktopProfile(s).ttsModel,'fish');
  assert.equal(profileName(s,'telegram'),'vrm');
  assert.equal(speechSettings(s,'vrm').vrmModel,'bert');
});
for(const failure of ['network','bad dialogue'])test('Telegram '+failure+' falls back locally without replaying Hermes',async()=>{
  const s=storage(), calls=[];
  s.setItem('omlx_model','local');s.setItem('codex_model','cloud');
  const handler=createTelegramHandler({owner:'42',storage:s,task:async()=>{calls.push('task');return 'done'},
    chat:async(messages,options)=>{
      calls.push(options.model);
      if(options.provider==='codex'){
        if(failure==='network')throw Error('offline');
        return {content:'{}'};
      }
      return valid;
    }});
  const result=await handler(message,{commit:false});
  assert.equal(result.profile,'vrm');
  assert.deepEqual(calls,['task','cloud','local']);
});
test('selected VRM stays local and never escalates to the cloud on failure',async()=>{
  const s=storage(), calls=[];s.setItem('hikari_telegram_profile','vrm');
  const handler=createTelegramHandler({owner:'42',storage:s,
    chat:async(_,opts)=>{calls.push(opts.provider);throw Error('offline')}});
  await assert.rejects(handler(message,{commit:false}));
  assert.deepEqual(calls,['omlx']);
});
test('a proactive skip or cancellation never triggers a fallback',async()=>{
  const calls=[];
  const handler=createTelegramHandler({owner:'42',storage:storage(),chat:async(_,opts)=>{
    calls.push(opts.provider);
    if(calls.length===1)return {content:'{"skip":true}'};
    throw Object.assign(Error('aborted'),{name:'AbortError'});
  }});
  assert.equal(await handler(null,{proactive:true}),undefined);
  await assert.rejects(handler(message));
  assert.deepEqual(calls,['codex','codex']);
});
test('Fish errors retry only synthesis, removing emotional tags before Style-Bert',async()=>{
  const calls=[];
  const value=await speakWithProfile({text:'[softly] こんにちは。[laughs] またね。',speed:1},
    {profile:'telegram',fishModel:'fish',vrmModel:'style'},async(input,model)=>{
      calls.push([model,input.text]);
      if(model==='fish')throw Error('offline');
      return 'wav';
    });
  assert.equal(value,'wav');
  assert.deepEqual(calls,[['fish','[softly] こんにちは。[laughs] またね。'],['style','こんにちは。 またね。']]);
});
test('native voice uses local aliases and never forwards automatic keys to a custom endpoint',async()=>{
  const sent=[];
  const speak=createProfileVoice({
    read:async path=>JSON.stringify(path.endsWith('model_settings.json')?{models:{fish:{model_alias:'VoiceAlias'}}}:{auth:{api_key:'dummy'}}),
    fetchImpl:async(url,init)=>{sent.push([url,JSON.parse(init.body).model,init.headers.Authorization,init.redirect]);return new Response('error',{status:503})}
  });
  const settings={profile:'vrm',vrmModel:'fish'};
  await assert.rejects(speak({text:'あ',speed:1},settings));
  await assert.rejects(speak({text:'あ',speed:1},{...settings,ttsUrl:'https://example.test'}));
  assert.deepEqual(sent,[['http://127.0.0.1:8000/v1/audio/speech','VoiceAlias','Bearer dummy','error'],
    ['https://example.test/v1/audio/speech','fish',undefined,'error']]);
});
