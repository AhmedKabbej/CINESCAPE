// objectif photo en svg pour l'intro (inspi Braun)
// graduations, lamelles du diaphragme, echelle f/ et led verte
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

export function createLens({ hud = false } = {}) {
  const wrap = document.createElement('span');
  wrap.className = 'lens';

  // petits traits autour
  let ticks = '';
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * 360;
    const r0 = i % 8 === 0 ? 86 : 90;
    const [x0, y0] = P(r0, a), [x1, y1] = P(97, a);
    ticks += `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`;
  }
  const blades = Array.from({ length: BLADES }, () => '<path class="blade"/>').join('');

  // echelle des f/ (seulement sur le gros objectif)
  let scale = '';
  if (hud) {
    FSTOPS.forEach((s, i) => {
      const a = SCALE_FROM + (i / (FSTOPS.length - 1)) * (SCALE_TO - SCALE_FROM);
      const [x0, y0] = P(116, a), [x1, y1] = P(121, a);
      const [tx, ty] = P(131, a);
      scale += `<line class="sc-tick" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`;
      scale += `<text class="sc-num" x="${f(tx)}" y="${f(ty)}">${s}</text>`;
    });
  }

  wrap.innerHTML = `
  <svg class="lens-svg" viewBox="${hud ? '-150 -150 300 300' : '-106 -106 212 212'}" aria-hidden="true">
    <defs><clipPath id="lc-${uid}"><circle r="${R_GLASS}"/></clipPath></defs>
    ${hud ? `
    <g class="lens-scale">
      <path class="sc-base" d="${arc(116, SCALE_FROM - 8, SCALE_TO + 8)}"/>
      ${scale}
      <text class="sc-label" x="0" y="-142">ouverture</text>
      <path class="sc-progress" d="${arc(110, 0.01, 359.99)}" pathLength="100"/>
      <g class="sc-index"><polygon points="108,0 101,-4 101,4"/></g>
      <circle class="power" cx="${f(P(116, 38)[0])}" cy="${f(P(116, 38)[1])}" r="3.2"/>
      <text class="sc-label small" x="${f(P(130, 38)[0])}" y="${f(P(130, 38)[1]) + 2}" text-anchor="start">prêt</text>
    </g>` : ''}
    <circle class="body" r="104"/>
    <g class="ticks">${ticks}</g>
    <circle class="barrel" r="84"/>
    <circle class="barrel-line" r="79"/>
    <circle class="index-dot" cx="0" cy="-${hud ? 100.5 : 100.5}" r="2.2"/>
    <g class="glass" clip-path="url(#lc-${uid})">
      <circle class="glass-bg" r="${R_GLASS}"/>
      <circle class="glass-ring" r="40"/>
      <circle class="glass-ring" r="22"/>
    </g>
    <g class="iris" clip-path="url(#lc-${uid})">${blades}</g>
    <circle class="rim" r="${R_GLASS}"/>
  </svg>`;
  uid++;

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
