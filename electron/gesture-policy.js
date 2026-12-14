// One-shot reactions belong to conversation, never to the random idle pool.
export const gestures = {
    'react_nod.vrma': ['Nod', 'agree or acknowledge', /^(?:うん[、。！～…]|そうだね|もちろん|わかった)/],
    'react_no.vrma': ['Shake head', 'gently disagree', /^(?:ううん|ちがうよ|違うよ|いやだ|やだよ)/],
    'react_glance.vrma': ['Glance left', 'look for something', /(?:左かな|どこだろ|どこかな|みつからない|見つからない)/],
    'react_right.vrma': ['Glance right','look right',/右かな/],
    'react_volunteer.vrma': ['Raise hand', 'volunteer to help', /(?:ヒカリに[任ま]かせて|ヒカリがやる|はーい[！～])/],
    'react_unwind.vrma': ['Sleepy', 'sleepy or yawning', /(?:眠い|ねむい|ふわぁ)/],
};

export const gestureGuide = Object.entries(gestures)
    .map(([file, [, cue]]) => file + ' = ' + cue).join(', ');

// Match requests in the current user turn only. Never infer them from a screenshot.
const requests = [
    ["glance", /望左|向左望|左を見て|look left/i],
    ["right", /望右|向右望|右を見て|look right/i],
    ['nod', /點(?:點|下|一吓|吓)?頭|うなずいて|\bnod\b/i],
    ['no', /搖(?:搖|下|一吓|吓)?頭|首を横に振って|shake your head/i],
    ['volunteer', /舉(?:下|一舉|吓)?手|手を[挙上]げて|raise your hand/i],
    ['glance', /周圍望|望下四周|見回して|look around/i],
    ['unwind', /扮眼瞓|眠そうにして|act sleepy/i],
];
const avoid = /(?:唔好|不要|咪再|別|唔使|やめて|しないで|ないで|don['’]t|do not)/i;

export function createGestureSelector() {
    let nextAutomatic = 0;
    let lastFile, repeatAfter = 0;
    return (command, available, enabled, now = Date.now(), message = '') => {
        if (!command.text || command.reply === false) return null;
        const request = requests.find(([, pattern]) => pattern.test(message));
        const chosen = command.animation?.file;
        const canPlay = file => available.includes(file) && enabled(file);
        const play = file => {
            if (!canPlay(file)) return null;
            nextAutomatic = now + 12000;
            repeatAfter = now + 30000;
            lastFile = file;
            return { file, timing: 'during' };
        };
        const capPose = /受電弓|パンタグラフ|pantograph|hands (?:by|beside|near) (?:your |the )?(?:cap|hat)/i.test(message);
        if (capPose && avoid.test(message)) return null;
        if (capPose && /做|擺|して|見せて|please|show|do the|put your/i.test(message)) return play('idle_pantograph.vrma');
        if (!capPose && chosen === 'idle_pantograph.vrma') return null;
        if (request && avoid.test(message)) return null;
        if (request && (message.trim().length <= 7 || /(?:[啦呀啊喇吧！!]|please|幫我|請|して|いて|げて|look around|your )/i.test(message))) {
            return play('react_' + request[0] + '.vrma');
        }
        if (!capPose && !request && /眨(?:下|吓|一眨)?眼|笑一笑|笑下|ウィンク|ウインク|笑って|\b(?:wink|smile)\b/i.test(message)
            && !/揮手|伸懶腰|比[耶v]|手を振|wave|stretch|peace sign/i.test(message)) return null;
        if (chosen && !Object.hasOwn(gestures, chosen)) return command.animation;
        if (now < nextAutomatic) return null;
        // For an omitted gesture, match only clear cues in the actual spoken line.
        const line = command.text.replace(/^[…\s]+|^せんせい[、～…\s]+/gu, '');
        const file = chosen || Object.keys(gestures).find(name => gestures[name][2].test(line));
        if (!file || (file === lastFile && now < repeatAfter)) return null;
        const motion = play(file);
        if (motion && command.animation?.timing === 'after') motion.timing = 'after';
        return motion;
    };
}
