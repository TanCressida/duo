// Frigo et placard : ce qu'il y a en stock, et des idées de recettes en un geste.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, raw, openSheet, toast, swipeable, esc, fmt } from "../ui.js";
import { artFridge } from "../art.js";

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

async function addPantry(text, zone) {
  const { qty, name } = parseItem(text);
  if (!name) return;
  const row = { name: cap(name).slice(0, 80), qty, zone };
  await S.write(() => api.insert("pantry", row), (D) => { (D.pantry ||= []).unshift({ id: "tmp" + Date.now(), added_by: S.meId(), created_at: new Date().toISOString(), expires_on: null, ...row }); });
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
  const s = openSheet({ title: "Produit", body, foot });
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
    await S.write(() => api.insert("shopping", { name: it.name.slice(0, 80), qty: null }), (D) => D.shopping.unshift({ id: "tmp" + Date.now(), checked: false, added_by: S.meId(), created_at: new Date().toISOString(), name: it.name, qty: null }));
    toast(`${it.name} ajouté aux courses`);
  };
  foot.querySelector("[data-del]").onclick = async () => { s.close(); await remove(); toast("Retiré du stock"); };
}

function row(it) {
  const d = dlc(it);
  const r = el(html`<button class="li plain stock-row" style="text-align:left"><span class="grow"><span class="title">${it.name}</span>${it.qty ? html` <span class="c2 t-sub">${it.qty}</span>` : ""}</span>${d ? html`<span class="dlc ${d.soon ? "soon" : ""}">${d.label}</span>` : ""}</button>`);
  r.onclick = () => openItem(it);
  return swipeable(r, { label: "Retirer", onAction: () => S.write(() => api.remove("pantry", { id: it.id }), (D) => { D.pantry = D.pantry.filter((x) => x.id !== it.id); }) });
}

/* ---------- Recettes ---------- */
const ERRORS = {
  no_key: "L'assistant n'est pas encore branché : il manque la clé de l'IA côté serveur.",
  empty: "Ajoute au moins 3 produits au stock pour obtenir des idées.",
  limit: "Limite de 20 demandes par jour atteinte. Reviens demain.",
};
async function addMissing(list) {
  const rows = list.map((n) => ({ name: cap(n).slice(0, 80), qty: null }));
  await S.write(() => api.insert("shopping", rows), (D) => D.shopping.unshift(...rows.map((r, i) => ({ id: "tmp" + i + Date.now(), checked: false, added_by: S.meId(), created_at: new Date().toISOString(), ...r }))));
}
export function openRecipes() {
  const body = el(html`<div>
    <div data-out></div>
    <form class="add-row" novalidate style="margin-top:18px"><input class="input" name="wish" maxlength="80" placeholder="Une envie ? ex. plutôt léger" autocomplete="off" enterkeyhint="go" aria-label="Une envie"><button class="btn secondary" aria-label="Relancer">${ic("sparkle")}</button></form>
    <p class="t-note c2" style="margin:10px 4px 0">Propositions générées par une IA à partir de votre stock : vérifiez les dates et les ingrédients avant de cuisiner.</p>
  </div>`);
  const s = openSheet({ title: "Idées de recettes", body, full: true });
  const out = body.querySelector("[data-out]");
  let seq = 0;
  async function run(wish) {
    const my = ++seq;
    out.innerHTML = [0, 1, 2].map(() => `<div class="card skeleton" style="margin-bottom:12px"><i></i><i></i><i style="width:60%"></i></div>`).join("");
    try {
      const r = await api.recipes(wish || "");
      if (my !== seq) return;
      draw(r.recipes || []);
    } catch (e) {
      if (my !== seq) return;
      out.innerHTML = `<div class="card" style="text-align:center;padding:24px"><p class="t-head" style="margin:0 0 6px">Pas d'idées pour l'instant</p><p class="c2 t-sub" style="margin:0">${esc(ERRORS[e.code] || "Le service ne répond pas. Réessaie dans un instant.")}</p></div>`;
    }
  }
  function draw(list) {
    out.replaceChildren(...list.map((r, i) => {
      const card = el(html`<article class="card recipe" style="margin-bottom:12px">
        <div class="row" style="align-items:baseline"><h3 class="t-head grow" style="margin:0">${r.title}</h3><span class="c2 t-sub num">${r.minutes} min</span></div>
        <div class="tagrow">${r.uses.map((u) => html`<span class="tagc ok">${u}</span>`)}${r.missing.map((u) => html`<span class="tagc warn">${ic("plus", "xs")} ${u}</span>`)}</div>
        <details><summary>Voir les étapes</summary><ol class="steps">${r.steps.map((st) => html`<li>${st}</li>`)}</ol>${r.tip ? html`<p class="t-note c2" style="margin:6px 0 0">${r.tip}</p>` : ""}</details>
        <div class="row" style="margin-top:12px;gap:8px">${r.missing.length ? html`<button class="btn secondary small" data-shop>${ic("basket", "sm")} Aux courses</button>` : ""}<button class="btn primary small" data-cook>Ce soir</button></div>
      </article>`);
      card.querySelector("[data-shop]")?.addEventListener("click", async (ev) => { ev.currentTarget.disabled = true; await addMissing(r.missing); toast("Ajouté aux courses"); });
      card.querySelector("[data-cook]").onclick = async (ev) => {
        ev.currentTarget.disabled = true;
        const row = { title: r.title, source: "maison", day: S.iso(new Date()), cook_id: S.meId(), together: false, box_month: null };
        await S.write(() => api.insert("meals", row), (D) => D.meals.unshift({ id: "tmp" + Date.now(), ...row }));
        toast("Au menu de ce soir");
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
  const block = el(html`<div>
    <form class="add-row" novalidate><input class="input" name="item" placeholder="Ajouter au stock, ex. 6 œufs" autocomplete="off" enterkeyhint="enter" aria-label="Ajouter au stock"><button class="btn primary" aria-label="Ajouter">${ic("plus")}</button></form>
    <div class="seg flat" data-zone role="group" aria-label="Rangé dans" style="margin-top:6px">${ZONES.map((z) => html`<button type="button" data-z="${z.id}" aria-pressed="${z.id === addZone}">${z.label}</button>`)}</div>
    <div class="suggest" data-sug></div>
    ${all.length >= 3 ? html`<button class="btn secondary block ai-btn" data-ai>${ic("sparkle", "sm")} Idées de recettes avec mon stock</button>` : ""}
    ${soon.length ? html`<div class="banner" style="margin-top:14px">${ic("clock", "sm")}<span>À consommer vite : ${soon.slice(0, 3).map((x) => x.name.toLowerCase().replace(/\s*\(.*\)/, "")).join(", ")}${soon.length > 3 ? ", etc." : ""}.</span></div>` : ""}
    ${all.length ? "" : html`<section class="card" style="text-align:center;margin-top:16px;padding:20px"><div class="art-wrap">${raw(artFridge())}</div><p class="t-head" style="margin:12px 0 4px">Le stock est vide</p><p class="c2 t-sub" style="margin:0">Notez ce qu'il y a dans le frigo et le placard : l'assistant s'en sert pour proposer des recettes.</p></section>`}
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
      items.slice().sort((a, b) => (a.expires_on || "9999").localeCompare(b.expires_on || "9999")).forEach((it) => sec.querySelector(".list").append(row(it)));
      zonesEl.append(sec);
    }
  };
  drawZones();
  const form = block.querySelector("form");
  const input = form.item;
  block.querySelectorAll("[data-z]").forEach((b) => b.onclick = () => { addZone = b.dataset.z; block.querySelectorAll("[data-z]").forEach((x) => x.setAttribute("aria-pressed", x === b)); });
  const drawSug = () => {
    const have = new Set(all.map((x) => x.name.toLowerCase()));
    const p = input.value.trim().toLowerCase();
    const sug = QUICK.filter((n) => !have.has(n.toLowerCase()) && (!p || n.toLowerCase().startsWith(p))).slice(0, 7);
    block.querySelector("[data-sug]").innerHTML = sug.map((n) => `<button type="button" class="chip" data-s="${esc(n)}">${esc(n)}</button>`).join("");
    block.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => { addPantry(b.dataset.s, addZone); input.value = ""; input.focus(); drawZones(); drawSug(); });
  };
  input.addEventListener("input", drawSug);
  drawSug();
  form.onsubmit = (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) return; input.value = ""; addPantry(v, addZone); input.focus(); drawZones(); drawSug(); };
  block.querySelector("[data-ai]")?.addEventListener("click", () => openRecipes());
  return block;
}
