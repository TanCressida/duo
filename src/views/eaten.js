// « On l'a mangé » : on indique ce qui a été utilisé, le frigo se met à jour, annulation possible 8 secondes.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, toast, openSheet } from "../ui.js";
import { foodEmoji } from "../food.js";
import * as K from "../kitchen.js";
import { openKeepRecipe } from "./recipes.js";

const STATES = [["done", "Terminé"], ["left", "Il en reste"], ["none", "Pas utilisé"]];
const PANTRY_COLS = ["name", "qty", "zone", "expires_on", "needs_info", "from_shopping"];

// Mémoire des cartes « Qu'a-t-on mangé ? » écartées sur Aujourd'hui.
const DKEY = "tandem-eat-dismissed";
export const dismissedEat = () => { try { return new Set(JSON.parse(localStorage.getItem(DKEY) || "[]")); } catch { return new Set(); } };
export function dismissEat(id) {
  try { localStorage.setItem(DKEY, JSON.stringify([...dismissedEat(), id].slice(-40))); } catch { /* stockage indisponible */ }
}

export function openEaten(mealId) {
  const meal = (S.D()?.meals || []).find((m) => m.id === mealId);
  if (!meal) return null;
  const ings = K.mealIngredients(meal);
  const matched = K.matchPantry(ings, K.pantryItems());
  // Une ligne par produit du frigo concerné ; état de départ prudent : « Il en reste ».
  const rows = matched.filter((r) => r.item).map((r) => ({ item: r.item, label: r.ing.name, qty: r.ing.qty, state: "left", shop: false }));
  const hors = matched.filter((r) => !r.item).map((r) => r.ing);
  const extra = [];
  const hasIngs = ings.length > 0;

  const body = el(html`<div class="eaten">
    <p class="c2 t-sub" style="margin:0 0 4px">${meal.title}</p>
    <p class="sr" role="status" aria-live="polite" data-live></p>
    <div data-rows></div>
    <div data-hors></div>
    <p class="r-lab" data-other-lab></p>
    <div class="chips" data-chips></div>
    <form class="add-row" novalidate style="margin-top:10px"><input class="input" name="free" maxlength="60" placeholder="Autre chose, ex. huile d'olive" autocomplete="off" enterkeyhint="done" aria-label="Autre chose utilisé, saisie libre"><button class="btn secondary" aria-label="Ajouter">${ic("plus")}</button></form>
    <div data-freelist class="chips" style="margin-top:8px"></div>
  </div>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-ok>${ic("check", "sm")} Mettre à jour le frigo</button><button class="btn ghost block" data-skip>Juste marquer comme mangé</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Qu'a-t-on utilisé ?", body, foot, full: true });
  const live = body.querySelector("[data-live]");

  const rowEl = (r) => {
    const e = foodEmoji(r.label);
    const id = `es${Math.random().toString(36).slice(2, 7)}`;
    const node = el(html`<div class="eat-row" role="group" aria-labelledby="${id}">
      <div class="eat-name"><span aria-hidden="true">${e || ""}</span><b id="${id}" class="title">${r.item.name}</b>${r.item.qty ? html`<span class="c2 t-note">${r.item.qty}</span>` : ""}${r.extra ? html`<button type="button" class="eat-x" data-rm aria-label="Retirer ${r.item.name}">${ic("close", "xs")}</button>` : ""}</div>
      <div class="seg3" role="radiogroup" aria-label="${r.item.name}">${STATES.map(([v, l]) => html`<button type="button" role="radio" data-v="${v}" aria-checked="${r.state === v}" tabindex="${r.state === v ? 0 : -1}" class="s-${v}">${l}</button>`)}</div>
      <div class="eat-shop" ${r.state === "done" ? "" : "hidden"}><button type="button" class="chip" data-shop aria-pressed="${r.shop}">${ic("basket", "xs")} À racheter</button></div>
    </div>`);
    const set = (v) => {
      r.state = v;
      node.querySelectorAll("[data-v]").forEach((b) => { const on = b.dataset.v === v; b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; });
      node.querySelector(".eat-shop").hidden = v !== "done";
      if (v !== "done") { r.shop = false; node.querySelector("[data-shop]").setAttribute("aria-pressed", "false"); }
      live.textContent = `${r.item.name} : ${STATES.find((x) => x[0] === v)[1]}`;
    };
    node.querySelectorAll("[data-v]").forEach((b, i, all) => {
      b.onclick = () => set(b.dataset.v);
      b.onkeydown = (ev) => {
        const d = ev.key === "ArrowRight" || ev.key === "ArrowDown" ? 1 : ev.key === "ArrowLeft" || ev.key === "ArrowUp" ? -1 : 0;
        if (!d) return;
        ev.preventDefault();
        const nx = all[(i + d + all.length) % all.length];
        set(nx.dataset.v); nx.focus();
      };
    });
    node.querySelector("[data-shop]").onclick = (ev) => { r.shop = !r.shop; ev.currentTarget.setAttribute("aria-pressed", r.shop); };
    node.querySelector("[data-rm]")?.addEventListener("click", () => { rows.splice(rows.indexOf(r), 1); draw(); });
    return node;
  };
  const draw = () => {
    const box = body.querySelector("[data-rows]");
    if (rows.length) {
      box.replaceChildren(el(html`<div><p class="r-lab" style="margin-top:12px">Au frigo</p></div>`), ...rows.map(rowEl));
    } else {
      box.replaceChildren(el(html`<p class="c2 t-sub" style="margin:14px 0 0">${hasIngs ? "Rien de ce plat n'est dans le frigo." : "Ce repas n'a pas d'ingrédients notés. Choisis ce qui a été utilisé dans le frigo."}</p>`));
    }
    body.querySelector("[data-hors]").replaceChildren(...(hors.length ? [el(html`<div><p class="r-lab">Hors stock</p><ul class="tagrow" aria-label="Ingrédients qui n'étaient pas au frigo">${hors.map((i) => html`<li class="tagc"><span>${K.ingredientLabel(i)}</span></li>`)}</ul><p class="c2 t-note" style="margin:6px 0 0">Informatif : rien à retirer du frigo.</p></div>`)] : []));
    const used = new Set(rows.map((r) => r.item.id));
    const dl = (iso) => { if (!iso) return null; const t = new Date(); t.setHours(12, 0, 0, 0); return Math.round((S.parseISO(iso) - t) / 864e5); };
    const free = K.pantryItems().filter((p) => !used.has(p.id)).sort((a, b) => (a.expires_on || "9999").localeCompare(b.expires_on || "9999"));
    body.querySelector("[data-other-lab]").textContent = hasIngs || rows.length ? "Autre chose utilisé ?" : "Dans le frigo";
    body.querySelector("[data-chips]").replaceChildren(...free.slice(0, 40).map((p) => {
      const d = dl(p.expires_on), soon = d != null && d <= 2;
      const b = el(html`<button type="button" class="chip ${soon ? "soon" : ""}">${ic("plus", "xs")} ${p.name}${soon ? html`<span class="t-note"> ${d < 0 ? "périmé" : d === 0 ? "aujourd'hui" : d === 1 ? "demain" : "2 j"}</span>` : ""}</button>`);
      b.onclick = () => { rows.push({ item: p, label: p.name, qty: null, state: "left", shop: false, extra: true }); draw(); live.textContent = `${p.name} ajouté`; };
      return b;
    }));
    if (!free.length) body.querySelector("[data-chips]").replaceChildren(el(html`<span class="c3 t-note">Rien d'autre au frigo.</span>`));
    body.querySelector("[data-freelist]").replaceChildren(...extra.map((x, i) => { const b = el(html`<button type="button" class="chip" aria-label="Retirer ${x}">${x} ${ic("close", "xs")}</button>`); b.onclick = () => { extra.splice(i, 1); draw(); }; return b; }));
  };
  draw();
  body.querySelector("form").onsubmit = (ev) => {
    ev.preventDefault();
    const inp = ev.currentTarget.free, v = inp.value.trim();
    if (!v) return;
    const hit = K.bestMatch(v, K.pantryItems().filter((p) => !rows.some((r) => r.item.id === p.id)));
    if (hit) rows.push({ item: hit, label: hit.name, qty: null, state: "left", shop: false, extra: true });
    else extra.push(v.slice(0, 60));
    inp.value = "";
    draw();
  };

  async function confirm(skip) {
    const use = skip ? [] : rows;
    const removed = use.filter((r) => r.state === "done").map((r) => r.item);
    const shopNames = use.filter((r) => r.state === "done" && r.shop).map((r) => r.item.name);
    const recipe = meal.recipe_id ? K.recipeById(meal.recipe_id) : null;
    const at = new Date().toISOString();
    const journal = { by: S.meId(), items: use.map((r) => ({ name: r.item.name, state: r.state })), extra: skip ? [] : extra.slice(), hors: hors.map((i) => i.name) };
    const patch = { consumed_at: at, consumed: journal };
    // Un plat compte une seule fois pour un jour donné : si « Cuisinée » l'a déjà compté ce jour-là, on ne recompte pas.
    const counts = recipe && recipe.last_cooked_on !== meal.day;
    const rpatch = counts ? { times_cooked: (recipe.times_cooked || 0) + 1, last_cooked_on: meal.day } : null;
    const before = counts ? { times_cooked: recipe.times_cooked || 0, last_cooked_on: recipe.last_cooked_on || null } : null;
    s.close();
    await S.write(async () => {
      for (const it of removed) await api.remove("pantry", { id: it.id });
      await api.update("meals", { id: meal.id }, patch);
      if (rpatch) await api.update("saved_recipes", { id: recipe.id }, rpatch);
    }, (D) => {
      const ids = new Set(removed.map((x) => x.id));
      D.pantry = (D.pantry || []).filter((p) => !ids.has(p.id));
      Object.assign(D.meals.find((x) => x.id === meal.id) || {}, patch);
      if (rpatch) Object.assign((D.savedRecipes || []).find((x) => x.id === recipe.id) || {}, rpatch);
    });
    const shopped = shopNames.length ? await K.addToShopping(shopNames) : [];
    let undone = false;
    const n = removed.length;
    toast(n ? `Mangé. ${n} produit${n > 1 ? "s" : ""} retiré${n > 1 ? "s" : ""} du frigo` : "Repas marqué comme mangé", {
      label: "Annuler", duration: 8000,
      run: async () => {
        if (undone) return; undone = true;
        const back = removed.map((it) => Object.fromEntries(PANTRY_COLS.map((c) => [c, it[c] ?? null])));
        await S.write(async () => {
          if (back.length) await api.insert("pantry", back);
          for (const r of shopped) await api.remove("shopping", { id: r.id });
          await api.update("meals", { id: meal.id }, { consumed_at: null, consumed: null });
          if (before) await api.update("saved_recipes", { id: recipe.id }, before);
        }, (D) => {
          (D.pantry ||= []).unshift(...removed);
          const sid = new Set(shopped.map((r) => r.id));
          D.shopping = D.shopping.filter((x) => !sid.has(x.id));
          Object.assign(D.meals.find((x) => x.id === meal.id) || {}, { consumed_at: null, consumed: null });
          if (before) Object.assign((D.savedRecipes || []).find((x) => x.id === recipe.id) || {}, before);
        });
        toast("Annulé");
      },
    });
    setTimeout(() => { if (!undone) openKeepRecipe(meal.id); }, 450);
  }
  foot.querySelector("[data-ok]").onclick = () => confirm(false);
  foot.querySelector("[data-skip]").onclick = () => confirm(true);
  return s;
}

// Rouvrir un repas marqué comme mangé : les produits déjà retirés ne reviennent pas tout seuls.
export async function reopenMeal(mealId) {
  const patch = { consumed_at: null, consumed: null };
  await S.write(() => api.update("meals", { id: mealId }, patch), (D) => Object.assign(D.meals.find((x) => x.id === mealId) || {}, patch));
  toast("Repas rouvert. Le frigo n'a pas été modifié.");
}
