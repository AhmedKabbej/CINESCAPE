// objectif en svg pour l'intro
// style minimal / suisse / camera grand format : traits fins, aplats noirs,
// typo mono gravee, une seule couleur d'accent
const R_GLASS = 70;
const BLADES = 9;
const FSTOPS = ['1.4', '2', '2.8', '4', '5.6', '8', '11', '16'];
const SCALE_FROM = -150; // f/1.4 ouvert
const SCALE_TO = -30;    // f/16 ferme

const rad = (d) => (d * Math.PI) / 180;
const f = (n) => n.toFixed(2);
const P = (r, deg) => [r * Math.cos(rad(deg)), r * Math.sin(rad(deg))];

function arc(r, a0, a1) {
  const [x0, y0] = P(r, a0), [x1, y1] = P(r, a1);
  return `M${f(x0)},${f(y0)} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f(x1)},${f(y1)}`;
}
const line = (r0, r1, a, cls = '') => {
  const [x0, y0] = P(r0, a), [x1, y1] = P(r1, a);
  return `<line${cls ? ` class="${cls}"` : ''} x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`;
};

export function createLens({ hud = false } = {}) {
  const id = uid++;
  const wrap = document.createElement('span');
  wrap.className = 'lens';

  // bague de mise au point : graduations fines, une longue tous les 10
  let ticks = '';
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * 360 - 90;
    ticks += line(i % 10 === 0 ? 93 : 97, 102, a, i % 10 === 0 ? 'major' : '');
  }
  const blades = Array.from({ length: BLADES }, () => '<path class="blade"/>').join('');

  // gravure sur la bague avant (seulement sur le gros objectif)
  const engraving = hud ? `
    <path id="lt-${id}" d="M-82,0 A82,82 0 0 1 82,0" fill="none"/>
    <path id="lb-${id}" d="M-88,0 A88,88 0 0 0 88,0" fill="none"/>
    <text class="engr"><textPath href="#lt-${id}" startOffset="50%">CINESCAPE 70</textPath></text>
    <text class="engr"><textPath href="#lb-${id}" startOffset="50%">1:2.8  F=80MM  Ø140</textPath></text>` : '';

  // echelle des f/
  let scale = '';
  if (hud) {
    FSTOPS.forEach((s, i) => {
      const a = SCALE_FROM + (i / (FSTOPS.length - 1)) * (SCALE_TO - SCALE_FROM);
      const [tx, ty] = P(131, a);
      scale += line(118, 123, a, 'sc-tick');
      scale += `<text class="sc-num" x="${f(tx)}" y="${f(ty)}">${s}</text>`;
    });
  }
  const [px, py] = P(118, 38), lx = px + 5.5, ly = py - 2;

  wrap.innerHTML = `
  <svg class="lens-svg" viewBox="${hud ? '-150 -150 300 300' : '-106 -106 212 212'}" aria-hidden="true">
    <defs><clipPath id="lc-${id}"><circle r="${R_GLASS}"/></clipPath></defs>
    ${hud ? `
    <g class="lens-scale">
      ${scale}
      <path class="sc-base" d="${arc(118, SCALE_FROM - 8, SCALE_TO + 8)}"/>
      <text class="sc-label" x="0" y="-141">DIAPHRAGME</text>
      <circle class="sc-track" r="110"/>
      <path class="sc-progress" d="${arc(110, 0.01, 359.99)}" pathLength="100"/>
      <g class="sc-index"><polygon points="117,0 112,-2.6 112,2.6"/></g>
      <rect class="power" x="${f(px - 2.5)}" y="${f(py - 2.5)}" width="5" height="5"/>
      <text class="sc-label small" x="${f(lx)}" y="${f(ly + 2)}" text-anchor="start">PRÊT</text>
    </g>` : ''}
    <circle class="body" r="104"/>
    <g class="ticks">${ticks}</g>
    <circle class="ring" r="91"/>
    ${engraving}
    <circle class="ring" r="76"/>
    <rect class="index-dot" x="-0.6" y="-103" width="1.2" height="10"/>
    <g class="glass" clip-path="url(#lc-${id})">
      <circle class="glass-bg" r="${R_GLASS}"/>
      <circle class="glass-ring" r="52"/>
      <circle class="glass-ring" r="30"/>
      <path class="glass-glint" d="${arc(60, -150, -115)}"/>
    </g>
    <g class="iris" clip-path="url(#lc-${id})">${blades}</g>
    <circle class="rim" r="${R_GLASS}"/>
  </svg>`;

  const paths = [...wrap.querySelectorAll('.blade')];
  const index = wrap.querySelector('.sc-index');
  const progress = wrap.querySelector('.sc-progress');
  const power = wrap.querySelector('.power');
  const state = { a: 8 };

  function setAperture(a) {
    state.a = a;
    const open = a / R_GLASS;
    const twist = (1 - open) * 0.5;
    const L = 220, far = 2 * R_GLASS + 60;
    paths.forEach((p, i) => {
      const th = (i / BLADES) * Math.PI * 2 + twist;
      const n = [Math.cos(th), Math.sin(th)];
      const d = [-Math.sin(th), Math.cos(th)];
      const T = [n[0] * a, n[1] * a];
      const P1 = [T[0] - d[0] * L, T[1] - d[1] * L];
      const P2 = [T[0] + d[0] * L, T[1] + d[1] * L];
      const C = [T[0] - n[0] * a * 0.18 + d[0] * 14, T[1] - n[1] * a * 0.18 + d[1] * 14];
      p.setAttribute('d',
        `M${f(P1[0])},${f(P1[1])} Q${f(C[0])},${f(C[1])} ${f(P2[0])},${f(P2[1])} ` +
        `L${f(P2[0] + n[0] * far)},${f(P2[1] + n[1] * far)} L${f(P1[0] + n[0] * far)},${f(P1[1] + n[1] * far)} Z`);
    });
    if (index) {
      // ferme = f/16 a droite, ouvert = f/1.4 a gauche
      const k = Math.min(1, Math.max(0, (a - 8) / (R_GLASS - 8)));
      const ang = SCALE_TO + k * (SCALE_FROM - SCALE_TO);
      index.setAttribute('transform', `rotate(${f(ang)})`);
    }
  }
  setAperture(state.a);

  return {
    el: wrap,
    state,
    setAperture,
    setProgress(p) { if (progress) progress.style.strokeDashoffset = String(100 - Math.max(0, Math.min(1, p)) * 100); },
    setPower(on) { power?.classList.toggle('on', on); wrap.querySelector('.lens-scale')?.classList.toggle('ready', on); },
    // rayon de l'ouverture en px (pour le masque)
    holePx() {
      const svg = wrap.querySelector('.lens-svg');
      const vb = svg.viewBox.baseVal.width;
      return (state.a * 0.82 * svg.getBoundingClientRect().width) / vb;
    },
    center() {
      const r = wrap.querySelector('.lens-svg').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
  };
}
let uid = 0;
