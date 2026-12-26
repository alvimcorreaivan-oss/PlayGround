import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x89918b);
scene.fog = new THREE.FogExp2(0x89918b, 0.0085);
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.1, 500);
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const keys = new Set(), structures = [], effects = [], particles = [];
let started = false, ended = false, firing = false, drag = false, moved = false;
let last = { x: 0, y: 0 }, yaw = 0, pitch = -0.08, locked = null;
let hull = 100, heat = 0, simTime = 0, fireClock = 0, shotClock = 0;
let soundOn = false, audio;
const player = { pos: new THREE.Vector3(0, 0, 17), speed: 0, walk: 0 };
const mat = (color, roughness = .8, metalness = .1) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const groundMat = mat(0x555a51), buildingMats = [0x62665e, 0x77766b, 0x4f5854, 0x827d70, 0x5e615a].map(c => mat(c));
const walker = new THREE.Group(); scene.add(walker);
const legs = [];
let head, beam, beamCore, impact;

function addLight() {
  scene.add(new THREE.HemisphereLight(0xcbd4ca, 0x282923, 2.0));
  const sun = new THREE.DirectionalLight(0xffe4c1, 3.0);
  sun.position.set(-45, 75, 35); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -110; sun.shadow.camera.right = 110;
  sun.shadow.camera.top = 110; sun.shadow.camera.bottom = -110; scene.add(sun);
  impact = new THREE.PointLight(0xff4b1e, 0, 18); scene.add(impact);
}
function box(parent, size, material, position, cast = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position); mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function buildCity() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 360), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -.12, -35); ground.receiveShadow = true; scene.add(ground);
  const roadMat = mat(0x292f2d), lineMat = mat(0xa49b7f);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(15, 340), roadMat);
  road.rotation.x = -Math.PI / 2; road.position.set(0, -.08, -37); scene.add(road);
  for (let z = 115; z > -195; z -= 12) box(scene, [.16, .025, 5], lineMat, [0, -.04, z], false);
  let seed = 731;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let z = 28; z >= -145; z -= 15) {
    for (const side of [-1, 1]) {
      for (let lane = 0; lane < 3; lane++) {
        const x = side * (14 + lane * 17 + rand() * 5);
        if (z > 6 && Math.abs(x) < 23) continue;
        const w = 8 + rand() * 8, d = 8 + rand() * 8, h = 10 + rand() * (lane === 2 ? 30 : 19);
        const g = new THREE.Group(); g.position.set(x, 0, z + (rand() - .5) * 6); scene.add(g);
        const b = box(g, [w, h, d], buildingMats[Math.floor(rand() * buildingMats.length)], [0, h / 2, 0]);
        // Facade bands and rooftop details give the block silhouettes a little life.
        const trim = mat(0x343936, .95, 0);
        if (rand() > .45) box(g, [w + .16, .35, d + .16], trim, [0, h * (.35 + rand() * .25), 0], false);
        if (rand() > .55) box(g, [w * .4, 1.2, d * .38], trim, [0, h + .6, 0]);
        const record = { name: `${['NORTH','EAST','CIVIC','RIVER','OLD'][Math.floor(rand() * 5)]} ${['BLOCK','TOWER','DEPOT','HALL'][Math.floor(rand() * 4)]} ${String(structures.length + 1).padStart(2, '0')}`, group: g, mesh: b, alive: true, height: h, x, z: g.position.z };
        b.userData.record = record; structures.push(record);
        // Sparse windows catch the sky light without adding expensive geometry.
        if (w > 10 && rand() > .45) {
          const windowMat = new THREE.MeshStandardMaterial({ color: 0x9b987f, emissive: 0x514c39, emissiveIntensity: .22, roughness: .4 });
          for (let row = 1; row < Math.min(5, Math.floor(h / 5)); row++) for (let col = -1; col <= 1; col++) {
            const win = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.45), windowMat);
            win.position.set(col * w * .26, row * 4.2, d / 2 + .012); g.add(win);
          }
        }
      }
    }
  }
  // Burnt vehicles and wreckage frame the approach.
  const wreckMat = mat(0x292d2a, .95, .2);
  for (const [x, z, rot] of [[-8, 7, .2], [9, -13, -.35], [-13, -34, .7], [11, -57, -.2]]) {
    const wreck = new THREE.Group(); wreck.position.set(x, 0, z); wreck.rotation.y = rot; scene.add(wreck);
    box(wreck, [3.4, 1.2, 6], wreckMat, [0, .72, 0]); box(wreck, [2.4, .7, 2.6], wreckMat, [0, 1.55, -.7]);
    for (const wx of [-1.7, 1.7]) for (const wz of [-1.8, 1.8]) { const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, .28, 8), mat(0x171a18)); wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, .45, wz); wreck.add(wheel); }
  }
}
function buildWalker() {
  const armor = mat(0x303a36, .48, .65), edge = mat(0x9a784e, .42, .65), dark = mat(0x141b19, .5, .4);
  const core = new THREE.Group(); core.position.y = 6.3; walker.add(core);
  const torso = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 1), armor); torso.scale.set(1.2, .9, 1.1); torso.castShadow = true; core.add(torso);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(.42, .8, .65, 8), edge); collar.position.y = -.85; collar.castShadow = true; core.add(collar);
  head = new THREE.Group(); head.position.set(0, .1, -.2); core.add(head);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(.46, 12, 9), dark); eye.scale.set(1.3, .62, 1); eye.castShadow = true; head.add(eye);
  const lens = new THREE.Mesh(new THREE.SphereGeometry(.21, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff733c })); lens.position.set(0, .02, -.42); head.add(lens);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(.035, .05, 1.3, 6), edge); antenna.position.set(.48, .7, 0); antenna.rotation.z = -.2; head.add(antenna);
  beam = new THREE.Mesh(new THREE.CylinderGeometry(.08, .24, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6b29, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false }));
  beamCore = new THREE.Mesh(new THREE.CylinderGeometry(.025, .07, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe5a0, transparent: true, opacity: .92, blending: THREE.AdditiveBlending, depthWrite: false }));
  beam.visible = beamCore.visible = false; scene.add(beam, beamCore);
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group(); pivot.position.set(0, 6.15, 0); walker.add(pivot);
    const angle = i * Math.PI * 2 / 3 + Math.PI / 2;
    const knee = new THREE.Group(); knee.position.set(Math.cos(angle) * .55, 0, Math.sin(angle) * .55); pivot.add(knee);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(.23, .34, 4.25, 7), armor); upper.position.y = -2.12; upper.rotation.z = Math.cos(angle) * .15; upper.castShadow = true; knee.add(upper);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(.37, 8, 8), edge); joint.position.y = -4.25; knee.add(joint);
    const lower = new THREE.Group(); lower.position.y = -4.25; knee.add(lower);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(.12, .24, 5.15, 7), armor); shin.position.y = -2.58; shin.castShadow = true; lower.add(shin);
    const foot = new THREE.Mesh(new THREE.ConeGeometry(.48, .9, 5), dark); foot.position.set(0, -5.15, .18); foot.rotation.x = Math.PI; foot.castShadow = true; lower.add(foot);
    legs.push({ pivot, knee, lower, angle, phase: i * 2.1 });
  }
  walker.position.copy(player.pos); walker.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
}
function notify(text) { const el = $('#toast'); el.textContent = text; el.classList.add('show'); clearTimeout(notify.timer); notify.timer = setTimeout(() => el.classList.remove('show'), 2100); }
function updateHUD() {
  const destroyed = structures.filter(s => !s.alive).length;
  $('#targets-count').textContent = destroyed; $('#progress-fill').style.width = `${destroyed / 8 * 100}%`;
  $('#hull-value').innerHTML = `${Math.ceil(hull)}<span>%</span>`; $('#hull-fill').style.width = `${hull}%`;
  $('#hull-fill').style.background = hull < 35 ? '#e64b37' : '';
  $('#heat-value').textContent = heat > 3 ? `${Math.ceil(heat)}%` : 'READY'; $('#heat-fill').style.width = `${heat}%`;
  $('#speed').textContent = `${Math.round(player.speed * 4)} KM/H`;
  $('#coords').textContent = `GRID ${String(Math.floor((player.pos.x + 90) / 10)).padStart(2, '0')}–${String(Math.floor((player.pos.z + 150) / 10)).padStart(2, '0')} / ${Math.round(yaw * 57.3 + 360) % 360}`;
  const targetBox = $('#target-readout'); targetBox.classList.toggle('visible', !!locked && locked.alive);
  if (locked?.alive) { $('#target-name').textContent = locked.name; $('#target-distance').textContent = `${Math.round(player.pos.distanceTo(new THREE.Vector3(locked.x, 0, locked.z)) * 10)} M / HOSTILE STRUCTURE`; }
  const radar = $('#radar-dots'); radar.innerHTML = '';
  for (const s of structures) if (s.alive) { const dx = (s.x - player.pos.x) / 2.4, dz = (s.z - player.pos.z) / 2.4; if (Math.abs(dx) < 52 && Math.abs(dz) < 29) { const d = document.createElement('i'); d.className = 'radar-dot' + (locked === s ? ' locked' : ''); d.style.left = `${50 + dx}%`; d.style.top = `${50 + dz}%`; radar.appendChild(d); } }
}
function cameraPose() {
  walker.position.set(player.pos.x, 0, player.pos.z);
  walker.rotation.y = yaw;
  const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
  const camPos = player.pos.clone().addScaledVector(forward, -23); camPos.y += 11.5;
  camera.position.lerp(camPos, .16);
  const look = player.pos.clone().addScaledVector(forward, 18); look.y += 5.3 + pitch * 8;
  camera.lookAt(look);
  const headPos = new THREE.Vector3(0, 7.25, -.45).applyMatrix4(walker.matrixWorld);
  head.lookAt(headPos.clone().add(new THREE.Vector3(Math.sin(yaw), pitch, -Math.cos(yaw))));
}
function aim() {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects(structures.filter(s => s.alive).map(s => s.mesh), false);
  return hits.length ? { record: hits[0].object.userData.record, point: hits[0].point } : null;
}
function positionBeam(from, to) {
  const delta = to.clone().sub(from), length = delta.length(), mid = from.clone().add(to).multiplyScalar(.5);
  for (const mesh of [beam, beamCore]) { mesh.position.copy(mid); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()); mesh.scale.set(1, length, 1); }
}
function smoke(x, y, z, count = 12, color = 0x393a35) {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .6, depthWrite: false });
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(.35 + Math.random() * .55, 7, 6), material.clone());
    mesh.position.set(x + (Math.random() - .5) * 2, y + Math.random() * 2, z + (Math.random() - .5) * 2); scene.add(mesh);
    particles.push({ mesh, life: 1.2 + Math.random() * 1.8, vx: (Math.random() - .5) * .8, vy: .8 + Math.random() * 1.5, vz: (Math.random() - .5) * .8 });
  }
}
function burst(record) {
  const bits = [], material = mat(0x68675d, .95, .05);
  for (let i = 0; i < 15; i++) {
    const size = .4 + Math.random() * 1.1, mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), material.clone());
    mesh.position.set(record.x + (Math.random() - .5) * 5, record.height * (.25 + Math.random() * .5), record.z + (Math.random() - .5) * 5); mesh.castShadow = true; scene.add(mesh);
    bits.push({ mesh, life: 1.5 + Math.random() * 1.5, vx: (Math.random() - .5) * 11, vy: 3 + Math.random() * 10, vz: (Math.random() - .5) * 11 });
  }
  effects.push({ bits }); smoke(record.x, record.height * .55, record.z, 16, 0x352f28);
}
function shoot() {
  fireClock = .22; heat = Math.min(100, heat + 13);
  const selected = locked?.alive ? { record: locked, point: new THREE.Vector3(locked.x, locked.height * .55, locked.z) } : aim();
  if (!selected) { notify('NO TARGET — ACQUIRE A STRUCTURE'); return; }
  const target = selected.record, origin = new THREE.Vector3(0, 7.25, -.6).applyMatrix4(walker.matrixWorld);
  const destination = selected.point || new THREE.Vector3(target.x, target.height * .55, target.z);
  positionBeam(origin, destination); beam.visible = beamCore.visible = true;
  setTimeout(() => { if (!firing) beam.visible = beamCore.visible = false; }, 130);
  target.alive = false; target.group.visible = false; burst(target); locked = null;
  notify(`STRUCTURE NEUTRALIZED — ${target.name}`); updateHUD();
  if (structures.filter(s => !s.alive).length >= 8) finish(true);
}
function damageWalker() {
  hull = Math.max(0, hull - 7); impact.position.set(player.pos.x, 4, player.pos.z); impact.intensity = 15;
  smoke(player.pos.x, 4, player.pos.z, 10, 0xff653b); notify('INCOMING FIRE — HULL IMPACT'); updateHUD();
  if (hull <= 0) finish(false);
}
function finish(won) {
  if (ended) return; ended = true; firing = false;
  $('#end-title').innerHTML = won ? 'SECTOR<br><em>SECURED</em>' : 'WALKER<br><em>DISABLED</em>';
  $('#end-copy').textContent = won ? 'Greybridge landing zone secured. Mission accomplished.' : 'Hull integrity depleted before the sector was cleared.';
  $('#final-score').textContent = `${structures.filter(s => !s.alive).length} / 8`;
  $('#end-screen').classList.remove('hidden');
}
function sound() {
  if (!soundOn) return;
  try { audio ||= new AudioContext(); const o = audio.createOscillator(), g = audio.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(120, audio.currentTime); o.frequency.exponentialRampToValueAtTime(38, audio.currentTime + .28); g.gain.setValueAtTime(.05, audio.currentTime); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .3); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + .31); } catch {}
}
function resetGame() {
  for (const s of structures) { s.alive = true; s.group.visible = true; }
  for (const e of effects) e.bits.forEach(p => scene.remove(p.mesh)); effects.length = 0;
  for (const p of particles) { scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose(); } particles.length = 0;
  player.pos.set(0, 0, 17); player.speed = 0; player.walk = 0; hull = 100; heat = 0; simTime = 0; fireClock = 0; shotClock = 0; yaw = 0; pitch = -.08; locked = null; ended = false; firing = false;
  $('#end-screen').classList.add('hidden'); $('#start-screen').classList.remove('hidden'); updateHUD();
}
function pose(dt) {
  walker.position.set(player.pos.x, 0, player.pos.z); walker.rotation.y = yaw;
  const stride = player.speed > .2 ? Math.sin(player.walk) : Math.sin(simTime * 1.2) * .035;
  legs.forEach((leg, i) => { const step = player.speed > .2 ? Math.sin(player.walk + leg.phase) : stride; leg.knee.rotation.x = step * .22; leg.lower.rotation.x = -.12 - Math.max(0, step) * .25; leg.pivot.rotation.z = Math.cos(leg.angle) * step * .045; });
  walker.children[0].position.y = 6.3 + Math.sin(simTime * 2.2) * .08;
}
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.7)); renderer.setSize(innerWidth, innerHeight); }
addEventListener('resize', resize);
$('#sound-toggle').addEventListener('click', () => { soundOn = !soundOn; $('#sound-state').textContent = soundOn ? 'ON' : 'OFF'; if (soundOn) { audio ||= new AudioContext(); audio.resume(); } });
$('#start-button').addEventListener('click', () => { if (ended) return; started = true; $('#start-screen').classList.add('hidden'); notify('SIMULATION LIVE — CLEAR THE SECTOR'); });
$('#restart-button').addEventListener('click', resetGame);
addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code); if (e.code === 'Space' && started && !ended) firing = true; if (e.code === 'Escape') firing = false;
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space') firing = false; });
canvas.addEventListener('pointerdown', e => {
  if (!started || ended) return;
  drag = true; moved = false; last = { x: e.clientX, y: e.clientY };
  try { if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener('pointermove', e => {
  if (!drag) return; const dx = e.clientX - last.x, dy = e.clientY - last.y;
  if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
  yaw -= dx * .0045; pitch = THREE.MathUtils.clamp(pitch + dy * .003, -.8, .45); last = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => {
  if (!drag) return; drag = false;
  if (!moved && started && !ended) { const hit = aim(); locked = hit?.record || null; notify(locked ? `TARGET LOCKED — ${locked.name}` : 'NO STRUCTURE IN SIGHT'); updateHUD(); }
});
canvas.addEventListener('pointercancel', () => { drag = false; }); canvas.addEventListener('contextmenu', e => e.preventDefault());
const mobileFire = $('#mobile-fire');
mobileFire.addEventListener('pointerdown', e => { e.preventDefault(); if (started && !ended) firing = true; });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) mobileFire.addEventListener(ev, () => { firing = false; });
document.querySelectorAll('[data-move]').forEach(button => {
  const code = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD' }[button.dataset.move];
  button.addEventListener('pointerdown', e => { e.preventDefault(); keys.add(code); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(ev, () => keys.delete(code));
});
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), .04);
  if (started && !ended) {
    simTime += dt;
    const forwardInput = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
    const sideInput = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    const magnitude = Math.hypot(forwardInput, sideInput);
    if (magnitude) {
      const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
      player.pos.addScaledVector(forward, forwardInput / magnitude * 9 * dt);
      player.pos.addScaledVector(right, sideInput / magnitude * 9 * dt);
      player.speed = THREE.MathUtils.lerp(player.speed, 9, .12); player.walk += dt * 4.4;
    } else player.speed = THREE.MathUtils.lerp(player.speed, 0, .1);
    player.pos.x = THREE.MathUtils.clamp(player.pos.x, -78, 78); player.pos.z = THREE.MathUtils.clamp(player.pos.z, -132, 34);
    pose(dt); cameraPose(); walker.updateMatrixWorld(true);
    heat = Math.max(0, heat - 10 * dt); fireClock -= dt; shotClock -= dt;
    if (locked && !locked.alive) locked = null;
    if (!locked && shotClock <= 0) { shotClock = .15; $('#crosshair').classList.toggle('candidate', !!aim()); }
    if (firing && fireClock <= 0) { if (heat < 100) { shoot(); sound(); } else { notify('CORE OVERHEAT — WAIT FOR COOL DOWN'); fireClock = .7; } }
    if (!firing && heat < 68) { beam.visible = false; beamCore.visible = false; }
    if (simTime > 12 && Math.floor(simTime / 14) > Math.floor((simTime - dt) / 14)) damageWalker();
    updateHUD();
  } else { pose(dt); cameraPose(); walker.updateMatrixWorld(true); }
  for (const effect of effects) for (const p of effect.bits) {
    p.life -= dt; p.vy -= 9.8 * dt; p.mesh.position.x += p.vx * dt; p.mesh.position.y = Math.max(.15, p.mesh.position.y + p.vy * dt); p.mesh.position.z += p.vz * dt;
    if (p.mesh.position.y <= .16) { p.vy = Math.abs(p.vy) * .2; p.vx *= .7; p.vz *= .7; }
  }
  for (let i = effects.length - 1; i >= 0; i--) if (effects[i].bits.every(p => p.life <= 0)) { effects[i].bits.forEach(p => scene.remove(p.mesh)); effects.splice(i, 1); }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life -= dt; p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt;
    p.mesh.material.opacity = Math.max(0, Math.min(.65, p.life * .5)); p.mesh.scale.multiplyScalar(1 + dt * .25);
    if (p.life <= 0) { scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose(); particles.splice(i, 1); }
  }
  impact.intensity = Math.max(0, impact.intensity - dt * 18); renderer.render(scene, camera);
}
addLight(); buildCity(); buildWalker(); cameraPose(); updateHUD(); animate();
