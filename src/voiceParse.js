// Lecture locale des dictées (secours quand l'IA ne répond pas, et mode démo). Fonctions pures : la date du jour et les prénoms arrivent en paramètres.
const strip = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, "'");
const pad = (n) => String(n).padStart(2, "0");
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addD = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; };
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const NUMS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, quinze: 15, vingt: 20 };

export function parseTime(t) {
  const m = strip(t).match(/(?:^|[^\d])(\d{1,2})\s*(?:h|heures?|:)\s*(\d{2})?(?!\d)/);
  if (m) { const h = +m[1], mi = m[2] ? +m[2] : 0; if (h < 24 && mi < 60) return { time: `${pad(h)}:${pad(mi)}`, text: m[0].trim() }; }
  if (/\bmidi\b/.test(strip(t))) return { time: "12:00", text: "midi" };
  return null;
}
export function parseAmount(t) {
  const m = strip(t).match(/(\d+(?:[.,]\d+)?)\s*(?:€|euros?)/);
  return m ? { cents: Math.round(parseFloat(m[1].replace(",", ".")) * 100), text: m[0] } : null;
}
export function parseDate(t, today) {
  const s = strip(t);
  if (/apres[- ]demain/.test(s)) return { iso: isoOf(addD(today, 2)), text: "après-demain" };
  if (/\bdemain\b/.test(s)) return { iso: isoOf(addD(today, 1)), text: "demain" };
  if (/aujourd'?hui|\bce jour\b|\bce soir\b|\bce matin\b/.test(s)) return { iso: isoOf(today), text: "aujourd'hui" };
  let m = s.match(/(?:le\s+)?(\d{1,2}|premier)\s+(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)/);
  if (m) {
    const day = m[1] === "premier" ? 1 : +m[1], mo = MONTHS.indexOf(m[2]);
    let y = today.getFullYear(); let d = new Date(y, mo, day);
    if (d < addD(today, -1)) d = new Date(y + 1, mo, day);
    return { iso: isoOf(d), text: m[0] };
  }
  m = s.match(/(?:le\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (m) {
    let y = m[3] ? +m[3] : today.getFullYear(); if (y < 100) y += 2000;
    let d = new Date(y, +m[2] - 1, +m[1]);
    if (!m[3] && d < addD(today, -1)) d = new Date(y + 1, +m[2] - 1, +m[1]);
    return { iso: isoOf(d), text: m[0] };
  }
  m = s.match(/(?:\ble\s+)(\d{1,2})(?:er)?\b(?!\s*(?:h|:|euro|€))/);
  if (m && +m[1] >= 1 && +m[1] <= 31) {
    let d = new Date(today.getFullYear(), today.getMonth(), +m[1]);
    if (d < addD(today, 0)) d = new Date(today.getFullYear(), today.getMonth() + 1, +m[1]);
    return { iso: isoOf(d), text: m[0] };
  }
  m = s.match(/(?:ce\s+|ce prochain\s+)?\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b(\s+prochain)?/);
  if (m) {
    const target = DAYS.indexOf(m[1]);
    let diff = (target - today.getDay() + 7) % 7;
    if (diff === 0 || m[2]) diff = diff === 0 ? 7 : diff + (m[2] && diff < 3 ? 7 : 0);
    return { iso: isoOf(addD(today, diff)), text: m[0] };
  }
  return null;
}

/* ---------- Carnet ---------- */
const KIND_RULES = [
  ["achat", /(acheter|achat|courses? pour l.ecole|racheter|prendre un cadeau|commander|fournitures?)/],
  ["rdv", /(medecin|pediatre|dentiste|vaccin|orthophon|ophtalm|kine|psy|docteur|infirmi|rendez[- ]?vous|rdv|visite medicale|analyse)/],
  ["sortie", /(sortie|piscine|musee|spectacle|classe verte|voyage scolaire|pique-?nique|kermesse|fete de l'ecole|randonnee|cinema)/],
  ["argent", /(euro|€|cotisation|cooperative|cantine|photos? de classe|participation|chequ|a payer|regler|sous\b|argent|fournitures)/],
  ["mot", /(signer|signature|autorisation|mot\b|carnet|reunion|parents?|reponse|fiche|formulaire|dossier)/],
];
export function kindOf(text) {
  const s = strip(text);
  for (const [k, re] of KIND_RULES) if (re.test(s)) return k;
  return "mot";
}
function ownerOf(text, names = []) {
  const s = strip(text);
  if (/(tous les deux|les deux|ensemble)/.test(s)) return "both";
  for (const n of names) if (n && new RegExp(`\\b${strip(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(s)) return "other";
  if (/\b(elle|lui|ma compagne|mon conjoint|l'autre)\b.*\b(s'en occupe|le fait|gere|signe|paie|emmene)\b|\bc'est (elle|lui)\b|\bpour (elle|lui)\b/.test(s)) return "other";
  return "me";
}
export function parseCarnetLocal(text, { today = new Date(), names = [] } = {}) {
  const parts = String(text || "").split(/(?:[.;!?\n]+|\s+(?:et aussi|puis|ensuite|egalement)\s+)/i).map((x) => x.trim()).filter((x) => x.length > 2);
  const out = [];
  for (const raw of parts) {
    const date = parseDate(raw, today), time = parseTime(raw), amt = parseAmount(raw);
    let title = raw;
    for (const t of [date?.text, time?.text, amt?.text]) if (t) title = title.replace(new RegExp(String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
    title = title.replace(/\b(il faut|n'oublie pas de|rappelle[- ]moi de|je dois|on doit|penser a|pense a)\b/gi, " ")
      .replace(/\b(je m'en occupe|c'est moi|moi|c'est elle|c'est lui|tous les deux|les deux)\b/gi, " ")
      .replace(/\b(a|à|le|pour|avant|vers|de|d')\s*$/i, " ")
      .replace(/\s+/g, " ").replace(/^[\s,:-]+|[\s,:-]+$/g, "");
    title = title.split(/\s*[,;]\s*/).find((x) => x.length >= 4) || title;
    title = title.replace(/\s+(a|à|de|d'|du|le|la|pour|avant|vers|chez)\s*$/i, "").trim();
    if (title.length < 3) title = raw.trim();
    title = title.charAt(0).toUpperCase() + title.slice(1);
    out.push({ kind: kindOf(raw), title: title.slice(0, 120), due_date: date?.iso || null, due_time: time?.time || null, amount_cents: amt?.cents ?? null, owner: ownerOf(raw, names), notes: null });
  }
  return out;
}

/* ---------- Semaine ---------- */
const WD = ["lundi", "mardi", "mercredi", "jeudi", "vendredi"];
const subjectRe = (names) => new RegExp(`\\b(je|j'|moi|elle|lui|l'autre|ma compagne|mon conjoint|${names.filter(Boolean).map((n) => strip(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") || "$^"}|a trouver|nounou|personne)\\b`, "g");
function daysIn(c) {
  const s = strip(c);
  if (/(toute la semaine|tous les jours|chaque jour)/.test(s)) return WD.slice();
  let m = s.match(/du\s+(lundi|mardi|mercredi|jeudi|vendredi)\s+au\s+(lundi|mardi|mercredi|jeudi|vendredi)/);
  if (m) { const a = WD.indexOf(m[1]), b = WD.indexOf(m[2]); return a <= b ? WD.slice(a, b + 1) : []; }
  return WD.filter((d) => new RegExp(`\\b${d}s?\\b`).test(s));
}
// avail : [{ day: "YYYY-MM-DD", kind }] créneaux de la semaine ; monday : "YYYY-MM-DD"
export function parseWeekLocal(text, { monday, avail = [], names = [] } = {}) {
  const base = new Date(monday + "T12:00:00");
  const dayIso = (name) => isoOf(addD(base, WD.indexOf(name)));
  const map = new Map();
  const put = (day, kind, who, time) => { if (avail.some((a) => a.day === day && a.kind === kind)) map.set(day + "|" + kind, { day, kind, who, time: time || null }); };
  const mapWho = (w) => (/^(je|j'|moi)$/.test(w) ? "me" : /^(a trouver|nounou|personne)$/.test(w) ? "tbd" : "other");
  const clauses = String(text || "").split(/(?:[.;\n]+|\s+(?:puis|ensuite|mais|par contre)\s+)/i).map((x) => x.trim()).filter(Boolean);
  let restWho = null;
  for (const c of clauses) {
    const s = strip(c);
    const rest = s.match(/(?:\b(l'autre|elle|lui|je|moi)\b[^,]*?\b(?:prend|fait|gere)\b[^,]*?\b(le reste|tout le reste|le surplus|les autres)\b)/);
    if (rest) { restWho = mapWho(rest[1]); continue; }
    const days = daysIn(c);
    if (!days.length) continue;
    const verbs = [...s.matchAll(/(depos\w*|emmen\w*|amen\w*|recup\w*|cherch\w*)/g)];
    const subj = subjectRe(names);
    const subs = [...s.matchAll(subj)].map((m) => ({ i: m.index, w: m[1] }));
    if (!verbs.length) {
      const kinds = /matin/.test(s) && !/soir/.test(s) ? ["matin"] : /soir/.test(s) && !/matin/.test(s) ? ["soir"] : ["matin", "soir"];
      const who = subs.length ? mapWho(subs[0].w) : "me";
      const tm = parseTime(c)?.time;
      for (const d of days) for (const k of kinds) put(dayIso(d), k, who, tm);
      continue;
    }
    let prevWho = null;
    verbs.forEach((v, idx) => {
      const kind = /^(depos|emmen|amen)/.test(v[0]) ? "matin" : "soir";
      const from = idx ? verbs[idx - 1].index + verbs[idx - 1][0].length : 0, next = verbs[idx + 1]?.index ?? s.length;
      const before = subs.filter((x) => x.i >= from && x.i < v.index).pop();
      const after = subs.filter((x) => x.i >= v.index && x.i < next)[0];
      const who = before ? mapWho(before.w) : after ? mapWho(after.w) : prevWho || "me";
      prevWho = who;
      const tm = parseTime(s.slice(v.index, next))?.time || (verbs.length === 1 ? parseTime(c)?.time : null);
      for (const d of days) put(dayIso(d), kind, who, tm);
    });
  }
  if (restWho) for (const a of avail) if (!map.has(a.day + "|" + a.kind)) put(a.day, a.kind, restWho, null);
  return [...map.values()];
}
