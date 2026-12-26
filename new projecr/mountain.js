// Original mountain powers: 4 Rockslide, 5 Frost ring, 6 Thunderstrike
(() => {
const live = [], ready = { 4: 0, 5: 0, 6: 0 }, names = { 4: 'Rockslide', 5: 'Frost ring', 6: 'Thunderstrike' };
const meshes = scene.children.filter(o => o.isInstancedMesh), M = new THREE.Matrix4(), p = new THREE.Vector3();
const basic = color => new THREE.MeshBasicMaterial({ color, transparent: true, fog: false });
function add(geo, material, x, y, z, life, step) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); scene.add(m);
  live.push({ m, age: 0, life, step });
  return m;
}
function frost(radius) {
  const white = new THREE.Color(0xdff4ff);
  meshes.forEach(mesh => {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, M); p.setFromMatrixPosition(M);
      const near = Math.hypot(p.x - player.x, p.z - player.z) < radius;
      mesh.setColorAt(i, near ? new THREE.Color(3, 4, 6) : mesh.userData.iced?.[i] ? white : new THREE.Color(1, 1, 1));
      if (near) (mesh.userData.iced = mesh.userData.iced || {})[i] = true;
    }
    mesh.instanceColor.needsUpdate = true;
    mesh.material.needsUpdate = !mesh.userData.tinted; mesh.userData.tinted = true;
  });
}
const cast = {
  4(dx, dz) {
    for (let n = 0; n < 14; n++) {
      const side = (Math.random() - .5) * 8, r = .4 + Math.random() * .8;
      let x = player.x + dx * 2 - dz * side, z = player.z + dz * 2 + dx * side;
      const speed = 14 + Math.random() * 10;
      add(new THREE.DodecahedronGeometry(r), new THREE.MeshStandardMaterial({ color: 0x6b6259, flatShading: true }),
        x, heightAt(x, z) + r, z, 2.5, (s, dt) => {
          x += dx * speed * dt; z += dz * speed * dt;
          s.m.position.set(x, heightAt(x, z) + r + Math.abs(Math.sin(s.age * 7 + n)) * .8, z);
          s.m.rotation.x += dt * 8; s.m.rotation.z += dt * 5;
        });
    }
  },
  5() {
    const ring = add(new THREE.TorusGeometry(1, .06, 8, 64).rotateX(Math.PI / 2), basic(0xbfefff),
      player.x, player.y + .5, player.z, 1.2, s => { s.m.scale.set(1 + s.age * 14, 1, 1 + s.age * 14); s.m.material.opacity = 1 - s.age / 1.2; });
    ring.frustumCulled = false;
    frost(16);
  },
  6(dx, dz) {
    for (let n = 0; n < 5; n++) {
      const x = player.x + dx * (8 + n * 6) + Math.random() * 4 - 2, z = player.z + dz * (8 + n * 6) + Math.random() * 4 - 2;
      const points = [];
      for (let i = 0; i <= 10; i++) points.push(new THREE.Vector3(i ? Math.random() * 2 - 1 : 0, i * 4, i ? Math.random() * 2 - 1 : 0));
      const bolt = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 30, .2, 5), basic(0xfff6b0),
        x, heightAt(x, z), z, .5 + n * .12, s => { s.m.visible = s.age > n * .12; s.m.material.opacity = 1 - s.age / s.life; });
      bolt.visible = false;
    }
  }
};
addEventListener('keydown', e => {
  if (!cast[e.key] || e.repeat || ready[e.key] > 0) return;
  ready[e.key] = 3;
  const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
  facing = Math.atan2(dx, dz);
  cast[e.key](dx, dz);
  document.getElementById('msg').textContent = names[e.key] + '!';
});
const bar = document.querySelector('body > div:not(#hud)');
for (const key in names) {
  const b = bar.firstChild.cloneNode();
  b.textContent = key + ' ' + names[key];
  b.addEventListener('pointerdown', e => { e.preventDefault(); dispatchEvent(new KeyboardEvent('keydown', { key })); });
  bar.appendChild(b);
}
const previous = window.updateWorld;
window.updateWorld = (dt, speed) => {
  if (previous) previous(dt, speed);
  for (const k in ready) ready[k] -= dt;
  for (let i = live.length - 1; i >= 0; i--) {
    const s = live[i];
    s.age += dt; s.step(s, dt);
    if (s.age > s.life) { scene.remove(s.m); s.m.geometry.dispose(); s.m.material.dispose(); live.splice(i, 1); }
  }
};
})();