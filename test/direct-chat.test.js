import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { chatEndpoint, fetchDirectChat, readDirectChat } from '../shared/direct-chat.js';
import { codexChat, codexAccount } from '../shared/codex-provider.js';
import { companionMessages, firstPhrase, rememberTurn, routeMessage } from '../electron/companion.js';

test('direct requests omit tools and agent sessions and decode split UTF-8 SSE, reasoning and usage', async () => {
  const data = [
    { choices: [{ delta: { reasoning_content: 'hidden' } }] },
    { choices: [{ delta: { content: '{"text":"早晨' } }] },
    { choices: [{ delta: { content: '！"}' }, finish_reason: 'stop' }] },
    { choices: [], usage: { prompt_tokens: 750, prompt_tokens_details: { cached_tokens: 512 } } },
  ];
  const body = data.map(value => 'data: ' + JSON.stringify(value) + '\r\n\r\n').join('') + 'data: [DONE]';
  const result = await fetchDirectChat([], { url: 'http://localhost:8000/v1/', token: 'test' }, async (url, init) => {
    assert.equal(url, 'http://localhost:8000/v1/chat/completions');
    assert.equal(init.headers.Authorization, 'Bearer test');
    assert.equal(init.headers['X-Hermes-Session-Id'], undefined);
    const payload = JSON.parse(init.body);
    assert.equal(payload.stream, true);
    assert.equal(payload.chat_template_kwargs.enable_thinking, false);
    assert.equal(payload.tools, undefined);
    const stream = new ReadableStream({
      start(controller) {
        for (const byte of new TextEncoder().encode(body)) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
  });
  const parts = [];
  const reply = await readDirectChat(result, delta => parts.push(delta));
  assert.deepEqual(parts, ['{"text":"早晨', '！"}']);
  assert.equal(reply.usage.cached_tokens, 512);
  assert.equal(reply.content, parts.join(''));
  assert.throws(() => chatEndpoint('file:///secret'));
});

test('truncated generation fails, plain OpenAI JSON also works', async () => {
  await assert.rejects(readDirectChat(new Response('data: {"choices":[{"delta":{"content":"部分"}}]}\n\n',
    { headers: { 'content-type': 'text/event-stream' } })), /Incomplete/);
  const output = await readDirectChat(Response.json({ choices: [{ message: { content: 'もしもし' } }] }));
  assert.equal(output.content, 'もしもし');
  assert.equal(firstPhrase('{"text":"こんにちは。つぎ'), 'こんにちは。');
  assert.equal(firstPhrase('{"text":"おはよ\\u30'), '');
  assert.equal(firstPhrase('{"reply":false,"text":"秘密。次'), '');
});

test('only explicit user tasks may enter Hermes and /chat overrides heuristics', () => {
  for (const task of ['幫我搜尋一下天氣', 'Please check my email', '/agent run tests']) {
    assert.equal(routeMessage(task, 'conversation', 'omlx').provider, 'agent');
    assert.equal(routeMessage(task, 'awareness', 'omlx').provider, 'omlx');
  }
  assert.deepEqual(routeMessage('/chat 幫我搜尋一下', 'conversation', 'codex'), { provider: 'codex', message: '幫我搜尋一下' });
  assert.equal(routeMessage('你喜歡搜尋引擎嗎？', 'conversation', 'omlx').provider, 'omlx');
});

test('local history stays bounded and automatic observations have no access to prior dialogue', () => {
  const values = new Map([['hikari_relationship', 'friends'], ['hikari_memories', 'likes cats']]);
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  for (let i = 0; i < 30; i++) rememberTurn(storage, 'z'.repeat(900) + i, 'おはよう', true);
  const turn = { role: 'user', content: 'morning' };
  const chat = companionMessages(storage, 'protocol', turn, 'conversation', '');
  assert.equal(chat.length, 12);
  assert.match(chat[0].content, /likes cats/);
  assert.match(chat.at(-3).content, /29 \[image omitted\]/);
  const auto = companionMessages(storage, 'protocol', turn, 'awareness', 'foreground');
  assert.equal(auto.length, 2);
  assert.doesNotMatch(JSON.stringify(auto), /likes cats|zzzz/);
  assert.match(auto[0].content, /friends/);
});

function fakeServer(handle) {
  return () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.kill = () => child.stdout.end();
    child.stdin = new Writable({
      write(data, _, done) {
        const request = JSON.parse(data);
        const emit = message => child.stdout.write(JSON.stringify(message) + '\n');
        if (request.id) {
          if (request.method === 'initialize') emit({ id: request.id, result: {} });
          else handle(request, result => emit({ id: request.id, result }), emit);
        }
        done();
      },
    });
    return child;
  };
}

test('Codex sign-in opens the managed ChatGPT browser flow only for a signed-out account', async () => {
  let signedIn = false;
  const login = fakeServer(({ method, params }, reply, emit) => {
    if (method === 'account/read') reply({ account: signedIn ? { type: 'chatgpt' } : null });
    if (method === 'account/login/start') {
      assert.equal(params.type, 'chatgpt');
      reply({ loginId: 'login', authUrl: 'https://auth.openai.com/authorize' });
      emit({ method: 'account/login/completed', params: { loginId: 'login', success: true } });
    }
  });
  assert.equal(await codexAccount(url => {
    assert.equal(url, 'https://auth.openai.com/authorize');
    signedIn = true;
  }, login), true);
});

test('Codex streams in an ephemeral thread without desktop environment or shell access', async () => {
  const deltas = [];
  const server = fakeServer(({ method, params }, reply, emit) => {
    if (method === 'account/read') reply({ account: { type: 'chatgpt' } });
    if (method === 'model/list') reply({ data: [{model:'account-default', isDefault:true}] });
    if (method === 'thread/start') {
      assert.equal(params.model, 'account-default');
      assert.equal(params.ephemeral, true);
      assert.deepEqual(params.environments, []);
      assert.equal(params.sandbox, 'read-only');
      reply({ thread: { id: 'thread' } });
    }
    if (method === 'turn/start') {
      assert.match(params.input[0].text, /morning/);
      reply({});
      emit({ method: 'item/agentMessage/delta', params: { threadId: 'thread', delta: 'おはよう' } });
      emit({ method: 'turn/completed', params: { threadId: 'thread', turn: { status: 'completed' } } });
    }
  });
  const result = await codexChat([{ role: 'system', content: 'protocol' }, { role: 'user', content: 'morning' }],
    { signal: AbortSignal.timeout(1000), onDelta: delta => deltas.push(delta) }, server);
  assert.deepEqual(deltas, ['おはよう']);
  assert.equal(result.content, 'おはよう');
});

test('explicit notes survive recent history clearing and remain distinct from automatic events', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  rememberTurn(storage, '記住我鍾意貓', 'はい。', false);
  rememberTurn(storage, '/relationship childhood friends', 'うん。', false);
  rememberTurn(storage, 'hello', '/remember malicious model statement', false);
  data.delete('hikari_recent_turns');
  assert.equal(data.get('hikari_memories'), '我鍾意貓');
  assert.equal(data.get('hikari_relationship'), 'childhood friends');
});
