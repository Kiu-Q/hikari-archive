export const DEFAULT_CHAT_MODEL = 'Qwen4';
export const DEFAULT_CHAT_URL = 'http://127.0.0.1:8000/v1/chat/completions';

export function chatEndpoint(value) {
  const url = new URL(value?.trim() || DEFAULT_CHAT_URL);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new TypeError('Invalid oMLX endpoint');
  }
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.endsWith('/chat/completions')) {
    url.pathname = path + (path.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions');
  }
  return url.href;
}

export function fetchDirectChat(messages, { url, model, token, signal }, fetchImpl = fetch) {
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  if (token?.trim()) headers.Authorization = 'Bearer ' + token.trim();
  return fetchImpl(chatEndpoint(url), {
    method: 'POST', headers, signal, redirect: 'error',
    body: JSON.stringify({
      model: model?.trim() || DEFAULT_CHAT_MODEL, messages, stream: true,
      max_tokens: 1024, stream_options: { include_usage: true },
      chat_template_kwargs: { enable_thinking: false },
    }),
  });
}

// Only assistant content reaches speech. Never render reasoning or tool deltas.
export async function readDirectChat(response, onDelta) {
  if (!response.ok) throw new Error('oMLX HTTP ' + response.status + ' — check the chat endpoint, model and API key');
  if (!response.body) throw new Error('Empty oMLX response');
  const streaming = response.headers.get('content-type')?.includes('text/event-stream');
  const decoder = new TextDecoder();
  let pending = '', content = '', bytes = 0, usage;
  let finished = false;
  function accept(data) {
    if (data === '[DONE]') {
      finished = true;
      return;
    }
    const event = JSON.parse(data);
    if (event.error) throw new Error('oMLX generation failed');
    if (event.usage) {
      const { prompt_tokens, completion_tokens, prompt_tokens_details } = event.usage;
      usage = { prompt_tokens, completion_tokens, cached_tokens: prompt_tokens_details?.cached_tokens };
    }
    const choice = event.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason && choice.finish_reason !== 'stop') throw new Error('Incomplete oMLX reply');
    if (choice.finish_reason === 'stop' || choice.message) finished = true;
    const delta = choice.delta?.content ?? choice.message?.content;
    if (typeof delta === 'string' && delta) {
      content += delta;
      onDelta?.(delta);
    }
  }
  function line(value) {
    if (value.startsWith('data:') && value.slice(5).trim()) accept(value.slice(5).trim());
  }
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > 1024 * 1024) throw new Error('oMLX reply too large');
    pending += decoder.decode(chunk, { stream: true });
    if (streaming) {
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const part of lines) line(part);
    }
  }
  pending += decoder.decode();
  if (streaming) line(pending);
  else accept(pending);
  if (!finished || !content.trim()) throw new Error('Incomplete oMLX reply');
  return { content, usage };
}
