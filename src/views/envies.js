// Nos envies : sorties, restos, films et escapades à tester à deux, et un tirage au sort.
import { bindAddField } from "../addField.js";
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, ico, raw, openSheet, toast, swipeable } from "../ui.js";
import { artWishes } from "../art.js";

export const KINDS = {
  resto: { label: "Resto", icon: "plate" },
  film: { label: "Film", icon: "carnet" },
  escapade: { label: "Escapade", icon: "suitcase" },
  sortie: { label: "Sortie", icon: "sparkle" },
  autre: { label: "Autre", icon: "heart" },
};
export const wishes = () => (S.D()?.wishes || []).filter((w) => !w.done_on);

export async function addWish(title, kind) {
  const row = { title: title.trim().slice(0, 100), kind };
  if (!row.title) return;
  await S.write(() => api.insert("wishes", row), (D) => { (D.wishes ||= []).unshift({ id: "tmp" + Date.now(), added_by: S.meId(), created_at: new Date().toISOString(), done_on: null, ...row }); });
}
export const pick = () => { const l = wishes(); return l.length ? l[Math.floor(Math.random() * l.length)] : null; };

export function openWishes({ onPick } = {}) {
  let kind = "resto";
  const s = openSheet({ className: "u-couple", title: "Nos envies", full: true });
  const draw = () => {
    const list = S.D()?.wishes || [];
    const open = list.filter((w) => !w.done_on);
    const done = list.filter((w) => w.done_on).slice(0, 5);
    const body = el(html`<div>
      ${open.length || done.length ? "" : html`<div class="art-wrap">${raw(artWishes())}<p class="t-head" style="margin:10px 0 2px;text-align:center">Rien sur la liste</p><p class="c2 t-sub" style="margin:0;text-align:center">Un resto vu en passant, un film, une escapade : note-le ici pour ne pas l'oublier.</p></div>`}
      <form class="add-row" novalidate><input class="input" name="w" maxlength="100" placeholder="Une envie à deux" autocomplete="off" enterkeyhint="enter" aria-label="Nouvelle envie"><button class="btn primary" aria-label="Ajouter">${ic("plus")}</button></form>
      <div class="chips" style="margin-top:10px">${Object.entries(KINDS).map(([k, v]) => html`<button type="button" class="chip" data-k="${k}" aria-pressed="${k === kind}">${v.label}</button>`)}</div>
      ${open.length ? html`<button class="btn secondary block" data-draw style="margin-top:16px">${ic("sparkle", "sm")} Tirer au sort</button>` : ""}
      <div class="list" data-open style="margin-top:16px"></div>
      ${done.length ? html`<h2 class="section-title t-cap c2 upper">Déjà faites</h2><div class="list" data-done></div>` : ""}
    </div>`);
    const lo = body.querySelector("[data-open]");
    open.forEach((w) => {
      const r = el(html`<button class="li plain" style="text-align:left"><span class="kind-ic">${ico(KINDS[w.kind]?.icon || "heart", "sm")}</span><span class="grow"><span class="title">${w.title}</span> <span class="c3 t-sub">${KINDS[w.kind]?.label || ""}</span></span><span class="tag">${ic("check", "xs")} Fait</span></button>`);
      r.onclick = async () => { const d = S.iso(new Date()); await S.write(() => api.update("wishes", { id: w.id }, { done_on: d }), (D) => Object.assign(D.wishes.find((x) => x.id === w.id) || {}, { done_on: d })); draw(); };
      lo.append(swipeable(r, { label: "Retirer", onAction: async () => { await S.write(() => api.remove("wishes", { id: w.id }), (D) => { D.wishes = D.wishes.filter((x) => x.id !== w.id); }); draw(); } }));
    });
    const ld = body.querySelector("[data-done]");
    done.forEach((w) => ld?.append(el(html`<div class="li"><span class="kind-ic">${ico(KINDS[w.kind]?.icon || "heart", "sm")}</span><span class="grow c2">${w.title}</span></div>`)));
    body.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => { kind = b.dataset.k; body.querySelectorAll("[data-k]").forEach((x) => x.setAttribute("aria-pressed", x === b)); });
    bindAddField(body.querySelector("form"), { label: "Ajouter" });
    body.querySelector("form").onsubmit = (e) => { e.preventDefault(); const i = e.target.w; if (!i.value.trim()) return; addWish(i.value, kind); draw(); body.querySelector("input")?.focus(); };
    body.querySelector("[data-draw]")?.addEventListener("click", () => {
      const w = pick(); if (!w) return;
      if (onPick) { s.close(); onPick(w); } else toast(`Tirage : ${w.title}`);
    });
    s.body.replaceChildren(body);
    const inp = s.body.querySelector("input[name=w]"); if (inp && s.body.dataset.f) inp.focus(); s.body.dataset.f = "1";
  };
  draw();
  return s;
}
