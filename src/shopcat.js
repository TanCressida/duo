// Rayons de la liste de courses : règles du foyer, classement local, tri automatique par l'IA.
import { api } from "./api.js";
import * as S from "./store.js";
import { classify, ruleKey, isCategory } from "./categories.js";

const rules = () => S.D()?.categoryRules || [];
export const ruleFor = (name) => {
  const k = ruleKey(name);
  const c = rules().find((r) => r.name_norm === k)?.category;
  return c && isCategory(c) ? c : null;
};

/** Rayon d'un article : celui qui est enregistré, sinon celui que le foyer ou le dictionnaire donnent tout de suite (rien n'est écrit). */
export const effectiveCategory = (it) => (it.category && isCategory(it.category) ? it.category : ruleFor(it.name) || classify(it.name) || null);

/** Ajoute à une ligne de courses sa catégorie quand elle est connue tout de suite (règle du foyer, puis dictionnaire). */
export function withCategory(row) {
  const user = ruleFor(row.name);
  if (user) return { ...row, category: user, category_source: "user" };
  const auto = classify(row.name);
  return auto ? { ...row, category: auto, category_source: "auto" } : row;
}

/** Choix manuel d'un rayon : l'article change et le foyer retient la règle pour la prochaine fois. */
export async function setCategory(it, category) {
  if (!isCategory(category)) return;
  const at = new Date().toISOString();
  const patch = { category, category_source: "user", classified_at: at };
  const key = ruleKey(it.name);
  await S.write(async () => {
    await api.update("shopping", { id: it.id }, patch);
    if (key) await api.upsert("category_rules", { name_norm: key, category, updated_at: at }, "household_id,name_norm");
  }, (D) => {
    Object.assign(D.shopping.find((x) => x.id === it.id) || {}, patch);
    const list = (D.categoryRules ||= []);
    const r = list.find((x) => x.name_norm === key);
    if (r) r.category = category; else if (key) list.push({ id: "tmp" + Date.now(), name_norm: key, category });
  });
}

/* ---------- Tri par l'IA ---------- */
export const ai = { busy: false, error: null };
let listener = null, timer = null, tries = 0;
export const onAIState = (fn) => { listener = fn; };
const paint = () => listener && listener();

const live = () => (S.D()?.shopping || []).filter((x) => !x.archived_at && !x.checked);
/** Articles que l'IA peut classer : ceux sans rayon, ou tous ceux que l'utilisateur n'a pas choisis eux-mêmes (tri forcé). */
export const classifiable = (force) => live().filter((x) => (force ? x.category_source !== "user" : !effectiveCategory(x)));
export const hasAIMarks = () => live().some((x) => x.category_source === "ia");

/** Lance le tri quelques secondes après la dernière saisie. */
export function scheduleAI(delay = 3000) {
  clearTimeout(timer);
  timer = setTimeout(() => runAI(), delay);
}

export async function runAI({ force = false } = {}) {
  if (ai.busy) return;
  const items = classifiable(force).slice(0, 60);
  if (!items.length) return;
  // Un article tout juste ajouté n'a pas encore son identifiant définitif : on attend la synchronisation.
  if (items.some((x) => String(x.id).startsWith("tmp"))) {
    if (tries++ < 6) scheduleAI(1500);
    return;
  }
  tries = 0;
  ai.busy = true; ai.error = null; paint();
  try {
    const res = await api.categorize(items.map((x) => ({ id: x.id, name: x.name })));
    const at = new Date().toISOString();
    // On n'écrase jamais un choix fait entre-temps par l'utilisateur.
    const out = (res?.items || []).filter((r) => isCategory(r.category) && live().some((x) => x.id === r.id && x.category_source !== "user"));
    if (out.length) {
      await S.write(async () => {
        await Promise.all(out.map((r) => api.update("shopping", { id: r.id }, { category: r.category, category_source: "ia", classified_at: at })));
      }, (D) => {
        for (const r of out) Object.assign(D.shopping.find((x) => x.id === r.id) || {}, { category: r.category, category_source: "ia", classified_at: at });
      });
    } else ai.error = "format";
  } catch (e) {
    console.error(e);
    ai.error = e?.code === "limit" ? "limit" : "net";
  } finally {
    ai.busy = false;
    paint();
  }
}
