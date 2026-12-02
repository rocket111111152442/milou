// Données reprises du site actuel ironrivieraclub.com
export const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export const SCHEDULE = {
  Lundi: [['12:10', 'Cross Training'], ['13:00', 'HIIT · Interval Training'], ['17:15', 'Renforcement musculaire'], ['18:15', 'Cross Training'], ['19:15', 'Cross Training'], ['20:15', 'Hybrid Training']],
  Mardi: [['12:10', 'HIIT · Interval Training'], ['13:00', 'Iron Pilates'], ['17:15', 'Body Sculpt'], ['18:15', 'Body Zen'], ['19:15', 'Body Sculpt']],
  Mercredi: [['12:10', 'Cross Training'], ['13:00', 'HIIT · Interval Training'], ['17:15', 'Cross Training'], ['18:15', 'Cross Training'], ['19:15', 'Cross Training'], ['20:15', 'Hybrid Training']],
  Jeudi: [['12:10', 'Iron Pilates'], ['13:00', 'HIIT · Interval Training'], ['17:15', 'Renforcement musculaire'], ['18:15', 'Iron Pilates'], ['19:15', 'CAF']],
  Vendredi: [['12:10', 'Cross Training'], ['13:00', 'HIIT · Interval Training'], ['17:15', 'Cross Training'], ['18:15', 'Cross Training'], ['19:15', 'Team WOD'], ['20:15', 'Hybrid Training']],
  Samedi: [['08:30', 'Renforcement musculaire'], ['09:30', 'Cross Training'], ['10:30', 'Team WOD']],
};

export const TOTAL_CLASSES = Object.values(SCHEDULE).reduce((n, d) => n + d.length, 0);

export function family(name) {
  if (/pilates|zen|yoga|stretch/i.test(name)) return 'zen';
  if (/hiit|sculpt|caf/i.test(name)) return 'cardio';
  return 'force';
}

export const fmt = (t) => t.replace(':', 'h');

const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** Index du jour (0 = lundi … 6 = dimanche) */
export const dayIndex = (d = new Date()) => (d.getDay() + 6) % 7;

/** Prochain cours à partir de maintenant (sur les 7 prochains jours). */
export function nextClass(now = new Date()) {
  const today = dayIndex(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let k = 0; k < 8; k++) {
    const di = (today + k) % 7;
    const day = DAYS[di];
    if (!day) continue; // dimanche
    for (const [time, name] of SCHEDULE[day]) {
      const start = toMin(time);
      if (k === 0 && start <= nowMin) continue;
      const delta = k * 1440 + start - nowMin;
      return { day, time, name, delta, isToday: k === 0, isTomorrow: k === 1 };
    }
  }
  return null;
}

export function humanDelta(min) {
  if (min < 60) return `dans ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return `dans ${h} h${m ? ' ' + String(m).padStart(2, '0') : ''}`;
  const d = Math.round(h / 24);
  return `dans ${d} jour${d > 1 ? 's' : ''}`;
}
