import qrcode from 'qrcode-generator';
import { PRICES } from './seats.js';
import { SHOW } from './show.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const NS = 'http://www.w3.org/2000/svg';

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

  // ----- infos seance -----
  $('show-title').textContent = SHOW.title;
  $('show-meta').textContent = `${SHOW.dayShort} · ${SHOW.time} · Salle ${SHOW.hall} · ${SHOW.version} · ${SHOW.sound}`;
  $('pay-show').textContent = `${SHOW.title} · Salle ${SHOW.hall}`;
  $('pay-when').textContent = `${SHOW.dayShort} · ${SHOW.time}`;
  $('pay-amount-label').textContent = `Payer ${SHOW.cinema}`;

  // texte d'aide different sur pc et mobile
  $('hint').innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>${
    touch ? 'Glissez pour regarder · touchez un fauteuil pour changer' : 'Faites glisser pour regarder · molette pour zoomer · cliquez un fauteuil pour changer'}`;

  // ----- etapes -----
  function setStep(i, partial = false) {
    const steps = $('steps');
    // 0 = places, 1 = paiement, 2 = fini
    const complete = i >= 2;
    steps.classList.toggle('complete', complete);
    steps.querySelectorAll('[data-s]').forEach((el) => {
      const k = +el.dataset.s;
      el.className = complete || k < i ? 'past' : k === i ? 'cur' : ''; // pas "done" car .done est deja utilise
    });
    $('steps-fill').style.width = `${complete ? 100 : i === 0 ? (partial ? 30 : 10) : (partial ? 88 : 62)}%`;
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
    if (mode === 'plan') onPreview(store.selected().length ? 'seat' : 'overview');
    else onPlan();
  };

  // ----- paiement -----
  const ICONS = {
    popcorn: '<path d="M5 9h14l-1.7 11.1a1 1 0 0 1-1 .9H7.7a1 1 0 0 1-1-.9z"/><path d="M9.6 9l.6 12M14.4 9l-.6 12"/><path d="M5.6 9a2.3 2.3 0 0 1 2.7-3.3A2.7 2.7 0 0 1 12 4.3a2.7 2.7 0 0 1 3.7 1.4A2.3 2.3 0 0 1 18.4 9"/>',
    drink: '<path d="M6.5 8h11l-1.3 12.1a1 1 0 0 1-1 .9H8.8a1 1 0 0 1-1-.9z"/><path d="M5.5 8h13M7.1 13.5h9.8M12 8l1.3-5h2.7"/>',
    menu: '<path d="M2.8 11h9l-1 9.2a.9.9 0 0 1-.9.8H4.7a.9.9 0 0 1-.9-.8z"/><path d="M3.3 11a1.9 1.9 0 0 1 2.3-2.5 2.3 2.3 0 0 1 3.6 0 1.9 1.9 0 0 1 2.3 2.5"/><path d="M14 9.5h7.2l-.9 10.7a.9.9 0 0 1-.9.8h-3.6a.9.9 0 0 1-.9-.8zM17.6 9.5l1-4.5h2"/>',
  };
  const EXTRAS = [
    { id: 'popcorn', name: 'Pop-corn', desc: 'Sucré ou salé', price: 5.5, stamp: 'Pop-corn' },
    { id: 'drink', name: 'Boisson', desc: 'Soda ou eau 50 cl', price: 4, stamp: 'Boisson' },
    { id: 'menu', name: 'Menu Duo', desc: 'XL + 2 boissons', price: 12.9, stamp: 'Menu Duo' },
  ];
  // couleurs du billet selon vip / snacks
  const THEMES = {
    std: { acc: '#ff9f0a', acc2: '#ff9f0a', label: 'Parterre' },
    'std+': { acc: '#ff9f0a', acc2: '#ff375f', label: 'Parterre' },
    vip: { acc: '#d6a15e', acc2: '#d6a15e', label: 'Loge VIP' },
    'vip+': { acc: '#d6a15e', acc2: '#bf5af2', label: 'Loge VIP' },
  };

  // option siege chauffant (inclinaison et usb sont deja inclus)
  const HEAT_PRICE = 2;
  const heatOn = () => $('opt-heat').checked;
  $('opt-heat').onchange = () => refreshPay();
  const comfortPerSeat = () => (heatOn() ? HEAT_PRICE : 0);
  const comfortTags = () => ['Inclinable', 'USB-C', heatOn() && 'Chauffant'].filter(Boolean).join(' · ');

  const modal = $('modal');
  const paySheet = modal.querySelector('.pay-sheet');

  // motif de points en arcs (facon carte Apple Cash), genere une fois
  (() => {
    const W = 300, H = 189, cx = W / 2, cy = H + 18;
    let dots = '';
    for (let k = 0; k < 11; k++) {
      const r = 26 + k * 19;
      const n = Math.round((Math.PI * r) / 13);
      const size = 2.2 + Math.sin((k / 10) * Math.PI) * 2.6; // plus gros au milieu
      for (let j = 0; j <= n; j++) {
        const a = Math.PI + (j / n) * Math.PI;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (x < -4 || x > W + 4 || y < -4) continue;
        const hue = 140 + (Math.abs(j / n - 0.5) * 2) * 40; // vert au centre, turquoise sur les bords
        dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(2)}" style="--k:${k};fill:hsl(${hue.toFixed(0)} 70% 60%)"/>`;
      }
    }
    $('pc-dots').innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${dots}</svg>`;
  })();

  const extrasEl = $('pay-extras');
  let pending = null;

  // snacks : clic sur la carte = +1, puis -/+ pour la quantite
  const MAX_QTY = 9;
  const qty = Object.fromEntries(EXTRAS.map((x) => [x.id, 0]));
  extrasEl.innerHTML = EXTRAS.map((x) => `
    <div class="snack" data-x="${x.id}">
      <button class="s-add" data-act="add" aria-label="Ajouter ${x.name}"></button>
      <span class="s-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg><em></em></span>
      <svg class="s-ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[x.id]}</svg>
      <b>${x.name}</b><small>${x.desc}</small>
      <span class="s-price">${fmt(x.price)}</span>
      <div class="s-qty" role="group" aria-label="Quantité ${x.name}">
        <button data-act="dec" aria-label="Retirer un ${x.name}">−</button>
        <output aria-live="polite">0</output>
        <button data-act="inc" aria-label="Ajouter un ${x.name}">+</button>
      </div>
    </div>`).join('');
  function paintSnacks() {
    for (const x of EXTRAS) {
      const el = extrasEl.querySelector(`[data-x="${x.id}"]`);
      const n = qty[x.id];
      el.classList.toggle('on', n > 0);
      el.querySelector('em').textContent = n;
      el.querySelector('output').textContent = n;
      el.querySelector('.s-price').textContent = fmt(x.price * Math.max(1, n));
      el.querySelector('[data-act="inc"]').disabled = n >= MAX_QTY;
      el.querySelector('.s-add').tabIndex = n > 0 ? -1 : 0;
    }
  }
  extrasEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = b.closest('.snack').dataset.x;
    const act = b.dataset.act;
    qty[id] = Math.max(0, Math.min(MAX_QTY, qty[id] + (act === 'dec' ? -1 : act === 'inc' || qty[id] === 0 ? 1 : 0)));
    paintSnacks();
    if (qty[id] === 0) extrasEl.querySelector(`[data-x="${id}"] .s-add`).focus();
    refreshPay();
  });
  const delivery = () => document.querySelector('input[name="deliv"]:checked').value;
  const chosenExtras = () => EXTRAS.filter((x) => qty[x.id] > 0).map((x) => ({ ...x, qty: qty[x.id] }));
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

  function refreshPay() {
    if (!pending) return;
    const ex = chosenExtras();
    const seats = pending.seatTotal;
    const snacks = exTotal(ex);
    const comf = comfortPerSeat() * pending.sel.length;
    pending.total = seats + snacks + comf;
    $('deliv-fold').classList.toggle('open', ex.length > 0);
    countTo($('pay-amount'), pending.total);
    $('pay-detail').textContent = [pending.seatDetail, comf && `Chauffant ${fmt(comf)}`, snacks && `Snacks ${fmt(snacks)}`].filter(Boolean).join(' + ');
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
  function ticketHTML(seat, i, n, ex, code) {
    const vip = seat.tier === 'vip';
    const th = THEMES[(vip ? 'vip' : 'std') + (ex.length ? '+' : '')];
    const id = `${code}-${seat.row}${seat.number}`;
    // prix du billet = place + option + snacks divises par le nb de billets
    // (on repartit les centimes pour que le total tombe juste)
    const base = PRICES[vip ? 'vip' : 'standard'];
    const heat = comfortPerSeat();
    const snackCents = Math.round(exTotal(ex) * 100);
    const share = (Math.floor(snackCents / n) + (i < snackCents % n ? 1 : 0)) / 100;
    const price = base + heat + share;
    const breakdown = [`Place ${fmt(base)}`, heat && `Chauffant ${fmt(heat)}`, share && `Snacks ${fmt(share)}`].filter(Boolean).join(' + ');
    const pad = (v) => String(v).padStart(2, '0');
    return `
    <div class="tk ${vip ? 'vip' : ''}" style="--acc:${th.acc};--acc2:${th.acc2}">
      <div class="tk-top">
        <div class="tk-photo">
          <img src="/loader/${vip ? 'seat' : 'screen'}.jpg" alt="">
          <span class="tk-meta tl">${SHOW.cinema}</span>
          <span class="tk-meta tr">${n > 1 ? `${i + 1} sur ${n}` : `Salle ${pad(SHOW.hall)}`}</span>
          <span class="tk-meta bl">${vip ? 'Loge VIP · Velours noir' : 'Parterre · Écran courbe 18 m'}</span>
        </div>
        <div class="tk-body">
          <div class="tk-title">${SHOW.title}</div>
          <div class="tk-sub">${SHOW.dayLong} · ${SHOW.version} · ${SHOW.sound}</div>
          <div class="tk-fields">
            <div><small>Rang</small><b>${seat.row}</b></div>
            <div><small>Place</small><b>${pad(seat.number)}</b></div>
            <div><small>Séance</small><b>${SHOW.time}</b></div>
            <div class="r"><small>Prix</small><b>${fmt(price)}</b></div>
          </div>
          ${price !== base ? `<div class="tk-line"><small>Détail</small><span>${breakdown}</span></div>` : ''}
          <div class="tk-line"><small>Fauteuil</small><span>${comfortTags()}</span></div>
          ${ex.length ? `<div class="tk-line"><small>Snacks</small><span class="acc2">${exLabel(ex)} · ${delivery() === 'seat' ? 'livré en salle' : 'au comptoir'}</span></div>` : ''}
        </div>
      </div>
      <div class="tk-stub">
        <div class="tk-qr">${qrSVG(id)}</div>
        <div class="tk-code">
          <small>Code d’entrée</small>
          <b>${id}</b>
          <span>Présentez ce code à l’entrée de la salle ${pad(SHOW.hall)}</span>
        </div>
      </div>
    </div>`;
  }

  // pile de billets : clic = celui de devant passe derriere
  const stackEl = $('tk-stack');
  let front = 0;
  function layoutStack(lift = false) {
    const tks = [...stackEl.children];
    const n = tks.length;
    tks.forEach((t, i) => {
      const p = (i - front + n) % n;
      t.style.zIndex = String(10 - p);
      t.style.opacity = p < 3 ? '1' : '0';
      t.style.filter = `brightness(${1 - p * 0.16})`;
      t.classList.toggle('back', p > 0); // on cache le texte des billets derriere
      t.style.transform = p === 0 && lift
        ? 'translateY(-14%) rotate(-4deg) scale(1.02)'
        : `translateY(${p * 12}px) rotate(${p ? (p % 2 ? -1.6 : 1.4) : 0}deg) scale(${1 - p * 0.04})`;
    });
    stackEl.style.paddingBottom = `${(Math.min(n, 3) - 1) * 12}px`;
    $('tk-caption').textContent = n > 1 ? `Billet ${front + 1} sur ${n} · touchez pour voir le suivant` : '';
  }
  stackEl.onclick = () => {
    const n = stackEl.children.length;
    if (n < 2) return;
    layoutStack(true);
    setTimeout(() => { front = (front + 1) % n; layoutStack(); }, 230);
  };

  $('btn-book').onclick = () => {
    const sel = store.selected();
    if (!sel.length) return;
    const vip = sel.filter((s) => s.tier === 'vip').length;
    const std = sel.length - vip;
    pending = {
      sel: [...sel],
      seatTotal: store.total(),
      seatDetail: [std && `${std} × ${fmt(PRICES.standard)}`, vip && `${vip} × ${fmt(PRICES.vip)} VIP`].filter(Boolean).join(' + '),
    };
    EXTRAS.forEach((x) => (qty[x.id] = 0));
    paintSnacks();
    $('pay-amount')._v = undefined; // pas d'anim a l'ouverture
    $('opt-heat').checked = false;
    document.querySelector('input[name="deliv"][value="seat"]').checked = true;
    $('pay-row-label').textContent = `${sel.length} place${sel.length > 1 ? 's' : ''} · Rang ${sel[0].row}`;
    $('pay-seats').textContent = `Place${sel.length > 1 ? 's' : ''} ${seatsLabel(sel)}`;
    refreshPay();
    paySheet.classList.remove('processing', 'paid', 'leaving');
    paySheet.scrollTop = 0;
    modal.dataset.step = 'pay';
    modal.classList.add('on');
    modal.setAttribute('aria-hidden', 'false');
    app.querySelectorAll(':scope > :not(.modal)').forEach((el) => (el.inert = true));
    setStep(1);
    setTimeout(() => $('pay-cancel').focus({ preventScroll: true }), 60);
  };

  function closeModal() {
    modal.classList.remove('on');
    modal.setAttribute('aria-hidden', 'true');
    app.querySelectorAll(':scope > :not(.modal)').forEach((el) => (el.inert = false));
    pending = null;
    update();
    $('btn-book').focus({ preventScroll: true });
  }
  $('pay-cancel').onclick = closeModal;

  // clavier : echap ferme, tab reste dans la popup
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (modal.dataset.step === 'done') $('modal-close').click();
      else if (!paySheet.classList.contains('processing') && !paySheet.classList.contains('paid')) closeModal();
      return;
    }
    if (e.key !== 'Tab') return;
    const scope = modal.dataset.step === 'done' ? modal.querySelector('.done') : paySheet;
    const f = [...scope.querySelectorAll('button:not(:disabled), input, [tabindex="0"]')].filter((el) => el.offsetParent && el.tabIndex >= 0);
    if (!f.length) return;
    const [first, last] = [f[0], f[f.length - 1]];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  modal.addEventListener('click', (e) => { if (e.target === modal && modal.dataset.step === 'pay' && !paySheet.classList.contains('processing')) $('pay-cancel').onclick(); });

  $('pay-confirm').onclick = () => {
    if (!pending) return;
    paySheet.classList.add('processing');
    setStep(1, true);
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
      stackEl.innerHTML = sorted.map((s, i) => ticketHTML(s, i, sorted.length, ex, code)).join('');
      front = 0;
      layoutStack();
      const snackNote = ex.length ? (delivery() === 'seat' ? 'Snacks livrés à votre place.' : 'Snacks à retirer au comptoir.') : '';
      $('done-sub').textContent = [
        sel.length > 1 ? `${sel.length} billets · ${fmt(pending.total)}.` : "Bonne séance. Présentez ce billet à l'entrée.",
        snackNote,
      ].filter(Boolean).join(' ');
      update();
      setTimeout(() => paySheet.classList.add('leaving'), 650);
      setTimeout(() => { modal.dataset.step = 'done'; setStep(2); $('modal-close').focus({ preventScroll: true }); }, 1100);
    }, 1300);
  };

  $('modal-close').onclick = () => { closeModal(); onPlan(); };
  modal.querySelector('.wallet-btn').onclick = () => toast('Billets ajoutés au Wallet');

  drawPlan();
  update();
  window.addEventListener('resize', moveThumb);

  return { setMode, toast, select, redrawPlan: drawPlan, update };
}
