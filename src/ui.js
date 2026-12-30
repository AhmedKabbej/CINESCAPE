import qrcode from 'qrcode-generator';
import { PRICES, TARIFS, VIP_EXTRA } from './seats.js';
import { SHOW } from './show.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const NS = 'http://www.w3.org/2000/svg';
const nb = (s) => String(s).replace(/ /g, '\u00a0'); // espaces insecables
// volet repliable : ferme = invisible ET hors du parcours clavier
const setFold = (el, open) => { el.classList.toggle('open', open); el.inert = !open; };

export function seatsLabel(list) {
  if (!list.length) return '';
  const nums = list.map((s) => s.number).sort((a, b) => a - b);
  const contiguous = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  return contiguous && nums.length > 1 ? `${nums[0]}–${nums[nums.length - 1]}` : nums.join(', ');
}

export function createUI({ store, onPreview, onPlan, onSeatsChanged, onPovSelect }) {
  const app = $('app');
  const svg = $('plan-svg');
  const tip = $('plan-tip');
  let mode = 'plan';
  let seatEls = new Map();
  let hoverBlock = [];
  const touch = matchMedia('(hover: none)').matches;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // ----- infos seance -----
  $('show-title').textContent = SHOW.title;
  $('show-meta').innerHTML = `<span>${nb(SHOW.dayShort)} · ${SHOW.time} · ${nb(`Salle ${SHOW.hall}`)}</span><span>${SHOW.version} · ${nb(SHOW.sound)}</span>`;
  $('pay-show').textContent = `${SHOW.title} · Salle ${SHOW.hall}`;
  $('pay-when').textContent = `${SHOW.dayShort} · ${SHOW.time}`;

  // texte d'aide different sur pc et mobile
  $('hint').innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>${
    touch ? 'Glissez pour regarder · touchez un fauteuil pour changer' : 'Faites glisser pour regarder · molette pour zoomer · cliquez un fauteuil pour changer'}`;

  // ----- etapes -----
  function setStep(i, partial = false) {
    const steps = $('steps');
    // 0 = places, 1 = options, 2 = coordonnees, 3 = paiement, 4 = fini
    const complete = i >= 4;
    steps.classList.toggle('complete', complete);
    steps.querySelectorAll('[data-s]').forEach((el) => {
      const k = +el.dataset.s;
      el.className = complete || k < i ? 'past' : k === i ? 'cur' : ''; // pas "done" car .done est deja utilise
      if (k === i && !complete) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
    });
    $('steps-fill').style.width = `${complete ? 100 : [partial ? 18 : 6, 36, 60, partial ? 95 : 84][i]}%`;
  }

  // ----- toast -----
  let toastT;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 2200);
  }

  // ----- plan 2D -----
  const SIZE = 0.62;
  function to2D(s) { return { x: s.pos.x, y: s.pos.z }; }

  function drawPlan() {
    svg.innerHTML = '';
    seatEls = new Map();
    const pts = store.all.map(to2D);
    const minX = Math.min(...pts.map((p) => p.x)) - 1.3, maxX = Math.max(...pts.map((p) => p.x)) + 1.3;
    const minY = Math.min(...pts.map((p) => p.y)) - 0.6, maxY = Math.max(...pts.map((p) => p.y)) + 0.6;
    svg.setAttribute('viewBox', `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    for (const r of store.rowNames) {
      const row = store.rows[r];
      for (const s of row) {
        const p = to2D(s);
        const deg = (-s.angle * 180) / Math.PI;
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${deg})`);
        const grow = document.createElementNS(NS, 'g');
        grow.setAttribute('class', 'grow');
        const body = document.createElementNS(NS, 'rect');
        body.setAttribute('class', 'body');
        body.setAttribute('x', -SIZE / 2); body.setAttribute('y', -SIZE / 2);
        body.setAttribute('width', SIZE); body.setAttribute('height', SIZE * 0.86);
        body.setAttribute('rx', 0.14); body.setAttribute('stroke-width', 0.045);
        const lip = document.createElementNS(NS, 'rect');
        lip.setAttribute('class', 'lip');
        lip.setAttribute('x', -SIZE / 2 + 0.1); lip.setAttribute('y', SIZE * 0.43);
        lip.setAttribute('width', SIZE - 0.2); lip.setAttribute('height', 0.05); lip.setAttribute('rx', 0.025);
        const txt = document.createElementNS(NS, 'text');
        txt.setAttribute('text-anchor', 'middle'); txt.setAttribute('dominant-baseline', 'central');
        txt.setAttribute('y', -0.04); txt.setAttribute('font-size', 0.26);
        grow.append(body, lip, txt);
        g.append(grow);
        g.setAttribute('role', 'button');
        g.setAttribute('tabindex', '0');
        g.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hover(s); });
        g.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hover(null); });
        g.addEventListener('focus', () => { if (g.matches(':focus-visible')) hover(s); });
        g.addEventListener('blur', () => hover(null));
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(s); } });
        g.addEventListener('click', () => click(s));
        svg.append(g);
        seatEls.set(s, { g, txt });
      }
      // lettre du rang des deux cotes
      const ends = [row[0], row[row.length - 1]];
      ends.forEach((s, k) => {
        const p = to2D(s);
        const tx = Math.cos(s.angle), ty = -Math.sin(s.angle);
        const d = k === 0 ? -0.85 : 0.85;
        const t = document.createElementNS(NS, 'text');
        t.setAttribute('class', 'rowlabel');
        t.setAttribute('x', p.x + tx * d); t.setAttribute('y', p.y + ty * d);
        t.setAttribute('text-anchor', 'middle'); t.setAttribute('dominant-baseline', 'central');
        t.setAttribute('font-size', 0.34);
        t.textContent = r;
        svg.append(t);
      });
    }
    paintPlan();
  }

  function paintPlan() {
    for (const [s, { g, txt }] of seatEls) {
      const sel = store.isSelected(s);
      const cls = ['seat2d', s.tier === 'vip' ? 'vip' : '', s.taken ? 'taken' : sel ? 'yours' : 'free'];
      if (!sel && hoverBlock.includes(s)) cls.push('preview');
      g.setAttribute('class', cls.join(' '));
      g.setAttribute('aria-label', `Rang ${s.row}, place ${s.number}${s.tier === 'vip' ? ', VIP' : ''}, ${s.taken ? 'occupée' : sel ? 'sélectionnée' : 'libre'}`);
      g.setAttribute('aria-disabled', String(s.taken));
      txt.textContent = sel ? s.number : '';
    }
  }

  function hover(s) {
    hoverBlock = s ? store.previewBlock(s) : [];
    paintPlan();
    if (!s || !hoverBlock.length) {
      tip.classList.remove('on');
      if (s && !s.taken) { showTip(s, `Pas ${store.tickets} places côte à côte`); }
      return;
    }
    showTip(s, `Rang ${s.row} · ${seatsLabel(hoverBlock)}${s.tier === 'vip' ? ' · VIP' : ''}`);
  }
  function showTip(s, text) {
    const r = seatEls.get(s).g.getBoundingClientRect();
    const host = tip.parentElement.getBoundingClientRect();
    tip.textContent = text;
    tip.style.left = `${r.left + r.width / 2 - host.left}px`;
    tip.style.top = `${r.top - host.top}px`;
    tip.classList.add('on');
  }

  function click(s) {
    if (s.taken) return toast('Cette place est déjà prise');
    select(s);
  }

  function select(s) {
    if (!store.select(s)) {
      toast(`Pas ${store.tickets} places libres côte à côte ici`);
      return false;
    }
    hoverBlock = [];
    tip.classList.remove('on');
    update();
    const sel = store.selected();
    if (touch && seatEls.has(s)) {
      showTip(s, `Rang ${s.row} · ${seatsLabel(sel)}${sel.some((q) => q.tier === 'vip') ? ' · VIP' : ''}`);
      clearTimeout(select.t);
      select.t = setTimeout(() => tip.classList.remove('on'), 1600);
    }
    return true;
  }

  // ----- bande du rang (vue ma place) -----
  function drawStrip() {
    const el = $('rowstrip');
    el.innerHTML = '';
    const sel = store.selected();
    if (!sel.length) return;
    const ri = store.rowNames.indexOf(sel[0].row);
    for (const k of [ri - 1, ri, ri + 1]) {
      const name = store.rowNames[k];
      if (!name) continue;
      const row = store.rows[name];
      const div = document.createElement('div');
      div.className = `strip-row ${k === ri ? '' : 'dim'}`;
      const lbl = () => Object.assign(document.createElement('span'), { className: 'lbl', textContent: name });
      div.append(lbl());
      row.forEach((s, i) => {
        if (i > 0 && s.block !== row[i - 1].block) div.append(Object.assign(document.createElement('span'), { className: 'gap' }));
        const b = document.createElement('button');
        const isSel = store.isSelected(s);
        b.className = `sq ${s.tier === 'vip' ? 'vip' : ''} ${s.taken ? 'taken' : isSel ? 'yours' : 'free'}`;
        b.textContent = isSel ? s.number : '';
        b.title = `Rang ${s.row} · ${s.number}`;
        b.setAttribute('aria-label', `Rang ${s.row}, place ${s.number}${s.tier === 'vip' ? ', VIP' : ''}, ${s.taken ? 'occupée' : isSel ? 'sélectionnée' : 'libre'}`);
        if (isSel) b.setAttribute('aria-pressed', 'true');
        if (s.taken) b.disabled = true;
        if (k !== ri) b.tabIndex = -1;
        if (!s.taken && k === ri) b.onclick = () => { if (select(s)) onPreview('seat'); };
        div.append(b);
      });
      div.append(lbl());
      el.append(div);
    }
    requestAnimationFrame(() => {
      const me = el.querySelector('.sq.yours');
      if (me) el.scrollLeft = me.offsetLeft - el.clientWidth / 2;
    });
  }

  // ----- resume + boutons -----
  function update() {
    const sel = store.selected();
    $('tk-count').textContent = store.tickets;
    const canGrow = store.canGrow();
    $('tk-minus').disabled = store.tickets <= 1;
    $('tk-plus').setAttribute('aria-disabled', String(!canGrow)); // pas disabled pour pouvoir afficher le message
    $('tk-plus').classList.toggle('off', !canGrow);
    $('tk-plus').title = canGrow ? '' : store.tickets >= 8 ? '8 billets maximum' : 'Plus de place libre à côté';
    if (sel.length) {
      $('sum-row').textContent = `Rang ${sel[0].row}`;
      $('sum-seats').textContent = `· Places ${seatsLabel(sel)}`;
      const vip = sel.filter((s) => s.tier === 'vip').length;
      const std = sel.length - vip;
      $('sum-price').textContent = [std && `${std} × ${fmt(PRICES.standard)}`, vip && `${vip} × ${fmt(PRICES.vip)} VIP`].filter(Boolean).join(' + ');
      $('btn-book').textContent = `Réserver · ${fmt(store.total())}`;
      $('btn-book').disabled = false;
      $('sum-note').hidden = false;
    } else {
      $('sum-row').textContent = 'Choisissez vos places';
      $('sum-seats').textContent = '';
      $('sum-price').textContent = `${store.tickets} × dès ${fmt(PRICES.standard)}`;
      $('btn-book').textContent = 'Réserver';
      $('btn-book').disabled = true;
      $('sum-note').hidden = true;
    }
    if (!$('modal').classList.contains('on')) setStep(0, sel.length > 0);
    paintPlan();
    drawStrip();
    onSeatsChanged();
  }

  // ----- choix de la vue -----
  const seg = $('povbar');
  const thumb = $('seg-thumb');
  function moveThumb() {
    const a = seg.querySelector('button.active');
    if (!a) return;
    thumb.style.left = `${a.offsetLeft}px`;
    thumb.style.width = `${a.offsetWidth}px`;
  }
  seg.querySelectorAll('button[data-pov]').forEach((b) =>
    b.addEventListener('click', () => onPovSelect(b.dataset.pov))
  );

  function setMode(m, pov) {
    mode = m;
    app.classList.toggle('mode-plan', m === 'plan');
    app.classList.toggle('mode-3d', m === '3d');
    app.classList.toggle('mode-pov', m === '3d' && pov === 'seat');
    // ce qui est masque ne doit pas recevoir le focus
    $('plan').inert = m !== 'plan';
    seg.inert = m !== '3d';
    if (pov || m === 'plan') $('rowstrip').inert = !(m === '3d' && pov === 'seat');
    $('btn-toggle-label').textContent = m === 'plan' ? 'Aperçu' : 'Plan';
    if (pov) {
      seg.querySelectorAll('button[data-pov]').forEach((b) => b.classList.toggle('active', b.dataset.pov === pov));
      requestAnimationFrame(moveThumb);
    }
    if (m === '3d' && pov === 'seat') drawStrip();
  }

  // ----- nb de billets -----
  // + ajoute une place a cote du groupe, - en enleve une au bout
  function changeTickets(d) {
    if (d > 0 && !store.grow()) {
      toast(store.tickets >= 8 ? '8 billets maximum' : 'Plus de place libre à côté de votre groupe');
      return;
    }
    if (d < 0) store.shrink();
    update();
  }
  $('tk-minus').onclick = () => changeTickets(-1);
  $('tk-plus').onclick = () => changeTickets(1);

  $('btn-toggle').onclick = () => {
    // sur telephone on arrive en Plan 3D : la vue de dessus est la plus lisible sur un petit ecran
    if (mode === 'plan') onPreview(matchMedia('(max-width: 599px)').matches ? 'top' : store.selected().length ? 'seat' : 'overview');
    else onPlan();
  };

  // ----- paiement -----
  // option siege chauffant (inclinaison et usb sont deja inclus)
  const HEAT_PRICE = 2;
  const heatOn = () => $('opt-heat').checked;
  $('opt-heat').onchange = () => refreshPay();
  const comfortPerSeat = () => (heatOn() ? HEAT_PRICE : 0);
  const comfortTags = () => ['Inclinable', 'USB-C', heatOn() && 'Chauffant'].filter(Boolean).join(' · ');

  const modal = $('modal');
  const paySheet = modal.querySelector('.pay-sheet');
  const extrasEl = $('pay-extras');
  let pending = null;

  // options de personnalisation (meme prix quel que soit le choix)
  const TASTES = ['Sucré', 'Salé', 'Caramel', 'Mixte'];
  const DRINKS = ['Coca-Cola', 'Coca-Cola Zero', 'Pepsi', '7Up', 'Fanta', 'Ice Tea', 'Eau'];
  const EXTRAS = [
    { id: 'popcorn', name: 'Pop-corn', desc: 'Grand pot, éclaté sur place', price: 5.5, img: '/snacks/popcorn.webp', opts: [['taste', 'Goût', TASTES]] },
    { id: 'drink', name: 'Boisson', desc: '50 cl · prix unique', price: 4, img: '/snacks/drink.webp', opts: [['drink', 'Boisson', DRINKS]] },
    { id: 'menu', name: 'Menu Duo', desc: 'Pop-corn XL + 2 boissons', price: 12.9, img: '/snacks/menu.webp', opts: [['taste', 'Goût du pop-corn', TASTES], ['drink', 'Boisson 1', DRINKS], ['drink2', 'Boisson 2', DRINKS]] },
  ];
  const MAX_QTY = 9;
  const qty = Object.fromEntries(EXTRAS.map((x) => [x.id, 0]));
  const pick = (id, key) => extrasEl.querySelector(`input[name="o-${id}-${key}"]:checked`).value;
  extrasEl.innerHTML = EXTRAS.map((x) => `
    <div class="snack" data-x="${x.id}">
      <div class="s-main">
        <span class="s-stage" aria-hidden="true"><img src="${x.img}" alt="" decoding="async"><em class="s-count"></em></span>
        <span class="s-info">
          <b>${x.name}</b><small>${x.desc}</small>
          <span class="s-price">${fmt(x.price)}</span>
          <span class="s-ctrl">
            <button class="s-addbtn" data-act="add" aria-label="Ajouter ${x.name}"><svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg>Ajouter</button>
            <span class="s-qty" role="group" aria-label="Quantité ${x.name}">
              <button data-act="dec" aria-label="Retirer un ${x.name}">−</button>
              <output aria-live="polite">0</output>
              <button data-act="inc" aria-label="Ajouter un ${x.name}">+</button>
            </span>
          </span>
        </span>
      </div>
      <div class="fold s-fold"><div class="fold-in"><div class="s-opts">
        ${x.opts.map(([key, label, vals]) => `
          <div class="s-opt"><small>${label}</small>
            <div class="chips" role="radiogroup" aria-label="${label} ${x.name}">${vals.map((v, i) => `<label><input type="radio" name="o-${x.id}-${key}" value="${v}"${i ? '' : ' checked'}><span>${v}</span></label>`).join('')}</div>
          </div>`).join('')}
      </div></div></div>
    </div>`).join('');
  function paintSnacks() {
    for (const x of EXTRAS) {
      const el = extrasEl.querySelector(`[data-x="${x.id}"]`);
      const n = qty[x.id];
      el.classList.toggle('on', n > 0);
      setFold(el.querySelector('.s-fold'), n > 0);
      el.querySelector('.s-count').textContent = n ? `×${n}` : '';
      el.querySelector('output').textContent = n;
      // toujours le prix unitaire, multiplie par la quantite si plus d'un
      el.querySelector('.s-price').textContent = n > 1 ? `${n} × ${fmt(x.price)}` : fmt(x.price);
      el.querySelector('[data-act="inc"]').disabled = n >= MAX_QTY;
    }
  }
  extrasEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = b.closest('.snack').dataset.x;
    const act = b.dataset.act;
    qty[id] = Math.max(0, Math.min(MAX_QTY, qty[id] + (act === 'dec' ? -1 : 1)));
    paintSnacks();
    const el = extrasEl.querySelector(`[data-x="${id}"]`);
    if (act === 'add') el.querySelector('[data-act="inc"]').focus({ preventScroll: true });
    if (qty[id] === 0) el.querySelector('.s-addbtn').focus({ preventScroll: true });
    refreshPay();
  });
  extrasEl.addEventListener('change', () => refreshPay());
  const delivery = () => document.querySelector('input[name="deliv"]:checked').value;
  const optLabel = (x) => {
    const has = (k) => x.opts.some(([key]) => key === k);
    const t = has('taste') ? pick(x.id, 'taste') : '';
    const d = has('drink') ? pick(x.id, 'drink') : '';
    if (x.id === 'popcorn') return { stamp: `Pop-corn ${t.toLowerCase()}`, line: `Pop-corn · ${t}` };
    if (x.id === 'drink') return { stamp: d, line: `Boisson · ${d}` };
    const d2 = pick(x.id, 'drink2');
    const drinks = d === d2 ? `2 × ${d}` : `${d} + ${d2}`;
    return { stamp: `Menu Duo (${t.toLowerCase()}, ${drinks})`, line: `Menu Duo · ${t} · ${drinks}` };
  };
  const chosenExtras = () => EXTRAS.filter((x) => qty[x.id] > 0).map((x) => ({ ...x, qty: qty[x.id], ...optLabel(x) }));
  const exTotal = (ex) => ex.reduce((a, x) => a + x.price * x.qty, 0);
  const exLabel = (ex) => ex.map((x) => `${x.qty > 1 ? `${x.qty}× ` : ''}${x.stamp}`).join(' + ');

  // petite anim du prix quand il change
  function countTo(el, to) {
    const from = el._v ?? to;
    el._v = to;
    cancelAnimationFrame(el._raf);
    if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(to); return; }
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 380);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round((from + (to - from) * e) * 100) / 100);
      if (k < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
  }

  // paiement en 3 fois : le premier paiement prend les centimes en trop
  const splitOn = () => $('opt-split').checked;
  $('opt-split').onchange = () => refreshPay();
  function splitPlan(total) {
    const cents = Math.round(total * 100);
    const later = Math.floor(cents / 3);
    // meme jour du mois, ou dernier jour si le mois est plus court (29 dec -> 28 fev)
    const day = (m) => {
      const t = new Date();
      const last = new Date(t.getFullYear(), t.getMonth() + m + 1, 0).getDate();
      const d = new Date(t.getFullYear(), t.getMonth() + m, Math.min(t.getDate(), last));
      return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    };
    return [
      { when: "Aujourd'hui", amount: (cents - 2 * later) / 100 },
      { when: day(1), amount: later / 100 },
      { when: day(2), amount: later / 100 },
    ];
  }
  const CAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>';

  // ----- tarifs -----
  // on choisit combien de places a chaque tarif reduit, le reste est en plein tarif (adulte)
  const tq = Object.fromEntries(TARIFS.map((t) => [t.id, 0]));
  const adults = () => pending.sel.length - TARIFS.slice(1).reduce((a, t) => a + tq[t.id], 0);
  const tarifsEl = $('tarifs');
  tarifsEl.innerHTML = TARIFS.map((t, i) => `
    <div class="pay-row tarif" data-t="${t.id}">
      <span class="pr-txt"><b>${t.name} <i class="t-price">${fmt(t.price)}</i></b><small>${t.note}</small></span>
      ${i ? `<span class="stepper" role="group" aria-label="Places au tarif ${t.name}">
        <button data-act="dec" aria-label="Une place ${t.name} en moins">−</button>
        <output aria-live="polite">0</output>
        <button data-act="inc" aria-label="Une place ${t.name} en plus">+</button>
      </span>` : `<output class="t-adult" aria-live="polite">0</output>`}
    </div>`).join('');
  function paintTarifs() {
    const free = adults();
    TARIFS.forEach((t, i) => {
      const row = tarifsEl.querySelector(`[data-t="${t.id}"]`);
      const n = i ? tq[t.id] : free;
      row.querySelector('output').textContent = i ? n : `× ${n}`;
      row.classList.toggle('on', n > 0);
      if (!i) return;
      row.querySelector('[data-act="dec"]').disabled = n === 0;
      row.querySelector('[data-act="inc"]').disabled = free === 0; // plus de place adulte a convertir
    });
    const vip = pending.sel.filter((s) => s.tier === 'vip').length;
    $('tarif-note').textContent = `Les tarifs réduits sont contrôlés à l’entrée.${vip ? ` Loge VIP : +${fmt(VIP_EXTRA)} par place.` : ''}`;
  }
  tarifsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || !pending) return;
    const id = b.closest('.tarif').dataset.t;
    if (b.dataset.act === 'inc' && adults() > 0) tq[id]++;
    if (b.dataset.act === 'dec' && tq[id] > 0) tq[id]--;
    paintTarifs();
    refreshPay();
  });
  // tarif de chaque billet, dans l'ordre des places (adultes d'abord)
  const tarifList = () => TARIFS.flatMap((t, i) => Array(i ? tq[t.id] : adults()).fill(t));

  // recap depliable
  $('order-toggle').onclick = () => {
    const open = !$('order-more').classList.contains('open');
    setFold($('order-more'), open);
    $('order').classList.toggle('open', open);
    $('order-toggle').setAttribute('aria-expanded', open);
    $('order-more-label').textContent = open ? 'Masquer' : 'Détail';
  };

  function refreshPay() {
    if (!pending) return;
    const ex = chosenExtras();
    const n = pending.sel.length;
    const vipN = pending.sel.filter((s) => s.tier === 'vip').length;
    const tl = tarifList();
    const seats = tl.reduce((a, t) => a + t.price, 0) + vipN * VIP_EXTRA;
    const snacks = exTotal(ex);
    const comf = comfortPerSeat() * n;
    pending.total = seats + snacks + comf;
    setFold($('deliv-fold'), ex.length > 0);

    // detail de la commande
    const lines = [
      ...TARIFS.map((t, i) => { const k = i ? tq[t.id] : adults(); return k && [`${k} × ${t.name} · ${fmt(t.price)}`, k * t.price]; }),
      vipN && [`Supplément loge VIP · ${vipN} × ${fmt(VIP_EXTRA)}`, vipN * VIP_EXTRA],
      comf && [`Siège chauffant · ${n} × ${fmt(HEAT_PRICE)}`, comf],
      ...ex.map((x) => [`${x.qty} × ${x.line}`, x.price * x.qty]),
      ['Frais de réservation', 0],
    ].filter(Boolean);
    $('pay-detail').innerHTML = lines.map(([l, v]) => `<div><span>${l}</span><b>${v ? fmt(v) : 'Offerts'}</b></div>`).join('');

    // 3 fois sans frais
    const plan = splitPlan(pending.total);
    $('split-sub').textContent = `${fmt(plan[0].amount)} puis 2 × ${fmt(plan[1].amount)}`;
    setFold($('split-fold'), splitOn());
    $('split-plan').innerHTML = plan.map((p, i) => `<li class="${i ? '' : 'now'}">${CAL}<span>${p.when}</span><b>${fmt(p.amount)}</b></li>`).join('')
      + `<li class="sum"><span>Coût total</span><b>${fmt(pending.total)}</b></li>`;

    const today = splitOn() ? plan[0].amount : pending.total;
    $('pay-total-label').textContent = splitOn()
      ? `Aujourd'hui · puis 2 × ${fmt(plan[1].amount)}`
      : `Total TTC · ${n} place${n > 1 ? 's' : ''}${ex.length ? ' + snacks' : ''}`;
    countTo($('pay-amount'), today);
    $('pay-due-label').textContent = splitOn() ? "À payer aujourd'hui" : 'Total à payer';
    $('pay-due').textContent = fmt(today);
    $('opts-next').textContent = `Continuer · ${fmt(pending.total)}`;
    $('info-recap').textContent = `${SHOW.title} · ${SHOW.dayShort} · ${SHOW.time} · ${n} place${n > 1 ? 's' : ''} · ${fmt(pending.total)}`;
    payBtns.forEach((b) => b.setAttribute('aria-label', `${b === payBtns[0] ? 'Payer par carte' : 'Payer avec Apple Pay'} · ${fmt(today)}`));
  }

  // vrai qr code scannable (lib qrcode-generator)
  function qrSVG(text) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" aria-label="QR code du billet"><path d="${d}"/></svg>`;
  }

  // html d'un billet
  function ticketHTML(seat, i, n, ex, code, tarif = TARIFS[0]) {
    const vip = seat.tier === 'vip';
    const id = `${code}-${seat.row}${seat.number}`;
    // prix du billet = place + option ; les snacks (toute la commande) sont notes une seule fois, sur le 1er billet
    const base = tarif.price + (vip ? VIP_EXTRA : 0);
    const heat = comfortPerSeat();
    const price = base + heat;
    const breakdown = [`${tarif.name} ${fmt(tarif.price)}`, vip && `VIP ${fmt(VIP_EXTRA)}`, heat && `Chauffant ${fmt(heat)}`].filter(Boolean).join(' + ');
    const snacksHere = ex.length && i === 0;
    const pad = (v) => String(v).padStart(2, '0');
    const zone = vip ? 'Loge VIP' : 'Parterre';
    return `
    <div class="tk ${vip ? 'vip' : ''}">
      <div class="tk-top">
        <div class="tk-art">
          <img src="/loader/${vip ? 'seat' : 'screen'}.jpg" alt="">
          <span class="tk-brand">${SHOW.cinema}</span>
          <span class="tk-tag">${n > 1 ? `Billet ${i + 1}/${n}` : SHOW.version}</span>
        </div>
        <div class="tk-head">
          <div class="tk-title">${SHOW.title}</div>
          <div class="tk-sub">${SHOW.dayLong} · ${SHOW.time}${contact ? ` · ${esc(`${contact.first} ${contact.last}`)}` : ''}</div>
        </div>
        <div class="tk-fields">
          <div><small>Rang</small><b>${seat.row}</b></div>
          <div><small>Place</small><b>${pad(seat.number)}</b></div>
          <div><small>Salle</small><b>${pad(SHOW.hall)}</b></div>
          <div class="r"><small>${zone} · ${tarif.name}</small><b>${fmt(price)}</b></div>
        </div>
      </div>
      <div class="tk-stub">
        <div class="tk-qr">${qrSVG(id)}</div>
        <b class="tk-id">${id}</b>
        <span class="tk-hint">Présentez ce QR code à l’entrée · ${SHOW.version} · ${nb(SHOW.sound)}</span>
        <div class="tk-lines">
          <div><small>Fauteuil</small><span>${comfortTags()}</span></div>
          ${snacksHere ? `<div><small>Snacks</small><span class="acc">${exLabel(ex)} · ${delivery() === 'seat' ? 'livrés en salle' : 'au comptoir'} · ${fmt(exTotal(ex))}</span></div>` : ''}
          ${ex.length && i > 0 ? `<div><small>Snacks</small><span>Sur le billet 1</span></div>` : ''}
          ${price !== tarif.price ? `<div><small>Détail</small><span>${breakdown}</span></div>` : ''}
        </div>
      </div>
    </div>`;
  }

  // pile de billets : clic = celui de devant passe derriere
  const stackEl = $('tk-stack');
  let front = 0;
  let flying = false; // un billet est en train de passer derriere
  // position d'un billet dans la pile (0 = devant)
  const slot = (p) => `translateY(${p * 12}px) rotate(${p ? (p % 2 ? -1.6 : 1.4) : 0}deg) scale(${1 - p * 0.04})`;
  // skip : billet qui vole, son z-index / assombrissement / contenu sont changes a la fin du vol
  function layoutStack(skip = null) {
    const tks = [...stackEl.children];
    const n = tks.length;
    tks.forEach((t, i) => {
      const p = (i - front + n) % n;
      t.style.opacity = p < 3 ? '1' : '0';
      t.style.transform = slot(p);
      if (t === skip) return;
      t.style.zIndex = String(10 - p);
      t.style.setProperty('--dim', String(p * 0.16)); // voile noir (opacite) plutot qu'un filtre : plus fluide
      t.classList.toggle('back', p > 0); // on cache le texte des billets derriere
    });
    stackEl.style.paddingBottom = `${(Math.min(n, 3) - 1) * 12}px`;
    tks.forEach((t, i) => t.setAttribute('aria-hidden', String(i !== front)));
    $('tk-caption').textContent = n > 1 ? `Billet ${front + 1} sur ${n} · ${touch ? 'touchez' : 'cliquez'} pour voir le suivant` : '';
    // plusieurs billets : la pile se comporte comme un bouton (clavier compris)
    if (n > 1) {
      stackEl.setAttribute('role', 'button');
      stackEl.tabIndex = 0;
      stackEl.setAttribute('aria-label', `Billet ${front + 1} sur ${n}. Afficher le billet suivant`);
    } else {
      stackEl.removeAttribute('role'); stackEl.removeAttribute('tabindex'); stackEl.removeAttribute('aria-label');
    }
  }
  // le billet de devant glisse sur le cote, passe derriere la pile et s'y range, d'un seul geste ;
  // pendant ce temps les autres avancent d'un cran (transition css)
  const FLY = 640;
  function nextTicket() {
    const tks = [...stackEl.children];
    const n = tks.length;
    if (n < 2 || flying) return;
    const out = tks[front];
    front = (front + 1) % n;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return layoutStack();
    flying = true;
    const last = n - 1;
    out.style.transition = 'none'; // c'est l'animation js qui pilote ce billet
    layoutStack(out);
    out.style.zIndex = '11'; // reste au-dessus pendant qu'il sort
    out.animate([
      { transform: slot(0), opacity: 1, easing: 'cubic-bezier(.25,.8,.35,1)' },
      { transform: 'translate(-48%, -5%) rotate(-9deg) scale(.96)', opacity: 1, offset: 0.45, easing: 'cubic-bezier(.5,0,.2,1)' },
      { transform: slot(last), opacity: last < 3 ? 1 : 0 },
    ], { duration: FLY });
    // a mi-course, hors de la pile : il passe derriere et s'assombrit en revenant
    setTimeout(() => {
      out.style.zIndex = String(10 - last);
      out.style.setProperty('--dim', String(last * 0.16));
    }, FLY * 0.45);
    setTimeout(() => {
      out.classList.add('back');
      out.style.transition = '';
      flying = false;
    }, FLY);
  }
  stackEl.onclick = nextTicket;
  stackEl.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nextTicket(); } };

  $('btn-book').onclick = () => {
    const sel = store.selected();
    if (!sel.length) return;
    pending = { sel: [...sel] };
    TARIFS.forEach((t) => (tq[t.id] = 0));
    paintTarifs();
    EXTRAS.forEach((x) => (qty[x.id] = 0));
    paintSnacks();
    $('pay-amount')._v = undefined; // pas d'anim a l'ouverture
    $('opt-heat').checked = false;
    $('opt-split').checked = false;
    setFold($('order-more'), false); $('order').classList.remove('open');
    $('order-toggle').setAttribute('aria-expanded', 'false');
    $('order-more-label').textContent = 'Détail';
    document.querySelector('input[name="deliv"][value="seat"]').checked = true;
    extrasEl.querySelectorAll('.chips label:first-child input').forEach((r) => (r.checked = true));
    $('pay-row-label').textContent = `${sel.length} place${sel.length > 1 ? 's' : ''} · Rang ${sel[0].row}`;
    $('pay-seats').textContent = `Place${sel.length > 1 ? 's' : ''} ${seatsLabel(sel)}`;
    refreshPay();
    paySheet.classList.remove('processing', 'paid', 'leaving');
    payBtns.forEach((b) => b.classList.remove('busy'));
    paySheet.scrollTop = 0;
    // la popup s'ouvre sur les options ; on pre-remplit deja les coordonnees (si deja saisies sur cet appareil) pour l'etape suivante
    $('info-err').textContent = '';
    infoForm.querySelectorAll('.field').forEach((f) => f.classList.remove('bad'));
    Object.entries(contact || {}).forEach(([k, v]) => { const el = infoForm.elements[k]; if (el) el.type === 'checkbox' ? (el.checked = v) : (el.value = v); });
    infoForm.scrollTop = 0;
    modal.classList.add('on');
    modal.setAttribute('aria-hidden', 'false');
    app.querySelectorAll(':scope > :not(.modal):not(.toast)').forEach((el) => (el.inert = true));
    $('scene').inert = true;
    goStep('opts', false);
  };

  // ----- coordonnees -----
  const infoForm = $('info');
  const CONTACT_KEY = 'cinescape.contact';
  let contact = null;
  try { contact = JSON.parse(localStorage.getItem(CONTACT_KEY)); } catch {}
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  // etapes de la popup : opts (tarifs, fauteuil, snacks) -> info (coordonnees) -> pay (recap + paiement)
  // opts et pay utilisent la meme feuille : en "pay" on ne garde que le recap et les boutons de paiement
  function goStep(name, anim = true) {
    modal.dataset.step = name;
    const sheet = name === 'info' ? infoForm : paySheet;
    sheet.scrollTop = 0;
    if (anim) { sheet.classList.remove('swap'); void sheet.offsetWidth; sheet.classList.add('swap'); }
    modal.setAttribute('aria-labelledby', name === 'info' ? 'info-title' : 'pay-amount-label');
    setStep({ opts: 1, info: 2, pay: 3 }[name]);
    setTimeout(() => {
      if (name !== 'info') return $('pay-cancel').focus({ preventScroll: true });
      const first = [...infoForm.querySelectorAll('input[required]')].find((i) => !i.value);
      (first && !touch ? first : $('info-back')).focus({ preventScroll: true }); // sur tel, pas de clavier qui surgit
    }, 60);
  }
  $('opts-next').onclick = () => goStep('info');

  function checkField(input) {
    const v = input.value.trim();
    const ok = input.name === 'email' ? EMAIL_RE.test(v) : input.name === 'phone' ? !v || /^[+\d][\d .-]{7,}$/.test(v) : v.length > 0;
    input.closest('.field').classList.toggle('bad', !ok);
    input.setAttribute('aria-invalid', String(!ok));
    return ok;
  }
  // on corrige l'erreur en direct une fois signalee
  infoForm.addEventListener('input', (e) => {
    if (e.target.closest('.field.bad')) checkField(e.target);
    if (!infoForm.querySelector('.field.bad')) $('info-err').textContent = '';
  });
  infoForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const inputs = [...infoForm.querySelectorAll('.field input')];
    const bad = inputs.filter((i) => !checkField(i));
    if (bad.length) {
      const mail = bad.find((i) => i.name === 'email' && i.value.trim());
      $('info-err').textContent = mail ? 'Cette adresse e-mail ne semble pas valide.' : bad.some((i) => i.name === 'phone') && bad.length === 1 ? 'Ce numéro de téléphone ne semble pas valide.' : 'Complétez les champs en rouge pour recevoir vos billets.';
      bad[0].focus();
      return;
    }
    const f = infoForm.elements;
    const cap = (s) => s.trim().replace(/\s+/g, ' ').replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
    contact = { first: cap(f.first.value), last: cap(f.last.value), email: f.email.value.trim().toLowerCase(), phone: f.phone.value.trim(), optin: f.optin.checked };
    try { localStorage.setItem(CONTACT_KEY, JSON.stringify(contact)); } catch {}
    $('pay-contact-name').textContent = `Billets envoyés à ${contact.first} ${contact.last}`;
    $('pay-contact-mail').textContent = contact.email;
    goStep('pay');
  });
  $('info-back').onclick = () => goStep('opts');
  $('pay-contact').onclick = () => { if (!paySheet.classList.contains('processing')) goStep('info'); };

  function closeModal() {
    modal.classList.remove('on');
    modal.setAttribute('aria-hidden', 'true');
    app.querySelectorAll(':scope > :not(.modal)').forEach((el) => (el.inert = false));
    $('scene').inert = false;
    pending = null;
    update();
    // focus sur quelque chose d'utile (le bouton Reserver est desactive apres un achat)
    const back = !$('btn-book').disabled ? $('btn-book') : svg.querySelector('.seat2d.free') || $('tk-plus');
    back.focus({ preventScroll: true });
  }
  $('pay-cancel').onclick = closeModal;

  // clavier : echap ferme, tab reste dans la popup
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (modal.dataset.step === 'done') $('modal-close').click();
      else if (modal.dataset.step === 'info') closeModal();
      else if (!paySheet.classList.contains('processing') && !paySheet.classList.contains('paid')) closeModal();
      return;
    }
    if (e.key !== 'Tab') return;
    const scope = { done: modal.querySelector('.done'), info: infoForm }[modal.dataset.step] || paySheet;
    const f = [...scope.querySelectorAll('button:not(:disabled), input, [tabindex="0"]')].filter((el) => el.offsetParent && el.tabIndex >= 0);
    if (!f.length) return;
    const [first, last] = [f[0], f[f.length - 1]];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  modal.addEventListener('click', (e) => { if (e.target === modal && modal.dataset.step !== 'done' && !paySheet.classList.contains('processing')) closeModal(); });

  const payBtns = [$('pay-confirm'), $('pay-apple')];
  payBtns.forEach((b) => (b.onclick = () => pay(b)));
  function pay(btn) {
    if (!pending || paySheet.classList.contains('processing')) return;
    payBtns.forEach((b) => b.classList.toggle('busy', b === btn));
    paySheet.classList.add('processing');
    setStep(3, true);
    // dynamic island (mobile) : pilule -> carre avec scan du visage
    const island = $('island');
    const mobile = matchMedia('(max-width: 899px)').matches;
    if (mobile) {
      island.className = 'island on';
      setTimeout(() => island.classList.add('big', 'scan'), 180);
    }
    setTimeout(() => {
      paySheet.classList.replace('processing', 'paid');
      if (mobile) {
        island.classList.replace('scan', 'ok');
        setTimeout(() => island.classList.remove('big'), 1000);       // se referme en pilule
        setTimeout(() => island.classList.remove('on', 'ok'), 1450);  // puis disparait
      }
      store.book();
      const { sel } = pending;
      const ex = chosenExtras();
      const sorted = [...sel].sort((a, b) => a.number - b.number);
      const code = `CN${sel[0].row}${Date.now().toString(36).slice(-5).toUpperCase()}`;
      const tl = tarifList();
      stackEl.innerHTML = sorted.map((s, i) => ticketHTML(s, i, sorted.length, ex, code, tl[i])).join('');
      front = 0;
      layoutStack();
      const snackNote = ex.length ? (delivery() === 'seat' ? 'Snacks livrés à votre place.' : 'Snacks à retirer au comptoir.') : '';
      const nT = sel.length;
      $('done-sub').textContent = [
        `${nT} billet${nT > 1 ? 's' : ''} · ${fmt(pending.total)}, envoyé${nT > 1 ? 's' : ''} à ${contact.email}. Présentez ${nT > 1 ? 'chaque' : 'le'} QR code à l’entrée.`,
        snackNote,
      ].filter(Boolean).join(' ');
      update();
      setTimeout(() => paySheet.classList.add('leaving'), 650);
      setTimeout(() => {
        modal.dataset.step = 'done';
        modal.setAttribute('aria-labelledby', 'done-title');
        setStep(4);
        $('done-title').focus({ preventScroll: true }); // le lecteur d'ecran annonce la confirmation
      }, 1100);
    }, 1300);
  }

  $('modal-close').onclick = () => { closeModal(); onPlan(); };
  modal.querySelector('.wallet-btn').onclick = () => toast('Billets ajoutés au Wallet');

  drawPlan();
  update();
  seg.inert = true; $('rowstrip').inert = true; // au depart on est sur le plan 2D
  window.addEventListener('resize', moveThumb);

  return { setMode, toast, select, redrawPlan: drawPlan, update };
}
