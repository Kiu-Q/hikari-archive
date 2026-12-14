// Keep touch history local to this window. A continuous burst has a maximum
// of two opportunities for speech, regardless of how many places are tapped.
export function createTouchPolicy() {
    let previous = -Infinity, lastRequest = -Infinity, count = 0, requests = 0, priorLine = '';
    return {
        remember(line) { priorLine = String(line).slice(0, 100); },
        touch(part, now) {
            if (now - previous >= 45000) {
                count = requests = 0;
                priorLine = '';
            }
            previous = now;
            count++;
            const face = count === 1 ? 'shy' : count === 2 ? 'surprised' : count % 2 ? 'smug' : 'drowsy';
            if (now - lastRequest < 10000 || requests >= 2) return { face };
            lastRequest = now;
            requests++;
            const context = count === 1 ? 'First touch in a while.' :
                'Repeated touch in the same moment. Do not invite more touches. A tiny playful protest or silence is enough.' +
                (priorLine ? ' Avoid your last line: ' + JSON.stringify(priorLine) : '');
            return { face, message: 'User touched your ' + part + '. ' + context };
        }
    };
}

const workEvents = new Set(['application_changed', 'window_changed', 'typing_session_end',
    'click_caused_screen_change', 'scroll_session_end']);

export function workKey(candidate) {
    if (!workEvents.has(candidate.trigger)) return '';
    const { bundleId, appName, windowTitle } = candidate.context || {};
    const title = (windowTitle || '').toLowerCase().replace(/\d+/g, '#')
        .replace(/[•*●]/g, '').replace(/\s+/g, ' ').trim();
    return [bundleId || appName || '', title].join('|');
}

export function quietWork(candidate, recent, lastTypingCheck, now) {
    const key = workKey(candidate);
    if (!key) return false;
    const typing = candidate.trigger === 'typing_session_end';
    if (typing && now - lastTypingCheck < 120000) return true;
    return recent.some(item => (item.workKey === key && now - item.timestamp < 300000) ||
        (typing && item.trigger === 'typing_session_end' && now - item.timestamp < 300000));
}
