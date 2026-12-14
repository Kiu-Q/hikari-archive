import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createServices } from '../shared/services.js';
import { defaultSpeechUrl, speakWithProfile } from '../shared/voice-profiles.js';

// Only the local oMLX speech endpoint may receive locally discovered auth.
// Custom addresses always need their own key. Never follow an HTTP redirect.
export function createProfileVoice({ fetchImpl = fetch, read = readFile } = {}) {
  const services = createServices({ fetchImpl: (url, init) => fetchImpl(url, { ...init, redirect:'error' }) });
  async function settings(name) {
    try { return JSON.parse(await read(join(homedir(), '.omlx', name), 'utf8')); }
    catch { return {}; }
  }
  return async (input, options) => {
    const { ttsUrl = defaultSpeechUrl, ttsToken } = options;
    const local = [defaultSpeechUrl, defaultSpeechUrl + '/v1/audio/speech'].includes(ttsUrl.replace(/\/+$/, ''));
    const token = ttsToken || (local ? (await settings('settings.json')).auth?.api_key : undefined);
    const inventory = local ? await settings('model_settings.json') : {};
    const models = inventory.models || inventory;
    return speakWithProfile(input, options, (request, model) => {
      const alias = Object.hasOwn(models, model) && models[model]?.model_alias;
      return services.synthesize(request, { ttsUrl, ttsToken:token, ttsModel:alias || model });
    });
  };
}
