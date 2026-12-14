import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPhoneSettings } from '../electron/phone-settings.js';

const data={owner:'42',key:'42:dummy',enabled:true,proactive:false};
function fixture(t,overrides={}) {
  const root=mkdtempSync(join(tmpdir(),'hikari-settings-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const file=join(root,'telegram.json'),legacy=join(root,'telegram.enc');
  const load=()=>createPhoneSettings({directory:()=>root,environment:()=>null,
    decrypt:()=>{throw Error('No Keychain at launch');},...overrides});
  return {file,legacy,load};
}
test('save once, restart with plaintext owner-only preferences and no token in IPC response',t=>{
  const {file,load}=fixture(t);
  const phone=load();
  assert.equal(phone.status().enabled,false);
  assert.equal(phone.save(data).key,undefined);
  assert.equal(statSync(file).mode&0o777,0o600);
  assert.deepEqual(JSON.parse(readFileSync(file)),data);
  assert.deepEqual(load().current(),data);
  assert.equal(load().save({...data,key:''}).hasKey,true);
  assert.equal(load().current().key,data.key);
});
test('legacy credentials stay untouched until deliberate import; no subsequent decryption',t=>{
  let reads=0;
  const {legacy,load}=fixture(t,{decrypt:()=>{reads++;return JSON.stringify(data);}});
  writeFileSync(legacy,'dummy');
  assert.equal(load().status().canImport,true);
  assert.equal(load().current().enabled,undefined);
  assert.equal(reads,0);
  assert.equal(load().importLegacy().key,undefined);
  assert.equal(load().status().canImport,false);
  assert.throws(()=>load().importLegacy());
  assert.deepEqual(load().current(),data);
  assert.equal(reads,1);
  assert.equal(readFileSync(legacy,'utf8'),'dummy');
});
test('cancelled import is non-destructive and permits re-entry',t=>{
  const {legacy,file,load}=fixture(t);
  writeFileSync(legacy,'dummy');
  assert.throws(()=>load().importLegacy());
  assert.equal(existsSync(file),false);
  assert.throws(()=>load().save({...data,key:'invalid'}));
  load().save(data);
  assert.equal(load().status().canImport,false);
  assert.equal(readFileSync(legacy,'utf8'),'dummy');
});
test('environment-managed credentials never enter preferences or renderer',t=>{
  const {file,load}=fixture(t,{environment:()=>data});
  assert.equal(load().status().managed,true);
  assert.equal(load().status().key,undefined);
  assert.throws(()=>load().save(data));
  assert.equal(existsSync(file),false);
});
