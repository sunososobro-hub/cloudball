/* Yang (owls-p1) full-time model: the mocap clip owns the delivery, and a
 * runtime retarget adapter drives the same model from the existing fielder's
 * skeleton the rest of the time (idle, return throw, pickoff, fielding, run),
 * so there is no model swap. The old figure keeps posing underneath as the
 * motion source; only its meshes are hidden. No engine state is touched. */
export const PLAYER_ID = 'owls-p1';
export const canPitch = (e, player) => e.k === 'P' && player?.id === PLAYER_ID &&
  player.throws === 'R' && !e.po && !e.bk && e.r !== 'ibb';
/* The detailed model stands in for Yang whenever he is the pitcher figure.
 * END (finale mob) and BRK (sides swapping) keep the standard figure. */
export const isActive = (e, player) => player?.id === PLAYER_ID &&
  e.k !== 'END' && e.k !== 'BRK';

/* New bone -> old skeleton segment whose world direction it should follow.
 * Segment directions (not quaternions) are used because the old figure is
 * x-mirrored for a right-handed thrower, which corrupts world quaternions
 * but not joint positions. Old L/R = local -x/+x = glove/throwing side,
 * matching the GLB's .L/.R (Ball sits at Hand.R). */
const SEGMENTS = {
  'Hips': ['pelvis', 'spine'], 'Spine': ['spine', 'chest'],
  'Chest': ['chest', 'neck'], 'Neck': ['chest', 'neck'], 'Head': ['neck', 'head'],
  'ClavicleL': ['chest', 'shL'], 'UpperArmL': ['shL', 'elL'],
  'ForearmL': ['elL', 'handL'], 'HandL': ['elL', 'handL'],
  'ClavicleR': ['chest', 'shR'], 'UpperArmR': ['shR', 'elR'],
  'ForearmR': ['elR', 'handR'], 'HandR': ['elR', 'handR'],
  'ThighL': ['thL', 'knL'], 'ShinL': ['knL', 'ftL'], 'FootL': ['ftL', 'toeL'],
  'ThighR': ['thR', 'knR'], 'ShinR': ['knR', 'ftR'], 'FootR': ['ftR', 'toeR'],
};

export async function loadDelivery(THREE) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const url = new URL('../assets/Owls56-Pitch.glb', import.meta.url);
  return delivery(THREE, await new GLTFLoader().loadAsync(url.href));
}

export function delivery(THREE, gltf) {
  const root = gltf.scene;
  const clip = gltf.animations.find(a => a.name === 'Owls56_Pitch_R');
  const ball = root.getObjectByName('Ball');
  const release = root.getObjectByName('Owls56')?.userData.release_seconds;
  if (!clip || !ball || !(release > 0 && release < clip.duration))
    throw new Error('Invalid Owls 56 delivery');
  // Keep the grip bone but remove both baked ball primitives, including shadows.
  // The broadcast ball alone follows this socket and then the engine trajectory.
  let removed = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    if (['Horsehide','Ball thread'].includes(o.material.name)) {
      o.visible = false;
      removed++;
    } else {
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = true;
    }
  });
  if (removed !== 2) throw new Error('Unexpected Owls 56 ball materials');
  root.visible = false;
  root.rotation.y = -Math.PI / 2; // GLB +X towards home, field +Z towards home
  const scale = 1.90 / 1.76; // roster height / estimated standing height in metres
  root.scale.setScalar(scale);

  /* Bind pose (the GLB rest pose is a pitching pose, not a T-pose): capture
   * local transforms and world orientation/direction per mapped bone before
   * the mixer first samples, so retargeting is a delta from bind. */
  const bones = [], byName = new Map();
  root.traverse(o => { if (o.isBone) { bones.push(o); byName.set(o.name, o); } });
  for (const name of Object.keys(SEGMENTS))
    if (!byName.has(name)) throw new Error('Owls 56 bone missing: ' + name);
  root.updateMatrixWorld(true);
  const bindYaw = root.rotation.y;
  const bind = new Map();
  for (const b of bones) {
    const wp = b.getWorldPosition(new THREE.Vector3());
    const wq = b.getWorldQuaternion(new THREE.Quaternion());
    const child = b.children.find(c => c.isBone && SEGMENTS[c.name]);
    bind.set(b.name, {
      p: b.position.clone(), q: b.quaternion.clone(), wp, wq,
      pwq: b.parent.getWorldQuaternion(new THREE.Quaternion()), // armature ancestors above Hips
      dir: child ? child.getWorldPosition(new THREE.Vector3()).sub(wp).normalize() : null,
    });
  }
  // Hand bones have no mapped child: their bind direction is forearm -> hand.
  for (const s of ['L', 'R']) {
    const h = bind.get('Hand' + s), f = bind.get('Forearm' + s);
    h.dir = h.wp.clone().sub(f.wp).normalize();
  }
  const bindHips = bind.get('Hips').wp.clone();

  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const socket = new THREE.Vector3();
  function sample(time) {
    // Explicit sampling works on paused frames, backwards seeks and repeated pitches.
    action.paused = false;
    action.time = Math.min(time, clip.duration);
    mixer.update(0);
    return ball.getWorldPosition(socket).toArray();
  }
  const releaseOffset = sample(release).map(v => v / scale); // unscaled: place() re-applies scale
  let placePos = new THREE.Vector3();

  const snap = () => bones.map(b => ({ p: b.position.clone(), q: b.quaternion.clone() }));
  const applySnap = s => bones.forEach((b, i) => { b.position.copy(s[i].p); b.quaternion.copy(s[i].q); });

  /* Drive every mapped bone from the old figure's joint positions.
   * fig: the existing fielder (fig.g group, fig.bones named as in players.js).
   * The caller keeps fig.g.visible true so its IK sync still runs, and hides
   * only fig's meshes. Returns the root transform used. */
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _yaw = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  function retargetPose(fig) {
    fig.g.updateMatrixWorld(true);
    const old = new Map();
    for (const b of fig.bones) old.set(b.name, b.getWorldPosition(new THREE.Vector3()));
    const pelvis = old.get('pelvis');
    const yaw = fig.g.rotation.y - Math.PI / 2; // GLB +X forward -> figure facing
    _yaw.setFromAxisAngle(Y, yaw - bindYaw);
    const hipsBind = bindHips.clone().applyQuaternion(_yaw);
    root.position.set(pelvis.x - hipsBind.x, pelvis.y - hipsBind.y, pelvis.z - hipsBind.z);
    root.rotation.y = yaw;
    root.updateMatrixWorld(true);
    const worldQ = new Map();
    for (const b of bones) { // traverse order is parent-first
      const seg = SEGMENTS[b.name], bd = bind.get(b.name);
      if (!seg || !bd.dir) { // Ball socket etc.: keep bind local under its parent
        b.position.copy(bd.p); b.quaternion.copy(bd.q);
        const pq = worldQ.get(b.parent?.name) || _q2.copy(_yaw).multiply(bd.pwq);
        worldQ.set(b.name, pq.clone().multiply(b.quaternion));
        continue;
      }
      _d.copy(old.get(seg[1])).sub(old.get(seg[0]));
      if (_d.lengthSq() < 1e-8) _d.copy(bd.dir); else _d.normalize();
      _a.copy(bd.dir).applyQuaternion(_yaw);               // bind direction at this yaw
      _q.setFromUnitVectors(_a, _d);                      // world-space delta
      _q2.copy(_yaw).multiply(bd.wq);                      // bind world orientation at this yaw
      const desired = _q.multiply(_q2);                    // desired world orientation
      const pq = worldQ.get(b.parent?.name) || _q2.copy(_yaw).multiply(bd.pwq);
      b.quaternion.copy(_q2.copy(pq).invert().multiply(desired));
      b.position.copy(bd.p);
      worldQ.set(b.name, desired.clone());
    }
    root.updateMatrixWorld(true);
    return { pos: root.position.clone(), yaw };
  }

  const clipTime = (u, nominalRelease) => u < nominalRelease
    ? release * Math.max(0, u) / nominalRelease
    : release + (u - nominalRelease);

  return {
    root, clipDuration: clip.duration, release,
    place(x, z) {
      placePos.set(x, 0, z);
      root.position.copy(placePos);
      root.rotation.y = -Math.PI / 2;
      return releaseOffset.map((v, j) => v * scale + placePos.getComponent(j));
    },
    /* Legacy delivery-only pose (kept for the release calibration tests). */
    pose(u, nominalRelease, fielding) {
      const t = clipTime(u, nominalRelease);
      root.visible = !fielding && t <= clip.duration;
      return root.visible ? sample(t) : null;
    },
    /* Full-time pose: w=1 is the pure mocap clip (release grip unchanged),
     * w=0 is pure retarget from fig, in between slerps bone locals and the
     * root transform. t is clip time, or null when no clip is playing.
     * Always leaves the model visible; returns the ball socket world pos. */
    blend(fig, t, w) {
      w = Math.max(0, Math.min(1, w));
      let rt = null, rtSnap = null, clipSnap = null;
      if (w < 1) { rt = retargetPose(fig); rtSnap = snap(); }
      if (w > 0 && t != null) {
        root.position.copy(placePos); root.rotation.y = -Math.PI / 2;
        sample(Math.min(t, clip.duration));
        clipSnap = snap();
      }
      if (rtSnap && clipSnap) {
        bones.forEach((b, i) => {
          b.position.lerpVectors(rtSnap[i].p, clipSnap[i].p, w);
          b.quaternion.slerpQuaternions(rtSnap[i].q, clipSnap[i].q, w);
        });
        root.position.lerpVectors(rt.pos, placePos, w);
        let dy = -Math.PI / 2 - rt.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        root.rotation.y = rt.yaw + dy * w;
      } else if (rtSnap) {
        applySnap(rtSnap); root.position.copy(rt.pos); root.rotation.y = rt.yaw;
      } else if (clipSnap) {
        applySnap(clipSnap); root.position.copy(placePos); root.rotation.y = -Math.PI / 2;
      }
      root.visible = true;
      root.updateMatrixWorld(true);
      return ball.getWorldPosition(socket).toArray();
    },
    clipTime,
  };
}
