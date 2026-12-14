import assert from 'node:assert/strict';
import test from 'node:test';
import { createTouchPolicy, quietWork, workKey } from '../electron/reaction-policy.js';
import { readFileSync } from 'node:fs';
test('rapid touches still change expression but do not queue repeated dialogue', () => {
    const p = createTouchPolicy();
    assert.match(p.touch('head', 0).message, /First touch/);
    p.remember('ふふっ');
    assert.deepEqual(p.touch('arm', 2000), { face: 'surprised' });
    assert.match(p.touch('head', 10000).message, /Repeated touch.*ふふっ/);
    assert.equal(p.touch('head', 25000).message, undefined);
    assert.match(p.touch('head', 71000).message, /First touch/);
});
test('work dedupes across trigger changes and edit markers without silencing other windows', () => {
    const input = {trigger:'typing_session_end',context:{appName:'Editor',windowTitle:'notes * 12'}};
    const recent = [{trigger:input.trigger,workKey:workKey(input),timestamp:0}];
    const change = {trigger:'window_changed',context:{appName:'Editor',windowTitle:'notes 13'}};
    assert.ok(quietWork(change, recent, 0, 250000));
    assert.ok(!quietWork(change, recent, 0, 300000));
    assert.ok(!quietWork({...change,context:{appName:'Other'}}, recent, 0, 100000));
    assert.ok(!quietWork({...input,trigger:'idle_return'}, recent, 0, 50000));
    assert.ok(quietWork(input, [], 0, 119999));
    assert.ok(!quietWork(input, [], 0, 120000));
});
test('Hikari expression presets use existing morph targets and keep all speech presets', () => {
    const data = readFileSync(new URL('../electron/assets/VRM/sample.vrm',import.meta.url));
    const json = JSON.parse(data.subarray(20,20+data.readUInt32LE(12)));
    const groups = json.extensions.VRM.blendShapeMaster.blendShapeGroups;
    for (const preset of ['a','i','u','e','o','blink']) assert.ok(groups.some(g=>g.presetName===preset));
    const added=groups.filter(g=>g.name.startsWith('hikari'));
    assert.equal(added.length,10);
    for (const group of added) for (const {mesh,index,weight} of group.binds) {
        assert.ok(json.meshes[mesh].extras.targetNames[index]);
        assert.ok(weight>0 && weight<=100);
    }
});

import {createGestureSelector} from '../electron/gesture-policy.js';
test('cap pose respects user requests, negation and the motion toggle', () => {
    const choose = createGestureSelector();
    const file = 'idle_pantograph.vrma';
    const run = (message, enabled=true) => choose({text:'うん',animation:{file}}, [file], ()=>enabled, 1, message);
    assert.equal(run('對我眨下眼啦'), null);
    assert.equal(run('唔好做受電弓'), null);
    assert.equal(run('做受電弓啦', false), null);
    assert.equal(run('做受電弓啦').file, file);
});
test('a wink alone suppresses a stray look-around', () => {
    const file = 'react_glance.vrma';
    assert.equal(createGestureSelector()({text:'えっ',animation:{file}}, [file], ()=>true, 0, '對我眨下眼啦'), null);
});
