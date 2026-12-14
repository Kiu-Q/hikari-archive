import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { delimiter, dirname } from 'node:path';
import { createInterface } from 'node:readline';

function codexExecutable() {
  return process.env.HIKARI_CODEX_BIN || ['/opt/homebrew/bin/codex', '/usr/local/bin/codex']
    .find(file => existsSync(file)) || 'codex';
}

function codexEnvironment() {
  const executable = codexExecutable();
  // npm's Codex wrapper uses /usr/bin/env node. Local builds may have a
  // working keg-only Node 24 alongside a stale unversioned Homebrew node.
  const node24 = ['/opt/homebrew/opt/node@24/bin', '/usr/local/opt/node@24/bin']
    .find(path => existsSync(join(path, 'node')));
  const paths = [node24 || '', executable.includes('/') ? dirname(executable) : '', '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH || ''];
  return { ...process.env, PATH: [...new Set(paths.filter(Boolean))].join(delimiter) };
}

// One stdio connection per operation. Codex owns login, token refresh and storage.
// Closing the process also terminates its ephemeral conversation on cancellation.
async function runCodex(operation, signal, launch = spawn) {
  signal.throwIfAborted();
  const cwd = await mkdtemp(join(tmpdir(), 'hikari-codex-'));
  try {
    signal.throwIfAborted();
    const child = launch(codexExecutable(), [
      'app-server', '--stdio', '--disable', 'shell_tool', '--disable', 'apps',
      '--disable', 'hooks', '-c', 'web_search="disabled"', '-c', 'project_doc_max_bytes=0',
    ], { cwd, env: codexEnvironment(), stdio: ['pipe', 'pipe', 'ignore'] });
    const lines = createInterface({ input: child.stdout });
    const stop = () => { lines.close(); child.kill(); };
    let unavailableMessage = 'Could not start Codex App Server. Check the CLI and its data directory permissions.';
    const unavailable = () => {
      unavailableMessage = 'Codex CLI unavailable. Install or update the CLI.';
      lines.close();
    };
    child.once('error', unavailable);
    child.stdin.on('error', unavailable);
    signal.addEventListener('abort', stop, { once: true });
    try {
      const iterator = lines[Symbol.asyncIterator]();
      let id = 0;
      function write(message) {
        child.stdin.write(JSON.stringify(message) + '\n');
      }
      async function next() {
        signal.throwIfAborted();
        const line = await iterator.next();
        signal.throwIfAborted();
        if (line.done) throw new Error(unavailableMessage);
        const message = JSON.parse(line.value);
        if (message.method && message.id != null) throw new Error('Codex requested an unsupported operation');
        return message;
      }
      async function request(method, params) {
        write({ id: ++id, method, params });
        while (true) {
          const message = await next();
          if (message.id !== id) continue;
          if (message.error) throw new Error('Codex failed at ' + method + ' — check your login and model');
          return message.result;
        }
      }
      await request('initialize', {
        clientInfo: { name: 'hikari_archive', title: 'Hikari Archive', version: '1.0.0' },
        capabilities: { experimentalApi: true },
      });
      write({ method: 'initialized', params: {} });
      return await operation({ request, next, cwd });
    } finally {
      signal.removeEventListener('abort', stop);
      stop();
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

async function signedIn(request) {
  const { account } = await request('account/read', { refreshToken: false });
  return account?.type === 'chatgpt';
}

export function codexLoginStatus() {
  return new Promise((resolve, reject) => {
    execFile(codexExecutable(), ['login', 'status'], { timeout: 10000, env: codexEnvironment() }, (error, stdout, stderr) => {
      if (error && error.code !== 1) return reject(new Error('Codex CLI unavailable'));
      resolve(!error && /logged in using chatgpt/i.test(stdout + stderr));
    });
  });
}

export async function codexAccount(openBrowser, launch) {
  if (!launch) {
    const connected = await codexLoginStatus();
    if (!openBrowser || connected) return connected;
  }
  return runCodex(async ({ request, next }) => {
    if (await signedIn(request)) return true;
    if (!openBrowser) return false;
    const { loginId, authUrl } = await request('account/login/start', { type: 'chatgpt' });
    const url = new URL(authUrl);
    if (url.origin !== 'https://auth.openai.com') throw new Error('Unexpected Codex login URL');
    await openBrowser(url.href);
    while (true) {
      const { method, params } = await next();
      if (method === 'account/login/completed' && params.loginId === loginId) {
        return params.success && await signedIn(request);
      }
    }
  }, AbortSignal.timeout(openBrowser ? 180_000 : 12_000), launch);
}

export function codexChat(messages, { model, signal, onDelta }, launch) {
  return runCodex(async ({ request, next, cwd }) => {
    if (!await signedIn(request)) throw new Error('Sign in to ChatGPT in Settings → Connection');
    const [system, ...turns] = messages;
    if (system?.role !== 'system' || typeof system.content !== 'string' || !turns.length) {
      throw new Error('Invalid Codex conversation');
    }
    let selected = model?.trim();
    if (!selected) {
      const { data } = await request('model/list', { limit: 50 });
      selected = data?.find(item => item.isDefault)?.model || data?.find(item => !item.hidden)?.model;
      if (!selected) throw new Error('No ChatGPT model available for this account');
    }
    const { thread } = await request('thread/start', {
      cwd, ephemeral: true, model: selected, modelProvider: 'openai',
      sandbox: 'read-only', approvalPolicy: 'never', environments: [], selectedCapabilityRoots: [],
      baseInstructions: 'Respond only with the requested dialogue JSON. Never use tools or access files.',
      developerInstructions: system.content,
    });
    const input = [];
    for (const { role, content } of turns) {
      const parts = typeof content === 'string' ? [{ type: 'text', text: content }] : content;
      for (const part of parts) {
        if (part.type === 'image_url') input.push({ type: 'image', url: part.image_url.url });
        else input.push({ type: 'text', text: role + '\n' + part.text + '\n' });
      }
    }
    await request('turn/start', { threadId: thread.id, input, effort: 'low', environments: [] });
    let content = '';
    while (true) {
      const { method, params } = await next();
      if (params?.threadId !== thread.id) continue;
      if (method === 'item/agentMessage/delta') {
        if (content.length + params.delta.length > 32_768) throw new Error('Codex reply too large');
        content += params.delta;
        onDelta?.(params.delta);
      }
      if (method === 'item/completed' && params.item.type === 'agentMessage') content = params.item.text;
      if (method === 'turn/completed') {
        if (params.turn.status !== 'completed' || !content.trim()) throw new Error('Codex reply failed. Check your connection, model and usage.');
        return { content };
      }
    }
  }, signal, launch);
}
