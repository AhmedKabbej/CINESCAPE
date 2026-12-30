// donnees des places + logique de selection
// tarifs par personne (comme en caisse) ; la loge VIP ajoute un supplement par place
export const TARIFS = [
  { id: 'adulte', name: 'Adulte', note: 'Plein tarif', price: 9.9 },
  { id: 'etudiant', name: 'Étudiant', note: 'Carte étudiante demandée à l’entrée', price: 7.5 },
  { id: 'senior', name: 'Senior', note: 'Plus de 60 ans, sur justificatif', price: 7.9 },
  { id: 'enfant', name: 'Enfant', note: 'Moins de 14 ans', price: 5.9 },
];
export const VIP_EXTRA = 3;
export const PRICES = { standard: TARIFS[0].price, vip: TARIFS[0].price + VIP_EXTRA };

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function createSeatStore(raw) {
  const all = raw.slice().sort((a, b) => a.index - b.index);
  const rows = {};
  for (const s of all) (rows[s.row] ||= []).push(s);
  const rowNames = Object.keys(rows).sort();

  // on trie chaque rang par angle et on coupe en blocs au niveau des allees
  for (const r of rowNames) {
    const seats = rows[r].sort((a, b) => a.angle - b.angle);
    const gaps = seats.slice(1).map((s, i) => s.angle - seats[i].angle);
    const med = gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || 0;
    let block = 0;
    seats.forEach((s, i) => {
      if (i > 0 && gaps[i - 1] > med * 1.5) block++;
      s.block = block;
      s.order = i;
    });
  }

  // fausses places deja prises (seed fixe), plus au centre
  // TODO: remplacer par les vraies donnees d'une API
  const rand = rng(1812);
  for (const s of all) {
    const centre = 1 - Math.min(1, Math.abs(s.angle) / 0.6);
    s.taken = rand() < 0.18 + centre * 0.22;
  }

  let tickets = 2;
  let selected = [];

  const blockOf = (s) => rows[s.row].filter((q) => q.block === s.block);

  // cherche n places libres cote a cote autour de la place cliquee
  function previewBlock(s, n = tickets) {
    if (!s || s.taken) return [];
    const blk = blockOf(s);
    const i = blk.indexOf(s);
    let best = null;
    for (let start = i - n + 1; start <= i; start++) {
      if (start < 0 || start + n > blk.length) continue;
      const win = blk.slice(start, start + n);
      if (win.some((q) => q.taken)) continue;
      const centre = start + (n - 1) / 2;
      const score = Math.abs(centre - i) + Math.abs(centre - (blk.length - 1) / 2) * 0.01;
      if (!best || score < best.score) best = { win, score };
    }
    return best ? best.win : [];
  }

  // pour le bouton + : est ce qu'il y a une place libre juste a cote du groupe ?
  // on prend le cote le plus proche du centre, null si y'a rien
  function growWindow() {
    if (!selected.length) return null;
    const blk = blockOf(selected[0]);
    const idx = selected.map((q) => blk.indexOf(q));
    const lo = Math.min(...idx), hi = Math.max(...idx);
    const mid = (blk.length - 1) / 2;
    const opts = [lo - 1, hi + 1]
      .filter((k) => k >= 0 && k < blk.length && !blk[k].taken)
      .sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    if (!opts.length) return null;
    return blk.slice(Math.min(lo, opts[0]), Math.max(hi, opts[0]) + 1);
  }

  return {
    all,
    rows,
    rowNames,
    get tickets() { return tickets; },
    setTickets(n) { tickets = Math.max(1, Math.min(8, n)); },
    selected: () => selected,
    isSelected: (s) => selected.includes(s),
    previewBlock,
    select(s) {
      const win = previewBlock(s);
      if (win.length) selected = win;
      return win.length > 0;
    },
    clear() { selected = []; },
    // + possible seulement si qqn peut s'assoir a cote
    canGrow: () => tickets < 8 && (!selected.length || !!growWindow()),
    grow() {
      if (!selected.length) { if (tickets < 8) tickets++; return true; }
      const win = growWindow();
      if (!win || tickets >= 8) return false;
      selected = win;
      tickets = win.length;
      return true;
    },
    // - : on enleve la place du bout la plus loin du centre
    shrink() {
      if (tickets <= 1) return false;
      tickets--;
      if (selected.length > tickets) {
        const blk = blockOf(selected[0]);
        const mid = (blk.length - 1) / 2;
        const sorted = [...selected].sort((a, b) => blk.indexOf(a) - blk.indexOf(b));
        const [first, last] = [sorted[0], sorted[sorted.length - 1]];
        const drop = Math.abs(blk.indexOf(first) - mid) > Math.abs(blk.indexOf(last) - mid) ? first : last;
        selected = sorted.filter((q) => q !== drop);
      }
      return true;
    },
    book() {
      selected.forEach((s) => (s.taken = true));
      const done = selected;
      selected = [];
      return done;
    },
    total: () => selected.reduce((a, s) => a + PRICES[s.tier === 'vip' ? 'vip' : 'standard'], 0),
  };
}
