import gsap from 'gsap';
import { createLoaderFx } from './loaderfx.js';
import './intro.css';

// ===== fonctions utiles =====
const esc = (c) => (c === ' ' ? '&nbsp;' : c.replace(/&/g, '&amp;').replace(/</g, '&lt;'));

// met chaque mot dans un masque pour l'anim qui monte
const rise = (text) => `<span class="kmask"><span>${esc(text).replace(/&nbsp;/g, ' ')}</span></span>`;

const IRIS_AT = 0.35; // delai avant l'ouverture de l'objectif (s)
const LOGO_MIN = 2.8; // le logo reste au moins ce temps la (s)
const STEP_TIME = 0.62; // duree d'affichage de chaque texte (s)
const STEP_FIRST = 'Ouverture des portes';
const STEP_LAST = 'Lumières tamisées'; // a 100 %
// tires dans un ordre different a chaque visite, en boucle si le chargement dure
const STEPS = [
  'Allumage des LED', 'Installation des fauteuils', 'Calibrage de l’écran', 'Réglage du projecteur',
  'Mise en place de la bobine', 'Chargement de la pellicule', 'Accord des enceintes', 'Mise au point de l’objectif',
  'Préparation du pop-corn', 'Vérification des tickets', 'Dépoussiérage de la lentille', 'Placement des ouvreurs',
  'Chauffe de la lampe', 'Répétition du générique', 'Lever du rideau', 'Silence dans la salle',
];

// objectif rendu dans Blender (blender-brief/build_lens.py) : place et ouverture, en px sur 1920x1080
const LENS = { x: 893, y: 470, r: 207.8, min: 0.035, max: 0.6, hold: 6, open: 44, fps: 24 };
// rayon du trou au temps t de la video (meme courbe que les lamelles)
function holeAt(t) {
  const x = Math.max(0, Math.min(1, (Math.floor(t * LENS.fps) + 1 - LENS.hold) / LENS.open));
  return LENS.r * (LENS.min + (LENS.max - LENS.min) * x * x * x * (x * (6 * x - 15) + 10));
}

// ===== INTRO =====
export function createIntro({ onReveal, onSkip, onDone, timeoutMs = 45000 }) {
  document.body.classList.add('intro');
  const appEl = document.getElementById('app');
  if (appEl) appEl.inert = true; // l'appli est invisible pendant l'intro : pas de focus dedans
  const root = document.createElement('div');
  root.className = 'intro';
  root.innerHTML = `
    <div class="set">
      <video class="set-video" src="/loader/bg_loop.mp4" poster="/loader/bg_poster.jpg" muted loop playsinline preload="auto" aria-hidden="true"></video>
      <video class="set-reel" src="/loader/bg_loop.mp4" poster="/loader/bg_poster.jpg" muted loop playsinline preload="none" aria-hidden="true"></video>
      <video class="set-lens" src="/loader/lens_open.mp4" poster="/loader/lens_poster.jpg" muted playsinline preload="auto" aria-hidden="true"></video>
      <canvas class="set-fx" aria-hidden="true"></canvas>
    </div>
    <button class="i-skip">Passer</button>
    <section class="act act-load">
      <div class="load">
        <div class="load-logo"><i class="load-halo"></i><img src="/loader/pathe.svg" alt="Pathé"></div>
        <div class="load-foot">
          <div class="load-status mono"><span class="i-wait-text">Ouverture des portes</span><b>&nbsp;· <span class="i-pct">0</span>&nbsp;%</b></div>
          <div class="load-bar"><span></span></div>
          <button class="i-retry" hidden>Réessayer</button>
        </div>
      </div>
    </section>

    <section class="act act-final">
      <div class="final">
        <div class="final-word w-l">${rise('Cine')}</div>
        <div class="final-word w-r">${rise('scape')}</div>
        <div class="final-sub">${rise('Choisissez votre place.')}</div>
      </div>
    </section>
  `;
  document.body.append(root);
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];

  // --- plateau : video rendue dans Blender (blender-brief/) + effets en code ---
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const video = $('.set-video');
  // telephone : 2e copie du plateau, recadree sur la bobine (voir .set-reel) ; ailleurs elle reste cachee et ne charge rien
  const reel = getComputedStyle($('.set-reel')).display !== 'none' ? $('.set-reel') : null;
  reel?.setAttribute('preload', 'auto');
  const lensVideo = $('.set-lens');
  video.muted = lensVideo.muted = true; // sinon la lecture est refusee
  if (reel) reel.muted = true;
  if (!reduce) [video, reel].forEach((v) => v?.play().catch(() => {})); // refuse : le poster reste affiche
  const fx = createLoaderFx($('.set-fx'), { still: reduce, frame: video });

  // --- barre de chargement ---
  let real = 0, realShown = 0, isReady = false, skipWanted = false, finished = false, failed = false;
  const lamp = { v: 0 }; // lampe du projecteur, 0 a 1
  const pctEls = [$('.i-pct')];
  const bar = $('.load-bar span');
  const stepEls = [$('.i-wait-text')];
  const steps = [STEP_FIRST, ...gsap.utils.shuffle([...STEPS])];
  const LOAD_IN = 0.8; // le texte apparait a ce moment de la timeline
  let stepT0 = 0, stepText = STEP_FIRST;
  function showStep(text) {
    if (text === stepText) return;
    stepText = text;
    stepEls.forEach((e) => (e.textContent = text));
    gsap.fromTo(stepEls, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power1.out', overwrite: true });
  }
  // suit le vrai chargement, sans aller plus vite que l'intro (sinon 100 % direct quand tout est en cache)
  function progressTick() {
    realShown += (real - realShown) * 0.15;
    if (real >= 100 && realShown > 99.5) realShown = 100;
    const paced = Math.max(0, Math.min(1, (tl.time() - LOAD_IN) / (LOGO_MIN - LOAD_IN - 0.7))) * 100;
    const shown = Math.min(realShown, paced);
    pctEls.forEach((e) => (e.textContent = Math.round(shown)));
    bar.style.transform = `scaleX(${shown / 100})`;
    fx.power(lamp.v);
    if (failed || tl.time() < LOAD_IN) return;
    const now = performance.now() / 1000;
    stepT0 ||= now;
    showStep(shown >= 100 ? STEP_LAST : steps[Math.floor((now - stepT0) / STEP_TIME) % steps.length]);
  }

  // --- timeline gsap ---
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  if (reduce) tl.timeScale(2.2);
  gsap.ticker.add(progressTick);

  tl.to('.i-skip', { opacity: 1, duration: 0.5 }, 0.6);

  // acte 1 : le plateau s'allume, la lampe du projecteur monte, puis le logo
  tl.from('.set', { opacity: 0, duration: 1.4, ease: 'power2.out' }, 0.05)
    .to(lamp, { v: 1, duration: 1.5, ease: 'power2.inOut' }, 0.3)
    .from('.load-logo', { opacity: 0, scale: 0.94, duration: 1.3, ease: 'power3.out' }, 0.6)
    .from('.load-foot', { opacity: 0, y: 10, duration: 0.8, ease: 'power2.out' }, 0.8);
  tl.addLabel('wait', LOGO_MIN);
  tl.call(() => { if (!isReady) tl.pause(); }, null, 'wait');
  // le plateau se vide, l'objectif prend la lumiere (meme camera et meme sol : le fondu est invisible)
  tl.to('.load', { opacity: 0, scale: 0.97, duration: 0.55, ease: 'power2.in' }, 'wait+=0.01')
    .to(lamp, { v: 0.7, duration: 0.9, ease: 'power2.inOut' }, 'wait+=0.1')
    .to('.set-lens', { opacity: 1, duration: 1, ease: 'power2.inOut' }, 'wait+=0.25')
    // la bobine (copie telephone) part avec le plateau, sinon elle passe par le bord fondu de l'objectif
    .to(reel || {}, { opacity: 0, duration: 1, ease: 'power2.inOut' }, 'wait+=0.25')
    .call(() => { video.pause(); reel?.pause(); }, null, 'wait+=1.3');

  // acte 2 : CINE (objectif 3D) SCAPE
  tl.addLabel('final', 'wait+=0.85');
  tl.to('.i-skip', { opacity: 0, duration: 0.3 }, 'final+=1.2')
    .from($$('.final-word .kmask > span'), { yPercent: 105, duration: 1.1, stagger: 0.08 }, 'final')
    .from($$('.final-sub .kmask > span'), { yPercent: 105, duration: 0.9 }, 'final+=0.35');

  const HOLD = 1.2; // par rapport au label 'final'
  tl.addLabel('hold', `final+=${HOLD}`);
  tl.call(startIris, null, `hold+=${IRIS_AT}`);

  function stopSet() {
    video.pause();
    reel?.pause();
    lensVideo.pause();
    fx.stop();
  }

  // centre de l'objectif a l'ecran, lu sur la boite de la video (offset* ignore le zoom en cours)
  function lensAt() {
    const k = lensVideo.offsetWidth / 1920;
    return { k, x: lensVideo.offsetLeft + LENS.x * k, y: lensVideo.offsetTop + LENS.y * k };
  }

  function startIris() {
    onReveal?.();
    // la salle apparait dans la lumiere ambree du generique, puis retrouve ses couleurs
    const warm = document.createElement('div');
    warm.className = 'intro-warm';
    document.body.append(warm);
    gsap.to(warm, { opacity: 0, duration: 2.4, delay: 1.7, ease: 'power1.inOut', onComplete: () => warm.remove() });
    const z = { q: 0 };
    const t0 = performance.now();
    let blocked = false;
    lensVideo.play().catch(() => { blocked = true; });
    const layers = [$('.set'), $('.final')];

    function follow() {
      const { k, x, y } = lensAt();
      // on suit la video image par image ; si elle bloque, le temps reel prend le relais
      const clock = (performance.now() - t0) / 1000;
      const t = blocked ? clock : Math.max(lensVideo.currentTime, clock - 0.6);
      const r = holeAt(t) * k * 0.985;
      const reach = Math.hypot(innerWidth, innerHeight) * 1.1 / (holeAt(9) * k);
      const scale = Math.pow(reach, z.q); // zoom a vitesse constante pour l'oeil
      root.style.setProperty('--ix', `${x}px`);
      root.style.setProperty('--iy', `${y}px`);
      root.style.setProperty('--ir', `${r * scale}px`);
      layers.forEach((el) => {
        el.style.transformOrigin = `${x}px ${y}px`;
        el.style.transform = `scale(${scale})`;
      });
    }
    // 1) les lamelles s'ouvrent, on voit la salle dans l'objectif  2) on rentre dedans
    gsap.timeline({ onUpdate: follow, onComplete: finish })
      .to(lamp, { v: 0, duration: 1.2, ease: 'power2.inOut' }, 0.7)
      .to('.final-sub', { opacity: 0, duration: 0.5, ease: 'power2.in' }, 0.9)
      .to(z, { q: 1, duration: 1.5, ease: 'power2.in' }, 1.25);
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    gsap.ticker.remove(progressTick);
    stopSet();
    gsap.killTweensOf(root.querySelectorAll('*'));
    root.remove();
    document.body.classList.remove('intro');
    if (appEl) appEl.inert = false;
    onDone?.();
  }

  // --- bouton passer ---
  $('.i-skip').addEventListener('click', () => {
    skipWanted = true;
    if (isReady) jumpToFinal();
  });
  // passer = on saute tout le generique, la salle apparait directement
  function jumpToFinal() {
    if (finished) return;
    tl.pause();
    if (onSkip) {
      onSkip();
      gsap.to(root, { opacity: 0, duration: reduce ? 0.01 : 0.45, ease: 'power1.out', onComplete: finish });
    } else tl.seek('hold').play();
  }

  // --- securite si ca charge jamais ---
  const watchdog = setTimeout(() => {
    if (isReady) return;
    fail('La salle met plus de temps que prévu à charger.');
  }, timeoutMs);
  // message lisible pour le visiteur + bouton pour recharger
  function fail(msg, { retry = true } = {}) {
    failed = true;
    stepEls.forEach((e) => (e.textContent = msg));
    $('.load-status b').hidden = true;
    root.querySelector('.load-status').setAttribute('role', 'alert');
    const btn = $('.i-retry');
    btn.hidden = !retry;
    $('.i-skip').hidden = true; // rien a passer tant que la salle n'est pas la
    btn.onclick = () => location.reload();
    if (retry) btn.focus({ preventScroll: true });
  }

  return {
    setProgress(p) { real = Math.max(real, Math.min(100, p)); },
    ready() {
      if (isReady) return;
      isReady = true;
      real = 100;
      if (skipWanted) jumpToFinal();
      else if (tl.paused()) tl.play();
    },
    fail,
  };
}
