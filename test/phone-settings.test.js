import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhoneSettings } from '../electron/phone-settings.js';

function fixture(overrides = {}) {
  let data = { owner:'42', key:'42:dummy', enabled:true, proactive:false };
  const calls = [];
  const phone = createPhoneSettings({
    requireUnlock:true, environment:()=>null, hasSaved:()=>!!data,
    read:()=>{ calls.push('read'); return data; },
    write:value=>{ calls.push('write'); data=value; },
    ...overrides
  });
  return { phone, calls };
}

test('desktop startup and bot retry do not touch saved Telegram credentials', () => {
  const { phone, calls } = fixture();
  assert.ok(phone.status().locked);
  assert.equal(phone.current().enabled, undefined);
  assert.throws(()=>phone.save({ enabled:false }));
  assert.deepEqual(calls, []);
});

test('one deliberate unlock per session, no token exposed to the settings UI', () => {
  const { phone, calls } = fixture();
  const state = phone.unlock();
  assert.deepEqual(state, { owner:'42', enabled:true, proactive:false, locked:false });
  assert.equal(phone.current().key, '42:dummy');
  assert.deepEqual(phone.unlock(), state);
  assert.deepEqual(calls, ['read']);
});

test('cancelling the password dialog does not discard the file or silently retry', () => {
  let count = 0;
  const { phone, calls } = fixture({ read:()=>{ count++; throw Error('denied'); } });
  assert.throws(()=>phone.unlock());
  assert.ok(phone.status().locked);
  assert.equal(phone.current().enabled, undefined);
  assert.equal(count, 1);
  assert.deepEqual(calls, []);
});

test('new credentials can be saved, and a write failure does not enable the bot', () => {
  const { phone, calls } = fixture({ hasSaved:()=>false });
  const input = { owner:'42', key:'42:dummy', enabled:true };
  assert.equal(phone.status().locked, false);
  assert.ok(phone.save(input).enabled);
  assert.deepEqual(calls, ['write']);
  const fail = fixture({ hasSaved:()=>false, write:()=>{ throw Error('denied'); } });
  assert.throws(()=>fail.phone.save(input));
  assert.equal(fail.phone.status().enabled, false);
});

test('explicit environment settings and non-macOS automatic startup are preserved', () => {
  const external = fixture({ environment:()=>({owner:'9',key:'9:dummy',enabled:true}) });
  assert.equal(external.phone.current().owner, '9');
  assert.equal(external.phone.status().locked, false);
  assert.deepEqual(external.calls, []);
  const other = fixture({ requireUnlock:false });
  assert.equal(other.phone.current().enabled, true);
  assert.deepEqual(other.calls, ['read']);
});
