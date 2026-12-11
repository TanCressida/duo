// Lecture locale d'une liste dictée ou saisie en vrac : repli quand l'IA ne répond pas, et démo.
import { classify } from "./categories.js";

const NUM = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12 };
const LEAD = /^(?:(?:alors|bon|ben|euh+|voil[àa]|donc)\s+)*(?:il (?:me |nous )?faut|j'?ai besoin d(?:e |'|’)|on a besoin d(?:e |'|’)|ajoute(?:r)?|rajoute(?:r)?|mets?|note|ach[èe]te(?:r)?|prends?|pense à acheter)\s+/i;
const FILL = /(?:^|\s)(?:euh+|hum+|alors|ben|bon|donc|voil[àa]|s'il (?:te|vous) pla[iî]t|stp|merci)(?=\s|$)/gi;
const ARTICLE = /^(?:(?:de l|d|l)['’]|(?:du|de la|des|de|le|la|les|un peu de|quelques)\s+)/i;
const UNIT = "(kg|g|mg|litres?|l|cl|ml|dl|bo[iî]tes?|sachets?|tranches?|gousses?|paquets?|packs?|pots?|briques?|barquettes?|bouteilles?|canettes?|rouleaux?)(?=\\s|$)";

export function splitQty(chunk) {
  let t = chunk.trim();
  const w = t.match(/^(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze)\s+(.*)$/i);
  if (w && !/^(peu)\b/i.test(w[2])) t = `${NUM[w[1].toLowerCase()]} ${w[2]}`;
  const m = t.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(?:${UNIT})?(?:\\s+(?:de|d['’]|du|des))?\\s*(?:de |d['’])?(\\S.*)$`, "i"));
  if (!m) return { qty: null, name: t };
  const unit = m[2] ? ` ${m[2].toLowerCase().replace(/^(?:l|litres?)$/, "L")}` : "";
  return { qty: `${m[1]}${unit}`.trim(), name: m[3].trim() };
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function parseLocal(text) {
  const chunks = String(text || "").replace(/\r/g, "\n").split(/[\n,;]+|\.\s+|\s+(?:et|puis|ensuite|plus|aussi)\s+/i);
  const out = [], seen = new Set();
  for (let c of chunks) {
    c = c.replace(FILL, " ").replace(/\s+/g, " ").trim().replace(LEAD, "").replace(/[.!?]+$/, "").trim();
    if (c.length < 2) continue;
    const { qty, name: n0 } = splitQty(c.replace(/^(?:un peu de|quelques)\s+/i, ""));
    const name = cap(n0.replace(ARTICLE, "").trim());
    if (name.length < 2) continue;
    const k = name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name: name.slice(0, 80), qty, category: classify(name) || null });
  }
  return out.slice(0, 60);
}
