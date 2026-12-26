// Original powers: 1 Undertow (pull), 2 Shockburst (push), 3 Starlance (fused blast)
(() => {
const meshes = scene.children.filter(o => o.isInstancedMesh); // 0-3 pines, 4 rocks, 5 grass, 6 flowers
const M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
const live = [], ready = [0, 0, 0];
const glow = color => new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, depthWrite: false, fog: false });
const kinds = [
  { color: 0x22e0c0, speed: 14, life: 2.2, radius: 9, wait: 2, note: 220, geo: () => new THREE.TorusKnotGeometry(.6, .12, 80, 8) },
  { color: 0xffb020, speed: 32, life: 1.3, radius: 6, wait: 1.5, note: 110, geo: () => new THREE.IcosahedronGeometry(.7, 1) },
  { color: 0xc8ffd8, speed: 50, life: 2, radius: 5, wait: 6, note: 55, geo: () => new THREE.ConeGeometry(1.4, 6, 6).rotateX(Math.PI / 2) }
];
let ac, pose = 0;
function zap(f) {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  ac.resume();
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f * 4, t); o.frequency.exponentialRampToValueAtTime(f, t + .6);
  g.gain.setValueAtTime(.15, t); g.gain.exponentialRampToValueAtTime(.001, t + .7);
  o.connect(g); g.connect(ac.destination); o.start(); o.stop(t + .7);
}
addEventListener('keydown', e => {
  const i = ['1', '2', '3'].indexOf(e.key);
  if (i < 0 || e.repeat || ready[i] > 0) return;
  const k = kinds[i], mesh = new THREE.Mesh(k.geo(), glow(k.color));
  const dir = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); // where the camera looks
  facing = Math.atan2(dir.x, dir.z);
  mesh.position.copy(player).addScaledVector(dir, 2); mesh.position.y += 2;
  mesh.lookAt(mesh.position.clone().add(dir));
  mesh.add(new THREE.PointLight(k.color, 3, 25));
  mesh.add(new THREE.Mesh(new THREE.SphereGeometry(.4, 16, 12), new THREE.MeshBasicMaterial({ color: k.color, fog: false })));
  scene.add(mesh);
  pose = .9;
  document.getElementById('msg').textContent = ['Undertow!', 'Shockburst!', 'Starlance!'][i];
  live.push({ i, k, mesh, dir, age: -.45 }); // negative age = charging
  ready[i] = k.wait; zap(k.note);
});
function affect(s, dt) {
  const c = s.mesh.position;
  meshes.forEach((m, j) => {
    if (j < 4 && s.i !== 2) return; // only Starlance fells pines
    let changed = false;
    for (let n = 0; n < m.count; n++) {
      m.getMatrixAt(n, M); M.decompose(p, q, sc);
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
      if (d > s.k.radius || !sc.x) continue;
      if (s.i === 2) { sc.setScalar(0); if (j < 4) trees[n][3] = -10; } // also removes collision
      else {
        const step = (s.i === 0 ? -Math.min(8 * dt, d) : 25 * dt) / (d || 1);
        p.x += dx * step; p.z += dz * step;
        p.y = heightAt(p.x, p.z) + .25 * sc.y;
      }
      m.setMatrixAt(n, M.compose(p, q, sc)); changed = true;
    }
    if (changed) m.instanceMatrix.needsUpdate = true;
  });
}
const previous = window.updateWorld;
window.updateWorld = (dt, speed) => {
  if (previous) previous(dt, speed);
  ready.forEach((v, i) => ready[i] = v - dt);
  if ((pose -= dt) > 0) { // both arms thrust forward while casting
    arms.forEach((a, i) => { a.top.rotation.x = -1.7; a.top.rotation.z = i ? -.25 : .25; a.joint.rotation.x = 0; });
    body.rotation.x = -.12;
  }
  for (let n = live.length - 1; n >= 0; n--) {
    const s = live[n];
    s.age += dt;
    s.mesh.rotation.z += dt * 9;
    if (s.age < 0) { s.mesh.scale.setScalar(1 + s.age * 2); continue; }
    s.mesh.position.addScaledVector(s.dir, s.k.speed * dt);
    s.mesh.scale.setScalar(1 + s.age * (s.i === 1 ? 2 : .3));
    s.mesh.material.opacity = Math.min(1, (s.k.life - s.age) * 2);
    affect(s, dt);
    if (s.age > s.k.life) { scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); live.splice(n, 1); }
  }
};
})();

// Clickable buttons for the powers, plus on-screen diagnostics
(() => {
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;right:16px;top:16px;display:flex;flex-direction:column;gap:8px';
  ['1 Undertow', '2 Shockburst', '3 Starlance'].forEach(label => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:12px 16px;font:inherit;color:#fff;background:#173247;border:2px solid #fff;border-radius:8px;cursor:pointer';
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      dispatchEvent(new KeyboardEvent('keydown', { key: label[0] }));
    });
    bar.appendChild(b);
  });
  document.body.appendChild(bar);
  const say = text => document.getElementById('msg').textContent = text;
  addEventListener('error', e => say('Error: ' + e.message));
  // script.js must be the new version, or powers never move
  setTimeout(() => { if (renderer.shadowMap.autoUpdate) say('Old script.js in use. Replace it with the new one.'); }, 1000);
})();