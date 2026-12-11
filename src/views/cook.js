// Qui cuisine : avatars, sélecteur à tuiles, choix rapide depuis un repas.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, openSheet, toast } from "../ui.js";
import { avatarOf } from "../avatar.js";

const initialOf = (id) => (S.nameOf(id, { self: S.me()?.display_name || "M" }) || "?").charAt(0);

// Pastille ronde d'une personne : photo, sinon initiale sur sa couleur.
export function cav(userId, cls = "") {
  const av = avatarOf(userId);
  return html`<span class="cav p-${S.colorOf(userId)} ${cls}" style="${av.style}" aria-hidden="true">${av.img ? html`<img src="${av.img}" alt="">` : av.initial || initialOf(userId)}</span>`;
}
const cavNone = (cls = "") => html`<span class="cav none ${cls}" aria-hidden="true">?</span>`;
export function cavTogether(cls = "") {
  const ids = S.members().slice(0, 2).map((m) => m.user_id);
  return html`<span class="cav-pair ${cls}" aria-hidden="true">${ids.map((id) => cav(id, cls))}</span>`;
}

export const cookKind = (m) => (m.together ? "together" : m.cook_id ? "one" : "none");
export function cookBadge(m, cls = "") {
  const k = cookKind(m);
  return k === "together" ? cavTogether(cls) : k === "one" ? cav(m.cook_id, cls) : cavNone(cls);
}
export function cookName(m) {
  const k = cookKind(m);
  return k === "together" ? "Ensemble" : k === "one" ? S.nameOf(m.cook_id, { self: "Moi" }) : "Qui cuisine ?";
}
// Phrase pour les lecteurs d'écran et les infobulles.
export const cookSpoken = (m) => {
  const k = cookKind(m);
  return k === "together" ? "Vous cuisinez ensemble" : k === "one" ? `${S.nameOf(m.cook_id, { self: "Vous cuisinez" })}${m.cook_id === S.meId() ? "" : " cuisine"}` : "Personne n'est encore désigné pour cuisiner";
};

// Choix du cuisinier : tuiles avec avatar, un seul choix, « À décider » explicite.
export function cookChoice(value, onChange, { label = "Qui cuisine" } = {}) {
  const o = S.other();
  const opts = [
    { id: S.meId(), label: "Moi", art: () => cav(S.meId(), "lg"), v: { cook_id: S.meId(), together: false } },
    ...(o ? [{ id: o.user_id, label: o.display_name, art: () => cav(o.user_id, "lg"), v: { cook_id: o.user_id, together: false } }] : []),
    { id: "together", label: "Ensemble", art: () => cavTogether("lg"), v: { cook_id: null, together: true } },
    { id: "none", label: "À décider", art: () => cavNone("lg"), v: { cook_id: null, together: false } },
  ];
  const wrap = el(html`<div class="cookpick" role="radiogroup" aria-label="${label}">${opts.map((x) => html`<button type="button" class="ck" role="radio" data-id="${x.id}" aria-checked="false">${x.art()}<span class="ck-l ellipsis">${x.label}</span></button>`)}</div>`);
  let cur = { cook_id: value?.cook_id || null, together: !!value?.together };
  const idOf = (v) => (v.together ? "together" : v.cook_id || "none");
  const paint = () => wrap.querySelectorAll(".ck").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.id === idOf(cur))));
  wrap.querySelectorAll(".ck").forEach((b) => b.onclick = () => {
    cur = { ...opts.find((x) => x.id === b.dataset.id).v };
    paint();
    onChange({ ...cur });
  });
  wrap.set = (v) => { cur = { cook_id: v.cook_id || null, together: !!v.together }; paint(); };
  paint();
  return wrap;
}

// Réaffecter le cuisinier d'un repas déjà posé : une seule touche suffit.
export async function setCook(meal, v) {
  if (!meal?.id || String(meal.id).startsWith("tmp")) { toast("Enregistrement en cours, réessayez dans un instant"); return false; }
  const patch = { cook_id: v.cook_id || null, together: !!v.together };
  await S.write(() => api.update("meals", { id: meal.id }, patch), (D) => Object.assign(D.meals.find((x) => x.id === meal.id) || {}, patch));
  return true;
}
export function openCookQuick(meal) {
  const body = el(html`<div><p class="c2 t-sub" style="margin:0 0 14px">${meal.title}</p><div data-pick></div></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Qui cuisine ?", body });
  body.querySelector("[data-pick]").replaceWith(cookChoice(meal, async (v) => {
    s.close();
    if (await setCook(meal, v)) toast(v.together ? "Vous cuisinez ensemble" : v.cook_id ? `${S.nameOf(v.cook_id, { self: "Vous cuisinez" })}${v.cook_id === S.meId() ? "" : " cuisine"}` : "À décider plus tard");
  }));
  return s;
}
