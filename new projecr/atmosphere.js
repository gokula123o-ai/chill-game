// Day-night, weather, wind, particles and audio. Loads after script.js.
(() => {
const hemi = scene.children.find(o => o.isHemisphereLight);
const rand = (a, b) => a + Math.random() * (b - a);
const C = h => new THREE.Color(h);
const lerp = THREE.MathUtils.lerp;
let hour = 9, wi = 0, hold = 60, rain = 0, cover = .15, wind = .3, flash = 0, bolt = 5;
let lastStep = 0, wasGrounded = true, fall = 0, lastFound = 0, chirp = 2;
const weathers = [
  { name: 'Clear', rain: 0, cover: .15, wind: .3 },
  { name: 'Overcast', rain: 0, cover: .8, wind: .6 },
  { name: 'Rain', rain: .6, cover: .9, wind: .8 },
  { name: 'Storm', rain: 1, cover: 1, wind: 1.6 }];
const info = document.createElement('p');
document.getElementById('hud').appendChild(info);

// Sky: add night, stars, sunset and cloud cover
const U = skyMat.uniforms;
Object.assign(U, { day: { value: 1 }, dusk: { value: 0 }, cover: { value: 0 }, flash: { value: 0 } });
skyMat.fragmentShader = skyMat.fragmentShader
  .replace('uniform float time;', 'uniform float time,day,dusk,cover,flash;')
  .replace('vec2 p = v.xz', `c = mix(vec3(.015,.025,.07), c, day);
      c = mix(c, vec3(.95,.45,.25), dusk*pow(1.-max(v.y,0.),4.));
      c += step(.997, h(floor(v.xz/(v.y+1.)*260.))) * (1.-day)*(1.-cover)*step(0.,v.y);
      vec2 p = v.xz`)
  .replace('vec3(.98), smoothstep(.52,.78,k)', 'vec3(mix(.98,.45,cover))*(.12+.88*day), smoothstep(.52-cover*.35,.78-cover*.3,k)')
  .replace('gl_FragColor', 'c += flash*.6; gl_FragColor')
  .replace('c += vec3(1.,.85,.6)', 'c += (1.-cover*.9)*vec3(1.,.85,.6)');
skyMat.needsUpdate = true;

// Wind sway on pine crowns and grass
const uw = { t: U.time, w: { value: .3 } };
scene.children.filter(o => o.isInstancedMesh).forEach((m, i) => {
  const k = i >= 1 && i <= 3 ? .025 : i === 5 ? .22 : 0;
  if (!k) return;
  m.material.onBeforeCompile = s => {
    s.uniforms.windT = uw.t; s.uniforms.windW = uw.w;
    s.vertexShader = 'uniform float windT, windW;\n' + s.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.x += sin(windT*2.2 + instanceMatrix[3].x*.3 + instanceMatrix[3].z*.2)
        * windW * ${k} * max(position.y + ${i === 5 ? '.3' : '1.5'}, 0.);`);
  };
  m.material.customProgramCacheKey = () => 'wind' + i;
});

// Rain streaks around the camera
const N = 2500, rp = new Float32Array(N * 6), drops = [];
for (let i = 0; i < N; i++) drops.push([rand(-30, 30), rand(-10, 25), rand(-30, 30)]);
const rg = new THREE.BufferGeometry();
rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
const rainMesh = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xbcd4ee, transparent: true, opacity: .45 }));
rainMesh.frustumCulled = false; scene.add(rainMesh);

// Pooled dust, splash and snow puffs
const M = 300, pp = new Float32Array(M * 3).fill(-999), pc = new Float32Array(M * 3), parts = [];
const pg = new THREE.BufferGeometry();
pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
const puffs = new THREE.Points(pg, new THREE.PointsMaterial({ size: .13, vertexColors: true, transparent: true, opacity: .8, depthWrite: false }));
puffs.frustumCulled = false; scene.add(puffs);
let next = 0;
function burst(color, n, up) {
  const c = C(color);
  while (n--) {
    const i = next++ % M;
    parts[i] = { life: rand(.3, .7), v: [rand(-1, 1), rand(.3, up), rand(-1, 1)] };
    pp.set([player.x + rand(-.2, .2), player.y + .1, player.z + rand(-.2, .2)], i * 3);
    pc.set([c.r, c.g, c.b], i * 3);
  }
}

// Synthesised audio (starts on first key or click)
let ac, out, noiseBuf, windG, windF, rainG, muted = false;
function startAudio() {
  if (ac) return ac.resume();
  ac = new (window.AudioContext || window.webkitAudioContext)();
  out = ac.createGain(); out.gain.value = muted ? 0 : .7; out.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const loop = (type, f) => {
    const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; g.gain.value = 0;
    s.connect(fl); fl.connect(g); g.connect(out); s.start();
    return [g, fl];
  };
  [windG, windF] = loop('lowpass', 400);
  [rainG] = loop('highpass', 1800);
}
function sound(src, vol, dur, pan, delay) {
  const g = ac.createGain(), t = ac.currentTime + delay;
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + .01);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  src.connect(g);
  if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); }
  else g.connect(out);
  src.start(t); src.stop(t + dur);
}
function hiss(freq, vol, dur, pan = 0, delay = 0) {
  if (!ac) return;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = freq; s.connect(f);
  sound({ connect: n => f.connect(n), start: t => s.start(t, Math.random()), stop: t => s.stop(t) }, vol, dur, pan, delay);
}
function tone(freq, vol, dur, pan = 0, delay = 0) {
  if (!ac) return;
  const o = ac.createOscillator(); o.frequency.value = freq;
  sound(o, vol, dur, pan, delay);
}
function surface() {
  const y = player.y;
  if (heightAt(player.x, player.z) < 0) return [0x9fd0e0, 2500, .3, 18];
  if (y > 50) return [0xffffff, 700, .2, 8];
  if (y > 33) return [0x8d8880, 3500, .16, 3];
  if (y < 1.2) return [0xc8b98e, 1400, .18, 7];
  return [rain > .3 ? 0x8fb0c0 : 0x8a8a55, rain > .3 ? 1800 : 900, .2, 4];
}

addEventListener('keydown', e => {
  startAudio();
  if (e.repeat) return;
  if (e.code === 'KeyT') hour = (hour + 3) % 24;
  if (e.code === 'KeyR') { wi = (wi + 1) % weathers.length; hold = 90; }
  if (e.code === 'KeyM' && out) { muted = !muted; out.gain.value = muted ? 0 : .7; }
});
addEventListener('pointerdown', startAudio);

window.updateWorld = (dt, speed) => {
  const t = U.time.value;
  hour = (hour + dt / 15) % 24; // one day is 6 minutes
  if ((hold -= dt) < 0) { wi = Math.floor(Math.random() * 4); hold = rand(45, 90); }
  const w = weathers[wi], k = damp(dt * .4);
  rain = lerp(rain, w.rain, k); cover = lerp(cover, w.cover, k); wind = lerp(wind, w.wind, k);
  uw.w.value = wind;

  // lighting
  const a = (hour - 6) / 24 * Math.PI * 2;
  sunDir.set(Math.cos(a) * .8, Math.sin(a), .35).normalize();
  const day = smooth(sunDir.y, -.12, .25), dusk = (1 - smooth(Math.abs(sunDir.y), 0, .35)) * (1 - cover * .7);
  flash = Math.max(0, flash - dt * 5);
  if (wi === 3 && (bolt -= dt) < 0) {
    bolt = rand(4, 11); flash = 1;
    const d = rand(.3, 2.5), pan = rand(-.8, .8);
    hiss(300, .9, 2.5, pan, d); hiss(120, .8, 3.5, pan, d + .2);
  }
  U.day.value = day; U.dusk.value = dusk; U.cover.value = cover; U.flash.value = flash;
  const up = sunDir.y >= 0; // below the horizon the light acts as the moon
  sun.position.copy(player);
  sun.position.x += sunDir.x * (up ? 150 : -150);
  sun.position.y += Math.max(Math.abs(sunDir.y), .08) * 150;
  sun.position.z += sunDir.z * 150;
  sun.color.copy(C(0x8fa8d8).lerp(C(0xfff0d8), day).lerp(C(0xff8a45), dusk));
  sun.intensity = lerp(.35, 1.7, day) * (1 - cover * .65) * smooth(Math.abs(sunDir.y), 0, .12);
  hemi.intensity = lerp(.25, .65, day) + flash * 2;
  scene.fog.color.copy(C(0x0b1226).lerp(C(0xb4cfe8), day).lerp(C(0x6d7884), cover * day).lerp(C(0xe09a70), dusk * .6));
  scene.fog.density = .0028 + rain * .006 + cover * .001 + dusk * .0015;

  // rain
  const n = Math.floor(N * rain);
  for (let i = 0; i < n; i++) {
    const d = drops[i];
    d[1] -= 28 * dt; d[0] += wind * 5 * dt;
    if (d[1] < -10) d[1] += 35;
    if (d[0] > 30) d[0] -= 60;
    const x = camera.position.x + d[0], y = camera.position.y + d[1], z = camera.position.z + d[2];
    rp.set([x, y, z, x - wind * .12, y + .7, z], i * 6);
  }
  rg.setDrawRange(0, n * 2); rg.attributes.position.needsUpdate = true;

  // footsteps, landings, puffs
  const s = surface(), step = Math.floor(phase / Math.PI);
  if (grounded && speed > .5 && step !== lastStep) { burst(s[0], s[3], 1.5); hiss(s[1], s[2], .14, step % 2 ? .15 : -.15); }
  lastStep = step;
  if (grounded && !wasGrounded && fall < -4) { burst(s[0], 30, 2.5); hiss(s[1], .5, .3); tone(70, .4, .2); }
  wasGrounded = grounded; fall = vy;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if ((p.life -= dt) <= 0) { pp[i * 3 + 1] = -999; continue; }
    p.v[1] -= 6 * dt;
    for (let j = 0; j < 3; j++) pp[i * 3 + j] += p.v[j] * dt;
  }
  pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = true;

  // ambience: wind, rain, birds by day, crickets by night, flag chime
  if (ac) {
    windG.gain.value = .04 + wind * .12 + smooth(player.y, 25, 60) * .1;
    windF.frequency.value = 350 + Math.sin(t * .7) * 120 + wind * 200;
    rainG.gain.value = rain * .18;
    if ((chirp -= dt) < 0 && rain < .1) {
      const pan = rand(-1, 1), bird = day > .5, f = bird ? rand(2200, 3800) : 4300;
      for (let i = 0; i < 3; i++) tone(f + (bird ? i * 250 : 0), bird ? .05 : .02, .08, pan, i * .1);
      chirp = bird ? rand(2, 7) : rand(.6, 1.5);
    }
    if (found > lastFound) [523, 659, 784, 1047].forEach((f, i) => tone(f, .2, .6, 0, i * .12));
  }
  lastFound = found;
  info.textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}, ${w.name}`;
};
})();