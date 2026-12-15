/* Own the delivery only. The existing fielder keeps posing under it for
 * backing up a play, walking back to the rubber and taking the return throw. */
export const PLAYER_ID = 'owls-p1';
export const canPitch = (e, player) => e.k === 'P' && player?.id === PLAYER_ID &&
  player.throws === 'R' && !e.po && !e.bk && e.r !== 'ibb';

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
  const releaseOffset = sample(release);
  const scale = 1.90 / 1.76; // roster height / estimated standing height in metres
  root.scale.setScalar(scale);
  return {
    root,
    place(x,z) {
      root.position.set(x,0,z);
      return releaseOffset.map((v,j) => v*scale + root.position.getComponent(j));
    },
    pose(u, nominalRelease, fielding) {
      const t = u < nominalRelease ? release * Math.max(0,u) / nominalRelease
        : release + (u - nominalRelease);
      root.visible = !fielding && t <= clip.duration;
      return root.visible ? sample(t) : null;
    }
  };
}
