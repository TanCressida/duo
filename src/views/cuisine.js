// Cuisine : liste de courses partagée et repas (box HelloFresh du mois, plats maison).
import { api } from "../api.js";
import * as S from "../store.js";
import { photoDot } from "../avatar.js";
import { el, html, ic, ico, fmt, openSheet, toast, swipeable, esc, raw } from "../ui.js";
import { artBasket, artTable } from "../art.js";
import { renderFrigo, openRecipes, pantry, pending, boughtRow, openTidy } from "./frigo.js";
import { renderMeals, boxCardVisible, openBoxSheet, openMealSheet, resetMealsScroll } from "./meals.js";
import { renderRecipes } from "./recipes.js";
import { openDictate } from "./dictate.js";
import { bindAddField } from "../addField.js";
import { CATEGORIES, categoryOf, isStock } from "../categories.js";
import { withCategory, setCategory, effectiveCategory, scheduleAI, runAI, ai, onAIState, classifiable, hasAIMarks } from "../shopcat.js";

// Réexportés : l'accueil, la recherche et la semaine s'appuient sur ces noms.
export { boxCardVisible, openBoxSheet, openMealSheet };

let segment = localStorage.getItem("tandem-cuisine") || "courses";

/* ---------- Courses ---------- */
function parseItem(text) {
  const m = text.trim().match(/^(\d+(?:[.,]\d+)?\s*(?:kg|g|l|cl|ml|x)?)\s+(.+)$/i);
  if (m) return { qty: m[1].replace(/\s+/g, " "), name: m[2].trim() };
  return { qty: null, name: text.trim() };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

async function addItem(text) {
  const { qty, name } = parseItem(text);
  if (!name) return;
  const row = withCategory({ name: cap(name).slice(0, 80), qty });
  await S.write(() => api.insert("shopping", row), (D) => D.shopping.unshift({ id: "tmp" + Date.now(), checked: false, added_by: S.meId(), created_at: new Date().toISOString(), ...row }));
  scheduleAI();
}
async function toggleItem(it) {
  const checked = !it.checked;
  const bought = checked && isStock(effectiveCategory(it)) && !pantry().some((p) => p.from_shopping === it.id) ? boughtRow(it) : null;
  await S.write(async () => {
    await api.update("shopping", { id: it.id }, { checked, checked_by: checked ? S.meId() : null, checked_at: checked ? new Date().toISOString() : null });
    // Acheté : le produit part au frigo, à compléter. Remis dans la liste : on retire ce qui n'a pas encore été complété.
    if (bought) await api.insert("pantry", bought);
    if (!checked) await api.remove("pantry", { from_shopping: it.id, needs_info: true });
  }, (D) => {
    Object.assign(D.shopping.find((x) => x.id === it.id) || {}, { checked, checked_by: checked ? S.meId() : null });
    if (bought) (D.pantry ||= []).unshift({ id: "tmp" + Date.now(), added_by: S.meId(), created_at: new Date().toISOString(), ...bought });
    if (!checked) D.pantry = (D.pantry || []).filter((p) => !(p.from_shopping === it.id && p.needs_info));
  });
  if (bought) toast(`${it.name} ajouté au frigo, à compléter`);
}
function suggestions(prefix, current) {
  const counts = new Map();
  for (const it of S.D().shopping) { const k = it.name; counts.set(k, (counts.get(k) || 0) + 1); }
  const inList = new Set(current.map((x) => x.name.toLowerCase()));
  return [...counts.entries()].filter(([n]) => !inList.has(n.toLowerCase()) && (!prefix || n.toLowerCase().startsWith(prefix.toLowerCase()))).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n);
}

function itemRow(it, { flat = false } = {}) {
  const cat = flat && !it.checked ? categoryOf(effectiveCategory(it)) : null;
  const row = el(html`<div class="entry ${it.checked ? "done" : ""}">
    <button class="tick ${it.checked ? "on" : ""}" aria-label="${it.checked ? "Remettre dans la liste" : "Acheté"}" aria-pressed="${it.checked}"><i>${ic("check", "xs")}</i></button>
    <div class="grow"><span class="title">${it.name}</span>${it.qty ? html` <span class="c2 t-sub">${it.qty}</span>` : ""}${!it.checked && it.category_source === "ia" ? html`<span class="ai-mark" role="img" aria-label="Classé par l'IA">${ic("sparkle", "xs")}</span>` : ""}
      ${it.checked ? html`<span class="meta">${it.checked_by ? html`${photoDot(it.checked_by, "meta-av")}${`Par ${S.nameOf(it.checked_by, { self: "toi" })}, `}` : ""}${isStock(effectiveCategory(it)) ? "rangé au frigo" : "dans le panier"}</span>` : ""}
      ${cat ? html`<span class="meta"><span aria-hidden="true">${cat.emoji}</span> ${cat.label}</span>` : ""}</div>
  </div>`);
  row.querySelector(".tick").onclick = (e) => { e.stopPropagation(); row.querySelector(".tick").classList.toggle("on"); row.classList.add("leaving"); setTimeout(() => toggleItem(it), 280); };
  if (!it.checked) {
    const main = row.querySelector(".grow");
    main.setAttribute("role", "button"); main.tabIndex = 0;
    main.setAttribute("aria-label", `Modifier ${it.name}`);
    row.addEventListener("click", (e) => { if (!e.target.closest(".tick")) openItemSheet(it); });
    main.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openItemSheet(it); } });
  }
  return swipeable(row, { label: "Supprimer", onAction: () => S.write(() => api.remove("shopping", { id: it.id }), (D) => { D.shopping = D.shopping.filter((x) => x.id !== it.id); }) });
}

// Feuille d'un article : nom, quantité et rayon. Choisir un rayon crée une règle : le même article y retournera tout seul.
function openItemSheet(it) {
  const m = { cat: effectiveCategory(it) };
  const body = el(html`<div>
    <form class="stack" novalidate>
      <div class="row" style="gap:10px"><input class="input" id="sn" value="${it.name}" maxlength="80" aria-label="Nom de l'article" style="flex:1"><input class="input" id="sq" value="${it.qty || ""}" maxlength="30" placeholder="Qté" aria-label="Quantité" style="width:92px"></div>
      <h3 class="t-cap c2 upper" style="margin:14px 4px 8px">Rayon</h3>
      <div class="chips cat-chips" role="group" aria-label="Rayon">${CATEGORIES.map((c) => html`<button type="button" class="chip" data-c="${c.key}" aria-pressed="${c.key === m.cat}"><span aria-hidden="true">${c.emoji}</span> ${c.label}</button>`)}</div>
      <p class="c2 t-sub" style="margin:10px 4px 0">${it.category_source === "ia" ? "Classé par l'IA. " : ""}Ton choix est retenu pour la prochaine fois.</p>
    </form>
  </div>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-save>Enregistrer</button><button class="btn ghost danger block" data-del>Supprimer de la liste</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Article", body, foot });
  body.querySelectorAll("[data-c]").forEach((b) => b.onclick = () => { m.cat = b.dataset.c; body.querySelectorAll("[data-c]").forEach((x) => x.setAttribute("aria-pressed", x === b)); });
  foot.querySelector("[data-save]").onclick = async () => {
    const name = body.querySelector("#sn").value.trim();
    if (!name) return;
    const patch = { name: cap(name).slice(0, 80), qty: body.querySelector("#sq").value.trim() || null };
    s.close();
    await S.write(() => api.update("shopping", { id: it.id }, patch), (D) => Object.assign(D.shopping.find((x) => x.id === it.id) || {}, patch));
    if (m.cat && m.cat !== effectiveCategory(it)) await setCategory({ ...it, ...patch }, m.cat);
  };
  foot.querySelector("[data-del]").onclick = async () => { s.close(); await S.write(() => api.remove("shopping", { id: it.id }), (D) => { D.shopping = D.shopping.filter((x) => x.id !== it.id); }); };
}

function openHistory() {
  const old = S.D().shopping.filter((x) => x.archived_at);
  const byDay = new Map();
  for (const it of old) { const k = it.archived_at.slice(0, 10); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(it); }
  const body = el(html`<div>${byDay.size ? [...byDay.entries()].slice(0, 12).map(([d, items]) => html`<h3 class="t-cap c2 upper" style="margin:16px 4px 8px">${fmt.dateLong(S.parseISO(d))}</h3>
    <div class="chips">${items.map((it) => html`<button class="chip" data-n="${it.name}">${ic("plus", "xs")} ${it.name}</button>`)}</div>`) : html`<div class="empty-state flat"><div class="es-disc sm" aria-hidden="true">🧾</div><p class="es-s">Les courses terminées apparaîtront ici. Un tap remet un article dans la liste.</p></div>`}</div>`);
  openSheet({ className: "u-cuisine", title: "Historique des courses", body });
  body.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => { addItem(b.dataset.n); b.disabled = true; b.style.opacity = ".4"; toast(`${b.dataset.n} remis dans la liste`); });
}

let redrawShop = null;
let shopView = localStorage.getItem("tandem-shop-view") === "ajout" ? "ajout" : "rayon";

// La liste « À acheter » : par rayon dans l'ordre du magasin, ou à plat dans l'ordre d'ajout.
function drawTodo(host, todo) {
  host.replaceChildren();
  const groups = new Map();
  for (const it of todo) {
    const k = effectiveCategory(it) || "_";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const onlyUnsorted = groups.size === 1 && groups.has("_");
  if (shopView === "ajout" || onlyUnsorted) {
    const list = el('<div class="list"></div>');
    todo.forEach((it) => list.append(itemRow(it, { flat: shopView === "ajout" })));
    host.append(list);
    return;
  }
  const order = [...CATEGORIES.map((c) => c.key), "_"].filter((k) => groups.has(k));
  for (const k of order) {
    const c = categoryOf(k) || { emoji: "✦", label: "À classer", tint: "#6B7280" };
    const items = groups.get(k);
    const sec = el(html`<section class="shop-group" aria-label="${c.label}">
      <h3 class="shop-cat" style="--ct:${c.tint}"><span class="e" aria-hidden="true">${c.emoji}</span><span>${c.label}</span><span class="n">${items.length}</span></h3>
      <div class="list"></div></section>`);
    items.forEach((it) => sec.querySelector(".list").append(itemRow(it)));
    host.append(sec);
  }
}

// Indicateur du tri par l'IA : discret au repos, animé pendant le classement.
function paintAI(root = document) {
  const SPARK = ic("sparkle", "xs").s;
  const host = root.querySelector("[data-ai]");
  if (!host) return;
  const btn = root.querySelector("[data-sort]");
  if (btn) btn.disabled = ai.busy;
  let h = "";
  if (ai.busy) h = `<span class="ai-spark twinkle" aria-hidden="true">${SPARK}</span><span>L'IA range la liste…</span><i class="ai-bar" aria-hidden="true"></i>`;
  else if (ai.error === "limit") h = `<span class="ai-spark" aria-hidden="true">${SPARK}</span><span>Le tri par l'IA a atteint sa limite du jour. Le classement par mots-clés reste actif.</span>`;
  else if (ai.error) h = `<span class="ai-spark" aria-hidden="true">${SPARK}</span><span>Le tri par l'IA n'a pas abouti.</span><button type="button" class="retry" data-retry>Réessayer</button>`;
  else if (hasAIMarks()) h = `<span class="ai-spark" aria-hidden="true">${SPARK}</span><span>Trié par l'IA. Touche un article pour changer son rayon.</span>`;
  host.innerHTML = h;
  host.querySelector("[data-retry]")?.addEventListener("click", () => runAI({ force: classifiable(false).length === 0 }));
}

/* ---------- Écran ---------- */
function cuisineSub() {
  const D = S.D();
  const toBuy = (D.shopping || []).filter((x) => !x.checked && !x.archived_at).length;
  if (segment === "courses") return toBuy ? `${toBuy} article${toBuy > 1 ? "s" : ""} à acheter` : "Liste vide";
  if (segment === "frigo") { const n = pantry().length; return n ? `${n} produit${n > 1 ? "s" : ""} en stock` : "Stock vide"; }
  if (segment === "repas") return "Ce qu'on mange cette semaine";
  return "Ce que tu cuisines, à portée de main";
}
export function renderCuisine(opts = {}) {
  const D = S.D();
  if (opts.fresh) resetMealsScroll();
  document.documentElement.dataset.cseg = segment;
  const view = el(html`<main class="screen">
    <header class="head"><div><h1 class="t-large"><span class="pastille lg emo-p" aria-hidden="true"><span class="emo">🍳</span></span>Cuisine</h1><p class="sub c2 t-sub" style="margin:2px 0 0">${cuisineSub()}</p></div>
      ${segment === "courses" ? html`<button class="icon-btn" data-hist aria-label="Historique">${ic("history")}</button>` : ""}</header>
    <div class="seg" role="group" aria-label="Section" style="margin-bottom:18px">
      <button data-seg="courses" aria-pressed="${segment === "courses"}">Courses</button>
      <button data-seg="frigo" aria-pressed="${segment === "frigo"}">Frigo${pending().length ? html` <span class="count">${pending().length}</span>` : ""}</button>
      <button data-seg="repas" aria-pressed="${segment === "repas"}">Repas</button>
      <button data-seg="recettes" aria-pressed="${segment === "recettes"}">Recettes</button>
    </div>
    <div data-body></div>
  </main>`);
  view.querySelectorAll("[data-seg]").forEach((b) => b.onclick = () => {
    segment = b.dataset.seg; localStorage.setItem("tandem-cuisine", segment);
    resetMealsScroll();
    document.getElementById("app").replaceChildren(renderCuisine());
  });
  view.querySelector("[data-hist]")?.addEventListener("click", openHistory);
  view.querySelector("[data-addmeal]")?.addEventListener("click", () => openMealSheet(null));
  const bodyEl = view.querySelector("[data-body]");
  if (segment === "courses") {
    const live = D.shopping.filter((x) => !x.archived_at);
    const todo = live.filter((x) => !x.checked);
    const cart = live.filter((x) => x.checked);
    const block = el(html`<div>
      <form class="add-row" novalidate><span class="add-field"><input class="input" name="item" placeholder="Ajouter un article, ex. 2 lait" autocomplete="off" enterkeyhint="send" aria-label="Ajouter un article"><button type="button" class="mic-mini" data-mic aria-label="Dicter ou coller une liste">${ic("mic")}</button></span><button class="btn primary" aria-label="Ajouter">${ic("plus")}</button><span class="sr" role="status" aria-live="polite" data-added></span></form>
      <div class="suggest" data-sug></div>
      ${todo.length ? html`<h2 class="section-title t-cap c2 upper">À acheter <span>${todo.length}</span></h2>
      <div class="shop-tools">
        <div class="ai-line" data-ai role="status" aria-live="polite"></div>
        <div class="shop-bar">
          <div class="seg flat" role="group" aria-label="Affichage de la liste"><button data-v="rayon" aria-pressed="${shopView === "rayon"}">Par rayon</button><button data-v="ajout" aria-pressed="${shopView === "ajout"}">Par ajout</button></div>
          <button class="btn secondary small sort-btn" data-sort aria-label="Trier la liste avec l'IA">${ic("sparkle", "xs")} Trier avec l'IA</button>
        </div>
      </div>` : html`<section class="card empty-state" style="margin-top:16px"><div class="es-disc" aria-hidden="true">🧺</div><p class="es-t">La liste est vide</p><p class="es-s">Tape un article, il apparaît chez vous deux.</p><button type="button" class="btn secondary" data-mic2>${ic("mic", "sm")} Dicter une liste</button></section>`}
      <div data-todo ${todo.length ? "" : "hidden"}></div>
      ${cart.length ? html`<h2 class="section-title t-cap c2 upper">Dans le panier <span>${cart.length}</span></h2><div class="list" data-cart></div>
        <button class="btn primary block" data-finish style="margin-top:14px">${ic("basket", "sm")} Terminer les courses</button>` : ""}
    </div>`);
    drawTodo(block.querySelector("[data-todo]"), todo);
    cart.forEach((it) => block.querySelector("[data-cart]").append(itemRow(it)));
    block.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => {
      shopView = b.dataset.v; localStorage.setItem("tandem-shop-view", shopView);
      block.querySelectorAll("[data-v]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      drawTodo(block.querySelector("[data-todo]"), todo);
    });
    block.querySelector("[data-sort]")?.addEventListener("click", () => { if (!classifiable(true).length) return toast("Rien à trier"); runAI({ force: true }); });
    // Mise à jour sur place : l'écran n'est pas remplacé tant que le clavier est ouvert, mais la liste doit suivre les ajouts et le tri de l'IA.
    const redraw = () => {
      const host = block.querySelector("[data-todo]");
      if (!host || !host.isConnected) return;
      const now = S.D().shopping.filter((x) => !x.archived_at && !x.checked);
      if (!now.length || !block.querySelector(".shop-tools")) return; // liste vide ou sans outils : le rendu complet s'en charge à la sortie du champ
      host.hidden = false;
      drawTodo(host, now);
      const n = block.querySelector(".section-title span");
      if (n) n.textContent = now.length;
    };
    redrawShop = redraw;
    onAIState(() => { paintAI(); if (!ai.busy) redraw(); });
    paintAI(block);
    if (!ai.busy && !ai.error && classifiable(false).length) scheduleAI(1500);
    const form = block.querySelector("form");
    form.querySelector("[data-mic]").onclick = () => openDictate({ auto: true });
    block.querySelector("[data-mic2]")?.addEventListener("click", () => openDictate({ auto: true }));
    const input = form.item;
    const syncAdd = bindAddField(form, { label: "Ajouter" });
    const drawSug = () => {
      syncAdd();
      const sug = suggestions(input.value.trim(), S.D().shopping.filter((x) => !x.archived_at));
      block.querySelector("[data-sug]").innerHTML = sug.map((n) => `<button type="button" class="chip" data-s="${esc(n)}">${esc(n)}</button>`).join("");
      block.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => { addItem(b.dataset.s); input.value = ""; input.focus(); drawSug(); });
    };
    input.addEventListener("input", drawSug);
    drawSug();
    form.onsubmit = (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      input.value = "";
      const added = addItem(v);
      redraw();
      added.then(redraw);
      input.focus(); // garde le clavier ouvert pour enchaîner
      drawSug();
    };
    block.querySelector("[data-finish]")?.addEventListener("click", async () => {
      const ids = cart.map((x) => x.id);
      const at = new Date().toISOString();
      await S.write(async () => { for (const id of ids) await api.update("shopping", { id }, { archived_at: at }); },
        (DD) => DD.shopping.forEach((x) => { if (ids.includes(x.id)) x.archived_at = at; }));
      toast("Courses terminées, rangées dans l'historique");
      if (pending().length) setTimeout(openTidy, 350);
    });
    bodyEl.append(block);
  } else if (segment === "frigo") {
    bodyEl.append(renderFrigo());
  } else if (segment === "recettes") {
    bodyEl.append(renderRecipes());
  } else {
    bodyEl.append(renderMeals());
  }
  return view;
}
