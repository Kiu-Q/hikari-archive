// macOS safeStorage can prompt synchronously after an ad-hoc rebuild.
// A desktop launch, renderer reload, or bot retry must never initiate that prompt.
export function createPhoneSettings({ requireUnlock, environment, hasSaved, read, write }) {
  let session;
  function current() {
    const external = environment();
    if (external) return external;
    if (!requireUnlock) return hasSaved() ? read() : {};
    return session ?? {};
  }
  function locked() {
    return requireUnlock && !environment() && session === undefined && hasSaved();
  }
  function status() {
    const { owner, enabled, proactive } = current();
    return { owner, enabled: !!enabled, proactive: !!proactive, locked: locked() };
  }
  function unlock() {
    if (locked()) session = read();
    return status();
  }
  function save(input) {
    if (locked() || environment() || !input || typeof input !== 'object') throw Error('Settings unavailable');
    const key = input.key || current().key;
    if (input.enabled && (!/^\d+:[\w-]+$/.test(key) || !/^[1-9]\d*$/.test(input.owner))) throw Error('Invalid configuration');
    const config = { owner: input.owner, key, enabled: !!input.enabled, proactive: !!input.proactive };
    write(config);
    session = config;
    return status();
  }
  return { current, status, unlock, save };
}
