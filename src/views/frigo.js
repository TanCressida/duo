// Frigo et placard : ce qu'il y a en stock, et des idées de recettes en un geste.
import { api } from "../api.js";
import * as S from "../store.js";
import { bindAddField } from "../addField.js";
import { el, html, ic, raw, openSheet, toast, swipeable, esc, fmt } from "../ui.js";
import { artFridge } from "../art.js";
import { foodEmoji, dishEmoji, imageSearchUrl } from "../food.js";
import { aiLoading } from "./aiLoading.js";
import * as K from "../kitchen.js";
import { openCookQuick } from "./cook.js";
import { defaultZone } from "../categories.js";
import { effectiveCategory, withCategory } from "../shopcat.js";

const ZONES = [
  { id: "frigo", label: "Frigo", icon: "fridge" },
  { id: "congelo", label: "Congélateur", icon: "fridge" },
  { id: "placard", label: "Placard", icon: "box" },
];
const QUICK = ["Œufs", "Lait", "Beurre", "Yaourts", "Fromage râpé", "Jambon", "Poulet", "Pâtes", "Riz", "Pommes de terre", "Tomates", "Carottes", "Oignons", "Crème fraîche"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
let addZone = "frigo";

export const pantry = () => S.D()?.pantry || [];

function parseItem(text) {
  const m = text.trim().match(/^(\d+(?:[.,]\d+)?\s*(?:kg|g|l|cl|ml|x)?)\s+(.+)$/i);
  return m ? { qty: m[1].replace(/\s+/g, " "), name: m[2].trim() } : { qty: null, name: text.trim() };
}
function daysLeft(iso) {
  if (!iso) return null;
  const t = new Date(); t.setHours(12, 0, 0, 0);
  return Math.round((S.parseISO(iso) - t) / 864e5);
}
function dlc(it) {
  const d = daysLeft(it.expires_on);
  if (d == null) return null;
  const label = d < 0 ? "Date dépassée" : d === 0 ? "Aujourd'hui" : d === 1 ? "Demain" : d <= 6 ? `${d} jours` : fmt.date(S.parseISO(it.expires_on));
  return { label, soon: d <= 2 };
}

/* ---------- Courses achetées : arrivée automatique au frigo, infos à compléter ---------- */
const FREEZER = /surgel|glace|sorbet|nuggets|petits pois/i;
const CUPBOARD = /pâtes|pates|riz\b|farine|sucre|huile|vinaigre|conserve|boîte|boite|café|cafe|céréales|biscuit|semoule|lentilles|chips|compote|concassées/i;
export function guessZone(name, byCategory = null) {
  const k = name.trim().toLowerCase();
  const seen = pantry().find((p) => p.name.toLowerCase() === k && p.zone);
  if (seen) return seen.zone;
  if (byCategory) return byCategory; // zone d'après le rayon (surgelés, boissons, crèmerie...)
  if (FREEZER.test(k)) return "congelo";
  if (CUPBOARD.test(k)) return "placard";
  return "frigo";
}
export const pending = () => pantry().filter((x) => x.needs_info);
export const boughtRow = (it) => ({ name: it.name, qty: it.qty || null, zone: guessZone(it.name, defaultZone(effectiveCategory(it))), expires_on: null, needs_info: true, from_shopping: it.id });

/* ---------- Date limite : demandée pour chaque produit, saisie rapide ou lue sur photo ---------- */
const isoOf = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return S.iso(d); };
const PRESETS = {
  frigo: [["Demain", 1], ["3 jours", 3], ["1 semaine", 7], ["2 semaines", 14], ["1 mois", 30]],
  congelo: [["1 mois", 30], ["3 mois", 90], ["6 mois", 180], ["1 an", 365]],
  placard: [["1 mois", 30], ["3 mois", 90], ["6 mois", 180], ["1 an", 365]],
};
async function toJpeg(file) {
  const src = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 1280 / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}
const SCAN_ERRORS = { no_key: "L'assistant n'est pas branché.", limit: "Limite de 40 photos par jour atteinte.", image: "Cette photo ne peut pas être lue.", upstream: "Le service de lecture ne répond pas.", format: "La lecture n'a rien donné de net. Réessaie avec une photo plus proche." };
async function scanFile(file) {
  try { return (await api.scanPantry(await toJpeg(file))).items || []; }
  catch (e) { toast(SCAN_ERRORS[e.code] || "Lecture impossible pour cette photo"); return []; }
}
const photoBtn = (label, cls = "btn secondary small") => `<label class="${cls}" style="position:relative;overflow:hidden">${label}<input type="file" accept="image/*" data-scan style="position:absolute;inset:0;opacity:0;font-size:0;width:100%;height:100%"></label>`;

function askDate(name, zone, preset = null) {
  return new Promise((resolve) => {
    let value = preset || null;
    const body = el(html`<div>
      <p class="c2 t-sub" style="margin:0 0 14px">${name}</p>
      <div class="chips" data-presets>${(PRESETS[zone] || PRESETS.frigo).map(([l, n]) => html`<button type="button" class="chip" data-n="${n}">${l}</button>`)}</div>
      <div class="field" style="margin-top:16px"><label for="dd">Ou une date précise</label><input class="input" id="dd" type="date" value="${value || ""}"></div>
      <div style="margin-top:14px">${raw(photoBtn(`${ic("camera", "sm").s} Lire la date sur la photo`))}</div>
    </div>`);
    const foot = el(html`<div class="stack"><button class="btn primary block" data-ok>Valider</button><button class="btn ghost block" data-none>Sans date</button></div>`);
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); };
    const s = openSheet({ className: "u-cuisine", title: "Date limite", body, foot, onClose: () => finish(value) });
    const dd = body.querySelector("#dd");
    const mark = () => body.querySelectorAll("[data-n]").forEach((b) => b.setAttribute("aria-pressed", isoOf(Number(b.dataset.n)) === value));
    mark();
    body.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => { value = isoOf(Number(b.dataset.n)); dd.value = value; mark(); });
    dd.onchange = () => { value = dd.value || null; mark(); };
    body.querySelector("[data-scan]").onchange = async (ev) => {
      const f = ev.target.files?.[0];
      if (!f) return;
      const lab = ev.target.closest("label");
      lab.style.opacity = ".6";
      const items = await scanFile(f);
      lab.style.opacity = "";
      const hit = items.find((x) => x.expires_on);
      if (hit) { value = hit.expires_on; dd.value = value; mark(); toast(`Date lue : ${fmt.date(S.parseISO(value))}`); }
      else toast("Aucune date lisible sur cette photo");
    };
    foot.querySelector("[data-ok]").onclick = () => { finish(value); s.close(); };
    foot.querySelector("[data-none]").onclick = () => { value = null; finish(null); s.close(); };
  });
}

async function insertPantry(rows) {
  await S.write(() => api.insert("pantry", rows), (D) => { (D.pantry ||= []).unshift(...rows.map((r, i) => ({ id: "tmp" + i + Date.now(), added_by: S.meId(), created_at: new Date().toISOString(), expires_on: null, ...r }))); });
}
async function addPantry(text, zone) {
  const { qty, name } = parseItem(text);
  if (!name) return;
  const label = cap(name).slice(0, 80);
  const expires_on = await askDate(label, zone);
  await insertPantry([{ name: label, qty, zone, expires_on }]);
}

// Photo(s) → liste de produits avec leur date, à vérifier avant d'ajouter.
async function openScan(files, zone, done) {
  const body = el(html`<div><div data-out></div></div>`);
  const load = aiLoading({ mode: "scan" });
  body.querySelector("[data-out]").append(load.el);
  const foot = el(html`<div hidden><button class="btn primary block" data-add>Ajouter</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Produits lus", body, foot, full: true, onClose: () => load.stop() });
  const found = [];
  for (const f of files) found.push(...(await scanFile(f)));
  if (found.length) await load.finish(true); else load.stop();
  const out = body.querySelector("[data-out]");
  if (!found.length) { out.innerHTML = `<div class="card" style="text-align:center;padding:24px"><p class="t-head" style="margin:0 0 6px">Rien de lisible</p><p class="c2 t-sub" style="margin:0">Rapproche-toi de l'étiquette, bien à plat et bien éclairée.</p></div>`; return; }
  const rows = found.map((x) => ({ ...x, on: true, zone }));
  const draw = () => {
    out.replaceChildren(el(html`<div>
      <p class="c2 t-sub" style="margin:0 0 12px">Vérifie les noms et les dates. Les dates absentes se complètent ici ou plus tard.</p>
      ${rows.map((r, i) => html`<div class="card" style="margin-bottom:10px;padding:14px;${r.on ? "" : "opacity:.5"}" data-i="${i}">
        <div class="row" style="gap:10px;align-items:center"><button type="button" class="tick ${r.on ? "on" : ""}" data-on aria-pressed="${r.on}" aria-label="Inclure"><i>${ic("check", "xs")}</i></button>
          <input class="input" data-name value="${r.name}" maxlength="60" style="flex:1;min-height:40px" aria-label="Produit"><input class="input" data-qty value="${r.qty || ""}" maxlength="20" placeholder="Qté" style="width:72px;min-height:40px" aria-label="Quantité"></div>
        <div class="row" style="gap:10px;margin-top:10px;align-items:center"><label class="t-note c2" style="flex:none">À consommer avant</label><input class="input" data-date type="date" value="${r.expires_on || ""}" style="flex:1;min-height:40px"></div>
        <div class="seg flat" style="margin-top:8px">${ZONES.map((z) => html`<button type="button" data-z="${z.id}" aria-pressed="${z.id === r.zone}">${z.label}</button>`)}</div>
      </div>`)}
    </div>`));
    out.querySelectorAll("[data-i]").forEach((c) => {
      const r = rows[Number(c.dataset.i)];
      c.querySelector("[data-on]").onclick = () => { r.on = !r.on; draw(); };
      c.querySelector("[data-name]").oninput = (e) => { r.name = e.target.value; };
      c.querySelector("[data-qty]").oninput = (e) => { r.qty = e.target.value; };
      c.querySelector("[data-date]").onchange = (e) => { r.expires_on = e.target.value || null; };
      c.querySelectorAll("[data-z]").forEach((b) => b.onclick = () => { r.zone = b.dataset.z; draw(); });
    });
    const n = rows.filter((r) => r.on && r.name.trim()).length;
    foot.hidden = false;
    foot.querySelector("[data-add]").textContent = n ? `Ajouter ${n} produit${n > 1 ? "s" : ""}` : "Rien à ajouter";
    foot.querySelector("[data-add]").disabled = !n;
  };
  draw();
  foot.querySelector("[data-add]").onclick = async () => {
    const add = rows.filter((r) => r.on && r.name.trim()).map((r) => ({ name: cap(r.name.trim()).slice(0, 80), qty: (r.qty || "").trim() || null, zone: r.zone, expires_on: r.expires_on || null }));
    s.close();
    await insertPantry(add);
    toast(`${add.length} produit${add.length > 1 ? "s" : ""} ajouté${add.length > 1 ? "s" : ""} au stock`);
    done?.();
  };
}

// « Ranger les courses » : quantité, rangement et date limite de tous les produits en attente, sur un seul écran.
export function openTidy() {
  const rows = pending().map((x) => ({ id: x.id, name: x.name, qty: x.qty || "", zone: x.zone || "frigo", expires_on: x.expires_on || null }));
  if (!rows.length) return;
  const body = el(html`<div><div data-out></div></div>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-ok></button><button class="btn ghost block" data-later>Plus tard</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Ranger les courses", body, foot, full: true });
  const out = body.querySelector("[data-out]");
  const draw = () => {
    out.replaceChildren(el(html`<div>
      <p class="c2 t-sub" style="margin:0 0 12px">Complète ce que tu veux : la quantité, où c'est rangé et la date limite. Une date vide reste modifiable plus tard.</p>
      ${rows.map((r, i) => html`<div class="card" style="margin-bottom:10px;padding:14px" data-i="${i}">
        <div class="row" style="gap:10px;align-items:center"><span class="title grow">${r.name}</span><input class="input" data-qty value="${r.qty}" maxlength="30" placeholder="Qté" style="width:84px;min-height:40px" aria-label="Quantité"></div>
        <div class="seg flat" style="margin-top:10px">${ZONES.map((z) => html`<button type="button" data-z="${z.id}" aria-pressed="${z.id === r.zone}">${z.label}</button>`)}</div>
        <div class="chips" style="margin-top:10px">${(PRESETS[r.zone] || PRESETS.frigo).map(([l, n]) => html`<button type="button" class="chip" data-n="${n}" aria-pressed="${isoOf(n) === r.expires_on}">${l}</button>`)}</div>
        <div class="row" style="gap:10px;margin-top:10px;align-items:center"><label class="t-note c2" style="flex:none">À consommer avant</label><input class="input" data-date type="date" value="${r.expires_on || ""}" style="flex:1;min-height:40px"></div>
      </div>`)}
    </div>`));
    out.querySelectorAll("[data-i]").forEach((c) => {
      const r = rows[Number(c.dataset.i)];
      c.querySelector("[data-qty]").oninput = (e) => { r.qty = e.target.value; };
      c.querySelector("[data-date]").onchange = (e) => { r.expires_on = e.target.value || null; draw(); };
      c.querySelectorAll("[data-z]").forEach((b) => b.onclick = () => { r.zone = b.dataset.z; draw(); });
      c.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => { const v = isoOf(Number(b.dataset.n)); r.expires_on = r.expires_on === v ? null : v; draw(); });
    });
    foot.querySelector("[data-ok]").textContent = rows.length > 1 ? `Ranger ${rows.length} produits` : "Ranger ce produit";
  };
  draw();
  foot.querySelector("[data-later]").onclick = () => s.close();
  foot.querySelector("[data-ok]").onclick = async () => {
    const patches = rows.map((r) => ({ id: r.id, patch: { qty: String(r.qty).trim() || null, zone: r.zone, expires_on: r.expires_on || null, needs_info: false } }));
    s.close();
    await S.write(async () => { for (const p of patches) await api.update("pantry", { id: p.id }, p.patch); },
      (D) => patches.forEach((p) => Object.assign((D.pantry || []).find((x) => x.id === p.id) || {}, p.patch)));
    toast(patches.length > 1 ? "Courses rangées" : "Produit rangé");
  };
}

function openItem(it) {
  const m = { ...it };
  const body = el(html`<form novalidate>
    <div class="field"><label for="pn">Produit</label><input class="input" id="pn" maxlength="80" value="${it.name}" autocomplete="off"></div>
    <div class="row" style="gap:12px;margin-top:14px">
      <div class="field" style="flex:1"><label for="pq">Quantité</label><input class="input" id="pq" maxlength="30" value="${it.qty || ""}" placeholder="6, 400 g"></div>
      <div class="field" style="flex:1"><label for="pd">À consommer avant</label><input class="input" id="pd" type="date" value="${it.expires_on || ""}"></div>
    </div>
    <p class="label" style="margin-top:16px">Rangé dans</p>
    <div class="seg" data-zone>${ZONES.map((z) => html`<button type="button" data-z="${z.id}" aria-pressed="${z.id === it.zone}">${z.label}</button>`)}</div>
  </form>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-save>Enregistrer</button><button class="btn ghost block" data-used>Terminé, à racheter</button><button class="btn ghost danger block" data-del>Retirer du stock</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Produit", body, foot });
  body.querySelectorAll("[data-z]").forEach((b) => b.onclick = () => { m.zone = b.dataset.z; body.querySelectorAll("[data-z]").forEach((x) => x.setAttribute("aria-pressed", x === b)); });
  const remove = () => S.write(() => api.remove("pantry", { id: it.id }), (D) => { D.pantry = D.pantry.filter((x) => x.id !== it.id); });
  foot.querySelector("[data-save]").onclick = async () => {
    const name = body.querySelector("#pn").value.trim();
    if (!name) return;
    const patch = { name: cap(name), qty: body.querySelector("#pq").value.trim() || null, expires_on: body.querySelector("#pd").value || null, zone: m.zone };
    s.close();
    await S.write(() => api.update("pantry", { id: it.id }, patch), (D) => Object.assign(D.pantry.find((x) => x.id === it.id) || {}, patch));
  };
  foot.querySelector("[data-used]").onclick = async () => {
    s.close();
    await remove();
    await S.write(() => api.insert("shopping", withCategory({ name: it.name.slice(0, 80), qty: null })), (D) => D.shopping.unshift({ id: "tmp" + Date.now(), checked: false, added_by: S.meId(), created_at: new Date().toISOString(), ...withCategory({ name: it.name, qty: null }) }));
    toast(`${it.name} ajouté aux courses`);
  };
  foot.querySelector("[data-del]").onclick = async () => { s.close(); await remove(); toast("Retiré du stock"); };
}

function row(it) {
  const d = dlc(it);
  const r = el(html`<button class="li plain stock-row" style="text-align:left"><span class="se emo" aria-hidden="true">${foodEmoji(it.name) || "🥫"}</span><span class="grow"><span class="title">${it.name}</span>${it.qty ? html` <span class="c2 t-sub">${it.qty}</span>` : ""}</span>${it.needs_info ? html`<span class="dlc todo">À compléter</span>` : d ? html`<span class="dlc ${d.soon ? "soon" : ""}">${d.label}</span>` : html`<span class="dlc none">Ajouter la date</span>`}</button>`);
  r.onclick = () => (it.needs_info ? openTidy() : openItem(it));
  return swipeable(r, { label: "Retirer", onAction: () => S.write(() => api.remove("pantry", { id: it.id }), (D) => { D.pantry = D.pantry.filter((x) => x.id !== it.id); }) });
}

/* ---------- Recettes ---------- */
const ERRORS = {
  no_key: "L'assistant n'est pas encore branché : il manque la clé de l'IA côté serveur.",
  empty: "Ajoute au moins 3 produits au stock pour obtenir des idées.",
  limit: "Limite de 20 demandes par jour atteinte. Reviens demain.",
};
const addMissing = (list) => K.addToShopping(list);
// L'IA renvoie des ingrédients chiffrés ; les anciennes propositions n'avaient que des libellés.
const asIngredients = (r) => (r.ingredients || []).length ? K.normIngredients(r.ingredients) : K.normIngredients([...(r.uses || []), ...(r.missing || [])]);
const STAPLE = /^(sel|poivre|huile|eau)\b/i;
const toBuy = (r) => (r.ingredients || []).length ? r.ingredients.filter((i) => i.in_stock === false && !STAPLE.test(i.name || "")) : (r.missing || []);
// Point d'entrée commun des idées de recettes avec le stock : lance l'IA, ou renvoie vers le frigo s'il manque de quoi cuisiner.
export function recipeIdeas() {
  if (pantry().length >= 3) return openRecipes();
  location.hash = "#/cuisine";
  try { localStorage.setItem("tandem-cuisine", "frigo"); } catch { /* privé */ }
  toast("Ajoute au moins 3 produits à ton stock pour lancer les recettes");
}
export function ideasCard() {
  const n = pantry().length;
  const c = el(html`<button type="button" class="ideas-card" data-ideas>
    <span class="ideas-ic" aria-hidden="true">${ic("sparkle")}</span>
    <span class="ideas-tx"><b>Des idées avec ton frigo</b><span>${n >= 3 ? `On cuisine avec tes ${n} produits en stock.` : "Note 3 produits en stock pour lancer les idées."}</span></span>
    <span class="ideas-go" aria-hidden="true">${ic("right")}</span></button>`);
  c.onclick = recipeIdeas;
  return c;
}
export function openRecipes() {
  const body = el(html`<div>
    <p class="sr" role="status" aria-live="polite" data-live></p>
    <div data-out aria-busy="false"></div>
    <form class="add-row" novalidate style="margin-top:18px"><input class="input" name="wish" maxlength="80" placeholder="Une envie ? ex. plutôt léger" autocomplete="off" enterkeyhint="go" aria-label="Une envie"><button class="btn secondary" aria-label="Relancer">${ic("sparkle")}</button></form>
    <p class="t-note c2" style="margin:10px 4px 0">Propositions générées par une IA à partir de notre stock : vérifie les dates et les ingrédients avant de cuisiner.</p>
  </div>`);
  const s = openSheet({ className: "u-cuisine", title: "Idées de recettes", body, full: true, onClose: () => load && load.stop() });
  const out = body.querySelector("[data-out]");
  const live = body.querySelector("[data-live]");
  const say = (t) => { live.textContent = ""; setTimeout(() => { live.textContent = t; }, 60); };
  let seq = 0, load = null;
  async function run(wish) {
    const my = ++seq;
    out.setAttribute("aria-busy", "true");
    say("Recherche d'idées de recettes en cours.");
    if (load) load.stop();
    load = aiLoading({ mode: "recipes" });
    out.replaceChildren(load.el);
    try {
      const r = await api.recipes(wish || "");
      if (my !== seq) return;
      await load.finish(true);
      out.setAttribute("aria-busy", "false");
      if (r.off_topic) { drawOff(r.message); say(r.message || "Cette demande sort de la cuisine."); return; }
      draw(r.recipes || []);
      say(`${(r.recipes || []).length} idée${(r.recipes || []).length > 1 ? "s" : ""} de recettes disponible${(r.recipes || []).length > 1 ? "s" : ""}.`);
    } catch (e) {
      if (my !== seq) return;
      load.stop();
      out.setAttribute("aria-busy", "false");
      const msg = ERRORS[e.code] || "Le service ne répond pas. Réessaie dans un instant.";
      out.innerHTML = `<div class="card" style="text-align:center;padding:24px"><p class="t-head" style="margin:0 0 6px">Pas d'idées pour l'instant</p><p class="c2 t-sub" style="margin:0">${esc(msg)}</p></div>`;
      say(`Pas d'idées pour l'instant. ${msg}`);
    }
  }
  function drawOff(msg) {
    const c = el(html`<div class="card rise-in" style="text-align:center;padding:24px">
      <p class="t-head" style="margin:0 0 8px">${msg || "Moi, je suis fait pour le frigo et les casseroles, pas pour ça."}</p>
      <p class="c2 t-sub" style="margin:0 0 16px">Je m'occupe de cuisine et de stock, rien d'autre.</p>
      <button class="btn primary" type="button" data-again>Des idées avec mon stock</button></div>`);
    c.querySelector("[data-again]").onclick = () => { body.querySelector("[name=wish]").value = ""; run(""); };
    out.replaceChildren(c);
  }
  function chips(names, kind) {
    return html`<ul class="tagrow" aria-label="${kind === "ok" ? "Dans le stock" : "À acheter"}">${names.map((u) => {
      const e = foodEmoji(u);
      return html`<li class="tagc ${kind === "ok" ? "ok" : "warn"}"><span class="tagmark" aria-hidden="true">${ic(kind === "ok" ? "check" : "plus", "xs")}</span>${e ? html`<span class="tagemo" aria-hidden="true">${e}</span>` : ""}<span>${u}</span></li>`;
    })}</ul>`;
  }
  function draw(list) {
    out.replaceChildren(...list.map((r, i) => {
      const uses = r.uses || [], missing = r.missing || [], steps = r.steps || [];
      const emoji = r.emoji || dishEmoji(r.title);
      const q = r.image_query || r.title;
      const card = el(html`<article class="card recipe" style="margin-bottom:12px" aria-labelledby="rt${i}">
        <header class="r-hero">
          <span class="r-dish" aria-hidden="true">${emoji}</span>
          <div class="grow"><h3 class="t-head" id="rt${i}" style="margin:0">${r.title}</h3>
            <div class="r-meta"><span class="rpill">${ic("clock", "xs")} <span>${r.minutes} min</span></span>${r.servings ? html`<span class="rpill"><span>${r.servings} portion${r.servings > 1 ? "s" : ""}</span></span>` : ""}<a class="rpill rlink" href="${imageSearchUrl(q)}" target="_blank" rel="noopener noreferrer" aria-label="Voir des photos : ${r.title} (nouvel onglet)">Photos <span aria-hidden="true">↗</span></a></div>
          </div>
        </header>
        ${uses.length ? html`<p class="r-lab">Dans notre stock</p>${chips(uses, "ok")}` : ""}
        ${missing.length ? html`<p class="r-lab">À acheter</p>${chips(missing, "warn")}` : html`<p class="r-lab r-all">Rien à acheter</p>`}
        <details><summary>Voir les étapes <span class="c2">(${steps.length})</span></summary><ol class="rsteps">${steps.map((st) => html`<li>${st}</li>`)}</ol>${r.tip ? html`<p class="r-tip"><b>Astuce.</b> ${r.tip}</p>` : ""}</details>
        <div class="r-actions">
          ${missing.length ? html`<button class="btn secondary small" data-shop aria-label="Ajouter les ingrédients manquants aux courses">${ic("basket", "sm")} Courses</button>` : ""}<button class="btn secondary small" data-keep aria-pressed="false">${ic("heart", "sm")} <span>Garder</span></button><button class="btn primary small" data-cook>Ce soir</button>
        </div>
      </article>`);
      card.querySelector("[data-shop]")?.addEventListener("click", async (ev) => { ev.currentTarget.disabled = true; await addMissing(toBuy(r)); toast("Ajouté aux courses"); });
      card.querySelector("[data-cook]").onclick = async (ev) => {
        ev.currentTarget.disabled = true;
        const meal = await K.insertMeal({ title: r.title, source: "maison", day: S.iso(new Date()), slot: "soir", cook_id: null, together: false, ingredients: asIngredients(r), recipe_id: saved?.id || null });
        toast("Au menu de ce soir");
        if (meal) setTimeout(() => openCookQuick(meal), 450);
      };
      let saved = K.recipeByTitle(r.title);
      const keep = card.querySelector("[data-keep]");
      const paintKeep = () => { keep.setAttribute("aria-pressed", !!saved); keep.classList.toggle("on", !!saved); keep.querySelector("span").textContent = saved ? "Gardée" : "Garder"; };
      paintKeep();
      keep.onclick = async () => {
        keep.disabled = true;
        if (saved && !String(saved.id).startsWith("tmp")) { await K.deleteRecipe(saved.id); saved = null; toast("Retirée de nos recettes"); }
        else if (!saved) { saved = await K.saveRecipe({ title: r.title, emoji: r.emoji, image_query: r.image_query, source: "ia", servings: r.servings, minutes: r.minutes, ingredients: asIngredients(r), steps: r.steps, tip: r.tip }); toast("Recette gardée dans nos recettes"); }
        keep.disabled = false; paintKeep();
      };
      card.style.animationDelay = `${i * 70}ms`;
      card.classList.add("rise-in");
      return card;
    }));
  }
  body.querySelector("form").onsubmit = (e) => { e.preventDefault(); run(e.target.wish.value.trim()); };
  run("");
  return s;
}

/* ---------- Écran ---------- */
export function renderFrigo() {
  const all = pantry();
  const soon = all.filter((x) => { const d = daysLeft(x.expires_on); return d != null && d <= 2; });
  const todo = pending();
  const block = el(html`<div>
    ${todo.length ? html`<button class="li tidy-card" data-tidy>${ic("basket", "sm")}<span class="grow"><span class="title">${todo.length} produit${todo.length > 1 ? "s" : ""} à ranger</span><span class="t-note c2" style="display:block">Quantité, rangement et date limite à compléter</span></span><span class="dlc todo">Compléter</span></button>` : ""}
    ${soon.length ? html`<div class="banner soon" style="margin:0 0 14px">${ic("clock", "sm")}<span>À consommer vite : ${soon.slice(0, 3).map((x) => x.name.toLowerCase().replace(/\s*\(.*\)/, "")).join(", ")}${soon.length > 3 ? ", etc." : ""}.</span></div>` : ""}
    <form class="add-row" novalidate><input class="input" name="item" placeholder="Ajouter au stock, ex. 6 œufs" autocomplete="off" enterkeyhint="send" aria-label="Ajouter au stock"><button class="btn primary" aria-label="Ajouter au stock">${ic("plus")}</button><span class="sr" role="status" aria-live="polite" data-added></span></form>
    <div class="scan-row">${raw(photoBtn(`${ic("camera", "sm").s} Scanner des produits ou une date`, "btn ghost block scan-btn"))}</div>
    <div class="zone-pick" role="group" aria-label="Ajouter dans"><span class="zp-l" aria-hidden="true">Ajouter dans :</span>${ZONES.map((z) => html`<button type="button" class="chip" data-z="${z.id}" aria-pressed="${z.id === addZone}">${z.label}</button>`)}</div>
    <div class="suggest" data-sug></div>
    ${all.length ? "" : html`<section class="card empty-state" style="margin-top:16px"><div class="es-disc" aria-hidden="true">🧊</div><p class="es-t">Le stock est vide</p><p class="es-s">Note ce qu'il y a dans le frigo et le placard : l'assistant s'en sert pour proposer des recettes.</p></section>`}
    <div data-zones></div>
  </div>`);
  const zonesEl = block.querySelector("[data-zones]");
  const drawZones = () => {
    const cur = pantry();
    zonesEl.replaceChildren();
    for (const z of ZONES) {
      const items = cur.filter((x) => (x.zone || "frigo") === z.id);
      if (!items.length) continue;
      const sec = el(html`<section><h2 class="section-title t-cap c2 upper">${z.label} <span>${items.length}</span></h2><div class="list"></div></section>`);
      items.slice().sort((a, b) => (b.needs_info ? 1 : 0) - (a.needs_info ? 1 : 0) || (a.expires_on || "9999").localeCompare(b.expires_on || "9999")).forEach((it) => sec.querySelector(".list").append(row(it)));
      zonesEl.append(sec);
    }
  };
  drawZones();
  const form = block.querySelector("form");
  const input = form.item;
  const syncAdd = bindAddField(form, { label: "Ajouter au stock" });
  block.querySelectorAll("[data-z]").forEach((b) => b.onclick = () => { addZone = b.dataset.z; block.querySelectorAll("[data-z]").forEach((x) => x.setAttribute("aria-pressed", x === b)); });
  const drawSug = () => {
    syncAdd();
    const have = new Set(all.map((x) => x.name.toLowerCase()));
    const p = input.value.trim().toLowerCase();
    const sug = QUICK.filter((n) => !have.has(n.toLowerCase()) && (!p || n.toLowerCase().startsWith(p))).slice(0, 7);
    block.querySelector("[data-sug]").innerHTML = sug.map((n) => `<button type="button" class="chip" data-s="${esc(n)}">${esc(n)}</button>`).join("");
    block.querySelectorAll("[data-s]").forEach((b) => b.onclick = async () => { input.value = ""; await addPantry(b.dataset.s, addZone); drawZones(); drawSug(); });
  };
  input.addEventListener("input", drawSug);
  drawSug();
  form.onsubmit = async (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) return; input.value = ""; await addPantry(v, addZone); drawZones(); drawSug(); };
  const scanIn = block.querySelector(".scan-row [data-scan]");
  scanIn.multiple = true;
  scanIn.onchange = (ev) => { const fs = [...ev.target.files].slice(0, 6); ev.target.value = ""; if (fs.length) openScan(fs, addZone, () => { drawZones(); drawSug(); }); };
  block.querySelector("[data-tidy]")?.addEventListener("click", () => openTidy());
  return block;
}
