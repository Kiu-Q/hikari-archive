import { createVRMAnimationClip as bindAnimation } from '@pixiv/three-vrm-animation';

// VRMA tracks are bound to the target rig. Never share one model's clip
// with another, and let the cache disappear when either input is released.
const animationClips = new WeakMap();
export function createVRMAnimationClip(data, vrm) {
    if (!animationClips.has(vrm)) animationClips.set(vrm, new WeakMap());
    const clips = animationClips.get(vrm);
    if (!clips.has(data)) clips.set(data, bindAnimation(data, vrm));
    return clips.get(data);
}
