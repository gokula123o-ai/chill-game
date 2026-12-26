if (!window.THREE) {
  document.getElementById('msg').textContent = 'Three.js did not load. Check your internet and reload.';
}

// ---------- Renderer, scene, light ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb4cfe8, 0.0028);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 1500);

const sunDir = new THREE.Vector3(0.55, 0.6, 0.35).normalize();
scene.add(new THREE.HemisphereLight(0xbfdcff, 0x52603c, 0.65));
const sun = new THREE.DirectionalLight(0xfff0d8, 1.7);
sun.castShadow = true;
const size = Math.min(2048, renderer.capabilities.maxTextureSize);
sun.shadow.mapSize.set(size, size);
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 320 });
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

// ---------- Sky with drifting clouds ----------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { time: { value: 0 }, sunDir: { value: sunDir } },
  vertexShader: `varying vec3 d; void main(){ d = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform float time; uniform vec3 sunDir; varying vec3 d;
    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+1.),f.x), f.y); }
    void main(){
      vec3 v = normalize(d);
      vec3 c = mix(vec3(.71,.81,.91), vec3(.18,.43,.78), pow(max(v.y,0.),.6));
      vec2 p = v.xz/(v.y+.18)*2.2 + time*.012;
      float k = n(p)*.5 + n(p*2.1)*.27 + n(p*4.3)*.15 + n(p*8.7)*.08;
      c = mix(c, vec3(.98), smoothstep(.52,.78,k) * smoothstep(.02,.25,v.y));
      float s = max(dot(v,sunDir),0.);
      c += vec3(1.,.85,.6) * (pow(s,900.) + pow(s,12.)*.18);
      gl_FragColor = vec4(c,1.);
    }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
scene.add(sky);

// ---------- Terrain ----------
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  let u = x - i, v = z - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = THREE.MathUtils.smoothstep;
function heightAt(x, z) {
  let h = 2 + noise(x * .03, z * .03) * 5 + noise(x * .1, z * .1) * 1.2;
  let ridge = 0, amp = 1, f = .011;
  for (let o = 0; o < 5; o++) {
    const r = 1 - Math.abs(noise(x * f + 17, z * f + 9) * 2 - 1);
    ridge += r * r * amp; amp *= .48; f *= 2.1;
  }
  h += smooth(Math.hypot(x, z), 55, 230) * ridge * 55;
  h -= (1 - smooth(Math.hypot(x, z + 48), 18, 52)) * 16; // lake basin
  return h;
}

function detailTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#ddd'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 22000; i++) {
    const s = 150 + Math.random() * 105 | 0;
    g.fillStyle = `rgb(${s},${s},${s})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(90, 90);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

const ground = new THREE.PlaneGeometry(640, 640, 360, 360);
ground.rotateX(-Math.PI / 2);
const pos = ground.attributes.position;
for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
ground.computeVertexNormals();
const colors = [], col = new THREE.Color();
const grass = new THREE.Color(0x55762f), dry = new THREE.Color(0x8a8a45), rock = new THREE.Color(0x74706a),
      snow = new THREE.Color(0xf4f8ff), sand = new THREE.Color(0xa99d7d);
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), up = ground.attributes.normal.getY(i);
  const n = noise(x * .15, z * .15);
  col.copy(grass).lerp(dry, noise(x * .045, z * .045));
  if (y < 1.2) col.copy(sand);
  col.lerp(rock, Math.max(1 - smooth(up, .66, .84), smooth(y + n * 8, 30, 42)));
  col.lerp(snow, smooth(y + n * 12, 48, 60) * smooth(up, .45, .75));
  col.multiplyScalar(.88 + n * .24).convertSRGBToLinear();
  colors.push(col.r, col.g, col.b);
}
ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
const terrain = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), roughness: .95 }));
terrain.castShadow = terrain.receiveShadow = true;
scene.add(terrain);

const mat = (color, extra) => {
  const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: .85 }, extra));
  m.color.setHex(color).convertSRGBToLinear();
  return m;
};

// ---------- Pines, rocks, grass ----------
const dummy = new THREE.Object3D();
function scatter(parts, count, minY, maxY, range, minS, maxS) {
  const spots = [];
  for (let t = 0; spots.length < count && t < count * 20; t++) {
    const x = (Math.random() - .5) * range, z = (Math.random() - .5) * range, y = heightAt(x, z);
    if (y < minY || y > maxY || Math.hypot(x, z - 10) < 7) continue;
    spots.push([x, y, z, minS + Math.random() * (maxS - minS), Math.random() * 6.28]);
  }
  for (const [geo, material, offset] of parts) {
    const mesh = new THREE.InstancedMesh(geo, material, spots.length);
    spots.forEach(([x, y, z, s, r], i) => {
      dummy.position.set(x, y + offset * s, z);
      dummy.scale.setScalar(s); dummy.rotation.set(0, r, 0); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  return spots;
}
const trees = scatter([
  [new THREE.CylinderGeometry(.18, .3, 2, 8), mat(0x5a3d28), 1],
  [new THREE.ConeGeometry(1.9, 3, 11), mat(0x1f4a2c), 2.8],
  [new THREE.ConeGeometry(1.45, 2.7, 11), mat(0x275735), 4.2],
  [new THREE.ConeGeometry(.95, 2.3, 11), mat(0x2f6440), 5.5]
], 1100, 1.6, 32, 420, .6, 1.5);
scatter([[new THREE.DodecahedronGeometry(1, 0), mat(0x827d75, { flatShading: true }), .25]], 450, -3, 55, 400, .3, 1.8);
scatter([[new THREE.ConeGeometry(.07, .6, 4), mat(0x6f9436), .25]], 9000, 1.2, 18, 170, .5, 1.3);
scatter([[new THREE.IcosahedronGeometry(.09, 0), mat(0xf4d03f), .25]], 900, 1.4, 14, 150, .7, 1.2);

// ---------- Reflective lake ----------
const rt = new THREE.WebGLRenderTarget(1024, 1024);
rt.texture.encoding = THREE.sRGBEncoding;
const mirrorCam = camera.clone();
const texMatrix = new THREE.Matrix4();
const water = new THREE.Mesh(new THREE.CircleGeometry(58, 96), new THREE.ShaderMaterial({
  uniforms: { tex: { value: rt.texture }, texMatrix: { value: texMatrix }, time: skyMat.uniforms.time, sunDir: { value: sunDir } },
  vertexShader: `uniform mat4 texMatrix; varying vec4 uvr; varying vec3 w;
    void main(){ vec4 p = modelMatrix*vec4(position,1.); w = p.xyz; uvr = texMatrix*p;
      gl_Position = projectionMatrix*viewMatrix*p; }`,
  fragmentShader: `uniform sampler2D tex; uniform float time; uniform vec3 sunDir; varying vec4 uvr; varying vec3 w;
    void main(){
      vec2 r = vec2(sin(w.x*1.3+time*1.4)+sin((w.x+w.z)*2.7-time*1.9),
                    cos(w.z*1.7+time*1.2)+sin((w.z-w.x)*3.1+time*2.2)) * .5;
      vec3 refl = texture2D(tex, uvr.xy/uvr.w + r*.006).rgb;
      vec3 v = normalize(cameraPosition-w), n = normalize(vec3(r.x*.06,1.,r.y*.06));
      float fres = .35 + .65*pow(1.-max(dot(v,n),0.),3.);
      vec3 c = mix(vec3(.03,.2,.23), refl, fres);
      c += vec3(1.,.9,.7)*pow(max(dot(reflect(-sunDir,n),v),0.),300.);
      gl_FragColor = vec4(c,1.);
    }`
}));
water.rotation.x = -Math.PI / 2;
water.position.set(0, 0, -48);
scene.add(water);

const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05)];
function renderReflection(target) {
  mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
  mirrorCam.lookAt(target.x, -target.y, target.z);
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  mirrorCam.updateMatrixWorld();
  texMatrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1)
    .multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
  water.visible = false;
  renderer.clippingPlanes = clip;
  renderer.setRenderTarget(rt);
  renderer.render(scene, mirrorCam);
  renderer.setRenderTarget(null);
  renderer.clippingPlanes = [];
  water.visible = true;
}

// ---------- Hiker with backpack ----------
function part(parent, geo, color, x, y, z) {
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 16);
const ball = r => new THREE.SphereGeometry(r, 24, 18);

const hiker = new THREE.Group(), body = new THREE.Group();
hiker.add(body); scene.add(hiker);
part(body, cyl(.27, .23, .7), 0xc4432b, 0, 1.3, 0);     // jacket
part(body, ball(.27), 0xc4432b, 0, 1.63, 0).scale.y = .55;
part(body, ball(.21), 0xe0ac85, 0, 1.92, 0);            // head
part(body, ball(.22), 0x2c4a6e, 0, 2.0, -.02).scale.y = .65; // beanie
[-.075, .075].forEach(x => part(body, ball(.027), 0x1b1b1b, x, 1.94, .19));
part(body, box(.46, .6, .28), 0x3f6b45, 0, 1.35, -.36); // backpack
part(body, box(.34, .25, .1), 0x2f5235, 0, 1.22, -.53);
part(body, cyl(.11, .11, .58), 0xd9a441, 0, 1.73, -.36).rotation.z = Math.PI / 2;
[-.15, .15].forEach(x => part(body, box(.06, .55, .04), 0x26351f, x, 1.37, .26));

function limb(x, y, upper, lower, r, c1, c2, end, endColor) {
  const top = new THREE.Group(), joint = new THREE.Group();
  top.position.set(x, y, 0); joint.position.y = -upper;
  body.add(top); top.add(joint);
  part(top, cyl(r, r * .85, upper), c1, 0, -upper / 2, 0);
  part(joint, ball(r * .9), c1, 0, 0, 0);
  part(joint, cyl(r * .85, r * .7, lower), c2, 0, -lower / 2, 0);
  part(joint, end, endColor, 0, -lower, end.parameters.depth ? .07 : 0);
  return { top, joint };
}
const legs = [-.14, .14].map(x => limb(x, .98, .45, .45, .12, 0x33404d, 0x33404d, box(.2, .14, .36), 0x4a2f1d));
const arms = [-.35, .35].map(x => limb(x, 1.6, .34, .32, .085, 0xc4432b, 0xc4432b, ball(.075), 0xe0ac85));

// ---------- Flags to discover ----------
const flags = [[55, -20], [-85, 45], [40, 100], [-70, -115]].map(([x, z]) => {
  const g = new THREE.Group();
  g.position.set(x, heightAt(x, z), z);
  part(g, cyl(.08, .08, 7), 0xdddddd, 0, 3.5, 0);
  part(g, box(1.8, 1, .06), 0xe3262f, .95, 6.4, 0);
  scene.add(g);
  return g;
});
let found = 0;

// ---------- Input ----------
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => Object.keys(keys).forEach(k => keys[k] = false));
let yaw = 0, pitch = .2, dist = 7, drag = false;
const el = renderer.domElement;
el.addEventListener('pointerdown', e => { drag = true; el.setPointerCapture(e.pointerId); });
el.addEventListener('pointerup', () => drag = false);
el.addEventListener('pointermove', e => {
  if (!drag) return;
  yaw -= e.movementX * .005;
  pitch = THREE.MathUtils.clamp(pitch + e.movementY * .004, -.15, 1.2);
});
el.addEventListener('wheel', e => dist = THREE.MathUtils.clamp(dist + e.deltaY * .01, 4, 20), { passive: true });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- Game loop ----------
const player = new THREE.Vector3(0, heightAt(0, 14), 14);
const vel = new THREE.Vector2(), focus = player.clone().setY(player.y + 1.7);
let vy = 0, grounded = true, phase = 0, facing = Math.PI;
const clock = new THREE.Clock();
const damp = k => 1 - Math.exp(-k);

function tick() {
  const dt = Math.min(clock.getDelta(), .05);
  skyMat.uniforms.time.value += dt;

  let fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  let side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const len = Math.hypot(fwd, side) || 1;
  const run = keys.ShiftLeft || keys.ShiftRight;
  const rise = heightAt(player.x + vel.x * .1, player.z + vel.y * .1) - heightAt(player.x, player.z);
  const top = (run ? 10 : 4) * THREE.MathUtils.clamp(1 - rise * .6, .55, 1.15); // slower uphill
  const tx = (-Math.sin(yaw) * fwd + Math.cos(yaw) * side) / len * top;
  const tz = (-Math.cos(yaw) * fwd - Math.sin(yaw) * side) / len * top;
  const grip = grounded ? 10 : 2; // momentum carries through jumps
  vel.x += (tx - vel.x) * damp(grip * dt);
  vel.y += (tz - vel.y) * damp(grip * dt);

  const nx = THREE.MathUtils.clamp(player.x + vel.x * dt, -300, 300);
  const nz = THREE.MathUtils.clamp(player.z + vel.y * dt, -300, 300);
  const blocked = (px, pz) => heightAt(px, pz) < -.7 ||
    trees.some(([x, , z, s]) => Math.hypot(px - x, pz - z) < .35 * s + .25);
  // slide along obstacles instead of stopping dead
  if (!blocked(nx, nz)) { player.x = nx; player.z = nz; }
  else if (!blocked(nx, player.z)) { player.x = nx; vel.y = 0; }
  else if (!blocked(player.x, nz)) { player.z = nz; vel.x = 0; }
  else vel.set(0, 0);

  const floor = heightAt(player.x, player.z);
  if (keys.Space && grounded) { vy = 7; grounded = false; }
  vy -= 20 * dt;
  player.y += vy * dt;
  if (player.y <= floor || (grounded && vy < 0 && player.y - floor < .5)) { player.y = floor; vy = 0; grounded = true; }
  else grounded = false;
  hiker.position.copy(player);

  const speed = vel.length();
  if (speed > .3) {
    const want = Math.atan2(vel.x, vel.y);
    facing += Math.atan2(Math.sin(want - facing), Math.cos(want - facing)) * damp(12 * dt);
  }
  hiker.rotation.y = facing;

  // walk and run animation
  const move = Math.min(speed / 4, 1), sprint = smooth(speed, 4, 10);
  phase += speed * dt * (1.8 - sprint * .65);
  const swing = (.55 + sprint * .4) * move;
  for (let i = 0; i < 2; i++) {
    const p = phase + i * Math.PI, s = Math.sin(p);
    legs[i].top.rotation.x = grounded ? s * swing : -.5 + i * .7;
    legs[i].joint.rotation.x = grounded ? Math.max(0, -Math.cos(p)) * (.8 + sprint) * move : .9;
    arms[i].top.rotation.x = -s * swing * .9;
    arms[i].top.rotation.z = (i ? 1 : -1) * .08;
    arms[i].joint.rotation.x = -.2 - sprint * 1.1;
  }
  const breathe = Math.sin(skyMat.uniforms.time.value * 2) * .012 * (1 - move);
  body.position.y = Math.abs(Math.cos(phase)) * (.06 + sprint * .09) * move + breathe;
  body.rotation.x = .05 * move + sprint * .22;

  flags.forEach(f => {
    f.children[1].rotation.y = Math.sin(skyMat.uniforms.time.value * 3 + f.position.x) * .25;
    if (!f.userData.found && Math.hypot(player.x - f.position.x, player.z - f.position.z) < 3) {
      f.userData.found = true;
      found++;
      document.getElementById('flags').textContent = found + ' / 4';
      document.getElementById('msg').textContent = found === 4 ? 'You found every flag!' : 'Flag found. Keep exploring.';
    }
  });
  document.getElementById('alt').textContent = Math.round(1200 + player.y * 18);

  // camera follow
  focus.lerp(new THREE.Vector3(player.x, player.y + 1.7, player.z), damp(12 * dt));
  camera.position.set(
    focus.x + Math.sin(yaw) * Math.cos(pitch) * dist,
    focus.y + Math.sin(pitch) * dist,
    focus.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + .6, .6);
  camera.lookAt(focus);
  sky.position.copy(camera.position);
  sun.position.copy(player).addScaledVector(sunDir, 150);
  sun.target.position.copy(player);

  if (window.updateWorld) updateWorld(dt, speed);
  renderer.shadowMap.needsUpdate = true; // shadows once per frame, not twice
  if (Math.hypot(player.x, player.z + 48) < 220) renderReflection(focus);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
renderer.shadowMap.autoUpdate = false;
requestAnimationFrame(tick); // lets atmosphere.js load first