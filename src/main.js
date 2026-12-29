import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { createSeatStore } from './seats.js';
import { createUI } from './ui.js';
import { createIntro } from './intro.js';

// ========== RENDU / SCENE ==========
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.62;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020203);
scene.fog = new THREE.FogExp2(0x050506, 0.008);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.05, 200);
camera.position.set(3.5, 9.2, 8.8);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// bloom : petit rayon sinon toute la salle devient floue
// seuls l'ecran et les leds depassent le seuil, les murs bakes ne brillent pas
const BLOOM_BASE = 0.5;
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), BLOOM_BASE, 0.16, 0.98);
composer.addPass(bloom);
composer.addPass(new OutputPass());
composer.addPass(new SMAAPass());

// ========== POINTS IMPORTANTS DE LA SALLE ==========
const SCREEN_CENTER = new THREE.Vector3(0, 5.6, -11.6);
const BOOTH = new THREE.Vector3(0, 9.6, 9.25);
const FAN_CENTER = new THREE.Vector3(0, 0, -14); // centre des rangees en arc

const POVS = {
  overview: { pos: new THREE.Vector3(5.6, 7.9, 7.6), target: new THREE.Vector3(-0.6, 2.4, -7.5), fov: 58 },
  top: { pos: new THREE.Vector3(0, 33, 0.5), target: new THREE.Vector3(0, 0, -0.8), fov: 45 },
  side: { pos: new THREE.Vector3(-8.2, 5.6, 2.5), target: new THREE.Vector3(5, 3.2, -9), fov: 60 },
  stage: { pos: new THREE.Vector3(0, 2.4, -9.2), target: new THREE.Vector3(0, 4.2, 6), fov: 64 },
};

// ========== CHARGEMENT DU MODELE ==========
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const intro = createIntro({ onReveal: startCinematic, onSkip: skipCinematic, onDone: () => {} });
let fakeP = 0;
const fake = setInterval(() => intro.setProgress(Math.min((fakeP += 1.2), 28)), 120);

const EMISSIVE = {
  // leds des murs : j'ai baisse un peu (a 3.0 ca faisait des taches partout)
  Wall_Left_LEDDots: new THREE.Color(1.0, 0.36, 0.07).multiplyScalar(2.3),
  Wall_Right_LEDDots: new THREE.Color(1.0, 0.36, 0.07).multiplyScalar(2.3),
  Aisle_StepLights: new THREE.Color(2.3, 1.75, 1.2), // ambre comme les LED, au dessus du seuil mais pas trop fort
  Barrier_Cap: new THREE.Color(0.95, 0.89, 0.8), // juste en dessous du seuil pour pas avoir de halo
  Stage_Curve_Wall: new THREE.Color(0.9, 0.84, 0.76),
  Booth_Window: new THREE.Color(2.2, 2.3, 2.6),
};

let seatMesh = null;      // tous les fauteuils (InstancedMesh)
let ceiling = null;
let screenMat = null;
const beamUniforms = { uTime: { value: 0 }, uMovie: { value: 0 } };
let store = null;
let ui = null;

new GLTFLoader().load(
  '/models/cinescape_hall.glb',
  (gltf) => {
    clearInterval(fake);
    intro.setProgress(92);
    try {
      setupHall(gltf.scene);
      renderer.compile(scene, camera);
    } catch (err) {
      console.error('[CINESCAPE] Erreur pendant l’installation de la salle :', err);
    }
    intro.ready(); // on debloque l'intro meme si l'UI plante
  },
  (e) => { if (e.total) intro.setProgress(28 + (e.loaded / e.total) * 62); },
  (err) => {
    console.error('[CINESCAPE] GLB introuvable :', err);
    clearInterval(fake);
    intro.fail('La salle n’a pas pu se charger. Vérifiez votre connexion.', { retry: true });
  }
);

const hallMats = [];   // materiaux bakes (on les assombrit en mode film)
const ledMats = [];    // murs led
function bakedMaterial(src) {
  const map = src.map || src.emissiveMap || null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  }
  const m = new THREE.MeshBasicMaterial({ map, color: 0xffffff });
  // mode film : il reste juste la lumiere de l'ecran, plus fort pres de l'ecran
  // les murs et le plafond deviennent noirs
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMovie = beamUniforms.uMovie;
    sh.uniforms.uScreen = { value: SCREEN_CENTER };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wpos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpos = instanceMatrix * wpos;
        #endif
        vWp = (modelMatrix * wpos).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uMovie; uniform vec3 uScreen;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        float spill = 0.03 + 0.2 * exp(-distance(vWp, uScreen) / 7.0);
        spill *= mix(1.0, 0.12, smoothstep(7.6, 9.4, abs(vWp.x)));   // murs
        spill *= mix(1.0, 0.2, smoothstep(8.5, 10.5, vWp.y));        // plafond
        gl_FragColor.rgb *= mix(1.0, spill, uMovie);`);
  };
  hallMats.push(m);
  return m;
}

function setupHall(root) {
  root.updateMatrixWorld(true);
  const seatNodes = [];

  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name;
    if (o.userData?.type === 'seat' || /^Seat_/.test(name)) { seatNodes.push(o); return; }
    if (name === 'Screen') {
      o.material = screenMat = screenMaterial();
    } else if (EMISSIVE[name]) {
      o.material = new THREE.MeshBasicMaterial({ color: EMISSIVE[name].clone() });
      ledMats.push({ m: o.material, base: EMISSIVE[name] });
    } else if (name === 'Room_Ceiling') {
      o.material = bakedMaterial(o.material);
      ceiling = o;
    } else {
      o.material = bakedMaterial(o.material);
    }
  });
  scene.add(root);

  // fauteuils : 1 seul InstancedMesh pour les 176 (sinon trop de draw calls)
  const geo = seatNodes[0].geometry;
  const mat = bakedMaterial(seatNodes[0].material);
  seatMesh = new THREE.InstancedMesh(geo, mat, seatNodes.length);
  seatMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const raw = seatNodes.map((n, i) => {
    n.updateWorldMatrix(true, false);
    seatMesh.setMatrixAt(i, n.matrixWorld);
    const pos = new THREE.Vector3().setFromMatrixPosition(n.matrixWorld);
    // le fauteuil regarde vers -Z, le dossier est derriere
    // on avance un peu la camera sinon elle rentre dans le dossier
    const eye = new THREE.Vector3(0, 1.22, -0.05).applyMatrix4(n.matrixWorld);
    const ud = n.userData || {};
    const m = /^Seat_([A-Z])(\d+)/.exec(n.name) || [];
    return {
      index: i,
      row: ud.row || m[1],
      number: Number(ud.number || m[2]),
      tier: ud.tier || 'standard',
      pos,
      eye,
      angle: Math.atan2(pos.x, pos.z - FAN_CENTER.z),
    };
  });
  seatNodes.forEach((n) => n.parent.remove(n));
  seatMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(raw.length * 3).fill(1), 3);
  scene.add(seatMesh);

  addProjectorBeam();
  addDust();
  addBeamStream();
  addSelectionMarkers();

  store = createSeatStore(raw);
  try {
    ui = createUI({ store, onPreview: goPov, onPlan: goPlan, onSeatsChanged: refreshSeats, onPovSelect: goPov });
  } catch (err) {
    // si l'UI plante on garde quand meme la 3D
    console.error('[CINESCAPE] Interface incomplète (élément HTML manquant ?) :', err);
    ui = { setMode() {}, toast() {}, select: () => false, redrawPlan() {}, update() {} };
    showFatalBanner('Une partie de l’interface n’a pas pu s’afficher. Rechargez la page.');
  }
  refreshSeats();
  setCameraInstant(CINE_START);
}

function showFatalBanner(msg) {
  const b = document.createElement('div');
  b.className = 'fatal';
  b.setAttribute('role', 'alert');
  b.textContent = msg;
  document.body.append(b);
}

// mouvement de camera pendant l'ouverture de l'objectif
const CINE_START = { pos: new THREE.Vector3(0, 1.5, -8.6), target: new THREE.Vector3(0, 4.6, 6), fov: 70 };
function startCinematic() {
  document.body.classList.remove('plan');
  document.body.classList.add('cine');
  rig.pov = 'intro';
  setCameraInstant(CINE_START);
  rig.mode = 'still';
  setTimeout(() => {
    const p = POVS.overview;
    flyTo(p.pos, p.target, p.fov, () => { enterOrbit(p.target); document.body.classList.remove('cine'); goPlan(); }, 3.2, 1.2);
  }, 250);
}
// bouton Passer : on arrive directement sur le plan, sans le vol de camera
function skipCinematic() {
  document.body.classList.remove('cine');
  setCameraInstant(POVS.overview);
  goPlan();
}

// ========== ECRAN + FAISCEAU + POUSSIERE ==========
function screenMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uMovie: beamUniforms.uMovie },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform float uMovie;
      void main(){
        vec2 p = vUv - 0.5;
        float vig = 1.0 - smoothstep(0.35, 0.8, length(p * vec2(1.0, 1.4)));
        // un peu au dessus du seuil du bloom pour que l'ecran fasse un halo
        // 1.08 c'est le mieux que j'ai trouve, au dessus ca voile toute la salle
        vec3 c = mix(vec3(0.9, 0.93, 0.98), vec3(1.0, 1.0, 1.02), vig) * 1.08;
        c = mix(c, vec3(1.12, 1.12, 1.14), uMovie); // mode film : ecran blanc uniforme
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function addProjectorBeam() {
  const dir = new THREE.Vector3().subVectors(SCREEN_CENTER, BOOTH);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(0.12, 4.4, len, 48, 1, true);
  geo.translate(0, -len / 2, 0); // pointe du cone a l'origine
  const mat = new THREE.ShaderMaterial({
    uniforms: beamUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying float vT; varying vec3 vN; varying vec3 vV;
      void main(){
        vT = -position.y / ${len.toFixed(3)};
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vT; varying vec3 vN; varying vec3 vV; uniform float uTime; uniform float uMovie;
      void main(){
        float facing = abs(dot(vN, vV));
        float edge = pow(facing, 1.6);
        float along = smoothstep(0.0, 0.08, vT) * (1.0 - smoothstep(0.82, 1.0, vT)) * (1.0 - vT * 0.55);
        float shimmer = mix(0.85 + 0.15 * sin(vT * 40.0 - uTime * 1.5), 1.0, uMovie); // pas de scintillement en mode film
        float a = edge * along * shimmer * 0.034 * (1.0 + 0.4 * uMovie);
        gl_FragColor = vec4(vec3(0.75, 0.82, 1.0) * a, a);
      }`,
  });
  const beam = new THREE.Mesh(geo, mat);
  beam.position.copy(BOOTH);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
  beam.renderOrder = 5;
  scene.add(beam);
}

let dust = null;
function addDust() {
  const N = 2200;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  const dir = new THREE.Vector3().subVectors(SCREEN_CENTER, BOOTH);
  for (let i = 0; i < N; i++) {
    const t = Math.random() * 0.95 + 0.03;
    const r = (0.12 + t * 4.2) * Math.sqrt(Math.random());
    const a = Math.random() * Math.PI * 2;
    const base = BOOTH.clone().addScaledVector(dir, t);
    pos.set([base.x + Math.cos(a) * r, base.y + Math.sin(a) * r * 0.9, base.z], i * 3);
    seed[i] = Math.random() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: beamUniforms.uTime, uMovie: beamUniforms.uMovie, uPx: { value: renderer.getPixelRatio() } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float seed; uniform float uTime; uniform float uPx; uniform float uMovie; varying float vA;
      void main(){
        vec3 p = position;
        p.x += sin(uTime * 0.21 + seed) * 0.25;
        p.y += sin(uTime * 0.17 + seed * 1.7) * 0.2;
        p.z += cos(uTime * 0.13 + seed * 0.7) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = min(uPx * 22.0 / -mv.z, 5.0 * uPx);
        vA = (0.5 + 0.5 * sin(uTime * 0.8 + seed * 3.0)) * smoothstep(1.5, 4.0, -mv.z) * (1.0 - uMovie);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * 0.26 * vA;
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * a, a);
      }`,
  });
  dust = new THREE.Points(geo, mat);
  scene.add(dust);
}

// particules de poussiere dans le faisceau du projo
function addBeamStream() {
  const N = 2600;
  const dir = new THREE.Vector3().subVectors(SCREEN_CENTER, BOOTH);
  const nd = dir.clone().normalize();
  const u = new THREE.Vector3().crossVectors(nd, new THREE.Vector3(0, 1, 0)).normalize();
  const v = new THREE.Vector3().crossVectors(u, nd).normalize();
  const disk = new Float32Array(N * 2);
  const meta = new Float32Array(N * 3); // phase, vitesse, taille
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.pow(Math.random(), 0.6); // plus dense au centre
    disk.set([Math.cos(a) * r, Math.sin(a) * r], i * 2);
    const big = Math.random() < 0.08;
    meta.set([Math.random(), 0.035 + Math.random() * 0.05, big ? 2.2 + Math.random() * 1.5 : 0.6 + Math.random() * 0.8], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('disk', new THREE.BufferAttribute(disk, 2));
  geo.setAttribute('meta', new THREE.BufferAttribute(meta, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: beamUniforms.uTime, uMovie: beamUniforms.uMovie,
      uPx: { value: renderer.getPixelRatio() },
      uO: { value: BOOTH.clone() }, uD: { value: dir }, uU: { value: u }, uV: { value: v },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec2 disk; attribute vec3 meta;
      uniform float uTime, uPx, uMovie; uniform vec3 uO, uD, uU, uV;
      varying float vA;
      void main(){
        float t = fract(meta.x + uTime * meta.y);
        float rad = (0.1 + t * 4.15);
        float swirl = uTime * 0.25 + meta.x * 40.0;
        vec2 d = disk + 0.06 * vec2(sin(swirl), cos(swirl * 1.3));
        vec3 p = uO + uD * t + (uU * d.x + uV * d.y * 0.92) * rad;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(uPx * meta.z * 14.0 / -mv.z, 0.6 * uPx, 6.0 * uPx);
        float ends = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.86, 0.98, t));
        float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + meta.y * 40.0) + meta.x * 90.0);
        float core = 1.0 - 0.6 * length(disk);
        vA = ends * twinkle * core * (1.15 - t * 0.6) * smoothstep(1.0, 3.5, -mv.z) * (1.0 - uMovie);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = (smoothstep(0.5, 0.0, d) * 0.6 + smoothstep(0.18, 0.0, d) * 0.4) * 0.3 * vA;
        gl_FragColor = vec4(vec3(0.9, 0.93, 1.0) * a, a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  scene.add(pts);
}

// ========== MODE FILM (on eteint la salle) ==========
let movieTarget = 0;
let movie = 0;
const movieBtn = document.getElementById('btn-movie');
function setMovie(on) {
  movieTarget = on ? 1 : 0;
  document.body.classList.toggle('movie', on);
  movieBtn?.setAttribute('aria-pressed', String(on));
}
movieBtn?.addEventListener('click', () => setMovie(!movieTarget));
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && movieTarget) setMovie(false); });
function updateMovie(dt) {
  movie += (movieTarget - movie) * Math.min(1, dt * 1.6);
  if (Math.abs(movieTarget - movie) < 0.001) movie = movieTarget;
  beamUniforms.uMovie.value = movie;
  for (const { m, base } of ledMats) m.color.copy(base).multiplyScalar(1 - movie);
  bloom.strength = BLOOM_BASE + movie * 0.15;
}

// halo ambre + etiquette au dessus des places choisies
const markers = new THREE.Group();
function addSelectionMarkers() { scene.add(markers); }
function labelTexture(text) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ff9f0a'; // meme ambre que dans le css
  g.beginPath(); g.roundRect(8, 8, 112, 48, 24); g.fill();
  g.fillStyle = '#000'; g.font = '600 26px -apple-system, BlinkMacSystemFont, Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,159,10,1)'); gr.addColorStop(1, 'rgba(255,120,10,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
function updateMarkers() {
  markers.children.forEach((m) => { m.material.map?.dispose(); m.material.dispose(); });
  markers.clear();
  for (const s of store.selected()) {
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 1.6),
      new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9, toneMapped: false })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.copy(s.pos).add(new THREE.Vector3(0, 0.03, 0));
    markers.add(glow);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(`${s.row}${s.number}`), depthTest: false, toneMapped: false }));
    label.scale.set(0.9, 0.45, 1);
    label.position.copy(s.pos).add(new THREE.Vector3(0, 1.75, 0));
    label.renderOrder = 10;
    label.userData.base = label.position.y;
    markers.add(label);
  }
}

// ========== COULEURS DES FAUTEUILS ==========
const C_FREE = new THREE.Color(1, 1, 1);
const C_VIP = new THREE.Color(1.08, 1.0, 0.92);
const C_TAKEN = new THREE.Color(0.22, 0.22, 0.24);
const C_YOURS = new THREE.Color(3.2, 1.55, 0.2);
const C_HOVER = new THREE.Color(1.9, 1.75, 1.5);
const C_PREVIEW = new THREE.Color(2.1, 1.35, 0.55);
let hoverIds = [];

function refreshSeats() {
  if (!seatMesh) return;
  for (const s of store.all) {
    let c = s.tier === 'vip' ? C_VIP : C_FREE;
    if (s.taken) c = C_TAKEN;
    if (hoverIds.includes(s.index) && !s.taken) c = store.isSelected(s) ? C_YOURS : C_HOVER;
    // en vue "Ma place" on colorie pas nos places sinon ca gene la vue
    if (store.isSelected(s) && rig.pov !== 'seat') c = C_YOURS;
    seatMesh.setColorAt(s.index, c);
  }
  seatMesh.instanceColor.needsUpdate = true;
  updateMarkers();
}

// ========== CAMERA (vue a la place ou orbite) ==========
const rig = {
  mode: 'orbit',            // 'orbit' ou 'fp' (first person)
  target: new THREE.Vector3(),
  sph: new THREE.Spherical(),
  fpYaw: 0, fpPitch: 0,     // decalage par rapport a la direction de base
  fpBase: new THREE.Quaternion(),
  tween: null,
  idle: true,
  pov: 'overview',
};

function lookQuat(pos, target) {
  const m = new THREE.Matrix4().lookAt(pos, target, new THREE.Vector3(0, 1, 0));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

function setCameraInstant(p) {
  camera.position.copy(p.pos);
  camera.quaternion.copy(lookQuat(p.pos, p.target));
  camera.fov = p.fov; camera.updateProjectionMatrix();
  enterOrbit(p.target);
}

function enterOrbit(target) {
  rig.mode = 'orbit';
  rig.target.copy(target);
  rig.sph.setFromVector3(camera.position.clone().sub(target));
}

function flyTo(pos, target, fov, then, duration = 1.7, liftOverride) {
  const from = { pos: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
  const to = { pos: pos.clone(), q: lookQuat(pos, target), fov };
  const lift = liftOverride ?? Math.min(6, from.pos.distanceTo(to.pos) * 0.25);
  if (REDUCE) duration = 0.001; // reglage "reduire les animations" : pas de vol de camera
  rig.tween = { t: 0, duration, from, to, lift, then };
  rig.mode = 'tween';
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function updateTween(dt) {
  const tw = rig.tween;
  tw.t = Math.min(1, tw.t + dt / tw.duration);
  const k = ease(tw.t);
  camera.position.lerpVectors(tw.from.pos, tw.to.pos, k);
  camera.position.y += Math.sin(Math.PI * k) * tw.lift;
  camera.quaternion.slerpQuaternions(tw.from.q, tw.to.q, k);
  camera.fov = THREE.MathUtils.lerp(tw.from.fov, tw.to.fov, k);
  camera.updateProjectionMatrix();
  if (tw.t >= 1) { rig.tween = null; tw.then?.(); }
}

function goPov(name) {
  const wasSeat = rig.pov === 'seat' && rig.mode !== 'tween';
  rig.pov = name;
  refreshSeats();
  ui.setMode('3d', name);
  document.body.classList.remove('plan');
  if (name === 'seat') {
    const sel = store.selected();
    if (!sel.length) { ui.toast('Choisissez d’abord vos places'); return goPov('overview'); }
    const eye = sel.reduce((a, s) => a.add(s.eye), new THREE.Vector3()).divideScalar(sel.length);
    const look = SCREEN_CENTER.clone().add(new THREE.Vector3(0, -0.6, 0));
    flyTo(eye, look, 62, () => {
      rig.mode = 'fp';
      rig.fpBase.copy(camera.quaternion);
      rig.fpYaw = 0; rig.fpPitch = 0;
    }, wasSeat && camera.position.distanceTo(eye) < 6 ? 1.1 : 2.1);
  } else {
    const p = POVS[name];
    flyTo(p.pos, p.target, p.fov, () => enterOrbit(p.target));
  }
}

function goPlan() {
  if (movieTarget) setMovie(false);
  ui.setMode('plan');
  document.body.classList.add('plan');
  rig.pov = 'overview';
  refreshSeats();
  const p = POVS.overview;
  flyTo(p.pos, p.target, p.fov, () => enterOrbit(p.target), 1.4);
}

// ========== SOURIS / TACTILE ==========
const pointer = { down: false, x: 0, y: 0, moved: 0, id: null };
const ndc = new THREE.Vector2();
const ray = new THREE.Raycaster();

canvas.addEventListener('pointerdown', (e) => {
  pointer.down = true; pointer.x = e.clientX; pointer.y = e.clientY; pointer.moved = 0; pointer.id = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (pointer.down) {
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.moved += Math.abs(dx) + Math.abs(dy);
    if (rig.mode === 'fp') {
      rig.fpYaw = THREE.MathUtils.clamp(rig.fpYaw - dx * 0.004, -1.2, 1.2);
      rig.fpPitch = THREE.MathUtils.clamp(rig.fpPitch - dy * 0.004, -0.5, 0.45);
    } else if (rig.mode === 'orbit') {
      rig.sph.theta -= dx * 0.005;
      rig.sph.phi = THREE.MathUtils.clamp(rig.sph.phi - dy * 0.004, 0.04, 1.45);
    }
  } else {
    hoverAt(e.clientX, e.clientY);
  }
});
canvas.addEventListener('pointerup', (e) => {
  pointer.down = false;
  if (pointer.moved < 6) clickAt(e.clientX, e.clientY);
});
// molette = zoom (fov), on affiche la valeur 2s
const fovHud = document.getElementById('fov-hud');
let fovHudT;
function showFov() {
  if (!fovHud) return;
  fovHud.textContent = `FOV ${Math.round(camera.fov)}°`;
  fovHud.classList.add('on');
  clearTimeout(fovHudT);
  fovHudT = setTimeout(() => fovHud.classList.remove('on'), 2000);
}
canvas.addEventListener('wheel', (e) => {
  if (rig.mode !== 'orbit' && rig.mode !== 'fp') return;
  if (document.body.classList.contains('plan')) return;
  e.preventDefault();
  const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY; // firefox donne des lignes et pas des px
  camera.fov = THREE.MathUtils.clamp(camera.fov + dy * 0.02, 30, 90);
  camera.updateProjectionMatrix();
  showFov();
}, { passive: false });

function pickSeat(x, y) {
  if (!seatMesh || document.body.classList.contains('plan')) return null;
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(seatMesh, false)[0];
  return hit ? store.all[hit.instanceId] : null;
}
function hoverAt(x, y) {
  const s = pickSeat(x, y);
  const ids = s && !s.taken ? store.previewBlock(s).map((q) => q.index) : [];
  if (ids.join() !== hoverIds.join()) { hoverIds = ids; refreshSeats(); }
  canvas.style.cursor = s && !s.taken ? 'pointer' : rig.mode === 'fp' ? 'grab' : 'default';
}
function clickAt(x, y) {
  const s = pickSeat(x, y);
  if (!s) return;
  if (s.taken) return ui.toast('Cette place est déjà réservée');
  if (ui.select(s) && rig.pov === 'seat') goPov('seat');
}

// ========== BOUCLE ==========
const clock = new THREE.Timer();
const tmpQ = new THREE.Quaternion();
const eul = new THREE.Euler(0, 0, 0, 'YXZ');

// economie batterie : quand la popup paiement / billets couvre la salle (floutee derriere),
// on fige le rendu une fois le fondu termine. Ca reprend des que la popup se ferme.
const modalEl = document.getElementById('modal');
let modalSince = -1;

function tick() {
  requestAnimationFrame(tick);
  clock.update();
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.getElapsed();
  if (modalEl?.classList.contains('on')) { if (modalSince < 0) modalSince = t; } else modalSince = -1;
  if (modalSince >= 0 && t - modalSince > 0.6 && !rig.tween) return; // salle cachee : on ne redessine plus
  beamUniforms.uTime.value = t;
  if (screenMat) screenMat.uniforms.uTime.value = t;
  updateMovie(dt);

  if (rig.tween) updateTween(dt);
  else if (rig.mode === 'orbit') {
    if (document.body.classList.contains('plan') && !pointer.down) rig.sph.theta += dt * 0.04; // la salle tourne doucement derriere le plan
    const p = new THREE.Vector3().setFromSpherical(rig.sph).add(rig.target);
    if (rig.pov !== 'top') { p.x = THREE.MathUtils.clamp(p.x, -9.4, 9.4); p.z = THREE.MathUtils.clamp(p.z, -11.8, 9.1); p.y = THREE.MathUtils.clamp(p.y, 0.6, 11.2); }
    camera.position.lerp(p, 0.15);
    tmpQ.copy(lookQuat(camera.position, rig.target));
    camera.quaternion.slerp(tmpQ, 0.15);
  } else if (rig.mode === 'fp') {
    eul.set(rig.fpPitch, rig.fpYaw, 0);
    tmpQ.copy(rig.fpBase).multiply(new THREE.Quaternion().setFromEuler(eul));
    camera.quaternion.slerp(tmpQ, 0.12);
    if (!pointer.down) { rig.fpYaw *= 0.995; rig.fpPitch *= 0.995; }
  }

  if (ceiling) ceiling.visible = camera.position.y < 11.6;
  markers.visible = rig.pov !== 'seat' && movie < 0.5;
  markers.children.forEach((m, i) => { if (m.isSprite) m.position.y = m.userData.base + Math.sin(t * 2 + i) * 0.05; });

  composer.render(dt);
}
tick();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  ui?.redrawPlan();
});
