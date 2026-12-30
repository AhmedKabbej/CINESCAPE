// infos de la seance, utilisees dans le header, le paiement et les billets

const TIME = '20:30';

// la seance du jour sur l'appareil ; si elle est deja passee (ou commence dans moins de 15 min), celle du lendemain
function showDate(now = new Date()) {
  const [h, m] = TIME.split(':').map(Number);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
  if (d - now < 15 * 60 * 1000) d.setDate(d.getDate() + 1);
  return d;
}
const DATE = showDate();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const weekday = cap(DATE.toLocaleDateString('fr-FR', { weekday: 'short' })); // "Ven."
const month = DATE.toLocaleDateString('fr-FR', { month: 'short' });           // "déc."

export const SHOW = {
  cinema: 'Pathé', // le cinema (Cinescape = le nom de l'experience)
  title: 'Horizon Noir',
  date: DATE,
  dayShort: `${weekday} ${DATE.getDate()} ${month.replace(/\.$/, '')}`, // Ven. 18 déc
  dayLong: `${weekday} ${DATE.getDate()} ${month} ${DATE.getFullYear()}`, // Ven. 18 déc. 2026
  time: TIME,
  hall: 3,
  version: 'VOST',
  sound: 'Dolby Atmos',
};
