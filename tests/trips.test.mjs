import assert from "node:assert/strict";
import { dueTrips } from "../supabase/functions/notify/trips.js";

const prefs = new Map([["u1", { eve: true, soon: true }], ["u2", { eve: true, soon: true }]]);
const slots = [
  { day: "2026-12-08", kind: "matin", member_id: "u2", time: "08:30" },
  { day: "2026-12-08", kind: "soir", member_id: "u1", time: "16:30" },
  { day: "2026-12-08", kind: "soir", member_id: null, helper_id: "h1", time: "16:30" },
];
// Veille au soir : chacun ne reçoit que ses propres trajets
let r = dueTrips({ slots, prefs, now: { date: "2026-12-07", hour: 20, minute: 3 } });
assert.equal(r.length, 2);
assert.equal(r.find((x) => x.user_id === "u1").body, "Récupération à 16h30.");
assert.equal(r.find((x) => x.user_id === "u2").body, "Dépôt à 8h30.");
// Hors fenêtre : rien
assert.equal(dueTrips({ slots, prefs, now: { date: "2026-12-07", hour: 21, minute: 0 } }).length, 0);
// 45 min avant : seulement u2 pour le dépôt de 8h30
r = dueTrips({ slots, prefs, now: { date: "2026-12-08", hour: 7, minute: 45 } });
assert.deepEqual(r.map((x) => [x.user_id, x.type]), [["u2", "soon"]]);
// Désactivé : rien
const off = new Map([["u1", { eve: false, soon: false }], ["u2", { eve: false, soon: false }]]);
assert.equal(dueTrips({ slots, prefs: off, now: { date: "2026-12-07", hour: 20, minute: 3 } }).length, 0);
// Vacances de Noël et week-end : rien
const noel = [{ day: "2026-12-21", kind: "matin", member_id: "u1", time: "08:30" }];
assert.equal(dueTrips({ slots: noel, prefs, now: { date: "2026-12-20", hour: 20, minute: 1 } }).length, 0);
// Jour marqué « pas d'école » : rien
assert.equal(dueTrips({ slots, prefs, offDays: new Set(["2026-12-08"]), now: { date: "2026-12-07", hour: 20, minute: 3 } }).length, 0);
// Mercredi : concerné
const mer = [{ day: "2026-12-09", kind: "matin", member_id: "u1", time: "09:00" }];
assert.equal(dueTrips({ slots: mer, prefs, now: { date: "2026-12-08", hour: 20, minute: 5 } })[0].body, "Dépôt à 9h.");
// Pas de doublon d'identité : une clé unique par personne et par jour
const keys = dueTrips({ slots, prefs, now: { date: "2026-12-07", hour: 20, minute: 3 } }).map((x) => x.key);
assert.equal(new Set(keys).size, keys.length);
console.log("trips: ok");
import { setZone, dayInfo } from "../supabase/functions/notify/calendar.js";
const hol = (d) => dayInfo(d)?.type === "vacances";
// Zones : hiver 2027 diffère selon la zone (vérifié sur service-public.gouv.fr)
setZone("A"); assert.ok(hol("2027-02-24")); assert.ok(!hol("2027-02-10"));
setZone("B"); assert.ok(hol("2027-02-24")); assert.ok(!hol("2027-02-10")); assert.ok(hol("2027-03-03"));
setZone("C"); assert.ok(hol("2027-02-10")); assert.ok(!hol("2027-02-24"));
assert.ok(hol("2027-05-07")); // pont de l'Ascension 2027
assert.equal(dayInfo("2027-04-05")?.type, "ferie"); // lundi de Pâques 2027
// Jour d'école forcé malgré les vacances : le rappel redevient possible
const noel2 = [{ day: "2026-12-21", kind: "matin", member_id: "u1", time: "08:30" }];
assert.equal(dueTrips({ slots: noel2, prefs, onDays: new Set(["2026-12-21"]), now: { date: "2026-12-20", hour: 20, minute: 1 } }).length, 1);
console.log("calendrier: ok");
