// État partagé de l'application, cache local et synchronisation temps réel.
import { api } from "./api.js";
import { toast } from "./ui.js";
import { addDays, dayInfo, holidayAt, iso, mondayOf, parseISO, setZone } from "./calendar.js";

const listeners = new Set();
export const state = {
  session: null,
  data: null, // résultat de loadAll
  syncing: false,
  online: navigator.onLine,
  pushStatus: [],
};
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const emit = (why) => listeners.forEach((fn) => fn(why));

const cacheKey = () => `tandem-cache-${state.session?.userId}`;
export function clearCache() {
  try { Object.keys(localStorage).filter((k) => k.startsWith("tandem-cache-")).forEach((k) => localStorage.removeItem(k)); } catch { /* privé */ }
}
export function loadCache() {
  try {
    const raw = localStorage.getItem(cacheKey());
    if (raw) state.data = JSON.parse(raw);
  } catch { /* cache illisible */ }
}
function saveCache() {
  try { localStorage.setItem(cacheKey(), JSON.stringify(state.data)); } catch { /* quota */ }
}

let syncTimer = null, unsub = null, inflight = null, again = false;
// Une synchro demandée pendant qu'une autre tourne ne doit pas se contenter de la rejoindre : celle-ci a pu lire avant la dernière écriture, on relance donc une fois derrière.
export async function sync() {
  if (inflight) { again = true; return inflight; }
  state.syncing = true;
  const slow = setTimeout(() => emit("syncing"), 400);
  inflight = (async () => {
    try {
      state.data = await Promise.race([api.loadAll(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 15000))]);
      saveCache();
      if (!api.demo) api.rpc("push_status").then((r) => { state.pushStatus = r || []; emit("push"); }).catch(() => {});
      emit("data");
    } catch (e) {
      if (!state.data) throw e;
    } finally {
      clearTimeout(slow);
      state.syncing = false;
      inflight = null;
      emit("synced");
      if (again) { again = false; setTimeout(sync, 0); }
    }
  })();
  return inflight;
}
export function scheduleSync(delay = 250) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, delay);
}
export function startRealtime() {
  unsub && unsub();
  unsub = api.subscribe((table) => {
    lastRemote = { table, at: Date.now() };
    scheduleSync(200);
  });
}
export let lastRemote = null;
export function stopRealtime() { unsub && unsub(); unsub = null; }

addEventListener("online", () => { state.online = true; emit("net"); sync(); });
addEventListener("offline", () => { state.online = false; emit("net"); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && state.session) sync(); });

/* ---------- Sélecteurs ---------- */
export const D = () => state.data;
export const meId = () => state.session?.userId;
export function members() { return D()?.members || []; }
export function me() { return members().find((m) => m.user_id === meId()); }
export function other() { return members().find((m) => m.user_id !== meId()); }
// Couleur fixe par personne : 1er membre inscrit en bleu (a), 2nd en ambre (b).
export function colorOf(userId) {
  const idx = members().findIndex((m) => m.user_id === userId);
  return idx <= 0 ? "a" : "b";
}
export function nameOf(userId, { self = "Moi" } = {}) {
  if (userId === meId()) return self;
  return members().find((m) => m.user_id === userId)?.display_name || "";
}
export const helpers = () => (D()?.helpers || []).filter((h) => !h.archived);
export const helperById = (id) => (D()?.helpers || []).find((h) => h.id === id);
export const kidName = () => D()?.household?.child_name || "Guddu";

export function slotOf(day, kind) {
  return (D()?.slots || []).find((s) => s.day === day && s.kind === kind);
}
// Vacances qui touchent la semaine commençant ce lundi (ou null).
export function holidayInWeek(mon) {
  setZone(D()?.household?.school_zone);
  for (let i = 0; i < 5; i++) { const h = holidayAt(iso(addDays(mon, i))); if (h) return h; }
  return null;
}
export function holidayLabel(day) { return dayInfo(day)?.label || ""; }
export function overrideOf(day) {
  return (D()?.overrides || []).find((o) => o.day === day);
}
// Jour d'école effectif (calendrier + forçages)
export function schoolDay(day) {
  setZone(D()?.household?.school_zone);
  const info = dayInfo(day);
  const o = overrideOf(day);
  if (o?.school_on && info && (info.type === "vacances" || info.type === "ferie")) return { school: true, forced: true, label: info.label, type: info.type };
  if (o?.no_school) return { school: false, label: o.note || "Pas d'école", type: "manuel" };
  if (!info) return { school: true };
  if (info.type === "mercredi") return { school: false, wednesday: true, on: true, label: "Mercredi", mode: o?.wed_mode || null, place: o?.wed_place || "" };
  return { school: false, label: info.label, type: info.type };
}
// Créneaux d'un jour : le mercredi, seul le centre de loisirs a un aller et un retour à désigner.
// À la maison ou chez un tiers, il n'y a aucun trajet à assigner.
export function kindsOf(day) {
  const sd = schoolDay(day);
  if (sd.wednesday) return sd.mode === "centre" ? ["matin", "soir"] : [];
  return ["matin", "soir"];
}
export const WED_MODES = { home: "À la maison", centre: "Centre de loisirs", other: "Chez quelqu'un ou autre" };
// Libellé d'un créneau : « Dépôt », « Garde à la maison », « Aller au centre », etc.
export function kindLabel(day, kind) {
  const sd = schoolDay(day);
  if (!sd.wednesday) return kind === "matin" ? "Dépôt" : "Récupération";
  if (sd.mode === "home") return "Garde à la maison";
  if (sd.mode === "other") return sd.place || "Chez quelqu'un";
  return kind === "matin" ? "Aller, centre de loisirs" : "Retour, centre de loisirs";
}
// Qui assure le créneau : { kind: 'member'|'helper'|'tbd'|'none', id, color, name }
export function who(slot, opts) {
  if (!slot) return { kind: "none" };
  if (slot.member_id) return { kind: "member", id: slot.member_id, color: colorOf(slot.member_id), name: nameOf(slot.member_id, opts), initial: (members().find((m) => m.user_id === slot.member_id)?.display_name || "?").charAt(0) };
  if (slot.helper_id) { const n = helperById(slot.helper_id)?.name || "Tiers"; return { kind: "helper", id: slot.helper_id, color: "t", name: n, initial: n.charAt(0) }; }
  if (slot.tbd) return { kind: "tbd" };
  return { kind: "none" };
}
export function pendingSwapFor(day, kind) {
  return (D()?.swaps || []).find((s) => s.day === day && s.kind === kind && liveSwap(s));
}

// Semaine : jours d'école, créneaux remplis, total
export function weekStatus(monday) {
  const days = [0, 1, 3, 4].map((i) => iso(addDays(monday, i)));
  const school = days.filter((d) => schoolDay(d).school);
  let filled = 0;
  const segs = [];
  for (const d of school) {
    for (const k of ["matin", "soir"]) {
      const w = who(slotOf(d, k));
      if (w.kind === "member" || w.kind === "helper") filled++;
      segs.push(w.kind === "member" ? w.color : w.kind === "helper" ? "t" : "");
    }
  }
  return { days, school, filled, total: school.length * 2, segs, complete: school.length > 0 && filled === school.length * 2 };
}

export function balance(year, month) {
  let a = 0, b = 0, t = 0;
  const mem = members();
  for (const s of D()?.slots || []) {
    const d = parseISO(s.day);
    if (d.getFullYear() !== year || d.getMonth() !== month) continue;
    if (d.getDay() === 3 || !schoolDay(s.day).school) continue;
    if (s.helper_id) t++;
    else if (s.member_id === mem[0]?.user_id) a++;
    else if (s.member_id === mem[1]?.user_id) b++;
  }
  return { a, b, t };
}

// Récap détaillé d'un mois : dépôts et récupérations par personne, mercredis à part, tiers.
export function recap(year, month) {
  const mem = members();
  const mk = () => ({ matin: 0, soir: 0 });
  const r = { a: mk(), b: mk(), wa: 0, wb: 0, t: 0, wt: 0 };
  for (const s of D()?.slots || []) {
    const d = parseISO(s.day);
    if (d.getFullYear() !== year || d.getMonth() !== month) continue;
    const wed = d.getDay() === 3;
    const sd = schoolDay(s.day);
    if (wed ? !sd.on : !sd.school) continue;
    if (s.helper_id) { if (wed) r.wt++; else r.t++; continue; }
    const who = s.member_id === mem[0]?.user_id ? "a" : s.member_id === mem[1]?.user_id ? "b" : null;
    if (!who) continue;
    if (wed) r["w" + who]++; else r[who][s.kind === "matin" ? "matin" : "soir"]++;
  }
  return r;
}

/* ---------- Écritures optimistes ---------- */
function failed(retry) {
  toast("Pas enregistré", { label: "Réessayer", run: retry });
}
export async function assign(day, kind, time, target, message) {
  // target : { member } | { helper } | { tbd: true } | null
  const data = D();
  const prev = data.slots.slice();
  const i = data.slots.findIndex((s) => s.day === day && s.kind === kind);
  if (!target) { if (i >= 0) data.slots.splice(i, 1); }
  else {
    const row = { ...(i >= 0 ? data.slots[i] : { id: "tmp-" + day + kind, day, kind }), time, member_id: target.member || null, helper_id: target.helper || null, tbd: !!target.tbd, updated_by: meId(), updated_at: new Date().toISOString() };
    if (i >= 0) data.slots[i] = row; else data.slots.push(row);
  }
  emit("local");
  try {
    const swapId = await (api.demo ? demoAssign(day, kind, time, target) : api.rpc("assign_slot", {
      p_day: day, p_kind: kind, p_time: time, p_member: target?.member || null, p_helper: target?.helper || null, p_tbd: !!target?.tbd, p_message: message || null,
    }));
    if (swapId) api.notify({ mode: "swap", swap_id: swapId });
    else if (isNear(day, time) && !(target?.member && target.member !== meId())) api.notify({ mode: "change", day, kind });
    scheduleSync(400);
    return swapId;
  } catch (e) {
    console.error(e);
    data.slots = prev;
    emit("local");
    failed(() => assign(day, kind, time, target, message));
    return null;
  }
}
async function demoAssign(day, kind, time, target) {
  if (!target) { await api.remove("slots", { day, kind }); return null; }
  await api.upsert("slots", { day, kind, time, member_id: target.member || null, helper_id: target.helper || null, tbd: !!target.tbd });
  return null;
}

// Créneau proche : semaine commencée ou début dans moins de 48 h, et pas encore passé.
export function isNear(day, time) {
  const start = new Date(`${day}T${time || "08:30"}:00`);
  const now = new Date();
  if (start < now) return false;
  return mondayOf(parseISO(day)) <= new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12) || start - now < 48 * 3600e3;
}
// Une demande en attente n'a plus d'objet une fois le créneau passé.
export function liveSwap(s) {
  if (s.status !== "pending") return false;
  const slot = slotOf(s.day, s.kind);
  return new Date(`${s.day}T${slot?.time || s.time || "18:30"}:00`) > new Date();
}

export async function write(fn, optimistic) {
  const snapshot = JSON.stringify(D());
  if (optimistic) { optimistic(D()); emit("local"); }
  try {
    const r = await fn();
    scheduleSync(300);
    return r;
  } catch (e) {
    console.error(e);
    state.data = JSON.parse(snapshot);
    emit("local");
    failed(() => write(fn, optimistic));
    return undefined;
  }
}

export function nextMonday(from = new Date()) {
  return addDays(mondayOf(from), 7);
}
export { iso, addDays, mondayOf, parseISO };
