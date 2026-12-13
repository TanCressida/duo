// Répertoire de recettes du foyer : cartes, notes en étoiles, fiche, saisie manuelle, lecture d'une carte HelloFresh par photo.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, raw, esc, fmt, openSheet, toast, confirmSheet } from "../ui.js";
import { artTable } from "../art.js";
import { foodEmoji, dishEmoji, imageSearchUrl } from "../food.js";
import { aiLoading } from "./aiLoading.js";
import * as K from "../kitchen.js";
import { cookChoice } from "./cook.js";
import { ideasCard } from "./frigo.js";

const FILTERS = [["all", "Tout"], ["fav", "Favoris"], ["quick", "Rapide"], ["doable", "Tout au frigo"], ["new", "À tester"]];
const SORTS = [["recent", "Récentes"], ["rated", "Mieux notées"], ["cooked", "Plus cuisinées"]];
let filter = "all", sort = "recent", query = "";

/* ---------- Petits composants ---------- */
export function heartsStatic(n) {
  const M = K.RATING_MAX, v = Math.max(0, Math.min(M, Number(n) || 0));
  return html`<span class="hearts" role="img" aria-label="${v ? `Note : ${v} sur ${M}, ${K.RATING_LABELS[v]}` : "Pas encore notée"}">${Array.from({ length: M }, (_, i) => i + 1).map((i) => html`<i class="${i <= v ? "on" : ""}" aria-hidden="true">${ic("star", "xs")}</i>`)}</span>`;
}
// Note en 4 étoiles, sans point milieu : groupe de boutons radio, un nouveau tap sur la note actuelle la retire. Le libellé suit la note.
export function ratingControl(value, onChange, label = "Note de la recette") {
  const M = K.RATING_MAX;
  const wrap = el(html`<div class="rating-wrap"><div class="rating" role="radiogroup" aria-label="${label}">${Array.from({ length: M }, (_, i) => i + 1).map((n) => html`<button type="button" class="heart" role="radio" data-n="${n}" aria-checked="false" aria-label="${n} étoile${n > 1 ? "s" : ""} sur ${M}, ${K.RATING_LABELS[n]}">${ic("star")}</button>`)}</div><span class="rate-lab" aria-hidden="true"></span></div>`);
  let v = Math.min(M, Number(value) || 0);
  const paint = () => {
    wrap.querySelectorAll(".heart").forEach((b) => {
      const n = Number(b.dataset.n);
      b.classList.toggle("on", n <= v);
      b.setAttribute("aria-checked", String(n === v));
      b.tabIndex = n === (v || 1) ? 0 : -1;
    });
    wrap.querySelector(".rate-lab").textContent = K.RATING_LABELS[v] || "";
  };
  const set = (n) => { v = n === v ? 0 : n; paint(); onChange(v); };
  wrap.querySelectorAll(".heart").forEach((b) => {
    b.onclick = () => set(Number(b.dataset.n));
    b.onkeydown = (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); v = Math.min(M, v + 1); paint(); onChange(v); wrap.querySelector(`[data-n="${Math.max(1, v)}"]`).focus(); }
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); v = Math.max(0, v - 1); paint(); onChange(v); wrap.querySelector(`[data-n="${Math.max(1, v)}"]`).focus(); }
    };
  });
  paint();
  return wrap;
}
const emojiOf = (r) => r.emoji || dishEmoji(r.title);
function stockChips(list, kind) {
  return html`<ul class="tagrow" aria-label="${kind === "ok" ? "Au frigo" : "À acheter"}">${list.map((i) => {
    const e = foodEmoji(i.name);
    return html`<li class="tagc ${kind === "ok" ? "ok" : "warn"}"><span class="tagmark" aria-hidden="true">${ic(kind === "ok" ? "check" : "plus", "xs")}</span>${e ? html`<span class="tagemo" aria-hidden="true">${e}</span>` : ""}<span>${K.ingredientLabel(i)}</span></li>`;
  })}</ul>`;
}
const metaPills = (r, { servings = false } = {}) => {
  const ings = K.normIngredients(r.ingredients), st = ings.length ? K.stockStatus(ings) : null;
  return html`<span class="r-meta">${r.minutes ? html`<span class="rpill">${ic("clock", "xs")} <span>${r.minutes} min</span></span>` : ""}${servings && r.servings ? html`<span class="rpill"><span>${r.servings} portion${r.servings > 1 ? "s" : ""}</span></span>` : ""}${st ? (st.buy.length ? html`<span class="rpill buy"><span>Il manque ${st.buy.length}</span></span>` : html`<span class="rpill ok">${ic("check", "xs")} <span>Tout au frigo</span></span>`) : ""}</span>`;
};

/* ---------- Écran « Recettes » ---------- */
function sorted(list) {
  const a = list.slice();
  if (sort === "rated") a.sort((x, y) => K.householdRating(y) - K.householdRating(x) || (y.times_cooked || 0) - (x.times_cooked || 0) || (y.created_at || "").localeCompare(x.created_at || ""));
  else if (sort === "cooked") a.sort((x, y) => (y.times_cooked || 0) - (x.times_cooked || 0) || (y.last_cooked_on || "").localeCompare(x.last_cooked_on || ""));
  else a.sort((x, y) => (y.created_at || "").localeCompare(x.created_at || ""));
  return a;
}
function visible() {
  const q = K.norm(query);
  return sorted(K.recipes().filter((r) => {
    if (filter === "fav" && !r.favorite) return false;
    if (filter === "quick" && !(r.minutes && r.minutes <= 30)) return false;
    if (filter === "new" && r.times_cooked > 0) return false;
    if (filter === "doable" && !(K.normIngredients(r.ingredients).length && !K.stockStatus(K.normIngredients(r.ingredients)).buy.length)) return false;
    if (q && !K.norm(`${r.title} ${(r.ingredients || []).map((i) => i.name).join(" ")}`).includes(q)) return false;
    return true;
  }));
}
// Cœur d'une recette : retire ou remet, avec retour arrière. Un plat jamais travaillé retourne dans « Nos repas, à garder ? ».
async function toggleFav(r) {
  if (!r.favorite) { await K.patchRecipe(r.id, { favorite: true }); toast("Ajoutée à nos recettes préférées"); return; }
  const out = await K.unfavorite(r);
  toast(out.state === "removed" ? "Remise dans nos repas à garder" : "Retirée des préférées", { label: "Annuler", duration: 6000, run: () => out.undo() });
}
function card(r) {
  const row = el(html`<article class="rcard rise-in">
    <button type="button" class="rcard-main" data-open aria-label="${r.title}, ouvrir la recette">
      <span class="r-dish" aria-hidden="true">${emojiOf(r)}</span>
      <span class="grow"><b class="title">${r.title}</b>${metaPills(r)}
        <span class="rcard-foot">${heartsStatic(K.householdRating(r))}<span class="c2 t-note">${r.times_cooked ? `Cuisinée ${r.times_cooked} fois` : "Pas encore cuisinée"}</span></span></span>
    </button>
    <button type="button" class="fav ${r.favorite ? "on" : ""}" data-fav aria-pressed="${!!r.favorite}" aria-label="Favori : ${r.title}">${ic("heart")}</button>
  </article>`);
  row.querySelector("[data-open]").onclick = () => openRecipe(r.id);
  row.querySelector("[data-fav]").onclick = () => toggleFav(r);
  return row;
}
// Plats déjà posés dans le programme et pas encore dans le carnet : un cœur les garde.
function suggestions() {
  const every = K.unsavedMeals(40), first = every.slice(0, 5), rest = every.slice(5);
  if (!first.length) return el(html`<span hidden></span>`);
  const rowOf = (m) => html`<div class="li rs-row" data-mid="${m.id}"><span class="r-dish sm" aria-hidden="true">${dishEmoji(m.title)}</span><span class="grow"><b class="title ellipsis" style="display:block">${m.title}</b><span class="t-note c2">${m.day ? `${K.SLOT_LABEL[K.slotOfMeal(m)]} ${fmt.date(S.parseISO(m.day))}` : "Pas encore placé"}${m.source === "hellofresh" ? " · HelloFresh" : ""}</span></span>
      <button type="button" class="ms-act ms-fav" data-keep aria-pressed="false" aria-label="Garder ${m.title} dans nos recettes préférées">${ic("heart")}</button></div>`;
  const box = el(html`<section class="rb-sugg" aria-labelledby="rbs"><h2 class="section-title t-cap c2 upper" id="rbs">Nos repas, à garder ?</h2>
    <p class="c2 t-note" style="margin:-2px 4px 8px">Touche le cœur pour garder un repas dans nos recettes.</p>
    <div class="list" data-list>${first.map(rowOf)}</div>${rest.length ? html`<button type="button" class="btn ghost block" data-more>Voir les ${rest.length} autres</button>` : ""}</section>`);
  box.querySelector("[data-more]")?.addEventListener("click", (ev) => { box.querySelector("[data-list]").append(...rest.map((m) => el(rowOf(m)))); ev.currentTarget.remove(); });
  box.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-keep]");
    if (!b || b.disabled) return;
    b.disabled = true; b.classList.add("on"); b.setAttribute("aria-pressed", "true");
    const row = b.closest("[data-mid]");
    const meal = (S.D().meals || []).find((x) => x.id === row.dataset.mid);
    if (meal) await K.toggleMealFavorite(meal);
    toast("Ajoutée à nos recettes préférées");
  });
  return box;
}
export function renderRecipes() {
  const all = K.recipes();
  const view = el(html`<div class="rbook">
    <div data-ideas-host></div>
    <div class="rb-top"><label class="search-field">${ic("search")}<input class="input" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Rechercher" aria-label="Chercher une recette" value="${query}"></label>
      <button class="btn primary" data-add aria-label="Ajouter une recette">${ic("plus", "sm")}<span>Ajouter</span></button></div>
    ${all.length ? html`<div class="chips rb-filters" role="group" aria-label="Filtrer">${FILTERS.map(([id, l]) => html`<button type="button" class="chip" data-f="${id}" aria-pressed="${filter === id}">${l}</button>`)}</div>
    <div class="seg flat rb-sort" role="group" aria-label="Trier par">${SORTS.map(([id, l]) => html`<button type="button" data-s="${id}" aria-pressed="${sort === id}">${l}</button>`)}</div>` : ""}
    <p class="sr" role="status" aria-live="polite" data-count></p>
    <div data-list></div>
  </div>`);
  view.querySelector("[data-ideas-host]").replaceWith(ideasCard());
  const list = view.querySelector("[data-list]"), count = view.querySelector("[data-count]");
  const draw = () => {
    const rows = visible();
    count.textContent = all.length ? `${rows.length} recette${rows.length > 1 ? "s" : ""}` : "";
    if (!all.length) {
      list.replaceChildren(el(html`<section class="card rb-empty empty-state"><div class="es-disc" aria-hidden="true">🍲</div>
        <p class="es-t">Aucune recette gardée pour l'instant</p>
        <p class="es-s">Touche le cœur d'un repas ou d'une idée de l'IA pour le garder ici. Tu peux aussi photographier une carte HelloFresh.</p>
        <button class="btn primary" data-add2>${ic("plus", "sm")} Ajouter une recette</button></section>`), suggestions());
      list.querySelector("[data-add2]").onclick = () => openAddRecipe();
      return;
    }
    if (!rows.length) { list.replaceChildren(el(html`<section class="card rb-empty"><p class="t-head" style="margin:0 0 4px">Aucune recette ne correspond</p><p class="c2 t-sub" style="margin:0">Essaie un autre filtre ou un mot plus court.</p></section>`)); return; }
    list.replaceChildren(...rows.map(card), ...(filter === "all" && !query ? [suggestions()] : []));
  };
  const input = view.querySelector("input");
  input.addEventListener("input", () => { query = input.value; draw(); });
  view.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => { filter = b.dataset.f; view.querySelectorAll("[data-f]").forEach((x) => x.setAttribute("aria-pressed", x === b)); draw(); });
  view.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => { sort = b.dataset.s; view.querySelectorAll("[data-s]").forEach((x) => x.setAttribute("aria-pressed", x === b)); draw(); });
  view.querySelector("[data-add]").onclick = () => openAddRecipe();
  draw();
  return view;
}

/* ---------- Fiche ---------- */
export function openRecipe(id) {
  const r = K.recipeById(id);
  if (!r) return null;
  const ings = K.normIngredients(r.ingredients);
  const st = K.stockStatus(ings);
  const q = r.image_query || r.title;
  const last = r.last_cooked_on ? fmt.dateLong(S.parseISO(r.last_cooked_on)).replace(/\.$/, "") : "";
  const body = el(html`<article class="recipe-sheet">
    <header class="r-hero"><span class="r-dish lg" aria-hidden="true">${emojiOf(r)}</span>
      <div class="grow"><h3 class="t-head" style="margin:0">${r.title}</h3>${metaPills(r, { servings: true })}</div>
      <button type="button" class="fav lg ${r.favorite ? "on" : ""}" data-fav aria-pressed="${!!r.favorite}" aria-label="Recette préférée : ${r.title}">${ic("heart")}</button></header>
    <div class="rs-rate"><div><p class="r-lab" style="margin:0 0 4px">Ta note</p><span data-rate></span></div></div>
    <p class="c2 t-sub rs-duo" data-duo></p>
    <p class="c2 t-sub" style="margin:8px 0 0" data-cooked>${r.times_cooked ? `Cuisinée ${r.times_cooked} fois${last ? `, dernière fois ${last}` : ""}.` : "Pas encore cuisinée."} <a class="rlink-inline" href="${imageSearchUrl(q)}" target="_blank" rel="noopener noreferrer" aria-label="Voir des photos (nouvel onglet)">Voir des photos <span aria-hidden="true">↗</span></a></p>
    ${ings.length ? html`${st.have.length ? html`<p class="r-lab">Au frigo</p>${stockChips(st.have, "ok")}` : ""}${st.buy.length ? html`<p class="r-lab">À acheter</p>${stockChips(st.buy, "warn")}` : html`<p class="r-lab r-all">Tout est au frigo</p>`}` : html`<p class="c2 t-sub">Aucun ingrédient noté.</p>`}
    ${(r.steps || []).length ? html`<p class="r-lab">Étapes</p><ol class="rsteps">${r.steps.map((s) => html`<li>${s}</li>`)}</ol>` : ""}
    ${r.tip ? html`<p class="r-tip"><b>Astuce.</b> ${r.tip}</p>` : ""}
    ${r.notes ? html`<p class="r-tip"><b>Notes.</b> ${r.notes}</p>` : ""}
  </article>`);
  const duo = body.querySelector("[data-duo]");
  const paintDuo = () => {
    const cur = K.recipeById(id) || r, o = S.other(), theirs = K.otherRating(cur), hh = K.householdRating(cur);
    const who = o?.display_name || "Ton binôme";
    duo.replaceChildren(el(html`<span class="rs-duo-row">${o ? html`<span>${who} ${theirs ? html`${heartsStatic(theirs)} <span class="t-note">${K.RATING_LABELS[theirs]}</span>` : html`<span class="t-note">n'a pas encore noté</span>`}</span>` : ""}${hh ? html`<span>Note du foyer ${heartsStatic(hh)}</span>` : ""}</span>`));
  };
  body.querySelector("[data-rate]").append(ratingControl(K.myRating(r), async (v) => { await K.rateRecipe(K.recipeById(id) || r, v); paintDuo(); }));
  paintDuo();
  const off = S.onChange((why) => { if (!body.isConnected) { off(); return; } if (why === "data" || why === "local") paintDuo(); });
  const foot = el(html`<div class="stack"><div class="r-actions"><button class="btn primary" data-plan>${ic("week", "sm")} Planifier</button><button class="btn secondary" data-cooked-btn>${ic("check", "sm")} On l'a cuisinée</button></div>
    <div class="r-actions">${st.buy.length ? html`<button class="btn secondary" data-shop aria-label="Ajouter les ingrédients manquants aux courses">${ic("basket", "sm")} Courses (${st.buy.length})</button>` : ""}<button class="btn secondary" data-edit>${ic("edit", "sm")} Modifier</button></div>
    <button class="btn ghost danger block" data-del>Supprimer cette recette</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Recette", body, foot, full: true });
  const fav = body.querySelector("[data-fav]");
  fav.onclick = async () => {
    const cur = K.recipeById(id) || r, on = !cur.favorite;
    fav.classList.toggle("on", on); fav.setAttribute("aria-pressed", on);
    if (!on && K.untouched(cur) && K.hasMealFor(cur)) { s.close(); }
    await toggleFav(cur);
  };
  foot.querySelector("[data-cooked-btn]").onclick = () => openCookedSheet(K.recipeById(id) || r, (n) => { const c = K.recipeById(id) || r; const l = c.last_cooked_on ? fmt.dateLong(S.parseISO(c.last_cooked_on)).replace(/\.$/, "") : ""; body.querySelector("[data-cooked]").firstChild.textContent = `Cuisinée ${c.times_cooked} fois${l ? `, dernière fois ${l}` : ""}. `; });
  foot.querySelector("[data-plan]").onclick = () => openPlanRecipe(K.recipeById(id) || r);
  foot.querySelector("[data-shop]")?.addEventListener("click", async (ev) => { ev.currentTarget.disabled = true; const n = (await K.addToShopping(st.buy.map((i) => K.ingredientLabel(i)))).length; toast(n ? "Ajouté aux courses" : "Déjà sur la liste"); });
  foot.querySelector("[data-edit]").onclick = () => { s.close(); setTimeout(() => openRecipeForm({ recipe: K.recipeById(id) || r }), 330); };
  foot.querySelector("[data-del]").onclick = async () => {
    if (!(await confirmSheet({ title: "Supprimer la recette ?", text: `« ${r.title} » sera retirée du répertoire. Les repas déjà planifiés restent en place.`, ok: "Supprimer", danger: true }))) return;
    s.close();
    await K.deleteRecipe(id);
    toast("Recette supprimée");
  };
  return s;
}

/* ---------- Planifier ---------- */
export function openPlanRecipe(r, { day = null, slot = "soir", onDone } = {}) {
  const m = { day: day || S.iso(new Date()), slot, cook_id: null, together: false, shop: false };
  const o = S.other();
  const st = K.stockStatus(K.normIngredients(r.ingredients));
  const days = Array.from({ length: 14 }, (_, i) => S.addDays(new Date(), i));
  const body = el(html`<form novalidate>
    <p class="c2 t-sub" style="margin:0 0 12px">${emojiOf(r)} ${r.title}</p>
    <p class="r-lab" style="margin-top:0">Quel jour</p>
    <div class="suggest" data-days>${days.map((d) => html`<button type="button" class="chip" data-day="${S.iso(d)}">${fmt.jourCap(d)} ${d.getDate()}</button>`)}</div>
    <div class="field" style="margin-top:12px"><label for="pd">Ou une autre date</label><input class="input" id="pd" type="date" value="${m.day}"></div>
    <p class="r-lab">Quel repas</p>
    <div class="seg" data-slot role="group" aria-label="Repas"><button type="button" data-v="midi">Midi</button><button type="button" data-v="soir">Soir</button></div>
    <p class="r-lab">Qui cuisine</p>
    <div data-cookpick></div>
    ${st.buy.length ? html`<div class="chips" style="margin-top:16px"><button type="button" class="chip" data-shop aria-pressed="false">${ic("basket", "xs")} Ajouter ${st.buy.length} manquant${st.buy.length > 1 ? "s" : ""} aux courses</button></div>` : ""}
  </form>`);
  const foot = el(html`<div><button class="btn primary block" data-ok>Planifier</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Planifier la recette", body, foot });
  const paint = () => {
    body.querySelectorAll("[data-day]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.day === m.day));
    body.querySelectorAll("[data-slot] [data-v]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === m.slot));
    body.querySelector("#pd").value = m.day || "";
  };
  body.querySelectorAll("[data-day]").forEach((b) => b.onclick = () => { m.day = b.dataset.day; paint(); });
  body.querySelector("#pd").onchange = (e) => { m.day = e.target.value || m.day; paint(); };
  body.querySelectorAll("[data-slot] [data-v]").forEach((b) => b.onclick = () => { m.slot = b.dataset.v; paint(); });
  body.querySelector("[data-cookpick]").replaceWith(cookChoice(m, (v) => { m.cook_id = v.cook_id; m.together = v.together; }));
  body.querySelector("[data-shop]")?.addEventListener("click", (e) => { m.shop = !m.shop; e.currentTarget.setAttribute("aria-pressed", m.shop); });
  paint();
  foot.querySelector("[data-ok]").onclick = async () => {
    if (!m.day) return;
    s.close();
    const meal = await K.insertMeal({ title: r.title, source: r.source === "hellofresh" ? "hellofresh" : "maison", day: m.day, slot: m.slot, cook_id: m.cook_id, together: m.together, ingredients: r.ingredients, recipe_id: r.id });
    if (m.shop && st.buy.length) await K.addToShopping(st.buy.map((i) => K.ingredientLabel(i)));
    toast(`Planifié ${fmt.jour(S.parseISO(m.day))} ${m.slot === "midi" ? "midi" : "soir"}${m.together ? ", ensemble" : m.cook_id ? `, ${S.nameOf(m.cook_id, { self: "tu cuisines" })}` : ""}`);
    onDone?.(meal);
  };
  return s;
}

/* ---------- Choisir une recette (depuis un repas) ---------- */
export function pickRecipe(onPick) {
  const all = K.recipes();
  const body = el(html`<div><label class="search-field">${ic("search")}<input class="input" type="search" enterkeyhint="search" autocomplete="off" placeholder="Chercher dans mes recettes" aria-label="Chercher une recette"></label><div class="list" data-l style="margin-top:12px"></div></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Mes recettes", body, full: true });
  const l = body.querySelector("[data-l]"), input = body.querySelector("input");
  const draw = () => {
    const q = K.norm(input.value);
    const rows = all.filter((r) => !q || K.norm(r.title).includes(q));
    if (!all.length) { l.replaceWith(el(html`<p class="c2 t-sub" style="margin:16px 4px">Aucune recette enregistrée pour l'instant.</p>`)); return; }
    l.replaceChildren(...rows.map((r) => { const b = el(html`<button type="button" class="li"><span class="r-dish sm" aria-hidden="true">${emojiOf(r)}</span><span class="grow"><b class="title">${r.title}</b><span class="t-note c2" style="display:block">${r.minutes ? r.minutes + " min · " : ""}${SRC[r.source] || ""}</span></span>${ic("right", "sm chev")}</button>`); b.onclick = () => { s.close(); setTimeout(() => onPick(r), 300); }; return b; }));
  };
  input.addEventListener("input", draw);
  draw();
  return s;
}

/* ---------- Ajouter ---------- */
const CARD_ERRORS = { no_key: "L'assistant n'est pas branché : il manque la clé de l'IA côté serveur.", limit: "Limite de 15 lectures de recettes par jour atteinte. Reviens demain.", image: "Cette photo ne peut pas être lue. Essaie avec une photo plus nette.", upstream: "Le service de lecture ne répond pas. Réessaie dans un instant.", format: "Je n'ai rien lu de net. Rapproche-toi de la carte, bien à plat et bien éclairée, ou saisis la recette à la main.", too_short: "Le texte est trop court pour y trouver une recette." };
async function cardJpeg(file) {
  const src = await createImageBitmap(file, { imageOrientation: "from-image" });
  const enc = (max, q) => {
    const k = Math.min(1, max / Math.max(src.width, src.height));
    const c = document.createElement("canvas");
    c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", q);
  };
  let out = enc(1280, 0.72);
  if (out.length > 1_500_000) out = enc(1024, 0.6);
  return out;
}
export function openAddRecipe() {
  const body = el(html`<div>
    <p class="c2 t-sub" style="margin:0 0 14px">Une photo de la carte HelloFresh suffit : l'IA lit les ingrédients et les étapes, tu vérifies avant d'enregistrer.</p>
    <div class="list add-list">
      <label class="li pressable add-photo" style="position:relative">${ic("camera")}<span class="grow"><b>Photo d'une carte recette</b><small class="c2 t-note" style="display:block">HelloFresh ou autre, lecture par l'IA</small></span>${ic("right", "sm chev")}<input type="file" accept="image/*" data-photo aria-label="Photo d'une carte recette" style="position:absolute;inset:0;opacity:0;font-size:0;width:100%;height:100%"></label>
      <button type="button" class="li pressable" data-paste>${ic("copy")}<span class="grow"><b>Coller le texte d'une recette</b><small class="c2 t-note" style="display:block">Un site, un message, un document</small></span>${ic("right", "sm chev")}</button>
      <button type="button" class="li pressable" data-manual>${ic("pen")}<span class="grow"><b>Saisir à la main</b><small class="c2 t-note" style="display:block">Titre, ingrédients, étapes</small></span>${ic("right", "sm chev")}</button>
    </div></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Ajouter une recette", body });
  body.querySelector("[data-photo]").onchange = (ev) => { const f = ev.target.files?.[0]; ev.target.value = ""; if (!f) return; s.close(); setTimeout(() => readCard({ file: f }), 320); };
  body.querySelector("[data-paste]").onclick = () => { s.close(); setTimeout(openPasteRecipe, 320); };
  body.querySelector("[data-manual]").onclick = () => { s.close(); setTimeout(() => openRecipeForm({}), 320); };
  return s;
}
function openPasteRecipe() {
  const body = el(html`<form novalidate><div class="field"><label for="pt">Texte de la recette</label><textarea class="input" id="pt" rows="9" maxlength="6000" placeholder="Colle ici le titre, les ingrédients et les étapes"></textarea></div></form>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-ok>${ic("sparkle", "sm")} Lire avec l'IA</button><button class="btn ghost block" data-manual>Saisir à la main</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Coller une recette", body, foot });
  foot.querySelector("[data-ok]").onclick = () => { const t = body.querySelector("#pt").value.trim(); if (t.length < 40) { toast(CARD_ERRORS.too_short); return; } s.close(); setTimeout(() => readCard({ text: t }), 320); };
  foot.querySelector("[data-manual]").onclick = () => { const t = body.querySelector("#pt").value; s.close(); setTimeout(() => openRecipeForm({ prefill: { ingredients: [], steps: [], title: "", notes: null, _raw: t } }), 320); };
}
async function readCard({ file, text }) {
  const body = el(html`<div><div data-out></div></div>`);
  const s = openSheet({ className: "u-cuisine", title: file ? "Lecture de la carte" : "Lecture de la recette", body, full: true });
  const out = body.querySelector("[data-out]");
  const load = aiLoading({ mode: "card" });
  out.append(load.el);
  try {
    const payload = file ? { image: await cardJpeg(file) } : { text };
    const r = await api.recipeCard(payload);
    await load.finish();
    s.close();
    setTimeout(() => openRecipeForm({ prefill: { ...r, source: file ? "hellofresh" : "manuel" }, review: true }), 340);
  } catch (e) {
    load.stop();
    const msg = CARD_ERRORS[e.code] || "Lecture impossible pour le moment. Réessaie dans un instant.";
    out.replaceChildren(el(html`<div class="card" style="text-align:center;padding:24px"><p class="t-head" style="margin:0 0 6px">Pas de recette lue</p><p class="c2 t-sub" style="margin:0 0 16px" role="alert">${msg}</p>
      <div class="stack"><button class="btn primary" data-manual>Saisir à la main</button><button class="btn ghost" data-close>Fermer</button></div></div>`));
    out.querySelector("[data-manual]").onclick = () => { s.close(); setTimeout(() => openRecipeForm({}), 330); };
    out.querySelector("[data-close]").onclick = () => s.close();
  }
}

/* ---------- Formulaire (nouvelle recette, modification, relecture d'une lecture IA) ---------- */
export function openRecipeForm({ recipe = null, prefill = null, review = false, onSaved } = {}) {
  const base = recipe || prefill || {};
  const r = { source: "manuel", ...base };
  const ingText = (K.normIngredients(base.ingredients) || []).map(K.ingredientLabel).join("\n") || "";
  const body = el(html`<form novalidate>
    ${review ? html`<p class="banner" role="note">${ic("sparkle", "sm")}<span>Lue par l'IA : vérifie les quantités et les étapes avant d'enregistrer.</span></p>` : ""}
    <div class="field"><label for="rt">Titre</label><input class="input" id="rt" maxlength="120" value="${base.title || ""}" autocomplete="off" placeholder="Poulet teriyaki et riz jasmin"></div>
    <div class="row" style="gap:12px;margin-top:14px">
      <div class="field" style="flex:1"><label for="rs">Portions</label><input class="input" id="rs" type="number" inputmode="numeric" min="1" max="24" value="${base.servings || ""}" placeholder="3"></div>
      <div class="field" style="flex:1"><label for="rm">Durée (min)</label><input class="input" id="rm" type="number" inputmode="numeric" min="1" max="1440" value="${base.minutes || ""}" placeholder="30"></div>
    </div>
    <p class="r-lab">Origine</p>
    <div class="seg" data-src role="group" aria-label="Origine"><button type="button" data-v="manuel">Maison</button><button type="button" data-v="hellofresh">HelloFresh</button></div>
    <div class="field" style="margin-top:16px"><label for="ri">Ingrédients, un par ligne</label><textarea class="input" id="ri" rows="6" maxlength="3000" placeholder="250 g de pâtes&#10;2 œufs&#10;1 oignon">${ingText}</textarea></div>
    <div class="field" style="margin-top:14px"><label for="rp">Étapes, une par ligne</label><textarea class="input" id="rp" rows="6" maxlength="5000" placeholder="Cuire les pâtes 8 minutes.&#10;Faire revenir l'oignon.">${(base.steps || []).join("\n")}</textarea></div>
    <div class="field" style="margin-top:14px"><label for="rtip">Astuce (facultatif)</label><input class="input" id="rtip" maxlength="400" value="${base.tip || ""}" autocomplete="off"></div>
  </form>`);
  if (base._raw) body.querySelector("#ri").value = "";
  const foot = el(html`<div><button class="btn primary block" data-ok>${recipe ? "Enregistrer" : "Garder la recette"}</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: recipe ? "Modifier la recette" : review ? "Vérifier la recette" : "Nouvelle recette", body, foot, full: true });
  const paint = () => body.querySelectorAll("[data-src] [data-v]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === (r.source === "hellofresh" ? "hellofresh" : "manuel")));
  body.querySelectorAll("[data-src] [data-v]").forEach((b) => b.onclick = () => { r.source = b.dataset.v; paint(); });
  paint();
  foot.querySelector("[data-ok]").onclick = async () => {
    const title = body.querySelector("#rt").value.trim();
    if (!title) { body.querySelector("#rt").focus(); toast("Un titre est nécessaire"); return; }
    const data = {
      title, emoji: base.emoji || null, image_query: base.image_query || null, source: r.source === "ia" && !recipe ? "ia" : r.source === "hellofresh" ? "hellofresh" : r.source === "ia" ? "ia" : "manuel",
      servings: body.querySelector("#rs").value, minutes: body.querySelector("#rm").value,
      ingredients: K.parseLines(body.querySelector("#ri").value), steps: K.stepsFromText(body.querySelector("#rp").value), tip: body.querySelector("#rtip").value, notes: base.notes || null,
    };
    s.close();
    if (recipe) {
      const row = K.recipeRow(data);
      await K.patchRecipe(recipe.id, row);
      toast("Recette modifiée");
      onSaved?.(recipe.id);
    } else {
      const saved = await K.saveRecipe(data);
      toast("Recette gardée");
      if (saved) { onSaved?.(saved.id); setTimeout(() => openRecipe(saved.id), 340); }
    }
  };
  return s;
}

/* ---------- Après un repas : garder la recette, noter ---------- */
export function openKeepRecipe(mealId) {
  const meal = (S.D()?.meals || []).find((m) => m.id === mealId);
  if (!meal) return null;
  const saved = meal.recipe_id ? K.recipeById(meal.recipe_id) : K.recipeByTitle(meal.title);
  if (saved && K.myRating(saved) > 0) return null;
  let rating = saved ? K.myRating(saved) : 0;
  const body = el(html`<div style="text-align:center">
    <p class="t-head" style="margin:0 0 4px">${meal.title}</p>
    <p class="c2 t-sub" style="margin:0 0 14px">${saved ? "Quelle note pour cette recette ?" : "Un plat à refaire ? Garde-le dans notre répertoire avec une note."}</p>
    <div class="rate-big" data-rate></div></div>`);
  body.querySelector("[data-rate]").append(ratingControl(rating, (v) => { rating = v; }));
  const foot = el(html`<div class="stack"><button class="btn primary block" data-ok>${saved ? "Enregistrer la note" : "Garder dans mes recettes"}</button><button class="btn ghost block" data-no>Plus tard</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: saved ? "Tu as aimé ?" : "Garder cette recette ?", body, foot });
  foot.querySelector("[data-no]").onclick = () => s.close();
  foot.querySelector("[data-ok]").onclick = async () => {
    s.close();
    if (saved) { await K.rateRecipe(saved, rating); toast("Note enregistrée"); return; }
    const row = await K.saveRecipe({ title: meal.title, source: meal.source === "hellofresh" ? "hellofresh" : "manuel", ingredients: K.mealIngredients(meal), emoji: dishEmoji(meal.title) }, { ...K.ratingPatch({}, rating), times_cooked: 1, last_cooked_on: meal.day });
    if (row && !String(row.id).startsWith("tmp")) await S.write(() => api.update("meals", { id: meal.id }, { recipe_id: row.id }), (D) => Object.assign(D.meals.find((x) => x.id === meal.id) || {}, { recipe_id: row.id }));
    toast("Recette gardée");
  };
  return s;
}

/* ---------- « On l'a cuisinée » : date, compteur, repas prévu clos ---------- */
export function openCookedSheet(r, onDone) {
  let day = S.iso(new Date());
  const today = new Date();
  const body = el(html`<div>
    <p class="c2 t-sub" style="margin:0 0 12px">${emojiOf(r)} ${r.title}</p>
    <p class="r-lab" style="margin-top:0">Quand</p>
    <div class="chips" data-days><button type="button" class="chip" data-d="${S.iso(today)}">Aujourd'hui</button><button type="button" class="chip" data-d="${S.iso(S.addDays(today, -1))}">Hier</button><button type="button" class="chip" data-d="${S.iso(S.addDays(today, -2))}">Avant-hier</button></div>
    <div class="field" style="margin-top:12px"><label for="cd">Ou une autre date</label><input class="input" id="cd" type="date" max="${S.iso(today)}" value="${day}"></div>
  </div>`);
  const foot = el(html`<div><button class="btn primary block" data-ok>${ic("check", "sm")} On l'a cuisinée</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Cuisinée quand ?", body, foot });
  const paint = () => { body.querySelectorAll("[data-d]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.d === day)); body.querySelector("#cd").value = day; };
  body.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { day = b.dataset.d; paint(); });
  body.querySelector("#cd").onchange = (e) => { day = e.target.value || day; paint(); };
  paint();
  foot.querySelector("[data-ok]").onclick = async () => {
    s.close();
    const out = await K.markCooked(K.recipeById(r.id) || r, day);
    onDone?.();
    toast(out.meal ? "Notée. Le repas prévu ce jour-là est marqué cuisiné" : "Notée, on s'en souviendra", { label: "Annuler", duration: 6000, run: () => out.undo() });
  };
  return s;
}
