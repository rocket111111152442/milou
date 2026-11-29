import type { CalEvent, Rules } from "./types";

export const TZ = "Europe/Paris";

export function fmtTime(iso: string, tz = TZ) {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
}
export function fmtDay(iso: string, tz = TZ) {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(new Date(iso));
}
export function fmtShort(iso: string, tz = TZ) {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
}
export function dayKey(iso: string | Date, tz = TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
/** Heure locale (décimale) d'un instant dans le fuseau donné. */
export function localHour(iso: string, tz = TZ) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const h = Number(p.find((x) => x.type === "hour")?.value);
  const m = Number(p.find((x) => x.type === "minute")?.value);
  return h + m / 60;
}
/** Instant correspondant à « jour (YYYY-MM-DD) à h:m » dans le fuseau. */
export function atLocal(day: string, h: number, m = 0, tz = TZ) {
  const guess = new Date(`${day}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
  const offset = localHour(guess.toISOString(), tz) - (guess.getUTCHours() + guess.getUTCMinutes() / 60);
  const off = ((offset + 36) % 24) - 12; // -12..12
  return new Date(guess.getTime() - off * 3600_000);
}
export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

export function isFree(events: CalEvent[], start: string, end: string) {
  const s = +new Date(start), e = +new Date(end);
  return !events.some((ev) => overlap(s, e, +new Date(ev.start), +new Date(ev.end)));
}

export function withinHours(rules: Rules, start: string, end: string, tz = TZ) {
  const a = localHour(start, tz), b = localHour(end, tz);
  const dow = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short" }).format(new Date(start));
  return dow !== "Sat" && dow !== "Sun" && a >= rules.workStart && b <= rules.workEnd && dayKey(start, tz) === dayKey(end, tz);
}

/** Créneaux libres en heures ouvrées à partir de `fromIso`, pas de 30 min. */
export function freeSlots(events: CalEvent[], rules: Rules, fromIso: string, days = 5, max = 6, tz = TZ, minutes = rules.meetingMinutes) {
  const out: { start: string; end: string }[] = [];
  const from = +new Date(fromIso) + 60 * 60_000; // pas avant une heure
  let day = dayKey(fromIso, tz);
  for (let d = 0; d < days + 4 && out.length < max; d++, day = addDays(day, 1)) {
    for (let h = rules.workStart; h + minutes / 60 <= rules.workEnd && out.length < max; h += 0.5) {
      const s = atLocal(day, Math.floor(h), (h % 1) * 60, tz);
      const e = new Date(+s + minutes * 60_000);
      if (+s < from) continue;
      const si = s.toISOString(), ei = e.toISOString();
      if (withinHours(rules, si, ei, tz) && isFree(events, si, ei)) {
        out.push({ start: si, end: ei });
        h += 1.5; // espace les propositions
      }
    }
  }
  return out;
}
