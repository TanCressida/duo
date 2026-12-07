// Rappels de trajets : qui doit être prévenu, et quand. Fonction pure, testée sans réseau.
import { dayInfo, addDays, iso, parseISO } from "./calendar.js";

const DEFAULT_TIME = { matin: "08:30", soir: "16:30" };
const toMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
const hm = (t) => String(t).replace(/^0(\d)/, "$1").replace(":", "h").replace(/h00$/, "h");

// Jour d'école ordinaire ou mercredi ; jamais week-end, vacances, férié ni jour marqué « pas d'école ».
export function isSchoolish(day, offDays, onDays) {
  if (offDays?.has(day)) return false;
  const info = dayInfo(day);
  if (onDays?.has(day) && info && (info.type === "vacances" || info.type === "ferie")) return true;
  return !info || info.type === "mercredi";
}

/**
 * slots : [{ id, day, kind: 'matin'|'soir', member_id, helper_id, time }]
 * prefs : Map<user_id, { eve: boolean, soon: boolean }>
 * now   : { date: 'YYYY-MM-DD', hour, minute }  (heure de Paris)
 * Renvoie [{ key, user_id, type: 'eve'|'soon', title, body }]. Seul le titulaire du créneau est destinataire.
 */
export function dueTrips({ slots, prefs, offDays = new Set(), onDays = new Set(), now }) {
  const out = [];
  const tomorrow = iso(addDays(parseISO(now.date), 1));
  const nowMin = now.hour * 60 + now.minute;

  // Veille au soir : une seule notification par personne, entre 20h00 et 20h14.
  if (now.hour === 20 && now.minute < 15) {
    const byUser = new Map();
    for (const s of slots) {
      if (s.day !== tomorrow || !s.member_id || !isSchoolish(s.day, offDays, onDays)) continue;
      if (!prefs.get(s.member_id)?.eve) continue;
      (byUser.get(s.member_id) ?? byUser.set(s.member_id, []).get(s.member_id)).push(s);
    }
    for (const [uid, list] of byUser) {
      list.sort((a, b) => (a.kind === "matin" ? 0 : 1) - (b.kind === "matin" ? 0 : 1));
      const parts = list.map((s) => `${s.kind === "matin" ? "dépôt" : "récupération"} à ${hm(s.time || DEFAULT_TIME[s.kind])}`);
      out.push({
        key: `trip:eve:${uid}:${tomorrow}`, user_id: uid, type: "eve",
        title: "Demain, c'est toi",
        body: parts.length === 2 ? `${cap(parts[0])} et ${parts[1]}.` : `${cap(parts[0])}.`,
      });
    }
  }

  // Avant le trajet : entre 31 et 50 minutes avant l'heure du créneau.
  for (const s of slots) {
    if (s.day !== now.date || !s.member_id || !isSchoolish(s.day, offDays, onDays)) continue;
    if (!prefs.get(s.member_id)?.soon) continue;
    const t = s.time || DEFAULT_TIME[s.kind];
    const mins = toMin(t) - nowMin;
    if (mins > 30 && mins <= 50) {
      out.push({
        key: `trip:soon:${s.member_id}:${s.day}:${s.kind}`, user_id: s.member_id, type: "soon",
        title: s.kind === "matin" ? "Dépôt dans 45 minutes" : "Récupération dans 45 minutes",
        body: `C'est à toi, à ${hm(t)}.`,
      });
    }
  }
  return out;
}
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
