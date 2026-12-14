import { Euler, Matrix4, MathUtils, Mesh, BoxGeometry, PlaneGeometry,
  MeshStandardMaterial, MeshBasicMaterial, Quaternion, Vector3 } from 'three';

const vec = (x, y, z) => new Vector3(x, y, z);
const rotation = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const world = node => node.getWorldPosition(new Vector3());
const orientation = node => node.getWorldQuaternion(new Quaternion());
const basis = (x, y) => {
  const z = x.clone().cross(y).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
};

function makePhone() {
  const phone = new Mesh(new BoxGeometry(.073, .146, .009), new MeshStandardMaterial({color: 0x314156}));
  phone.name = 'PocketPhone';
  const screen = new Mesh(new PlaneGeometry(.066, .135), new MeshBasicMaterial({color: 0xa2deff}));
  screen.position.z = .005;
  phone.add(screen);
  return phone;
}

// Normalized arms point along X in the T-pose. Solve the two segments in
// world space, with elbows outside the torso and behind the wrists. This
// keeps both hands on one rigid prop even as a breathing clip moves the chest.
function reach(arm, wrist, palm, pole, blend) {
  const { upper, lower, hand, sign } = arm;
  const shoulder = world(upper);
  const a = shoulder.distanceTo(world(lower));
  const b = world(lower).distanceTo(world(hand));
  const direction = wrist.clone().sub(shoulder);
  const d = MathUtils.clamp(direction.length(), Math.abs(a - b) + .001, a + b - .001);
  direction.normalize();
  const along = (d*d + a*a - b*b) / (2*d);
  pole.addScaledVector(direction, -pole.dot(direction)).normalize();
  const first = direction.clone().multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, a*a - along*along)));
  const second = direction.multiplyScalar(d).sub(first);
  const hinge = first.clone().cross(second).normalize().multiplyScalar(sign);
  const upperQ = basis(first.normalize().multiplyScalar(sign), hinge);
  const forearmQ = basis(second.normalize().multiplyScalar(sign), hinge);
  // Share forearm twist with the wrist rather than bending the elbow sideways.
  forearmQ.slerp(basis(second, vec(0, 1, 0).applyQuaternion(palm)), .65);
  blend(upper, orientation(upper.parent).invert().multiply(upperQ));
  blend(lower, upperQ.invert().multiply(forearmQ));
  blend(hand, forearmQ.invert().multiply(palm));
}

function rigFor(vrm) {
  const bone = name => vrm.humanoid.getNormalizedBoneNode(name);
  const right = bone('rightUpperArm'), left = bone('leftUpperArm');
  if (!right || !left) return null;
  // Canonical working frame: +X is her right, -Z is forward (VRM 0).
  const facing = Math.sign(bone('rightLowerArm')?.position.x || 1);
  const arms = ['right', 'left'].map((side, i) => ({
    side, sign: facing * (i ? -1 : 1),
    upper: bone(side + 'UpperArm'), lower: bone(side + 'LowerArm'), hand: bone(side + 'Hand')
  }));
  if (arms.some(a => !a.lower || !a.hand)) return null;
  const phone = makePhone();
  vrm.scene.add(phone);
  const scale = (arms[0].lower.position.length() + arms[0].hand.position.length()) / .44;
  return { vrm, bone, facing, arms, phone, scale };
}

// The activation edge is latched, not polled: even a reply completed between
// two frames gets a full glance, draw, read and short typing beat. A new
// message during stow reverses the same path without restarting the pose.
export function phonePose() {
  const draw = 1.85, minimumHold = 1.55;
  let rig, active = false, time = 0, hold = 0, pending = false, typing = 0, beat = 0;
  const saved = new Map();
  let eyes;
  function setActive(value) {
    // A following update may already be queued when the final POST is
    // acknowledged. Keep tapping through that poll instead of re-reading.
    if (value && !active && time < draw) pending = true;
    if (!value && active && time === draw) hold = Math.max(hold, .45);
    active = value;
  }
  function restore() {
    for (const [node, q] of saved) node.quaternion.copy(q);
    saved.clear();
    if (eyes) {
      Object.assign(eyes.look, eyes.base);
      eyes = null;
    }
  }
  function update(vrm, delta) {
    const dt = MathUtils.clamp(delta, 0, .08);
    if (pending) { hold = minimumHold; pending = false; }
    const reading = active || hold > 0;
    time = MathUtils.clamp(time + (reading ? dt : -dt), 0, draw);
    if (time === draw) hold = Math.max(0, hold - dt);
    beat = (beat + dt * 18) % (2 * Math.PI);
    typing = MathUtils.damp(typing, reading && time === draw && hold < minimumHold - .3 ? 1 : 0, 14, dt);
    if (rig && rig.vrm !== vrm) {
      rig.phone.removeFromParent();
      rig.phone.traverse(o => { o.geometry.dispose(); o.material.dispose(); });
      rig = null;
    }
    if (!time) { if (rig) rig.phone.visible = false; return; }
    rig ??= rigFor(vrm);
    if (!rig) return;
    const { arms, bone, facing, phone, scale } = rig;
    const ease = (from, to) => MathUtils.smootherstep(time, from, to);
    const glance = ease(0, .46), grasp = ease(.24, .83), lift = ease(.82, 1.74);
    const view = ease(.93, 1.65), join = ease(1.02, draw);
    const blend = (node, q, weight) => {
      if (!node || !weight) return;
      saved.set(node, node.quaternion.clone());
      node.quaternion.slerp(q, weight);
    };

    blend(bone('neck'), rotation(-facing * (.22 - .06 * view), -.13 * (1 - view), 0), glance);
    blend(bone('head'), rotation(-facing * (.51 - .10 * view), -.33 * (1 - view), -.05 * facing), glance);
    const look = vrm.lookAt;
    if (look) {
      const { autoUpdate, yaw, pitch } = look;
      eyes = {look, base: {autoUpdate, yaw, pitch}};
      look.autoUpdate = false;
      look.yaw = MathUtils.lerp(yaw, -14 * (1 - view), glance);
      look.pitch = MathUtils.lerp(pitch, 23 - 8 * view, glance);
    }

    const frame = orientation(vrm.scene).multiply(rotation(0, facing < 0 ? Math.PI : 0, 0));
    const origin = world(arms[0].upper).lerp(world(arms[1].upper), .5);
    const offset = v => v.multiplyScalar(scale).applyQuaternion(frame).add(origin);
    const arc = 4 * lift * (1 - lift);
    const wrist = offset(vec(.166 - .096 * lift + .055 * arc, -.414 + .277 * lift, -.052 - .232 * lift - .07 * arc));
    const tilt = rotation(-.68, 0, 0);
    const grip = side => basis(vec(-.68, .73 * side, 0).normalize(), vec(.32 * side, .37, -.87));
    const rightGrip = grip(1);
    const palm = rotation(0, 0, -Math.PI/2).slerp(tilt.clone().multiply(rightGrip), lift);
    const screenQ = palm.clone().multiply(rightGrip.invert());
    const center = wrist.clone().add(vec(-.07, .06, .016).multiplyScalar(scale).applyQuaternion(screenQ).applyQuaternion(frame));
    const reveal = ease(.83, 1.08);
    phone.visible = reveal > 0;
    // Keep the emerging edge at the grip rather than scaling in mid-air.
    phone.position.copy(vrm.scene.worldToLocal(wrist.clone().lerp(center, reveal)));
    phone.quaternion.copy(orientation(vrm.scene).invert().multiply(frame).multiply(screenQ));
    phone.scale.setScalar(scale * reveal);

    for (const [i, arm] of arms.entries()) {
      const side = i ? -1 : 1;
      const weight = i ? join : grasp;
      if (!weight) continue;
      const target = i ? center.clone().add(vec(-.07, -.081, -.016).multiplyScalar(scale).applyQuaternion(screenQ).applyQuaternion(frame)) : wrist;
      const handQ = frame.clone().multiply(i ? screenQ.clone().multiply(grip(-1)) : palm);
      if (facing < 0) handQ.multiply(rotation(0, Math.PI, 0));
      reach(arm, target, handQ, vec(.85 * side, -1, 1).applyQuaternion(frame), (node, q) => blend(node, q, weight));

      // Fingers cradle the back; alternate thumb presses on the lower screen.
      const finger = part => bone(arm.side + part);
      for (const name of ['Index', 'Middle', 'Ring', 'Little']) {
        blend(finger(name + 'Proximal'), rotation(0, 0, .32 * arm.sign), weight);
        blend(finger(name + 'Intermediate'), rotation(0, 0, -.24 * arm.sign), weight);
        blend(finger(name + 'Distal'), rotation(0, 0, -.27 * arm.sign), weight);
      }
      const thumb = finger('ThumbMetacarpal'), next = finger('ThumbProximal');
      const distal = finger('ThumbDistal');
      if (thumb && next && distal) {
        const tap = typing * Math.max(0, side * Math.sin(beat));
        const point = vec(.02 * side, -.024 - i * .016 + .007 * tap, .026 - .017 * tap)
          .multiplyScalar(scale).applyQuaternion(screenQ).applyQuaternion(frame).add(center);
        const direction = point.sub(target).applyQuaternion(handQ.invert()).sub(thumb.position).normalize();
        const bend = rotation(0, arm.sign * (.65 + .2 * tap), 0);
        const axis = distal.position.clone().applyQuaternion(bend).add(next.position).normalize();
        blend(thumb, new Quaternion().setFromUnitVectors(axis, direction), weight);
        blend(next, bend, weight);
      }
    }
  }
  return { setActive, update, restore, get busy() { return active || pending || time > 0; } };
}
