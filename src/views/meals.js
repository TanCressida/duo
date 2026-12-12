// Repas : semaine par semaine (midi et soir), repas spéciaux, calendrier du mois, box HelloFresh.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, ico, raw, fmt, openSheet, toast } from "../ui.js";
import { artTable } from "../art.js";
import { dayInfo } from "../calendar.js";
import { dishEmoji } from "../food.js";
import * as K from "../kitchen.js";
import { openEaten, reopenMeal } from "./eaten.js";
import { pickRecipe, openRecipe, ratingControl } from "./recipes.js";
import { cookBadge, cookChoice, cookKind, cookSpoken, openCookQuick } from "./cook.js";

/* ---------- Box du mois ---------- */
function firstSunday(y, m) {
  const d = new Date(y, m, 1, 12);
  while (d.getDay() !== 0) d.setDate(d.getDate() + 1);
  return d;
}
export const monthKey = (d) => S.iso(new Date(d.getFullYear(), d.getMonth(), 1, 12));
export function boxCardVisible(now = new Date()) {
  const fs = firstSunday(now.getFullYear(), now.getMonth());
  const startT = new Date(fs); startT.setHours(14, 0, 0, 0);
  const endT = S.addDays(fs, 3);
  if (now < startT || now > endT) return false;
  const n = S.D().meals.filter((m) => m.source === "hellofresh" && m.box_month === monthKey(now)).length;
  return n < 2;
}
export function cookLabel(m) {
  if (m.together) return "Ensemble";
  if (m.cook_id) return S.nameOf(m.cook_id);
  return "Qui cuisine ?";
}
const nextDays = (n = 7) => Array.from({ length: n }, (_, i) => S.addDays(new Date(), i));

export function openBoxSheet() {
  const now = new Date();
  const known = [...new Set(S.D().meals.filter((m) => m.source === "hellofresh").map((m) => m.title))].slice(0, 40);
  const draft = [{ title: "", day: null, cook: null, together: false }, { title: "", day: null, cook: null, together: false }];
  const o = S.other();
  const body = el(html`<form novalidate>
    <datalist id="known">${known.map((k) => html`<option value="${k}">`)}</datalist>
    ${[0, 1].map((i) => html`<div class="card" style="background:var(--inset);box-shadow:none;margin-top:${i ? 14 : 0}px" data-i="${i}">
      <div class="field"><label for="p${i}">Plat ${i + 1}</label><input class="input" id="p${i}" list="known" maxlength="120" autocomplete="off" enterkeyhint="${i ? "done" : "next"}" placeholder="${i ? "Risotto aux champignons" : "Poulet teriyaki"}"></div>
      <p class="label" style="margin-top:14px">Quel soir</p>
      <div class="suggest" data-days>${nextDays().map((d) => html`<button type="button" class="chip" data-day="${S.iso(d)}">${fmt.jourCap(d)} ${d.getDate()}</button>`)}</div>
      <p class="r-lab" style="margin-top:14px">Qui cuisine</p><div data-cookslot></div>
    </div>`)}
  </form>`);
  const foot = el(html`<div><button class="btn primary block" data-save>Enregistrer la box</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Box du mois", body, foot });
  body.querySelectorAll("[data-i]").forEach((card) => {
    const p = draft[Number(card.dataset.i)];
    card.querySelectorAll("[data-day]").forEach((b) => b.onclick = () => {
      p.day = p.day === b.dataset.day ? null : b.dataset.day;
      card.querySelectorAll("[data-day]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.day === p.day));
    });
    card.querySelector("[data-cookslot]").replaceWith(cookChoice({}, (v) => { p.cook = v.cook_id; p.together = v.together; }));
  });
  body.querySelector("#p0").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); body.querySelector("#p1").focus(); } });
  body.onsubmit = (e) => { e.preventDefault(); save(); };
  async function save() {
    draft[0].title = body.querySelector("#p0").value.trim();
    draft[1].title = body.querySelector("#p1").value.trim();
    const rows = draft.filter((d) => d.title).map((d) => ({ title: d.title, source: "hellofresh", day: d.day, slot: "soir", cook_id: d.cook, together: d.together, box_month: monthKey(now) }));
    if (!rows.length) { body.querySelector("#p0").focus(); return; }
    s.close();
    await S.write(() => api.insert("meals", rows), (D) => D.meals.unshift(...rows.map((r, i) => ({ id: "tmp" + i + Date.now(), ...r }))));
    toast(rows.length > 1 ? "Les 2 plats sont notés" : "Plat noté");
  }
  foot.querySelector("[data-save]").onclick = save;
}

/* ---------- Fiche d'un repas ---------- */
export function openMealSheet(meal, day, slot = "soir") {
  const isNew = !meal;
  const m = meal
    ? { ...meal, slot: K.slotOfMeal(meal) }
    : { title: "", source: "maison", day: day === undefined ? S.iso(new Date()) : day, slot, cook_id: null, together: false, special_label: null };
  const hadSpecial = !!m.special_label;
  let ingText = K.mealIngredients(m).map(K.ingredientLabel).join("\n");
  const o = S.other();
  const eaten = !!m.consumed_at;
  const body = el(html`<form novalidate>
    ${eaten ? html`<p class="banner eaten-banner" role="status">${ic("check", "sm")}<span><b>Cuisiné</b>${m.consumed_at ? ` le ${fmt.date(new Date(m.consumed_at))}` : ""}. ${(m.consumed?.items || []).filter((i) => i.state === "done").length ? "Les produits terminés ont été retirés du frigo." : ""}</span></p>` : ""}
    <div class="field"><label for="mt">Plat</label><input class="input" id="mt" maxlength="120" value="${m.title}" autocomplete="off" enterkeyhint="done" placeholder="Gratin de pâtes"></div>
    <div class="mrec">
      <button type="button" class="mrec-fav" data-fav aria-pressed="false">${ic("heart", "sm")}<span class="t"></span></button>
      ${K.recipes().length ? html`<button type="button" class="chip" data-pick aria-label="Choisir dans mes recettes">${ic("plate", "xs")} Mes recettes</button>` : ""}
    </div>
    <div class="mrec-rate" data-ratewrap hidden><span class="r-lab" style="margin:0">Ta note</span><span data-rate></span></div>
    <p class="t-cap c2 upper" style="margin:16px 0 8px">Qui cuisine</p>
    <div data-cookpick></div>
    <p class="t-cap c2 upper" style="margin:16px 0 8px">Quel jour</p>
    <div class="suggest" data-days>${nextDays(10).map((d) => html`<button type="button" class="chip" data-day="${S.iso(d)}" aria-pressed="${S.iso(d) === m.day}">${fmt.jourCap(d)} ${d.getDate()}</button>`)}<button type="button" class="chip" data-day="" aria-pressed="${!m.day}">Pas encore</button></div>
    <div class="field" style="margin-top:10px"><label for="md">Ou une autre date</label><input class="input" id="md" type="date" value="${m.day || ""}"></div>
    <p class="t-cap c2 upper" style="margin:16px 0 8px">Quel repas</p>
    <div class="seg" data-slot role="group" aria-label="Repas"><button type="button" data-v="midi">Midi</button><button type="button" data-v="soir">Soir</button></div>
    <p class="t-cap c2 upper" style="margin:16px 0 8px">Origine</p>
    <div class="seg" data-src><button type="button" data-s="hellofresh">HelloFresh</button><button type="button" data-s="maison">Maison</button></div>
    <div class="special" style="margin-top:18px">
      <button type="button" class="chip" data-special aria-pressed="${hadSpecial}">${ic("star", "xs")} Repas spécial</button>
      <div class="field" data-slabel style="margin-top:10px" ${hadSpecial ? "" : "hidden"}><label for="ml">Nom de l'occasion</label><input class="input" id="ml" maxlength="60" value="${m.special_label || ""}" autocomplete="off" placeholder="Repas de Noël"></div>
    </div>
    <details class="ing" style="margin-top:16px" ${ingText ? "open" : ""}><summary>Ingrédients ${ingText ? "" : html`<span class="c3">(facultatif)</span>`}</summary>
      <div class="field" style="margin-top:8px"><label class="sr" for="mi">Ingrédients, un par ligne</label><textarea class="input" id="mi" rows="5" maxlength="3000" placeholder="250 g de pâtes&#10;2 œufs">${ingText}</textarea></div>
      <p class="c2 t-note" style="margin:6px 0 0">Avec des ingrédients, le frigo se met à jour après le repas.</p>
    </details>
    ${!isNew ? html`<div class="m-more">${eaten ? html`<button type="button" class="btn ghost block" data-reopen>Rouvrir ce repas</button>` : ""}${m.recipe_id && K.recipeById(m.recipe_id) ? html`<button type="button" class="btn ghost block" data-recipe>Voir la recette</button>` : ""}<button type="button" class="btn ghost danger block" data-del>Supprimer</button></div>` : ""}
  </form>`);
  const foot = el(html`<div class="foot-row">
    ${!isNew && !eaten ? html`<button type="button" class="btn secondary" data-eat>${ic("check", "sm")} On l'a cuisiné</button>` : ""}
    <button type="button" class="btn primary" data-save>${isNew ? "Ajouter" : "Enregistrer"}</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: isNew ? "Nouveau repas" : "Repas", body, foot, full: true });
  const refresh = () => {
    body.querySelectorAll("[data-day]").forEach((b) => b.setAttribute("aria-pressed", (b.dataset.day || null) === (m.day || null)));
    body.querySelector("#md").value = m.day || "";
    body.querySelectorAll("[data-slot] [data-v]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === m.slot));
    body.querySelectorAll("[data-s]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === m.source));
  };
  body.querySelectorAll("[data-day]").forEach((b) => b.onclick = () => { m.day = b.dataset.day || null; refresh(); });
  body.querySelector("#md").onchange = (e) => { m.day = e.target.value || null; refresh(); };
  body.querySelectorAll("[data-slot] [data-v]").forEach((b) => b.onclick = () => { m.slot = b.dataset.v; refresh(); });
  body.querySelector("[data-cookpick]").replaceWith(cookChoice(m, (v) => { m.cook_id = v.cook_id; m.together = v.together; }));
  // Cœur en un tap : garde le plat dans le répertoire et le met en favori ; la note apparaît dès qu'il y a une recette ou un repas passé.
  let rec = isNew ? null : K.recipeOfMeal(m), wantFav = false, favBusy = false;
  const favBtn = body.querySelector("[data-fav]"), rateWrap = body.querySelector("[data-ratewrap]");
  const todayIso = S.iso(new Date());
  const paintRec = () => {
    const on = isNew ? wantFav : !!rec?.favorite;
    favBtn.setAttribute("aria-pressed", on);
    favBtn.classList.toggle("on", on);
    favBtn.querySelector(".t").textContent = on ? "Dans mes préférées" : "Garder";
    favBtn.setAttribute("aria-label", on ? "Retirer des préférées" : rec ? "Ajouter aux préférées" : "Garder dans mes recettes");
    rateWrap.hidden = isNew || !(rec || m.consumed_at || (m.day && m.day <= todayIso));
  };
  rateWrap.querySelector("[data-rate]").append(ratingControl(rec ? K.myRating(rec) : 0, async (v) => { const r = await K.rateMeal(S.D().meals.find((x) => x.id === meal.id) || meal, v); if (r) { rec = K.recipeById(r.id) || r; m.recipe_id = r.id.startsWith?.("tmp") ? m.recipe_id : r.id; } paintRec(); }));
  favBtn.onclick = async () => {
    if (isNew) { wantFav = !wantFav; paintRec(); return; }
    if (favBusy) return;
    favBusy = true;
    const on = await K.toggleMealFavorite(S.D().meals.find((x) => x.id === meal.id) || meal);
    rec = K.recipeOfMeal(S.D().meals.find((x) => x.id === meal.id) || meal);
    if (rec && !String(rec.id).startsWith("tmp")) m.recipe_id = rec.id;
    favBusy = false; paintRec();
    toast(on ? "Ajoutée à nos recettes préférées" : "Retirée des préférées");
  };
  paintRec();
  body.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => { m.source = b.dataset.s; refresh(); });
  const sp = body.querySelector("[data-special]");
  sp.onclick = () => {
    const on = sp.getAttribute("aria-pressed") !== "true";
    sp.setAttribute("aria-pressed", on);
    body.querySelector("[data-slabel]").hidden = !on;
    if (on) body.querySelector("#ml").focus();
  };
  body.querySelector("[data-pick]")?.addEventListener("click", () => pickRecipe((r) => {
    body.querySelector("#mt").value = r.title;
    body.querySelector("#mi").value = K.normIngredients(r.ingredients).map(K.ingredientLabel).join("\n");
    body.querySelector(".ing").open = true;
    m.recipe_id = r.id; rec = r;
    if (r.source === "hellofresh") m.source = "hellofresh";
    refresh(); paintRec();
  }));
  refresh();
  body.onsubmit = (e) => { e.preventDefault(); save(); };
  async function save() {
    m.title = body.querySelector("#mt").value.trim();
    if (!m.title) { body.querySelector("#mt").focus(); return; }
    const special = sp.getAttribute("aria-pressed") === "true" ? (body.querySelector("#ml").value.trim() || "Repas spécial") : null;
    const ings = K.parseLines(body.querySelector("#mi").value);
    const row = { title: m.title, source: m.source, day: m.day, slot: m.slot, cook_id: m.cook_id, together: m.together, box_month: m.source === "hellofresh" ? (m.box_month || monthKey(new Date())) : null, ingredients: ings.length ? ings : null, special_label: special ? special.slice(0, 60) : null, recipe_id: m.recipe_id && !String(m.recipe_id).startsWith("tmp") ? m.recipe_id : null };
    s.close();
    if (isNew && wantFav) {
      const kept = K.recipeByTitle(m.title) || await K.saveRecipe({ title: m.title, source: m.source === "hellofresh" ? "hellofresh" : "manuel", ingredients: ings, emoji: dishEmoji(m.title) }, { favorite: true });
      if (kept && !String(kept.id).startsWith("tmp")) row.recipe_id = kept.id;
      if (K.recipeByTitle(m.title) && kept && kept.favorite === false) await K.patchRecipe(kept.id, { favorite: true });
    }
    if (isNew) await S.write(() => api.insert("meals", row), (D) => D.meals.unshift({ id: "tmp" + Date.now(), ...row }));
    else await S.write(() => api.update("meals", { id: meal.id }, row), (D) => Object.assign(D.meals.find((x) => x.id === meal.id) || {}, row));
    if (special && !hadSpecial) toast(`${special} : ajouté aux repas spéciaux`);
  }
  foot.querySelector("[data-save]").onclick = save;
  foot.querySelector("[data-eat]")?.addEventListener("click", () => { s.close(); setTimeout(() => openEaten(meal.id), 330); });
  body.querySelector("[data-reopen]")?.addEventListener("click", async () => { s.close(); await reopenMeal(meal.id); });
  body.querySelector("[data-recipe]")?.addEventListener("click", () => { s.close(); setTimeout(() => openRecipe(m.recipe_id), 330); });
  body.querySelector("[data-del]")?.addEventListener("click", async () => {
    s.close();
    await S.write(() => api.remove("meals", { id: meal.id }), (D) => { D.meals = D.meals.filter((x) => x.id !== meal.id); });
    toast("Repas supprimé");
  });
  return s;
}

/* ---------- Semaine et calendrier ---------- */
let weekStart = S.mondayOf(new Date());
const todayMonday = () => S.mondayOf(new Date());
const sameWeek = (a, b) => S.iso(a) === S.iso(b);
export const goToWeek = (day) => { weekStart = S.mondayOf(typeof day === "string" ? S.parseISO(day) : day); };
const weekTitle = (mon) => `Semaine du ${fmt.date(mon)}`;

export function upcomingSpecials(now = new Date()) {
  const today = S.iso(now);
  return (S.D()?.meals || []).filter((m) => m.special_label && m.day && m.day >= today).sort((a, b) => (a.day < b.day ? -1 : 1));
}
const inDays = (day) => {
  const n = Math.round((S.parseISO(day) - S.parseISO(S.iso(new Date()))) / 864e5);
  return n <= 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} jours`;
};

export function openCalendar(onPick) {
  let cur = new Date(weekStart.getFullYear(), weekStart.getMonth(), 1, 12);
  const body = el(html`<div class="cal"><div class="cal-head"><button type="button" class="icon-btn" data-prev aria-label="Mois précédent">${ic("left")}</button><b class="t-head" data-title role="status" aria-live="polite"></b><button type="button" class="icon-btn" data-next aria-label="Mois suivant">${ic("right")}</button></div>
    <div class="cal-grid" role="grid" data-grid></div>
    <ul class="cal-key c2 t-note"><li><i class="dot"></i> Repas prévu</li><li><i class="star" aria-hidden="true">${ic("star", "xs")}</i> Repas spécial</li></ul></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Choisir un jour", body });
  const draw = () => {
    body.querySelector("[data-title]").textContent = `${fmt.mois(cur)} ${cur.getFullYear()}`.replace(/^./, (c) => c.toUpperCase());
    const first = new Date(cur.getFullYear(), cur.getMonth(), 1, 12);
    const start = S.mondayOf(first);
    const cells = [];
    for (const l of ["L", "M", "M", "J", "V", "S", "D"]) cells.push(el(html`<span class="cal-dow" role="columnheader" aria-hidden="true">${l}</span>`));
    const todayIso = S.iso(new Date());
    for (let i = 0; i < 42; i++) {
      const d = S.addDays(start, i);
      if (i >= 35 && d.getMonth() !== cur.getMonth()) break;
      const k = S.iso(d), meals = K.mealsOn(k), special = meals.some((x) => x.special_label), info = dayInfo(k);
      const inMonth = d.getMonth() === cur.getMonth();
      const label = `${fmt.dateLong(d)}${meals.length ? `, ${meals.length} repas${special ? ", repas spécial" : ""}` : ""}${info && info.type !== "weekend" && info.type !== "mercredi" ? `, ${info.label}` : ""}`;
      const b = el(html`<button type="button" class="cal-day ${inMonth ? "" : "out"} ${k === todayIso ? "today" : ""} ${info && (info.type === "ferie" || info.type === "vacances") ? "off" : ""}" role="gridcell" data-d="${k}" aria-label="${label}"><span>${d.getDate()}</span>${special ? html`<i class="star" aria-hidden="true">${ic("star", "xs")}</i>` : meals.length ? html`<i class="dot" aria-hidden="true"></i>` : html`<i class="dot none" aria-hidden="true"></i>`}</button>`);
      b.onclick = () => { s.close(); onPick(k); };
      cells.push(b);
    }
    body.querySelector("[data-grid]").replaceChildren(...cells);
  };
  body.querySelector("[data-prev]").onclick = () => { cur = new Date(cur.getFullYear(), cur.getMonth() - 1, 1, 12); draw(); };
  body.querySelector("[data-next]").onclick = () => { cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1, 12); draw(); };
  draw();
  return s;
}

function slotRow(day, slot, meal) {
  const dl = `${fmt.dateLong(S.parseISO(day))}, ${K.SLOT_LABEL[slot].toLowerCase()}`;
  if (!meal) {
    return el(html`<button type="button" class="mslot empty" data-add="${day}" data-slot="${slot}" aria-label="Ajouter un repas, ${dl}"><span class="ms-l">${K.SLOT_LABEL[slot]}</span><span class="ms-add">${ic("plus", "xs")} ${K.SLOT_LABEL[slot]}</span></button>`);
  }
  const eaten = !!meal.consumed_at;
  const none = cookKind(meal) === "none";
  const rec = K.recipeOfMeal(meal), fav = !!rec?.favorite;
  const sub = [meal.special_label, meal.source === "hellofresh" ? "HelloFresh" : "", eaten ? "Cuisiné" : "", none && !eaten ? "Qui cuisine ?" : ""].filter(Boolean).join(" · ");
  const row = el(html`<div class="mslot row ${eaten ? "eaten" : ""}" data-meal="${meal.id}">
    <button type="button" class="ms-main" data-open aria-label="${meal.title}, ${dl}${meal.special_label ? `, ${meal.special_label}` : ""}${eaten ? ", mangé" : ""}">
      <span class="ms-l">${K.SLOT_LABEL[slot]}</span>
      <span class="grow"><span class="ellipsis ms-t">${meal.special_label ? html`<i class="sp" aria-hidden="true">${ic("star", "xs")}</i> ` : ""}${meal.title}</span>
        ${sub ? html`<span class="t-note ${none && !eaten ? "ms-ask" : "c2"} ellipsis" style="display:block">${sub}</span>` : ""}</span>
      ${eaten ? html`<span class="ms-ok" aria-hidden="true">${ic("check", "xs")}</span>` : ""}
    </button>
    <button type="button" class="ms-act ms-cook" data-cook aria-label="${cookSpoken(meal)}. Changer">${cookBadge(meal)}</button>
    <button type="button" class="ms-act ms-fav ${fav ? "on" : ""}" data-fav aria-pressed="${fav}" aria-label="${fav ? `Retirer ${meal.title} des préférées` : `Ajouter ${meal.title} aux préférées`}">${ic("heart")}</button>
  </div>`);
  row.querySelector("[data-cook]").onclick = (e) => { e.stopPropagation(); openCookQuick(S.D().meals.find((x) => x.id === meal.id) || meal); };
  const fb = row.querySelector("[data-fav]");
  fb.onclick = async (e) => {
    e.stopPropagation();
    if (fb.disabled) return;
    fb.disabled = true;
    const on = await K.toggleMealFavorite(S.D().meals.find((x) => x.id === meal.id) || meal);
    fb.disabled = false;
    toast(on ? "Ajoutée à nos recettes préférées" : "Retirée des préférées");
  };
  return row;
}

let scrolledToday = false;
export const resetMealsScroll = () => { scrolledToday = false; };
// Ouvre sur le jour courant : les jours déjà passés restent au-dessus, un balayage vers le haut les retrouve.
function scrollToToday(root) {
  requestAnimationFrame(() => {
    const t = root.querySelector(".wk-day.today"), sc = document.getElementById("app");
    if (!t || !sc || !sc.contains(t)) return;
    const top = t.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 56;
    if (top > 80) sc.scrollTo({ top, behavior: "auto" });
  });
}

export function renderMeals() {
  const D = S.D();
  const root = el(html`<div class="meals"></div>`);
  const draw = () => {
    const mon = weekStart, cur = sameWeek(mon, todayMonday());
    const todayIso = S.iso(new Date());
    const days = Array.from({ length: 7 }, (_, i) => S.addDays(mon, i));
    const specials = upcomingSpecials();
    const box = D.meals.filter((m) => m.source === "hellofresh" && m.box_month === monthKey(new Date()));
    const undated = D.meals.filter((m) => !m.day);
    const unplaced = undated.filter((m) => !box.includes(m));
    const weekCount = days.reduce((n, d) => n + K.mealsOn(S.iso(d)).length, 0);
    const view = el(html`<div>
      ${specials.length ? html`<section class="specials" aria-label="Prochains repas spéciaux"><h2 class="section-title t-cap c2 upper" style="margin-top:0">Prochains repas spéciaux</h2>
        <div class="list">${specials.slice(0, 3).map((m) => html`<button type="button" class="li" data-sp="${m.day}"><span class="sp-ic" aria-hidden="true">${ic("star", "sm")}</span><span class="grow"><b class="title">${m.special_label}, ${inDays(m.day)}</b><span class="t-note c2" style="display:block">${fmt.dateLong(S.parseISO(m.day))} · ${K.SLOT_LABEL[K.slotOfMeal(m)].toLowerCase()} · ${m.title}</span></span>${ic("right", "sm chev")}</button>`)}</div></section>` : ""}
      <div class="wk-nav"><button type="button" class="icon-btn" data-prev aria-label="Semaine précédente">${ic("left")}</button>
        <div class="grow wk-title"><b class="t-head" data-title role="status" aria-live="polite">${weekTitle(mon)}</b><span class="t-note c2 wk-count">${weekCount ? `${weekCount} repas` : "Rien de prévu"}</span>${cur ? "" : html`<button type="button" class="link t-sub" data-today>Aujourd'hui</button>`}</div>
        <button type="button" class="icon-btn" data-cal aria-label="Choisir un jour dans le calendrier">${ic("week")}</button>
        <button type="button" class="icon-btn" data-next aria-label="Semaine suivante">${ic("right")}</button></div>
      <div class="wk-days">${days.map((d) => {
        const k = S.iso(d), info = dayInfo(k);
        const past = k < todayIso;
        const off = info && (info.type === "ferie" || info.type === "vacances");
        const blank = !K.mealsOn(k).length;
        return html`<section class="wk-day ${k === todayIso ? "today" : ""} ${past ? "past" : ""} ${past && blank ? "blank" : ""}" data-k="${k}" aria-label="${fmt.dateLong(d)}">
          <header><b class="t-cap2 upper">${fmt.jourC(d)}</b> <b class="wk-n">${d.getDate()}</b>${off ? html`<span class="tagc wk-off">${info.label}</span>` : ""}${k === todayIso ? html`<span class="tagc ok">Aujourd'hui</span>` : ""}</header>
          <div class="wk-slots" data-slots></div></section>`;
      })}</div>
      <h2 class="section-title t-cap c2 upper">Box du mois <button class="link t-sub" data-box style="text-transform:none;letter-spacing:0">${box.length ? "Ajouter" : "Saisir"}</button></h2>
      ${box.length ? html`<div class="list">${box.map((m) => html`<button class="li" data-meal="${m.id}">${ico("box")}<span class="grow"><span class="ellipsis" style="display:block;font-weight:500">${m.title}</span><span class="t-note c2">${m.day ? `${fmt.jourC(S.parseISO(m.day))} ${fmt.date(S.parseISO(m.day))} · ${cookLabel(m)}` : "À placer sur un soir"}</span></span>${ic("right", "sm chev")}</button>`)}</div>`
        : html`<section class="card" style="text-align:center;padding:18px"><div class="es-disc sm" aria-hidden="true">📦</div><p class="c2 t-sub" style="margin:0">Les 2 plats HelloFresh du mois arrivent le 1er dimanche. Une carte te le rappellera sur l'accueil.</p></section>`}
      ${unplaced.length ? html`<h2 class="section-title t-cap c2 upper">Pas encore placés</h2><div class="list">${unplaced.map((m) => html`<button class="li" data-meal="${m.id}">${ic("plate")}<span class="grow"><span class="ellipsis" style="display:block;font-weight:500">${m.title}</span><span class="t-note c2">${cookLabel(m)}</span></span>${ic("right", "sm chev")}</button>`)}</div>` : ""}
    </div>`);
    view.querySelectorAll(".wk-day").forEach((sec) => {
      const k = sec.dataset.k, host = sec.querySelector("[data-slots]");
      const list = K.mealsOn(k);
      if (!list.length) {
        const dl = fmt.dateLong(S.parseISO(k));
        host.append(el(html`<div class="wk-fold"><span class="c2 t-sub">Rien de prévu</span><span class="wk-fold-act"><button type="button" class="ms-add" data-add="${k}" data-slot="midi" aria-label="Ajouter un repas, ${dl}, midi">${ic("plus", "xs")} Midi</button><button type="button" class="ms-add" data-add="${k}" data-slot="soir" aria-label="Ajouter un repas, ${dl}, soir">${ic("plus", "xs")} Soir</button></span></div>`));
        return;
      }
      for (const slot of ["midi", "soir"]) {
        const ms = list.filter((m) => K.slotOfMeal(m) === slot);
        if (!ms.length) host.append(slotRow(k, slot, null));
        else ms.forEach((m) => host.append(slotRow(k, slot, m)));
      }
    });
    view.querySelectorAll(".wk-slots [data-add]").forEach((b) => b.onclick = () => openMealSheet(null, b.dataset.add, b.dataset.slot));
    view.querySelectorAll("[data-meal]").forEach((b) => b.onclick = () => openMealSheet(D.meals.find((m) => m.id === b.dataset.meal)));
    view.querySelectorAll("[data-sp]").forEach((b) => b.onclick = () => { goToWeek(b.dataset.sp); draw(); });
    view.querySelector("[data-prev]").onclick = () => { weekStart = S.addDays(weekStart, -7); draw(); };
    view.querySelector("[data-next]").onclick = () => { weekStart = S.addDays(weekStart, 7); draw(); };
    view.querySelector("[data-today]")?.addEventListener("click", () => { weekStart = todayMonday(); scrolledToday = false; draw(); });
    view.querySelector("[data-cal]").onclick = () => openCalendar((k) => { goToWeek(k); draw(); });
    view.querySelector("[data-box]").onclick = () => openBoxSheet();
    root.replaceChildren(view);
    scrolledToday = true; // pas d'ancre automatique : l'écran s'ouvre en haut
  };
  draw();
  return root;
}
