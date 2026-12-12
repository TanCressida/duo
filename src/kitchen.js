// Cuisine sans interface : rapprochement ingrédients et stock, lecture de lignes, recettes enregistrées, repas.
import { api } from "./api.js";
import * as S from "./store.js";
import { withCategory, scheduleAI } from "./shopcat.js";
import { dishEmoji } from "./food.js";

/* ---------- Noms d'ingrédients ---------- */
export const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").replace(/\s+/g, " ").trim();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// « 3 cuillères à soupe de miso » -> { qty: "3 cuillères à soupe", name: "miso" } ; « 6 œufs » -> { qty: "6", name: "œufs" }.
const QTY = /^\s*(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|une?|demi|½)\s*(kg|g|mg|l|cl|ml|dl|cuill[eè]res?\s+à\s+(?:soupe|caf[eé])|c\.?\s*à\s*[sc]\.?|bo[iî]tes?|sachets?|tranches?|gousses?|pinc[ée]es?|bouquets?|branches?|pots?|briques?|barquettes?|paquets?|verres?|filets?|morceaux?)?\s*(?:de |d'|d’)?\s*(\S.*)$/i;
export function splitQty(text) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  const m = t.match(QTY);
  if (!m) return { qty: null, name: t };
  const qty = `${m[1]}${m[2] ? " " + m[2] : ""}`.replace(/\s+/g, " ").trim();
  // « 2 lait » : un nombre seul suivi d'un mot reste une quantité.
  return { qty, name: m[3].trim() };
}

const STOP = new Set(["de", "du", "des", "d", "la", "le", "les", "l", "un", "une", "au", "aux", "en", "a", "et", "frais", "fraiche", "fraiches", "bio", "maison"]);
const single = (w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);
export function tokens(name) {
  let t = norm(name).replace(/\([^)]*\)/g, " ");
  t = t.replace(/\bpommes? de terre\b/g, "patate").replace(/\bblancs? de (poulet|dinde)\b/g, "$1").replace(/\bfilets? de (poulet|dinde)\b/g, "$1");
  return t.split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map(single);
}
// 1 : mêmes mots ; 0,8 : même mot de tête et l'un contient l'autre ; sinon 0.
export function score(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.length || !B.length) return 0;
  const sa = new Set(A), sb = new Set(B);
  const inter = [...sa].filter((x) => sb.has(x)).length;
  if (inter === sa.size && inter === sb.size) return 1;
  if (A[0] === B[0] && (inter === sa.size || inter === sb.size)) return 0.8;
  return 0;
}
// Meilleur produit du stock pour un ingrédient (à égalité, celui qui expire le plus tôt).
export function bestMatch(name, items, taken = new Set()) {
  let best = null, bs = 0;
  for (const it of items) {
    if (taken.has(it.id)) continue;
    const s = score(name, it.name);
    if (s < 0.8) continue;
    if (s > bs || (s === bs && best && (it.expires_on || "9999") < (best.expires_on || "9999"))) { best = it; bs = s; }
  }
  return best;
}
// Associe chaque ingrédient à un produit du stock, un produit n'étant utilisé qu'une fois.
export function matchPantry(ingredients, items) {
  const taken = new Set();
  return ingredients.map((ing) => {
    const hit = bestMatch(splitQty(ing.name).name, items, taken);
    if (hit) taken.add(hit.id);
    return { ing, item: hit || null };
  });
}

/* ---------- Ingrédients ---------- */
export function normIngredient(x) {
  if (typeof x === "string") { const { qty, name } = splitQty(x); return name ? { name: cap(name).slice(0, 80), ...(qty ? { qty } : {}) } : null; }
  if (x && typeof x.name === "string" && x.name.trim()) { const o = { name: cap(x.name.trim()).slice(0, 80) }; if (x.qty) o.qty = String(x.qty).slice(0, 30); return o; }
  return null;
}
export const normIngredients = (list) => (Array.isArray(list) ? list : []).map(normIngredient).filter(Boolean).slice(0, 40);
export const parseLines = (text) => normIngredients(String(text || "").split(/\n+/).map((l) => l.replace(/^[\s\-•*·]+/, "").trim()).filter(Boolean));
export const ingredientLabel = (i) => (i.qty ? `${i.qty} ${i.name}` : i.name);
export const stepsFromText = (text) => String(text || "").split(/\n+/).map((l) => l.replace(/^\s*(?:\d+\s*[.)\-:]|[\-•*])\s*/, "").trim()).filter(Boolean).slice(0, 30);

/* ---------- Stock ---------- */
export const pantryItems = () => S.D()?.pantry || [];
// Ce qui est au frigo et ce qu'il faut acheter pour une liste d'ingrédients.
export function stockStatus(ingredients) {
  const rows = matchPantry(ingredients, pantryItems());
  return { have: rows.filter((r) => r.item).map((r) => r.ing), buy: rows.filter((r) => !r.item).map((r) => r.ing), rows };
}

/* ---------- Courses ---------- */
export async function addToShopping(names) {
  const have = new Set((S.D().shopping || []).filter((x) => !x.checked && !x.archived_at).map((x) => norm(x.name)));
  // Accepte des libellés (« 300 g Pâtes ») ou des ingrédients {name, qty} : la quantité va dans son champ.
  const parsed = names.map((n) => (n && typeof n === "object" ? { name: String(n.name || "").trim(), qty: n.qty ? String(n.qty).slice(0, 30) : null } : (() => { const { qty, name } = splitQty(String(n).trim()); return { name: String(name || "").trim(), qty: qty || null }; })())).filter((x) => x.name);
  const seen = new Set();
  const rows = parsed.filter((x) => { const k = norm(x.name); if (have.has(k) || seen.has(k)) return false; seen.add(k); return true; }).map((x) => withCategory({ name: cap(x.name).slice(0, 80), qty: x.qty }));
  if (!rows.length) return [];
  const out = await S.write(() => api.insert("shopping", rows), (D) => D.shopping.unshift(...rows.map((r, i) => ({ id: "tmp" + i + Date.now(), checked: false, added_by: S.meId(), created_at: new Date().toISOString(), ...r }))));
  scheduleAI();
  return Array.isArray(out) ? out : [];
}

/* ---------- Recettes enregistrées ---------- */
export const recipes = () => S.D()?.savedRecipes || [];
export const recipeById = (id) => recipes().find((r) => r.id === id);
export const recipeByTitle = (title) => { const k = norm(title); return recipes().find((r) => norm(r.title) === k); };
const clampInt = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
export function recipeRow(r) {
  return {
    title: String(r.title || "").trim().slice(0, 120),
    emoji: r.emoji ? String(r.emoji).slice(0, 16) : null,
    image_query: r.image_query ? String(r.image_query).slice(0, 120) : null,
    source: ["ia", "hellofresh", "manuel"].includes(r.source) ? r.source : "manuel",
    servings: clampInt(r.servings, 1, 24),
    minutes: clampInt(r.minutes, 1, 1440),
    ingredients: normIngredients(r.ingredients),
    steps: (Array.isArray(r.steps) ? r.steps : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 30),
    tip: r.tip ? String(r.tip).trim().slice(0, 400) : null,
    notes: r.notes ? String(r.notes).trim().slice(0, 1000) : null,
    tags: Array.isArray(r.tags) ? r.tags.slice(0, 10) : [],
  };
}
export async function saveRecipe(r, extra = {}) {
  const row = { ...recipeRow(r), rating: 0, favorite: false, times_cooked: 0, ...extra };
  if (!row.title) return null;
  const out = await S.write(() => api.insert("saved_recipes", row), (D) => { (D.savedRecipes ||= []).unshift({ id: "tmp" + Date.now(), created_at: new Date().toISOString(), created_by: S.meId(), ...row }); });
  return out?.[0] || null;
}
export async function patchRecipe(id, patch) {
  await S.write(() => api.update("saved_recipes", { id }, patch), (D) => Object.assign((D.savedRecipes || []).find((x) => x.id === id) || {}, patch));
}
// Recette liée à un repas : par son lien, sinon par son titre.
export const recipeOfMeal = (m) => (m.recipe_id && recipeById(m.recipe_id)) || recipeByTitle(m.title) || null;
async function linkMeal(meal, recipeId) {
  if (!meal?.id || String(meal.id).startsWith("tmp") || !recipeId || String(recipeId).startsWith("tmp")) return;
  await S.write(() => api.update("meals", { id: meal.id }, { recipe_id: recipeId }), (D) => Object.assign(D.meals.find((x) => x.id === meal.id) || {}, { recipe_id: recipeId }));
}
const asRecipe = (m) => ({ title: m.title, source: m.source === "hellofresh" ? "hellofresh" : "manuel", ingredients: mealIngredients(m), emoji: dishEmoji(m.title) });
/* Notes : 4 étoiles, une note par personne, moyenne du foyer arrondie à l'entier supérieur (jamais d'entre-deux). */
export const RATING_MAX = 4;
export const RATING_LABELS = ["", "Plus jamais", "Bof", "On refait", "On adore"];
const clampRate = (v) => Math.max(0, Math.min(RATING_MAX, Math.round(Number(v) || 0)));
export const ratingsOf = (r) => {
  const o = r?.ratings && typeof r.ratings === "object" ? r.ratings : {};
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clampRate(v)]).filter(([, v]) => v > 0));
};
export function householdRating(r) {
  const v = Object.values(ratingsOf(r));
  if (!v.length) return clampRate(r?.rating);
  return clampRate(Math.floor(v.reduce((a, b) => a + b, 0) / v.length + 0.5));
}
export const myRating = (r) => ratingsOf(r)[S.meId()] || 0;
export const otherRating = (r) => { const o = S.other(); return o ? ratingsOf(r)[o.user_id] || 0 : 0; };
export function ratingPatch(r, v) {
  const ratings = { ...ratingsOf(r) };
  if (clampRate(v) > 0) ratings[S.meId()] = clampRate(v); else delete ratings[S.meId()];
  return { ratings, rating: householdRating({ ratings }) };
}
export async function rateRecipe(r, v) { await patchRecipe(r.id, ratingPatch(r, v)); }

// Une recette « touchée » porte du vécu (notes, cuisinée, étapes) ; sinon elle n'est qu'un plat gardé d'un tap.
export const untouched = (r) => !Object.keys(ratingsOf(r)).length && !(r.rating > 0) && !(r.times_cooked > 0) && !r.notes && !r.tip && !(r.steps || []).length;
export const hasMealFor = (r) => (S.D()?.meals || []).some((m) => m.recipe_id === r.id || (m.title && norm(m.title) === norm(r.title)));
const RECIPE_COLS = ["title", "emoji", "image_query", "source", "servings", "minutes", "ingredients", "steps", "tip", "notes", "tags", "rating", "ratings", "favorite", "times_cooked", "last_cooked_on"];
// Retire le cœur. Un plat gardé d'un tap, jamais travaillé, retourne dans « Nos repas, à garder ? » ; sinon il reste (hors favoris).
// Renvoie "removed" ou "kept" ; undo() rétablit l'état d'avant.
export async function unfavorite(r) {
  if (String(r.id).startsWith("tmp")) return { state: "kept", undo: async () => {} };
  if (untouched(r) && hasMealFor(r)) {
    const snap = Object.fromEntries(RECIPE_COLS.map((c) => [c, r[c] ?? null])); snap.ratings = r.ratings || {}; snap.tags = r.tags || [];
    await deleteRecipe(r.id);
    return { state: "removed", undo: async () => { await saveRecipe(snap, { ...snap }); } };
  }
  await patchRecipe(r.id, { favorite: false });
  return { state: "kept", undo: async () => { await patchRecipe(r.id, { favorite: true }); } };
}
// Un tap : garde le plat dans le répertoire ; un second tap le retire (voir unfavorite).
export async function toggleMealFavorite(meal) {
  const r = recipeOfMeal(meal);
  if (r) {
    if (String(r.id).startsWith("tmp")) return !!r.favorite;
    if (r.favorite) { await unfavorite(r); return false; }
    await patchRecipe(r.id, { favorite: true });
    if (!meal.recipe_id) await linkMeal(meal, r.id);
    return true;
  }
  const saved = await saveRecipe(asRecipe(meal), { favorite: true });
  if (saved) await linkMeal(meal, saved.id);
  return true;
}
export async function rateMeal(meal, rating) {
  const r = recipeOfMeal(meal);
  if (r && !String(r.id).startsWith("tmp")) { await rateRecipe(r, rating); if (!meal.recipe_id) await linkMeal(meal, r.id); return r; }
  if (r) return r;
  const saved = await saveRecipe(asRecipe(meal), ratingPatch({}, rating));
  if (saved) await linkMeal(meal, saved.id);
  return saved;
}
// « On l'a cuisinée » : compte une fois, retient la date, et clôt le repas prévu ce jour-là pour ne pas le compter deux fois.
export async function markCooked(r, day) {
  const meal = (S.D()?.meals || []).find((m) => m.day === day && !m.consumed_at && (m.recipe_id === r.id || (m.title && norm(m.title) === norm(r.title))));
  // Même règle que « Mangé » (eaten.js) : un plat n'est compté qu'une fois pour un jour donné.
  const already = r.last_cooked_on === day;
  const patch = { times_cooked: (r.times_cooked || 0) + (already ? 0 : 1), last_cooked_on: !r.last_cooked_on || day > r.last_cooked_on ? day : r.last_cooked_on };
  const before = { times_cooked: r.times_cooked || 0, last_cooked_on: r.last_cooked_on || null };
  if (!already) await patchRecipe(r.id, patch);
  const at = new Date().toISOString();
  if (meal) await S.write(() => api.update("meals", { id: meal.id }, { consumed_at: at, recipe_id: r.id }), (D) => Object.assign(D.meals.find((x) => x.id === meal.id) || {}, { consumed_at: at, recipe_id: r.id }));
  return { meal, undo: async () => { await patchRecipe(r.id, before); if (meal) await S.write(() => api.update("meals", { id: meal.id }, { consumed_at: null }), (D) => Object.assign(D.meals.find((x) => x.id === meal.id) || {}, { consumed_at: null })); } };
}
// Repas déjà posés dont le plat n'est pas encore dans le répertoire (un titre, une seule fois), les plus récents d'abord.
export function unsavedMeals(limit = 6) {
  const seen = new Set(), out = [];
  const meals = (S.D()?.meals || []).filter((m) => m.title && !recipeOfMeal(m)).sort((a, b) => String(b.day || "").localeCompare(String(a.day || "")) || String(b.created_at || "").localeCompare(String(a.created_at || "")));
  for (const m of meals) { const k = norm(m.title); if (seen.has(k)) continue; seen.add(k); out.push(m); if (out.length >= limit) break; }
  return out;
}
export async function deleteRecipe(id) {
  await S.write(() => api.remove("saved_recipes", { id }), (D) => { D.savedRecipes = (D.savedRecipes || []).filter((x) => x.id !== id); });
}

/* ---------- Repas ---------- */
export const slotOfMeal = (m) => (m.slot === "midi" ? "midi" : "soir");
export const SLOT_LABEL = { midi: "Midi", soir: "Soir" };
export const mealsOn = (day) => (S.D()?.meals || []).filter((m) => m.day === day).sort((a, b) => (slotOfMeal(a) === "midi" ? 0 : 1) - (slotOfMeal(b) === "midi" ? 0 : 1));
export function mealIngredients(m) {
  if (Array.isArray(m.ingredients) && m.ingredients.length) return normIngredients(m.ingredients);
  const r = m.recipe_id && recipeById(m.recipe_id);
  return r ? normIngredients(r.ingredients) : [];
}
export function mealRow(m) {
  return {
    title: String(m.title || "").trim().slice(0, 120), source: m.source === "hellofresh" ? "hellofresh" : "maison", day: m.day || null, slot: m.slot === "midi" ? "midi" : "soir",
    cook_id: m.cook_id || null, together: !!m.together, box_month: m.box_month || null,
    ingredients: m.ingredients && m.ingredients.length ? normIngredients(m.ingredients) : null,
    recipe_id: m.recipe_id && !String(m.recipe_id).startsWith("tmp") ? m.recipe_id : null,
    special_label: m.special_label ? String(m.special_label).trim().slice(0, 60) : null,
  };
}
export async function insertMeal(m) {
  const row = mealRow(m);
  const out = await S.write(() => api.insert("meals", row), (D) => D.meals.unshift({ id: "tmp" + Date.now(), ...row }));
  return out?.[0] || null;
}
export const iso = S.iso;

// Heure à partir de laquelle on propose « Qu'a-t-on mangé ? ».
export function mealPassed(m, now = new Date()) {
  if (!m.day) return false;
  const end = new Date(`${m.day}T${slotOfMeal(m) === "midi" ? "14:00" : "21:00"}:00`);
  return now >= end;
}
