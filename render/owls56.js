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

/* #1834: the retarget reads joint POSITIONS of the old figure only (it is
 * x-mirrored for a right-handed thrower, which corrupts world quaternions but
 * not positions or axis directions) and gives every bone a full orientation,
 * never a bare direction: a bone turned by the shortest arc from the GLB's
 * rest pose (a stride with the arm cocked, not a T-pose) keeps that pose's
 * twist, which put the chest side-on and the rigid sleeves over the head.
 * Old L/R = local -x/+x = glove/throwing side, matching the GLB's L/R. */
const BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'ClavicleL', 'UpperArmL', 'ForearmL', 'HandL',
  'ClavicleR', 'UpperArmR', 'ForearmR', 'HandR', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR', 'Ball'];
export const RETARGET = {
  spine: .57, neck: .53,   /* share of the chest turn the spine takes, of the head turn the neck takes (tools/owls56/animate.py) */
  pelvis: 1.0,             /* m: his pelvis joint above the ground when the old figure stands at rest (a 1.90 m man) */
  figPelvis: 1.08,         /* players.js rig: resting pelvis height / (thigh + shin bone length) */
  figAnkle: .092,          /* players.js rig: ankle joint height above the sole / (thigh + shin bone length) */
  leg: .89,                /* m: his thigh + shin at that stature. The GLB's leg bones are longer (.97 m right, 1.06 m left: the pivots
                              were set by eye on a stride), so a leg that copies the old figure's reach would always stand in a squat:
                              thigh and shin shrink to this length (uniform bone scale, the foot keeps its size) */
  reach: .995,             /* a planted leg is never straighter than this share of its length */
  ankle: .04,              /* m: his ankle joint sits this much higher above the sole than the old figure's */
  clav: .3,                /* share of the upper arm's turn (from the cocked rest pose) the collar bone takes: the shoulder joint
                              drops as the arm comes down instead of staying shrugged beside the neck */
  pole: .025,              /* m: elbow / knee offset of the old figure at which its bend plane weighs as much as the default one */
  headFwd: [-.57, 0, .822],/* the face's forward in the bind pose at the bind yaw (animate.py baseHead, turned into scene axes) */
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
   * local transforms and world position/orientation per bone before the mixer
   * first samples, so retargeting is a delta from bind. */
  const bones = [], byName = new Map();
  root.traverse(o => { if (o.isBone) { bones.push(o); byName.set(o.name, o); } });
  for (const name of BONES)
    if (!byName.has(name)) throw new Error('Owls 56 bone missing: ' + name);
  root.updateMatrixWorld(true);
  const bindYaw = root.rotation.y;
  const bind = new Map();
  for (const b of bones) {
    bind.set(b.name, {
      p: b.position.clone(), q: b.quaternion.clone(),
      wp: b.getWorldPosition(new THREE.Vector3()), wq: b.getWorldQuaternion(new THREE.Quaternion()),
      pwq: b.parent.getWorldQuaternion(new THREE.Quaternion()), // armature ancestors above Hips
    });
  }
  const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  const wp = n => bind.get(n).wp, off = (child, parent) => wp(child).clone().sub(wp(parent));
  /* Rotation whose first axis is p and whose third is p x s: one frame per body part, built the same way from the bind joints and
   * from the old figure's joints, so (figure frame) x (bind frame)^-1 is the world turn of that part, twist included. */
  const _e1 = V(), _e2 = V(), _e3 = V(), _m = new THREE.Matrix4();
  function frame(p, s, out) {
    _e1.copy(p).normalize(); _e3.crossVectors(_e1, s);
    if (_e3.lengthSq() < 1e-10) _e3.crossVectors(_e1, Math.abs(_e1.y) < .9 ? Y : X);
    _e3.normalize(); _e2.crossVectors(_e3, _e1);
    return out.setFromRotationMatrix(_m.makeBasis(_e1, _e2, _e3));
  }
  const mid = (a, b) => a.clone().add(b).multiplyScalar(.5);
  const bindInv = {
    hips: frame(off('ThighR', 'ThighL'), Y, Qn()).invert(),
    chest: frame(off('UpperArmR', 'UpperArmL'), mid(wp('UpperArmL'), wp('UpperArmR')).sub(mid(wp('ThighL'), wp('ThighR'))), Qn()).invert(),
    head: frame(Y, V().fromArray(RETARGET.headFwd), Qn()).invert(),
  };
  /* limbs: [upper, lower, end bone]; the bind bend plane is well defined (elbows and knees are bent 40 deg or more in the rest pose) */
  const LIMBS = {};
  for (const [key, a, b, c] of [['armL', 'UpperArmL', 'ForearmL', 'HandL'], ['armR', 'UpperArmR', 'ForearmR', 'HandR'],
    ['legL', 'ThighL', 'ShinL', 'FootL'], ['legR', 'ThighR', 'ShinR', 'FootR']]) {
    const d1 = off(b, a), d2 = off(c, b), n = V().crossVectors(d1, d2).normalize();
    LIMBS[key] = { a, b, c, l1: d1.length(), l2: d2.length(), inv1: frame(d1, n, Qn()).invert(), inv2: frame(d2, n, Qn()).invert() };
  }
  for (const s of ['L', 'R'])   /* the foot bone runs ankle -> toe, sole level in the rest pose */
    bindInv['foot' + s] = frame(V().copy(Y).applyQuaternion(bind.get('Foot' + s).wq), Y, Qn()).invert();
  const bindHips = wp('Hips').clone();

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

  const snap = () => bones.map(b => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.x }));
  const applySnap = s => bones.forEach((b, i) => { b.position.copy(s[i].p); b.quaternion.copy(s[i].q); b.scale.setScalar(s[i].s); });

  /* Drive the model from the old figure's joints. fig: the existing fielder (fig.g group, fig.bones named as in players.js).
   * The caller keeps fig.g.visible true so its IK sync still runs, and hides only fig's meshes. Trunk: pelvis from the hip line,
   * chest from the shoulder line and the hip-to-shoulder line, spine and neck share the turns (as tools/owls56/animate.py built
   * the clip). Arms and legs: two-bone IK with HIS bone lengths to the old figure's hands and ankles (the ball and the ground
   * are where the picture already has them), bent in the old figure's bend plane, or the anatomical one while its limb is
   * straight. Hands ride the forearms, clavicles the chest. Returns the root transform used. */
  const D = {}, P = {}, SCALED = { ThighL: 1, ThighR: 1, FootL: -1, FootR: -1 };   /* thigh (and the shin under it) shrinks, the foot undoes it */
  for (const n of BONES) { D[n] = Qn(); P[n] = V(); }
  const _a = V(), _b = V(), _c = V(), _d = V(), _n = V(), _o = V(), _h = V(), _k = V(), _t = V(), _q = Qn(), _q2 = Qn(), _yaw = Qn();
  const _hipLine = V(), _shLine = V(), _up = V(), _fwd = V(), _hy = V(), _hz = V(), _o2 = V();
  const put = (child, parent) => P[child].copy(wp(child)).sub(wp(parent)).applyQuaternion(D[parent]).add(P[parent]);
  /* S -> T with bone lengths l1, l2: the middle joint lies on the `out` side of the S-T line. Fills the bone turns and joints. */
  function limb(L, T, out, k = 1) {
    const S = P[L.a], l1 = L.l1 * k, l2 = L.l2 * k;
    _a.copy(T).sub(S); const dist = _a.length() || 1e-6; _a.multiplyScalar(1 / dist);
    const len = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, dist));
    const u = (l1 * l1 + len * len - l2 * l2) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - u * u));
    _o.copy(out).addScaledVector(_a, -out.dot(_a));
    if (_o.lengthSq() < 1e-10) _o.crossVectors(_a, Math.abs(_a.y) < .9 ? Y : X);
    _o.normalize(); _n.crossVectors(_o, _a);
    P[L.b].copy(S).addScaledVector(_a, u).addScaledVector(_o, h);
    P[L.c].copy(S).addScaledVector(_a, len);
    frame(_d.copy(P[L.b]).sub(S), _n, D[L.a]).multiply(L.inv1);
    frame(_d.copy(P[L.c]).sub(P[L.b]), _n, D[L.b]).multiply(L.inv2);
  }
  function retargetPose(fig) {
    fig.g.updateMatrixWorld(true);
    const old = new Map();
    for (const b of fig.bones) old.set(b.name, b.getWorldPosition(new THREE.Vector3()));
    const J = n => old.get(n), R = RETARGET;
    const yaw = fig.g.rotation.y - Math.PI / 2; // GLB +X forward -> figure facing
    _fwd.set(Math.sin(fig.g.rotation.y), 0, Math.cos(fig.g.rotation.y));
    /* an unmirrored (left-handed) figure carries its R joints on the anatomical left: he follows the other side's joints */
    const flip = _a.copy(J('shR')).sub(J('shL')).cross(Y).dot(_fwd) > 0;
    const sd = s => (flip ? (s === 'L' ? 'R' : 'L') : s);
    const hipMid = mid(J('th' + sd('L')), J('th' + sd('R'))), shMid = mid(J('sh' + sd('L')), J('sh' + sd('R')));
    _hipLine.copy(J('th' + sd('R'))).sub(J('th' + sd('L')));
    _shLine.copy(J('sh' + sd('R'))).sub(J('sh' + sd('L')));
    _up.copy(shMid).sub(hipMid).normalize();
    frame(_hipLine, Y, D.Hips).multiply(bindInv.hips);
    frame(_shLine, _up, D.Chest).multiply(bindInv.chest);
    D.Spine.slerpQuaternions(D.Hips, D.Chest, R.spine);
    const hb = fig.bones.find(b => b.name === 'head') || fig.bones.find(b => b.name === 'neck');
    if (hb) {
      const e = hb.matrixWorld.elements;
      frame(_hy.set(e[4], e[5], e[6]), _hz.set(e[8], e[9], e[10]), D.Head).multiply(bindInv.head);
    } else D.Head.copy(D.Chest);
    D.Neck.slerpQuaternions(D.Chest, D.Head, R.neck);
    D.ClavicleL.copy(D.Chest); D.ClavicleR.copy(D.Chest);
    /* trunk joints; the pelvis comes down until both planted legs reach their ankles */
    const ankle = {}, toe = {};
    for (const s of ['L', 'R']) {
      ankle[s] = J('ft' + sd(s)).clone(); ankle[s].y += R.ankle;
      const t = J('toe' + sd(s));
      toe[s] = t ? t.clone().sub(J('ft' + sd(s))) : _fwd.clone();
      if (toe[s].lengthSq() < 1e-8) toe[s].copy(_fwd);
      toe[s].normalize();
    }
    /* his pelvis: the old figure's, at his own stature above the ground the old figure stands on */
    const figLeg = J('thL').distanceTo(J('knL')) + J('knL').distanceTo(J('ftL'));
    const ground = Math.min(J('ftL').y, J('ftR').y) - R.figAnkle * figLeg;
    P.Hips.copy(J('pelvis')); P.Hips.y += (R.pelvis / (R.figPelvis * figLeg) - 1) * (P.Hips.y - ground);
    const legK = {};
    for (const s of ['L', 'R']) {
      const L = LIMBS['leg' + s]; legK[s] = Math.min(1, R.leg / (L.l1 + L.l2));
      const reach = R.leg * R.reach;
      put('Thigh' + s, 'Hips');
      _a.copy(ankle[s]).sub(P['Thigh' + s]);
      const flat = _a.x * _a.x + _a.z * _a.z;
      if (_a.y < 0 && _a.lengthSq() > reach * reach && flat < reach * reach)
        P.Hips.y = Math.min(P.Hips.y, P.Hips.y + _a.y + Math.sqrt(reach * reach - flat));
    }
    put('Spine', 'Hips'); put('Chest', 'Spine'); put('Neck', 'Chest'); put('Head', 'Neck');
    for (const s of ['L', 'R']) {
      P['Clavicle' + s].copy(P.Neck); put('UpperArm' + s, 'Clavicle' + s); put('Thigh' + s, 'Hips');
      /* leg: knee on the side of the old figure's knee; a straight leg bends toward its toes */
      const f = sd(s), L = LIMBS['leg' + s];
      _t.copy(J('ft' + f)).sub(J('th' + f)).normalize();
      _k.copy(J('kn' + f)).sub(J('th' + f)); _k.addScaledVector(_t, -_k.dot(_t));
      _a.copy(ankle[s]).sub(P[L.a]).normalize();
      _h.crossVectors(toe[s], _a).addScaledVector(_hipLine, -.5 / (_hipLine.length() || 1));
      _c.crossVectors(_a, _h.addScaledVector(_a, -_h.dot(_a)).normalize());
      limb(L, ankle[s], _k.multiplyScalar(1 / R.pole).add(_c), legK[s]);
      frame(toe[s], Y, D['Foot' + s]).multiply(bindInv['foot' + s]);
      /* arm: elbow on the side of the old figure's elbow; a straight arm keeps the anatomical hinge (across the chest when it
       * hangs or reaches forward, upright when it is held out to the side) */
      const A = LIMBS['arm' + s], hand = J('hand' + f);
      _t.copy(hand).sub(J('sh' + f)).normalize();
      _k.copy(J('el' + f)).sub(J('sh' + f)); _k.addScaledVector(_t, -_k.dot(_t));
      _a.copy(hand).sub(P[A.a]).normalize();
      _b.copy(_shLine).normalize();
      _h.copy(_b).addScaledVector(_up, _a.dot(_b));
      _c.crossVectors(_a, _h.addScaledVector(_a, -_h.dot(_a)).normalize());
      _o2.copy(_k.multiplyScalar(1 / R.pole).add(_c));
      limb(A, hand, _o2);
      /* the collar bone follows the arm part of the way (no vertex is skinned to it: it only carries the shoulder joint) */
      D['Clavicle' + s].slerpQuaternions(D.Chest, D['UpperArm' + s], R.clav);
      put('UpperArm' + s, 'Clavicle' + s);
      limb(A, hand, _o2);
      D['Hand' + s].copy(D['Forearm' + s]);
    }
    D.Ball.copy(D.HandR); put('Ball', 'HandR');
    /* world turns -> bone locals under the root at this yaw */
    _yaw.setFromAxisAngle(Y, yaw - bindYaw);
    const hipsBind = _d.copy(bindHips).applyQuaternion(_yaw);
    root.position.set(P.Hips.x - hipsBind.x, P.Hips.y - hipsBind.y, P.Hips.z - hipsBind.z);
    root.rotation.y = yaw;
    root.updateMatrixWorld(true);
    const worldQ = new Map();
    for (const b of bones) { // traverse order is parent-first
      const bd = bind.get(b.name), d = D[b.name];
      const pq = worldQ.get(b.parent?.name) || _q2.copy(_yaw).multiply(bd.pwq);
      b.position.copy(bd.p); b.scale.setScalar(SCALED[b.name] ? (SCALED[b.name] > 0 ? legK[b.name.slice(-1)] : 1 / legK[b.name.slice(-1)]) : 1);
      if (!d) { b.quaternion.copy(bd.q); worldQ.set(b.name, pq.clone().multiply(bd.q)); continue; }
      const desired = _q.copy(d).multiply(bd.wq).clone();
      b.quaternion.copy(_q2.copy(pq).invert().multiply(desired));
      worldQ.set(b.name, desired);
    }
    ball.position.copy(ball.parent.worldToLocal(_d.copy(P.Ball)));   /* the socket is no hand bone's child: it rides the hand here */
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
          b.scale.setScalar(rtSnap[i].s + (clipSnap[i].s - rtSnap[i].s) * w);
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
