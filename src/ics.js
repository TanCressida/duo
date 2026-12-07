// Export iCalendar : trajets, soirées à deux et échéances du carnet, pour Apple Calendar.
import * as S from "./store.js";
import { KINDS } from "./views/carnet.js";

const pad = (n) => String(n).padStart(2, "0");
const ymd = (iso) => iso.replace(/-/g, "");
const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const hm = (t, fallback) => (t || fallback).slice(0, 5).replace(":", "") + "00";
function plus(iso, time, minutes) {
  const d = new Date(`${iso}T${time.slice(0, 5)}:00`);
  d.setMinutes(d.getMinutes() + minutes);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}
// Découpe à 75 octets, comme l'exige la norme.
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 73) { out.push(rest.slice(0, 73)); rest = " " + rest.slice(73); }
  out.push(rest);
  return out.join("\r\n");
}

export function buildIcs(scope = "me") {
  const D = S.D();
  const me = S.meId();
  const today = S.iso(new Date());
  const kid = S.kidName();
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const ev = [];
  const add = (uid, lines) => ev.push(["BEGIN:VEVENT", `UID:${uid}@tandem`, `DTSTAMP:${stamp}`, ...lines, "END:VEVENT"]);

  for (const s of D.slots) {
    if (s.day < today || (!s.member_id && !s.helper_id)) continue;
    if (scope === "me" && s.member_id !== me) continue;
    const t = (s.time || (s.kind === "matin" ? "08:30" : "16:30")).slice(0, 5);
    const who = s.member_id ? S.nameOf(s.member_id, { self: "Moi" }) : S.helperById(s.helper_id)?.name || "";
    add(`slot-${s.day}-${s.kind}`, [
      `DTSTART:${ymd(s.day)}T${hm(t)}`, `DTEND:${plus(s.day, t, 20)}`,
      `SUMMARY:${esc(`${s.kind === "matin" ? "Dépôt" : "Récupération"} ${kid}${scope === "all" && who ? ` (${who})` : ""}`)}`,
      "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", `DESCRIPTION:${esc(s.kind === "matin" ? "Dépôt à l'école" : "Récupération à l'école")}`, "END:VALARM",
    ]);
  }
  for (const n of D.dateNights) {
    if (n.day < today) continue;
    const t = (n.time || "20:00").slice(0, 5);
    add(`night-${n.id}`, [`DTSTART:${ymd(n.day)}T${hm(t)}`, `DTEND:${plus(n.day, t, 180)}`, `SUMMARY:${esc("Soirée à deux")}`, ...(n.note ? [`DESCRIPTION:${esc(n.note)}`] : [])]);
  }
  for (const e of D.liaison) {
    if (e.done || !e.due_date || e.due_date < today) continue;
    if (scope === "me" && e.owner_id && e.owner_id !== me) continue;
    const label = `${KINDS[e.kind]?.label || "Carnet"} : ${e.title}`;
    if (e.due_time) add(`liaison-${e.id}`, [`DTSTART:${ymd(e.due_date)}T${hm(e.due_time)}`, `DTEND:${plus(e.due_date, e.due_time, 60)}`, `SUMMARY:${esc(label)}`]);
    else {
      const next = S.iso(S.addDays(S.parseISO(e.due_date), 1));
      add(`liaison-${e.id}`, [`DTSTART;VALUE=DATE:${ymd(e.due_date)}`, `DTEND;VALUE=DATE:${ymd(next)}`, `SUMMARY:${esc(label)}`]);
    }
  }
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tandem//FR", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Tandem", ...ev.flat(), "END:VCALENDAR"];
  return { text: lines.map(fold).join("\r\n") + "\r\n", count: ev.length };
}

export async function shareIcs(scope) {
  const { text, count } = buildIcs(scope);
  if (!count) return { count: 0 };
  const file = new File([text], "tandem.ics", { type: "text/calendar" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Tandem" }); return { count }; }
    catch (e) { if (e?.name === "AbortError") return { count, cancelled: true }; }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href: url, download: "tandem.ics" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { count };
}
