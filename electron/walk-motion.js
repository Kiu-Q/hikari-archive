import { MathUtils, Vector3 } from 'three';

// idle_walk.vrma was authored at 30 fps: two 39-frame turns around
// three identical 52-frame gait cycles. Cut only at a matching pose,
// never by speeding the legs up to fit a fixed window tween.
const fps = 30, turnFrames = 39, cycleFrames = 52, cycles = 3;
const fullFrames = turnFrames * 2 + cycleFrames * cycles;

export function walkPath(bounds, screen) {
  const left = screen.availLeft ?? 0;
  const right = left + (screen.availWidth || screen.width);
  const spaceLeft = bounds.x - left;
  const spaceRight = right - bounds.x - bounds.width;
  const sign = spaceLeft > spaceRight ? -1 : 1;
  return { sign, room: Math.max(0, Math.max(spaceLeft, spaceRight)) };
}

export function fitWalkClip(clip, vrm, camera, width, room) {
  const bone = name => vrm.humanoid.getNormalizedBoneNode(name);
  const shin = bone('rightLowerLeg'), foot = bone('rightFoot');
  if (!foot || !shin || clip.tracks.some(track => track.times.length !== fullFrames + 1) ||
      Math.abs(clip.duration - fullFrames / fps) > .001) return;

  // Estimate the span only to select whole cycles. The actual increments
  // below come from the live feet, not these framing estimates.
  const leg = shin.position.length() + foot.position.length();
  const distance = camera.position.distanceTo(vrm.scene.getWorldPosition(new Vector3()));
  const pixelsPerLeg = leg * width * camera.projectionMatrix.elements[0] / (2 * distance);
  const turnSpan = .8 * pixelsPerLeg, cycleSpan = 1.3 * pixelsPerLeg;
  const preferred = Math.round((600 - turnSpan) / cycleSpan);
  const fit = Math.floor((room - turnSpan) / cycleSpan);
  const keep = MathUtils.clamp(Math.min(preferred, fit), 0, cycles);
  const skip = (cycles - keep) * cycleFrames;
  if (!skip) return;

  // This clip is freshly retargeted; don't mutate the loader's shared arrays.
  for (const track of clip.tracks) {
    const size = track.getValueSize();
    const boundary = turnFrames * size;
    const values = track.values.slice(skip * size);
    values.set(track.values.subarray(0, boundary));
    track.values = values;
    track.times = track.times.slice(0, fullFrames - skip + 1);
  }
  clip.resetDuration();
}

// Project in CSS pixels, not framebuffer pixels (Retina). At each support
// exchange it is the rearward-moving foot that must stay fixed on screen.
// Accumulate sub-pixel displacements; round only the final IPC coordinate.
export function createWalkMotion({ vrm, action, camera, width, sign, room, move }) {
  const scene = vrm.scene, startYaw = scene.rotation.y;
  const duration = action.getClip().duration;
  const turn = Math.min(turnFrames / fps, duration / 2);
  const feet = ['rightFoot', 'leftFoot'].map(name => vrm.humanoid.getRawBoneNode(name));
  const point = new Vector3();
  const project = foot => sign * foot.getWorldPosition(point).project(camera).x * width / 2;
  let previous = feet.map(project);
  let distance = 0, lastX = 0, lastTime = 0;
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  function step(currentVrm, currentAction, dragging) {
    if (currentVrm !== vrm || currentAction !== action || dragging || !action.enabled) {
      scene.rotation.y = startYaw;
      finish(false);
      return;
    }
    const t = action.time;
    if (t === lastTime) return;
    lastTime = t;
    const yaw = MathUtils.smoothstep(Math.min(t, duration - t), 0, turn);
    scene.rotation.y = startYaw + sign * Math.PI / 2 * yaw;
    const now = feet.map(project);
    distance = Math.min(room, distance + Math.max(0, previous[0] - now[0], previous[1] - now[1]));
    previous = now;
    const x = sign * Math.round(distance);
    if (x !== lastX) { move(x); lastX = x; }
    if (t >= duration) finish(true);
  }
  return { step, done };
}
