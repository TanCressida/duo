// Notifications push : rappel du dimanche 17h (planificateur) et événements d'échange de créneau.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import { addDays, dayInfo, iso, parseISO, setZone } from "./calendar.js";
import { dueTrips } from "./trips.js";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const secrets = new Map<string, string>();
async function secret(key: string) {
  if (!secrets.has(key)) {
    const { data } = await admin.from("app_secrets").select("value").eq("key", key).single();
    if (!data?.value) return "";
    secrets.set(key, data.value);
  }
  return secrets.get(key)!;
}
let appServer: webpush.ApplicationServer | null = null;
async function server() {
  if (!appServer) {
    const vapidKeys = await webpush.importVapidKeys({
      publicKey: JSON.parse(await secret("vapid_public_jwk")),
      privateKey: JSON.parse(await secret("vapid_private_jwk")),
    }, { extractable: false });
    appServer = await webpush.ApplicationServer.new({ contactInformation: await secret("vapid_subject"), vapidKeys });
  }
  return appServer;
}

type Msg = { title: string; body: string; url?: string; tag?: string };
async function pushTo(userIds: string[], msg: Msg) {
  if (!userIds.length) return 0;
  const { data: subs } = await admin.from("push_subscriptions").select("*").in("user_id", userIds);
  const srv = await server();
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await srv.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
        .pushTextMessage(JSON.stringify(msg), { ttl: 6 * 3600 });
      sent++;
    } catch (e) {
      if (e instanceof webpush.PushMessageError && e.isGone()) {
        await admin.from("push_subscriptions").delete().eq("id", s.id);
      } else console.error("push", e);
    }
  }
  return sent;
}
function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function parisParts(now = new Date()) {
  const f = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  return { weekday: g("weekday"), hour: Number(g("hour")) % 24, minute: Number(g("minute")), date: `${g("year")}-${g("month")}-${g("day")}` };
}
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const hm = (t?: string | null) => (t ? t.replace(/^0(\d)/, "$1").replace(":", "h").replace(/h00$/, "h") : "");
function whenLabel(day: string, kind: string, time?: string | null) {
  const d = parseISO(day);
  return `${DAYS[d.getDay()]} ${kind === "matin" ? "matin" : "soir"}${time ? " à " + hm(time) : ""}`;
}

async function sunday(force: boolean) {
  const p = parisParts();
  if (!force && !(p.weekday.startsWith("dim") && p.hour === 17)) return { skipped: "hors créneau", p };
  const monday = addDays(parseISO(p.date), 1);
  const mondayIso = iso(monday);
  const { data: households } = await admin.from("households").select("id, child_name, school_zone");
  const out: unknown[] = [];
  for (const hh of households ?? []) {
    setZone(hh.school_zone);
    const key = `sunday:${hh.id}:${mondayIso}`;
    const { data: already } = await admin.from("notif_log").select("key").eq("key", key).maybeSingle();
    if (already && !force) { out.push({ hh: hh.id, skipped: "déjà envoyé" }); continue; }
    const { data: overrides } = await admin.from("day_overrides").select("day, no_school, school_on")
      .eq("household_id", hh.id).gte("day", mondayIso).lte("day", iso(addDays(monday, 4)));
    const off = new Set((overrides ?? []).filter((o) => o.no_school).map((o) => o.day));
    const on = new Set((overrides ?? []).filter((o) => o.school_on).map((o) => o.day));
    const schoolDays = [0, 1, 3, 4].map((i) => iso(addDays(monday, i))).filter((d) => !off.has(d) && (!dayInfo(d) || (on.has(d) && ["vacances", "ferie"].includes(dayInfo(d)!.type))));
    if (!schoolDays.length) { out.push({ hh: hh.id, skipped: "pas d'école" }); continue; }
    const { data: slots } = await admin.from("slots").select("day, kind, member_id, helper_id")
      .eq("household_id", hh.id).in("day", schoolDays);
    const filled = (slots ?? []).filter((s) => s.member_id || s.helper_id).length;
    const total = schoolDays.length * 2;
    if (filled >= total) { out.push({ hh: hh.id, skipped: "semaine déjà répartie" }); continue; }
    const { data: members } = await admin.from("members").select("user_id").eq("household_id", hh.id).eq("notify_sunday", true);
    const missing = total - filled;
    const body = filled === 0
      ? `${schoolDays.length} jours d'école, ${total} trajets à répartir pour ${hh.child_name}. Deux minutes à deux suffisent.`
      : `Encore ${missing} trajet${missing > 1 ? "s" : ""} sans personne cette semaine.`;
    const sent = await pushTo((members ?? []).map((m) => m.user_id), {
      title: "La semaine qui vient", body, url: "#/semaine", tag: "sunday",
    });
    await admin.from("notif_log").upsert({ key });
    out.push({ hh: hh.id, sent, schoolDays, filled });
  }
  return out;
}

// Anti-rejeu : un événement ne produit qu'une notification.
async function once(key: string) {
  const { error } = await admin.from("notif_log").insert({ key });
  return !error;
}

// Relance : créneau qui commence dans moins de 60 min, toujours sans accusé de lecture.
async function pending() {
  const p = parisParts();
  const { data: list } = await admin.from("swaps").select("*").eq("status", "pending").is("reminded_at", null)
    .gte("day", p.date).lte("day", iso(addDays(parseISO(p.date), 1)));
  const [y, m, d] = p.date.split("-").map(Number);
  const nowMs = Date.UTC(y, m - 1, d, p.hour, p.minute);
  const out: unknown[] = [];
  for (const s of list ?? []) {
    const { data: slot } = await admin.from("slots").select("time").eq("household_id", s.household_id).eq("day", s.day).eq("kind", s.kind).maybeSingle();
    const [sy, sm, sd] = s.day.split("-").map(Number);
    const [hh, mm] = String(slot?.time ?? s.time ?? (s.kind === "matin" ? "08:30" : "16:30")).split(":").map(Number);
    const mins = (Date.UTC(sy, sm - 1, sd, hh, mm) - nowMs) / 60000;
    if (mins < -30) {
      // Créneau passé : la demande n'a plus d'objet.
      await admin.from("swaps").update({ status: "cancelled", resolved_at: new Date().toISOString() }).eq("id", s.id).eq("status", "pending");
      continue;
    }
    const age = (Date.now() - new Date(s.created_at).getTime()) / 60000;
    const { data: pref } = await admin.from("members").select("notify_swaps").eq("user_id", s.from_user).single();
    if (mins <= 60 && age >= 15 && pref?.notify_swaps) {
      const { data: other } = await admin.from("members").select("display_name").eq("user_id", s.to_user).single();
      const sent = await pushTo([s.from_user], {
        title: `Pas de réponse de ${other?.display_name ?? "l'autre"}`,
        body: `${cap(whenLabel(s.day, s.kind, s.time))} : tu restes en charge tant que ce n'est pas confirmé.`,
        url: "#/", tag: `swap-${s.id}`,
      });
      await admin.from("swaps").update({ reminded_at: new Date().toISOString() }).eq("id", s.id);
      out.push({ id: s.id, sent });
    }
  }
  return out;
}

// Rappels de trajets : uniquement la personne titulaire du créneau, jamais l'autre.
async function trips() {
  const p = parisParts();
  const tomorrow = iso(addDays(parseISO(p.date), 1));
  const { data: households } = await admin.from("households").select("id, school_zone");
  const out: unknown[] = [];
  for (const hh of households ?? []) {
    setZone(hh.school_zone);
    const { data: slots } = await admin.from("slots").select("id, day, kind, member_id, helper_id, time")
      .eq("household_id", hh.id).in("day", [p.date, tomorrow]);
    const { data: overrides } = await admin.from("day_overrides").select("day, no_school, school_on")
      .eq("household_id", hh.id).in("day", [p.date, tomorrow]);
    const { data: members } = await admin.from("members").select("user_id, notify_trips_eve, notify_trips_soon").eq("household_id", hh.id);
    const prefs = new Map((members ?? []).map((m) => [m.user_id, { eve: !!m.notify_trips_eve, soon: !!m.notify_trips_soon }]));
    const offDays = new Set((overrides ?? []).filter((o) => o.no_school).map((o) => o.day));
    const onDays = new Set((overrides ?? []).filter((o) => o.school_on).map((o) => o.day));
    for (const t of dueTrips({ slots: slots ?? [], prefs, offDays, onDays, now: p })) {
      if (!(await once(t.key))) continue;
      const sent = await pushTo([t.user_id], { title: t.title, body: t.body, url: "#/", tag: t.key });
      out.push({ key: t.key, sent });
    }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* vide */ }
  try {
    const cron = req.headers.get("x-cron-key");
    if (cron) {
      if (!safeEqual(cron, await secret("cron_key"))) return json({ error: "forbidden" }, 403);
      if (body.mode === "sunday") return json(await sunday(Boolean(body.force)));
      if (body.mode === "ping") return json({ ok: true });
      if (body.mode === "pending") return json(await pending());
      if (body.mode === "trips") return json(await trips());
      if (body.mode === "notice") {
        const uid = String(body.user_id ?? "");
        return json({ sent: await pushTo([uid], { title: String(body.title ?? ""), body: String(body.body ?? ""), url: "#/reglages", tag: "notice" }) });
      }
      return json({ error: "mode" }, 400);
    }

    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: caller } = await admin.auth.getUser(jwt);
    if (!caller?.user) return json({ error: "auth" }, 401);
    const me = caller.user.id;
    const { data: meRow } = await admin.from("members").select("household_id, display_name").eq("user_id", me).single();
    if (!meRow) return json({ error: "auth" }, 401);

    if (body.mode === "test") {
      const sent = await pushTo([me], { title: "Notifications activées", body: "Tu recevras le rappel du dimanche à 17h.", url: "#/" });
      return json({ sent });
    }
    if (body.mode === "night") {
      const { data: n } = await admin.from("date_nights").select("*").eq("id", String(body.night_id ?? "")).single();
      if (!n || n.household_id !== meRow.household_id) return json({ error: "night" }, 404);
      if (!(await once(`night:${n.id}`))) return json({ sent: 0, dup: true });
      const { data: others } = await admin.from("members").select("user_id").eq("household_id", n.household_id).neq("user_id", me).eq("notify_swaps", true);
      const { data: hh } = await admin.from("households").select("child_name").eq("id", n.household_id).single();
      const { data: h } = n.helper_id ? await admin.from("helpers").select("name").eq("id", n.helper_id).eq("household_id", n.household_id).single() : { data: null };
      const d = parseISO(n.day);
      const sent = await pushTo((others ?? []).map((o) => o.user_id), {
        title: `${meRow.display_name} a bloqué une soirée à deux`,
        body: `${cap(DAYS[d.getDay()])} ${d.getDate()}${n.time ? " à " + hm(n.time) : ""}. ${h ? `${hh?.child_name ?? "Guddu"} avec ${h.name}.` : "Qui garde " + (hh?.child_name ?? "Guddu") + " ? À décider."}`,
        url: "#/semaine", tag: `night-${n.id}`,
      });
      return json({ sent });
    }
    if (body.mode === "entry") {
      // Carnet : une entrée confiée à l'autre membre le prévient.
      const { data: en } = await admin.from("liaison").select("id, household_id, title, owner_id, kind, due_date").eq("id", String(body.entry_id ?? "")).maybeSingle();
      if (!en || en.household_id !== meRow.household_id || !en.owner_id || en.owner_id === me) return json({ error: "entry" }, 404);
      const { data: t } = await admin.from("members").select("notify_swaps").eq("user_id", en.owner_id).single();
      if (!t?.notify_swaps) return json({ sent: 0 });
      if (!(await once(`entry:${en.id}:${en.owner_id}:${Math.floor(Date.now() / 600000)}`))) return json({ sent: 0, dup: true });
      const d = en.due_date ? parseISO(en.due_date) : null;
      return json({ sent: await pushTo([en.owner_id], {
        title: `${meRow.display_name} t'a confié une entrée du carnet`,
        body: `${en.title}${d ? `, pour ${DAYS[d.getDay()]} ${d.getDate()}` : ""}.`, url: "#/carnet", tag: `entry-${en.id}`,
      }) });
    }
    if (body.mode === "swap") {
      const { data: s } = await admin.from("swaps").select("*").eq("id", String(body.swap_id ?? "")).single();
      if (!s || s.household_id !== meRow.household_id) return json({ error: "swap" }, 404);
      const when = whenLabel(s.day, s.kind, s.time);
      const { data: hh } = await admin.from("households").select("child_name").eq("id", s.household_id).single();
      const kid = hh?.child_name ?? "Guddu";
      let target: string, msg: Msg;
      if (s.status === "pending" && s.from_user === me) {
        target = s.to_user;
        const verb = s.kind === "matin" ? "déposes" : "récupères";
        msg = { title: `${meRow.display_name} a noté que tu ${verb} ${kid}`, body: `${cap(when)}.${s.message ? " " + s.message + "." : ""} Touche pour confirmer.`, url: "#/", tag: `swap-${s.id}` };
      } else if (s.to_user === me && (s.status === "accepted" || s.status === "declined")) {
        target = s.from_user;
        msg = s.status === "accepted"
          ? { title: `${meRow.display_name} s'en occupe`, body: `${cap(when)}, c'est confirmé.`, url: "#/semaine", tag: `swap-${s.id}` }
          : { title: `${meRow.display_name} ne peut pas`, body: `${cap(when)} : tu restes en charge. Tu peux le confier à un tiers.`, url: "#/semaine", tag: `swap-${s.id}` };
      } else return json({ error: "state" }, 400);
      if (!(await once(`swap:${s.id}:${s.status}`))) return json({ sent: 0, dup: true });
      const { data: t } = await admin.from("members").select("notify_swaps").eq("user_id", target).single();
      if (!t?.notify_swaps) return json({ sent: 0 });
      return json({ sent: await pushTo([target], msg) });
    }
    if (body.mode === "change") {
      // Créneau proche modifié sans passer par l'autre membre (effacé, à trouver, confié à un tiers) : on le prévient.
      const day = String(body.day ?? ""), kind = String(body.kind ?? "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !["matin", "soir"].includes(kind)) return json({ error: "params" }, 400);
      const { data: slot } = await admin.from("slots").select("*").eq("household_id", meRow.household_id).eq("day", day).eq("kind", kind).maybeSingle();
      const { data: others } = await admin.from("members").select("user_id").eq("household_id", meRow.household_id).neq("user_id", me).eq("notify_swaps", true);
      let what = "plus personne n'est prévu";
      if (slot?.tbd) what = "c'est à trouver";
      else if (slot?.helper_id) {
        const { data: h } = await admin.from("helpers").select("name").eq("id", slot.helper_id).eq("household_id", meRow.household_id).single();
        what = `${h?.name ?? "un tiers"} s'en occupe`;
      } else if (slot?.member_id === me) what = `${meRow.display_name} s'en occupe`;
      else if (slot?.member_id) return json({ sent: 0 });
      const key = `change:${meRow.household_id}:${day}:${kind}:${slot?.helper_id ?? (slot?.tbd ? "tbd" : "none")}:${Math.floor(Date.now() / 600000)}`;
      if (!(await once(key))) return json({ sent: 0, dup: true });
      return json({ sent: await pushTo((others ?? []).map((o) => o.user_id), {
        title: `${meRow.display_name} a modifié ${whenLabel(day, kind, slot?.time)}`,
        body: `${cap(what)}.`, url: "#/", tag: `change-${day}-${kind}`,
      }) });
    }
    return json({ error: "mode" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
});
