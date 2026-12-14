import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chatEndpoint, DEFAULT_CHAT_URL, fetchDirectChat } from './direct-chat.js';

// Limit auto-discovery to the local installation's exact endpoint. The key
// stays in the host process. Custom endpoints need their own explicit key.
export async function fetchLocalChat(messages, options, fetchImpl) {
  const url = chatEndpoint(options.url);
  let token = options.token;
  if (!token && url === DEFAULT_CHAT_URL) {
    try {
      const settings = JSON.parse(await readFile(join(homedir(), '.omlx', 'settings.json'), 'utf8'));
      token = settings.auth?.api_key;
    } catch { /* Allow local servers with authentication disabled. */ }
  }
  return fetchDirectChat(messages, { ...options, url, token }, fetchImpl);
}
