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
    const { ttsToken } = options;
    const ttsUrl = (options.ttsUrl || defaultSpeechUrl).replace(/\/v1\/?$/, '');
    const local = [defaultSpeechUrl, defaultSpeechUrl + '/v1/audio/speech'].includes(ttsUrl.replace(/\/+$/, ''));
    const token = ttsToken || (local ? (await settings('settings.json')).auth?.api_key : undefined);
    const inventory = local ? await settings('model_settings.json') : {};
    const models = inventory.models || inventory;
    return speakWithProfile(input, options, async (request, model) => {
      // HikariTTS was the old bundled Style-Bert alias.
      if (local && model === 'HikariTTS' && models['Hikari-Style-Bert-VITS2-MLX']?.model_alias) {
        model = 'Hikari-Style-Bert-VITS2-MLX';
      }
      const alias = Object.hasOwn(models, model) && models[model]?.model_alias;
      const deadline = AbortSignal.timeout(request === input ? 45000 : 90000);
      const signal = options.signal ? AbortSignal.any([deadline, options.signal]) : deadline;
      try {
        return await services.synthesize(request, { ttsUrl, ttsToken:token, ttsModel:alias || model, signal });
      } catch (error) {
        // Some HTTP clients turn a provider deadline into an AbortError.
        // Only a caller cancellation should suppress the backup voice.
        if (deadline.aborted && !options.signal?.aborted) throw deadline.reason;
        throw error;
      }
    });
  };
}
