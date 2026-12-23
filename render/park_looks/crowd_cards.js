/* render/park_looks/crowd_cards.js: the impostor crowd (#1421 D part 7). bakeAtlas() renders every figure (crowd_imp.js figureParts) in every
 * pose and view into one colour atlas and one shirt-mask atlas in a single orthographic pass each: figure k sits in its own cell, turned
 * by -view angle, so a parallel camera sees each view at once. cardCrowd() draws every fan of crowd_seats.js as one camera-facing card
 * (cylindrical: it turns about y only) reading its cell; the shirt mask is tinted per fan. update() picks cells (view + pose) from the
 * camera a few times a second (view held, pose from eased excitement only: crowd_imp.js part 14); the shader sways each card. One draw call. look_b1.js: &imp=0 = the capsule crowd. */
import * as THREE from 'three/webgpu';
import { texture, attribute, cameraPosition, vec2, vec3, float, normalize, mix, max, sin, time } from 'three/tsl';
import { IMP_VIEWS, IMP_FIGS, IMP_POSES, IMP_CELL, IMP_CELL_PHONE, IMP_CARD, IMP_FOOT, IMP_SWAY, cardSpan, atlasSize, atlasSlot, CARD_CUT, figureParts, fanVariant, fanCell, bodyPose, easeExcite, swayPeriod, hideCards } from './crowd_imp.js';
import { makePlayer, pairParts } from '../players.js';
import { SHIRTS } from './crowd_seats.js';

const MAT_C = { shirt: 0xe8e8e8, pants: [0x2c3a52, 0x4a4438, 0x23262b, 0x6b6450], hair: [0x1c1612, 0x3a2a1c, 0x2a1d14, 0x8a8a86], shoe: 0x2a2a2a, cup: 0xd8d2c4, phone: 0x16181c };
/* #1674 part 6: the prop a drink / phone fan holds, hung on the +x hand socket (arms[1]); sizes in m, as figureParts' boxes */
const PROP = { cup: { s: [.07, .1, .07], at: [0, .04, .03] }, phone: { s: [.08, .015, .14], at: [0, -.02, .05] } };
const SKIN_C = [0xf1c9a5, 0xd9a27a, 0xb8825a, 0x8a5a3c];
const BAKE_AMB = 1.1, BAKE_KEY = 2.2, BAKE_KEY_DIR = [.3, .9, .6];   /* bake light: soft sky + a high frontal key, so every view reads lit */
const CELL_DT = .25;                                                  /* s between cell updates */
const UNPRE_EPS = .02;   /* part 11: alpha floor when un-premultiplying (texels under alphaTest are cut anyway) */

/* Part 9: figure fig in pose p as the players' own body (makePlayer: the MakeHuman pack when loaded, else the code body) in plain clothes.
 * The shirt is one white material; the mask pass swaps every material for white (shirt) or black, so the card tints only the shirt. */
function bodyFigure(fig, p, mask, mats) {
  const q = bodyPose(fig, p), shirt = mats.shirt ??= new THREE.MeshStandardMaterial({ color: MAT_C.shirt, roughness: .9 });
  const f = makePlayer({ build: q.build, head: q.head, throws: 'L', jersey: shirt, pants: MAT_C.pants[fig], sock: MAT_C.pants[fig], skin: SKIN_C[[0, 2, 1, 3][fig]], hair: MAT_C.hair[fig] });
  f.legs.forEach(l => { l.rotation.x = q.leg[0]; l.scale.y = q.leg[1]; });
  f.arms.forEach((a, i) => { a.rotation.x = q.arms[i][0]; a.scale.y = q.arms[i][1]; });
  if (q.lean) f.rig.up.rotation.x = q.lean;   /* #1674 part 3: the leaning fan's trunk pitched forward (part 6: the phone fan a little) */
  const hand = q.prop && f.sockets && f.sockets.handR;
  if (hand) { const P = PROP[q.prop], m = new THREE.Mesh(new THREE.BoxGeometry(...P.s), mats[q.prop] ??= new THREE.MeshStandardMaterial({ color: MAT_C[q.prop], roughness: .6 })); m.position.set(...P.at); hand.add(m); }
  f.g.position.y = -q.drop * q.k;
  if (mask) {
    const W = mats.w ??= new THREE.MeshBasicMaterial({ color: 0xffffff }), K = mats.k ??= new THREE.MeshBasicMaterial({ color: 0x000000 });
    /* #1674 (owner 12-13: every fan in the same white T-shirt): the pack body draws jersey + pants (and trim + socks) as one joined material
     * (players.js pairMat, #1465 part 15), which is not `shirt`, so the torso was masked black and never tinted; only the cap was. A joined
     * material is now masked per vertex: white on its shirt half, black on the other. */
    const J = mats.join ??= new Map(), M = m => { if (m === shirt) return W; const p = pairParts(m); if (!p || (p.a !== shirt && p.b !== shirt)) return K;
      let j = J.get(m); if (!j) { j = new THREE.MeshBasicNodeMaterial(); j.colorNode = vec3(mix(float(p.a === shirt ? 1 : 0), float(p.b === shirt ? 1 : 0), p.sel)); J.set(m, j); } return j; };
    f.g.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(M) : M(o.material); });
  }
  return f.g;
}

function figureScene(mask, boxes) {
  const scene = new THREE.Scene(), [cw, ch] = cardSpan(), rows = atlasSize().rows;
  const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.SphereGeometry(1, 12, 8), mats = {};
  const mat = (m, fig, tone) => {
    const hex = m === 'pants' ? MAT_C.pants[fig] : m === 'hair' ? MAT_C.hair[fig] : m === 'skin' ? SKIN_C[tone ?? fig] : MAT_C[m], key = `${m}${hex}`;
    if (mask) return mats[m === 'shirt' ? 'w' : 'k'] ??= new THREE.MeshBasicMaterial({ color: m === 'shirt' ? 0xffffff : 0x000000 });
    return mats[key] ??= new THREE.MeshStandardMaterial({ color: hex, roughness: .9 });
  };
  for (let fig = 0; fig < IMP_FIGS; fig++) for (let p = 0; p < IMP_POSES.length; p++) {
    const parts = figureParts(fig, p), { row, col0 } = atlasSlot(fig, p);
    for (let v = 0; v < IMP_VIEWS; v++) {
      const g = new THREE.Group();
      if (!boxes) g.add(bodyFigure(fig, p, mask, mats));
      else for (const q of parts) {
        const m = new THREE.Mesh(q.k === 'box' ? box : ball, mat(q.m, fig, q.tone));
        m.position.set(...q.c); if (q.k === 'box') m.scale.set(...q.s); else m.scale.setScalar(q.s[0]); m.rotation.x = q.rx; g.add(m);
      }
      g.rotation.y = -v * Math.PI * 2 / IMP_VIEWS;                     /* camera at +z sees view v (crowd_imp.js viewIndex) */
      g.position.set((col0 + v + .5) * cw, (rows - 1 - row) * ch + IMP_FOOT, 0); /* row 0 at the top, as atlasCell; floor IMP_FOOT up the cell */
      scene.add(g);
    }
  }
  if (!mask) { scene.add(new THREE.AmbientLight(0xffffff, BAKE_AMB)); const k = new THREE.DirectionalLight(0xffffff, BAKE_KEY); k.position.set(...BAKE_KEY_DIR); scene.add(k); }
  return scene;
}

/* Bake both atlases with the page's renderer. Returns { color, mask } textures (linear, mipmapped). boxes = the part 7 box figures
 * (look_b1 &impbody=0, play.html ?off=impbody); a body that fails to build falls back to them. */
export function bakeAtlas(R, phone, boxes = false) {
  const cell = phone ? IMP_CELL_PHONE : IMP_CELL, A = atlasSize(cell), [cw, ch] = cardSpan();
  const cam = new THREE.OrthographicCamera(0, A.cols * cw, A.rows * ch, 0, -5, 5); cam.position.z = 2;
  const out = {}, prevTarget = R.getRenderTarget(), prevTone = R.toneMapping, clear = new THREE.Color(); R.getClearColor(clear); const prevA = R.getClearAlpha();
  R.toneMapping = THREE.NoToneMapping; R.setClearColor(0x000000, 0);
  for (const mask of [false, true]) {
    const rt = new THREE.RenderTarget(A.w, A.h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    let sc; try { sc = figureScene(mask, boxes); } catch (e) { if (boxes) throw e; console.warn('crowd body bake failed, boxes:', e); boxes = true; sc = figureScene(mask, true); }
    R.setRenderTarget(rt); R.clear(); R.render(sc, cam); out[mask ? 'mask' : 'color'] = rt.texture;
  }
  R.setRenderTarget(prevTarget); R.toneMapping = prevTone; R.setClearColor(clear, prevA);
  return out;
}

/* Cards for the seat list A (crowd_seats.js layout: x, y, z, yaw, shirt, scale). Atlas textures arrive later (setAtlas), the mesh hides till then.
 * opts (part 8, play.html): hex = shirt colour per fan (sRGB hex) instead of SHIRTS[slot]; gain = a float node multiplying the colour (sky light). */
export function cardCrowd(A, phone, opts = {}) {
  const n = A.length / 6, grid = atlasSize(phone ? IMP_CELL_PHONE : IMP_CELL), [cw, ch] = cardSpan();
  const ctr = new Float32Array(n * 12), crn = new Float32Array(n * 8), tint = new Float32Array(n * 12), cell = new Float32Array(n * 8), idx = new Uint32Array(n * 6), V = [], c = new THREE.Color();
  const sway = new Float32Array(n * 8), views = new Int8Array(n).fill(-1);   /* part 14: [omega, phase] per vertex; view shown per fan */
  for (let i = 0; i < n; i++) {
    const [x, y, z, , sh, sc] = A.subarray(i * 6, i * 6 + 6); c.setHex(opts.hex ? opts.hex[i] : SHIRTS[sh]); V.push(fanVariant(i));
    [[-.5, 0], [.5, 0], [.5, 1], [-.5, 1]].forEach(([u, w], k) => { ctr.set([x, y, z], i * 12 + k * 3); crn.set([u * cw * sc, (w * ch - IMP_FOOT) * sc], i * 8 + k * 2); tint.set([c.r, c.g, c.b], i * 12 + k * 3); sway.set([Math.PI * 2 / swayPeriod(V[i]), V[i].phase], i * 8 + k * 2); });
    idx.set([0, 1, 2, 0, 2, 3].map(k => i * 4 + k), i * 6);
  }
  const geo = new THREE.BufferGeometry(), cellAttr = new THREE.BufferAttribute(cell, 2), crnAttr = new THREE.BufferAttribute(Float32Array.from(crn), 2);
  geo.setAttribute('position', new THREE.BufferAttribute(ctr, 3)); geo.setAttribute('crn', crnAttr);
  geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3)); geo.setAttribute('cell', cellAttr); geo.setAttribute('sway', new THREE.BufferAttribute(sway, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const uk = new Float32Array(n * 8); for (let i = 0; i < n; i++) uk.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8); geo.setAttribute('uvk', new THREE.BufferAttribute(uk, 2));   /* corner in the cell */
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const mat = new THREE.MeshBasicNodeMaterial({ alphaTest: CARD_CUT, side: THREE.DoubleSide });
  const P = attribute('position', 'vec3'), K = attribute('crn', 'vec2'), d = normalize(vec2(cameraPosition.x.sub(P.x), cameraPosition.z.sub(P.z)));
  /* part 14: the card leans sideways by IMP_SWAY m at the head (0 at the floor), its own period and phase: fans sway, they do not hop */
  const W = attribute('sway', 'vec2'), lean = sin(time.mul(W.x).add(W.y)).mul(IMP_SWAY).mul(K.y.add(IMP_FOOT).div(cardSpan()[1]));
  mat.positionNode = P.add(vec3(d.y, 0, d.x.negate()).mul(K.x.add(lean))).add(vec3(0, 1, 0).mul(K.y));   /* right = up x toward-camera */
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.visible = false;
  let last = -1e9, count = n, exS = [0, 0], side = opts.side ? Uint8Array.from(opts.side) : new Uint8Array(n);   /* #1674 part 5: eased excitement per side; side[i] = the fan's team slot */
  return {
    mesh,
    setAtlas({ color, mask }) {
      const st = attribute('uvk', 'vec2'), cv = attribute('cell', 'vec2').add(st.mul(vec2(1 / grid.cols, 1 / grid.rows)));
      const uv = vec2(cv.x, cv.y.oneMinus());   /* part 14: crowd_imp.js rtV, render-target v runs down on both backends (was upside down) */
      /* part 11: mips average the body with the clear (0,0,0,0), so edge texels come out dark (premultiplied); divide by alpha */
      const col = texture(color, uv), mk = texture(mask, uv), m = mk.r.div(max(mk.a, UNPRE_EPS)).clamp(0, 1);
      const lit = col.rgb.div(max(col.a, UNPRE_EPS)).mul(mix(vec3(1), attribute('tint', 'vec3'), m)); mat.colorNode = opts.gain ? lit.mul(opts.gain) : lit; mat.opacityNode = col.a;
      mat.maskShadowNode = col.a.greaterThan(CARD_CUT);   /* #1565 part 2: the shadow pass keeps the figure, not the quad (castShadow is set by the caller) */
      mat.needsUpdate = true; mesh.visible = true;
    },
    /* draw only the first k fans (play.html quality tiers draw a prefix of its shuffled fan list) */
    setCount(k) { count = Math.max(0, Math.min(n, k)); geo.setDrawRange(0, count * 6); last = -1e9; },
    /* setHidden (#479): hidden[i] truthy = fan i is not drawn (a closed stand), null = all; same order as A */
    setHidden(h) { crnAttr.array.set(hideCards(crn, h)); crnAttr.needsUpdate = true; },
    /* face (#1620): optional (x, z, yaw) -> the yaw the fan shows now (render/attention.js gazeYaw: turned toward the play inside the seat limit); none = the seat's own yaw */
    /* setSide: the team slot per fan, same order as A (the seats' teams change when the park recolours) */
    setSide(s) { side = Uint8Array.from(s); },
    /* ex: one number for both sides, or [side 0, side 1] (render/crowd_react.js) */
    update(cx, cz, t, ex = 0, face = null) {
      if (t - last < CELL_DT) return; const to = Array.isArray(ex) ? ex : [ex, ex], dt = last < -1e8 ? 0 : Math.min(t - last, 1); exS = [easeExcite(exS[0], to[0], dt), easeExcite(exS[1], to[1], dt)]; last = t;
      for (let i = 0; i < count; i++) { const [u0, v0, vw] = fanCell(V[i], A[i * 6], A[i * 6 + 2], face ? face(A[i * 6], A[i * 6 + 2], A[i * 6 + 3]) : A[i * 6 + 3], cx, cz, exS[side[i]], views[i]); views[i] = vw; for (let k = 0; k < 4; k++) cell.set([u0, v0], i * 8 + k * 2); }
      cellAttr.needsUpdate = true;
    }
  };
}
