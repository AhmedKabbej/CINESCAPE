import gsap from 'gsap';
import { createLens } from './lens.js';
import './intro.css';

// ===== fonctions utiles =====
const esc = (c) => (c === ' ' ? '&nbsp;' : c.replace(/&/g, '&amp;').replace(/</g, '&lt;'));

// met chaque mot dans un masque pour l'anim qui monte
const rise = (text) => `<span class="kmask"><span>${esc(text).replace(/&nbsp;/g, ' ')}</span></span>`;

const WORDS = ['Écran géant.', 'Dolby Atmos.', 'Velours noir.', '176 fauteuils.', 'Projection 4K.', 'Rang E.', 'Lumière tamisée.', 'Salle 03.', 'Son immersif.'];
const IRIS_AT = 1.3; // delai avant l'ouverture de l'objectif (s)
const STEPS = ['Ouverture des portes', 'Allumage des LED', 'Installation des fauteuils', 'Calibrage de l’écran', 'Réglage du projecteur', 'Lumières tamisées'];

// ===== INTRO =====
export function createIntro({ onReveal, onDone, timeoutMs = 45000 }) {
  document.body.classList.add('intro');
  const root = document.createElement('div');
  root.className = 'intro';
  root.innerHTML = `
    <div class="i-grid"></div>
    <div class="i-progress"><span></span></div>
    <button class="i-skip">Passer</button>

    <section class="act act-roller">
      <div class="roller-label"><b>Cinescape</b><span>Votre salle se prépare.</span></div>
      <div class="roller"><div class="roller-track">
        ${[...WORDS, ...WORDS].map((w) => `<div class="r-word">${w}</div>`).join('')}
      </div></div>
    </section>

    <section class="act act-type">
      <div class="ktype">
        <div class="kline l1">${rise('Cine')}<span class="kobj kobj-lens"></span>${rise('scape.')}</div>
        <div class="kline l2">${rise('Salle')}<span class="kobj photo"><img src="/loader/screen.jpg" alt=""></span>${rise('03.')}</div>
        <div class="kline l3">${rise('Fauteuil')}<span class="kobj chair"><img src="/loader/seat_iso.png" alt=""></span>${rise('premium.')}</div>
      </div>
      <div class="collage">
        <figure class="i-card duo" style="--tint:#4d8dff" data-x="76" data-y="18" data-r="-3"><img src="/loader/overview.jpg" alt=""><figcaption>Vue d’ensemble</figcaption></figure>
        <figure class="i-card duo" style="--tint:#ff4f8b" data-x="87" data-y="42" data-r="2"><img src="/loader/wall.jpg" alt=""><figcaption>Mur LED · 5 928 points</figcaption></figure>
        <figure class="i-card duo" style="--tint:#3ddc97" data-x="73" data-y="60" data-r="-2"><img src="/loader/seat.jpg" alt=""><figcaption>Rang E · Fauteuil 07</figcaption></figure>
        <figure class="i-card duo" style="--tint:#a77bff" data-x="90" data-y="74" data-r="3"><img src="/loader/aisle.jpg" alt=""><figcaption>Allée éclairée</figcaption></figure>
        <figure class="i-card duo" style="--tint:var(--o)" data-x="79" data-y="86" data-r="-4"><img src="/loader/screen.jpg" alt=""><figcaption>Écran courbe · 18 m</figcaption></figure>
      </div>
    </section>


    <section class="act act-final">
      <div class="final">
        <div class="final-word">${rise('Cine')}<span class="final-lens"></span>${rise('scape')}</div>
        <div class="final-sub">${rise('Choisissez votre place.')}</div>
        <div class="final-status mono"><span class="i-wait-text">Réglage du projecteur</span> · <b class="i-pct2">0</b>%</div>
      </div>
    </section>
  `;
  document.body.append(root);
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];

  // objectifs
  const smallLens = createLens();
  $('.kobj-lens').append(smallLens.el);
  smallLens.setAperture(30);
  const lens = createLens({ hud: true });
  $('.final-lens').append(lens.el);
  lens.setAperture(8);

  // --- grille ---
  const grid = $('.i-grid');
  const cols = 6, rows = 4;
  for (let i = 1; i < cols; i++) grid.insertAdjacentHTML('beforeend', `<i class="gl v" style="left:${(i / cols) * 100}%"></i>`);
  for (let j = 1; j < rows; j++) grid.insertAdjacentHTML('beforeend', `<i class="gl h" style="top:${(j / rows) * 100}%"></i>`);
  for (let i = 1; i < cols; i++) for (let j = 1; j < rows; j++)
    if ((i + j) % 2 === 0) grid.insertAdjacentHTML('beforeend', `<i class="cross" style="left:${(i / cols) * 100}%;top:${(j / rows) * 100}%"></i>`);

  // --- barre de chargement ---
  let real = 0, realShown = 0, shown = 0, isReady = false, skipWanted = false, finished = false, failed = false;
  const pctEls = [$('.i-pct2')];
  const bar = $('.i-progress span');
  const stepEls = [$('.i-wait-text')];
  // la barre suit l'anim mais va jamais plus vite que le vrai chargement
  // elle arrive a 100% quand l'objectif s'ouvre
  function progressTick() {
    realShown += (real - realShown) * 0.15;
    if (real >= 100 && realShown > 99.5) realShown = 100;
    const end = tl.labels.hold + IRIS_AT;
    const timeline = Math.min(1, tl.time() / end) * 100;
    shown = finished ? 100 : Math.min(realShown, timeline);
    pctEls.forEach((e) => (e.textContent = Math.round(Math.min(realShown, 100))));
    bar.style.transform = `scaleX(${shown / 100})`;
    lens.setProgress(realShown / 100);
    if (!failed) stepEls.forEach((e) => (e.textContent = STEPS[Math.min(STEPS.length - 1, Math.floor(realShown / 17))]));
  }

  // --- timeline gsap ---
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  if (reduce) tl.timeScale(2.2);
  gsap.ticker.add(progressTick);

  tl.from($$('.gl.v'), { scaleY: 0, duration: 1.2, stagger: 0.05, ease: 'expo.inOut' }, 0)
    .from($$('.gl.h'), { scaleX: 0, duration: 1.2, stagger: 0.07, ease: 'expo.inOut' }, 0.1)
    .from($$('.cross'), { scale: 0, rotate: 90, duration: 0.6, stagger: 0.03 }, 0.5)
    .to('.i-skip', { opacity: 1, duration: 0.5 }, 1.2);

  // acte 1 : les mots qui defilent
  const track = $('.roller-track');
  const words = $$('.r-word');
  const lh = () => words[0].getBoundingClientRect().height;
  const centerOn = (i) => -(i + 0.5) * lh();
  gsap.set(track, { y: centerOn(0) });
  tl.from($$('.roller-label > *'), { opacity: 0, y: 14, duration: 0.9, stagger: 0.1 }, 0.4)
    .from(words, { yPercent: 50, opacity: 0, duration: 1, stagger: 0.04 }, 0.35);
  const STEP = 0.52, N_STEPS = 6;
  for (let k = 0; k <= N_STEPS; k++) {
    const at = 0.9 + k * STEP;
    tl.call(() => {
      words.forEach((w) => w.classList.remove('on'));
      words[k].classList.add('on');
    }, null, at);
    if (k < N_STEPS) tl.to(track, { y: () => centerOn(k + 1), duration: 0.44, ease: 'expo.inOut' }, at + STEP - 0.44);
  }
  const endRoller = 0.9 + N_STEPS * STEP + 0.45;
  tl.to(words, { yPercent: -80, opacity: 0, duration: 0.6, stagger: 0.02, ease: 'expo.in' }, endRoller)
    .to($$('.roller-label > *'), { opacity: 0, y: -10, duration: 0.4, stagger: 0.05 }, endRoller);

  // acte 2 : gros texte + photos
  const A2 = endRoller + 0.55;
  tl.from($$('.ktype .kmask > span'), { yPercent: 110, duration: 1, stagger: 0.07 }, A2)
    .from($$('.ktype .kobj'), { scale: 0.3, opacity: 0, rotate: -18, duration: 1, stagger: 0.14, ease: 'back.out(1.8)' }, A2 + 0.25);
  const ap = { a: 8 };
  tl.to(ap, { a: 46, duration: 1.4, ease: 'expo.inOut', onUpdate: () => smallLens.setAperture(ap.a) }, A2 + 0.5);
  const cards = $$('.i-card');
  // sur tel les photos vont en dessous du texte
  const phone = matchMedia('(max-width: 640px)').matches;
  const PHONE_CARDS = [{ x: 28, y: 62, r: -4 }, { x: 72, y: 66, r: 3 }, { x: 50, y: 74, r: -1 }, { x: 27, y: 85, r: 3 }, { x: 72, y: 88, r: -3 }];
  cards.forEach((c, i) => {
    const { x, y, r } = phone ? PHONE_CARDS[i] : c.dataset;
    gsap.set(c, { left: `${x}%`, top: `${y}%`, xPercent: -50, yPercent: -50, rotate: r });
    tl.from(c, {
      x: () => (i % 2 ? 1 : -1) * window.innerWidth * 0.4,
      y: () => (i % 3 === 0 ? -1 : 1) * window.innerHeight * 0.35,
      rotate: (i % 2 ? 1 : -1) * 18, scale: 0.7, opacity: 0, duration: 1.1,
    }, A2 + 0.9 + i * 0.12);
  });
  tl.to(cards, { x: '+=16', y: '-=10', duration: 1.4, ease: 'none', stagger: 0.02 }, A2 + 2.0);

  const A2out = A2 + 3.0;
  tl.to(cards, { y: () => -window.innerHeight, rotate: '+=10', duration: 0.7, stagger: 0.04, ease: 'expo.in' }, A2out)
    .to($$('.ktype .kmask > span'), { yPercent: -110, duration: 0.6, stagger: 0.03, ease: 'expo.in' }, A2out + 0.1)
    .to($$('.ktype .kobj'), { scale: 0, duration: 0.45, stagger: 0.05, ease: 'back.in(2)' }, A2out + 0.1);

  // acte 3 : CINE (objectif) SCAPE, on attend que la salle soit chargee
  tl.addLabel('final', A2out + 0.75);
  tl.to('.i-skip', { opacity: 0, duration: 0.3 }, 'final+=1.2')
    .from($$('.final-word .kmask > span'), { yPercent: 105, duration: 1, stagger: 0.08 }, 'final')
    .from('.final-lens .lens-svg', { scale: 0.6, rotate: -90, opacity: 0, duration: 1.2, ease: 'expo.out' }, 'final+=0.1')
    .from('.final-lens .lens-scale', { opacity: 0, duration: 0.8 }, 'final+=0.5')
    .from('.final-lens .sc-base', { strokeDashoffset: 300, duration: 1.2, ease: 'expo.inOut' }, 'final+=0.5')
    .from($$('.final-sub .kmask > span'), { yPercent: 105, duration: 0.9 }, 'final+=0.6');

  const HOLD = 1.5; // par rapport au label 'final'
  tl.addLabel('hold', `final+=${HOLD}`);
  tl.call(() => {
    if (isReady) return;
    tl.pause();
    gsap.to('.final-status', { opacity: 1, duration: 0.4 });
  }, null, 'hold');

  // quand c'est pret : la led s'allume, le diaph s'ouvre un peu puis l'iris
  const ap2 = { a: 8 };
  tl.to('.final-status', { opacity: 0, duration: 0.3 }, 'hold+=0.01')
    .call(() => lens.setPower(true), null, 'hold+=0.1')
    .to(ap2, { a: 24, duration: 0.9, ease: 'expo.inOut', onUpdate: () => lens.setAperture(ap2.a) }, 'hold+=0.3')
    .call(startIris, null, `hold+=${IRIS_AT}`);

  function startIris() {
    const c = lens.center();
    root.style.setProperty('--ix', `${c.x}px`);
    root.style.setProperty('--iy', `${c.y}px`);
    const maxR = Math.hypot(window.innerWidth, window.innerHeight) * 1.1;
    onReveal?.();
    const o = { a: ap2.a };
    const g = gsap.timeline({ onComplete: finish });
    // 1) les lamelles s'ouvrent, on voit la salle dans l'objectif
    g.to(o, {
      a: 70, duration: 1.1, ease: 'expo.inOut',
      onUpdate: () => { lens.setAperture(o.a); root.style.setProperty('--ir', `${lens.holePx()}px`); },
    })
      .to('.final-lens .glass', { opacity: 0, duration: 0.6, ease: 'power2.out' }, 0.25)
      .to('.final-lens .lens-scale', { opacity: 0, duration: 0.5 }, 0.6)
      // 2) on rentre dans l'objectif
      .to(root, { '--ir': `${maxR}px`, duration: 1.3, ease: 'expo.in' }, 1.05)
      .to('.final', { scale: 3.2, duration: 1.3, ease: 'expo.in', transformOrigin: () => `${lens.center().x}px ${lens.center().y}px` }, 1.05);
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    gsap.ticker.remove(progressTick);
    gsap.killTweensOf(root.querySelectorAll('*'));
    root.remove();
    document.body.classList.remove('intro');
    onDone?.();
  }

  // --- bouton passer ---
  $('.i-skip').addEventListener('click', () => {
    skipWanted = true;
    if (isReady) jumpToFinal();
    else tl.seek(tl.labels.hold - 0.05).play(); // le callback attend quand meme la 3D
  });
  function jumpToFinal() {
    gsap.set($$('.i-card, .ktype .kmask > span, .r-word, .roller-label > *, .ktype .kobj'), { opacity: 0 });
    tl.seek('hold').play();
  }

  // --- securite si ca charge jamais ---
  const watchdog = setTimeout(() => {
    if (isReady) return;
    fail('La salle met plus de temps que prévu à charger…');
  }, timeoutMs);
  function fail(msg) {
    failed = true;
    stepEls.forEach((e) => (e.textContent = msg));
    gsap.to('.final-status', { opacity: 1, duration: 0.3 });
  }

  return {
    setProgress(p) { real = Math.max(real, Math.min(100, p)); },
    ready() {
      if (isReady) return;
      isReady = true;
      real = 100;
      if (skipWanted) jumpToFinal();
      else if (tl.paused()) tl.play('hold');
    },
    fail,
  };
}
