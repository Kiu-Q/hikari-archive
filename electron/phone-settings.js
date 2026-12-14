import { existsSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

// Bot tokens are deliberately stored like a local preference. Keep them out
// of browser storage, settings replies, log messages and source control.
export function createPhoneSettings({ directory, environment, decrypt }) {
  const local = () => join(directory(), 'telegram.json');
  const legacy = () => join(directory(), 'telegram.enc');
  function current() {
    const external = environment();
    if (external) return external;
    return existsSync(local()) ? JSON.parse(readFileSync(local(), 'utf8')) : {};
  }
  function status() {
    const { owner, enabled, proactive, key } = current();
    const managed = !!environment();
    return { owner, enabled: !!enabled, proactive: !!proactive, hasKey: !!key,
      managed, canImport: !managed && !existsSync(local()) && existsSync(legacy()) };
  }
  function save(input) {
    if (!input || typeof input !== 'object' || environment()) throw Error('Settings unavailable');
    const key = input.key || current().key || '';
    const owner = input.owner || '';
    if (typeof key !== 'string' || key.length > 256 || typeof owner !== 'string' || owner.length > 24 ||
        ((key || input.enabled) && !/^\d+:[\w-]+$/.test(key)) ||
        ((owner || input.enabled) && !/^[1-9]\d*$/.test(owner))) throw Error('Invalid Telegram configuration');
    const value = { owner, key, enabled:!!input.enabled, proactive:!!input.proactive };
    const tmp = local() + '.' + randomUUID();
    writeFileSync(tmp, JSON.stringify(value), { mode:0o600, flag:'wx' });
    try { renameSync(tmp, local()); }
    catch (error) { try { unlinkSync(tmp); } catch {} throw error; }
    return status();
  }
  function importLegacy() {
    if (!status().canImport) throw Error('Import unavailable');
    // Only the explicit import action can prompt. Keep the source untouched.
    const config = JSON.parse(decrypt(readFileSync(legacy())));
    if (!config?.key || !config?.owner) throw Error('Invalid previous settings');
    return save(config);
  }
  return { current, status, save, importLegacy };
}
