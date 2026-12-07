// Calendrier scolaire (zones A, B, C) et jours fériés.
// Dates des vacances : jours sans école, bornes incluses (du lendemain de la fin des cours à la veille de la reprise).

// Vacances communes aux trois zones, puis hiver et printemps par zone.
// Sources : service-public.gouv.fr (calendriers 2026-2027 et 2027-2028 fixés par arrêté) et Onisep, consultés le 7 déc. 2026.
// Les ponts de l'Ascension (vendredi) viennent du calendrier 2026-2027 de l'Onisep ; celui de 2028 reste à confirmer.
const COMMON = [
  { name: "Vacances de la Toussaint", from: "2026-10-18", to: "2026-11-01" },
  { name: "Vacances de Noël", from: "2026-12-20", to: "2027-01-03" },
  { name: "Pont de l'Ascension", from: "2027-05-06", to: "2027-05-09" },
  { name: "Vacances d'été", from: "2027-07-04", to: "2027-09-01" },
  { name: "Vacances de la Toussaint", from: "2027-10-24", to: "2027-11-07" },
  { name: "Vacances de Noël", from: "2027-12-19", to: "2028-01-02" },
  { name: "Pont de l'Ascension", from: "2028-05-25", to: "2028-05-28" },
  { name: "Vacances d'été", from: "2028-07-05", to: "2028-08-31" },
];
const ZONES = {
  A: [
    { name: "Vacances d'hiver", from: "2027-02-14", to: "2027-02-28" },
    { name: "Vacances de printemps", from: "2027-04-11", to: "2027-04-25" },
    { name: "Vacances d'hiver", from: "2028-02-20", to: "2028-03-05" },
    { name: "Vacances de printemps", from: "2028-04-23", to: "2028-05-08" },
  ],
  B: [
    { name: "Vacances d'hiver", from: "2027-02-21", to: "2027-03-07" },
    { name: "Vacances de printemps", from: "2027-04-18", to: "2027-05-02" },
    { name: "Vacances d'hiver", from: "2028-02-06", to: "2028-02-20" },
    { name: "Vacances de printemps", from: "2028-04-09", to: "2028-04-23" },
  ],
  C: [
    { name: "Vacances d'hiver", from: "2027-02-07", to: "2027-02-21" },
    { name: "Vacances de printemps", from: "2027-04-04", to: "2027-04-18" },
    { name: "Vacances d'hiver", from: "2028-02-13", to: "2028-02-27" },
    { name: "Vacances de printemps", from: "2028-04-16", to: "2028-05-01" },
  ],
};
let zone = "C";
export const setZone = (z) => { zone = ZONES[z] ? z : "C"; };
export const getZone = () => zone;
export const holidays = () => [...COMMON, ...ZONES[zone]].sort((x, y) => (x.from < y.from ? -1 : 1));
// Vacances qui couvrent un jour donné (ou null).
export const holidayAt = (s) => holidays().find((h) => s >= h.from && s <= h.to) || null;

export const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISO = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
export const addDays = (d, n) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
  return x;
};

function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day, 12);
}

const ferieCache = new Map();
export function publicHolidays(y) {
  if (ferieCache.has(y)) return ferieCache.get(y);
  const e = easter(y);
  const map = new Map([
    [`${y}-01-01`, "Jour de l'an"],
    [iso(addDays(e, 1)), "Lundi de Pâques"],
    [`${y}-05-01`, "Fête du Travail"],
    [`${y}-05-08`, "Victoire 1945"],
    [iso(addDays(e, 39)), "Ascension"],
    [iso(addDays(e, 50)), "Lundi de Pentecôte"],
    [`${y}-07-14`, "Fête nationale"],
    [`${y}-08-15`, "Assomption"],
    [`${y}-11-01`, "Toussaint"],
    [`${y}-11-11`, "Armistice"],
    [`${y}-12-25`, "Noël"],
  ]);
  ferieCache.set(y, map);
  return map;
}

// Renvoie null si le jour est un jour d'école ordinaire (lun, mar, jeu, ven),
// sinon { type: 'weekend'|'mercredi'|'vacances'|'ferie', label }.
export function dayInfo(dateOrIso) {
  const d = typeof dateOrIso === "string" ? parseISO(dateOrIso) : dateOrIso;
  const s = iso(d);
  const wd = d.getDay();
  const ferie = publicHolidays(d.getFullYear()).get(s);
  if (ferie) return { type: "ferie", label: ferie };
  const hol = holidayAt(s);
  if (hol) return { type: "vacances", label: hol.name };
  if (wd === 0 || wd === 6) return { type: "weekend", label: "Week-end" };
  if (wd === 3) return { type: "mercredi", label: "Mercredi" };
  return null;
}

export function mondayOf(d) {
  const wd = (d.getDay() + 6) % 7;
  return addDays(d, -wd);
}

// Les 5 jours ouvrés (lun à ven) d'une semaine.
export function weekDays(monday) {
  return [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
}
