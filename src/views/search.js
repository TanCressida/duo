// Recherche globale : une seule entrée (loupe en haut d'Aujourd'hui), résultats groupés par univers.
import * as S from "../store.js";
import { el, html, ic, ico, openSheet, fmt } from "../ui.js";
import { openEntry, KINDS as CARNET } from "./carnet.js";
import { openMealSheet } from "./cuisine.js";
import { openRecipe } from "./recipes.js";
import { openWishes } from "./envies.js";
import { openDateNight } from "./datenight.js";

const norm = (x) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const HEAD = { couple: ["heart", "À deux"], cuisine: ["cuisine", "Cuisine"], carnet: ["carnet", "Carnet"] };

// Renvoie les résultats par univers ; chaque résultat sait s'ouvrir.
export function searchAll(q) {
  const D = S.D() || {}, n = norm(q.trim());
  if (n.length < 2) return [];
  const hit = (...f) => f.some((x) => norm(x).includes(n));
  const go = (seg) => () => { localStorage.setItem("tandem-cuisine", seg); location.hash = "#/cuisine"; };
  const groups = [
    ["carnet", (D.liaison || []).filter((e) => hit(e.title, e.note, CARNET[e.kind]?.label)).map((e) => ({
      icon: CARNET[e.kind]?.icon || "carnet", title: e.title, sub: [CARNET[e.kind]?.label, e.due_date ? fmt.dateLong(S.parseISO(e.due_date)) : ""].filter(Boolean).join(", "), open: () => openEntry(e) }))],
    ["couple", [
      ...(D.wishes || []).filter((w) => hit(w.title)).map((w) => ({ icon: "sparkle", title: w.title, sub: w.done_on ? "Déjà fait" : "Nos envies", open: () => openWishes() })),
      ...(D.dateNights || []).filter((x) => hit(x.title, x.note)).map((x) => ({ icon: "heart", title: x.title || "Soirée à deux", sub: fmt.dateLong(S.parseISO(x.day)), open: () => openDateNight(x) })),
    ]],
    ["cuisine", [
      ...(D.meals || []).filter((m) => hit(m.title)).map((m) => ({ icon: "plate", title: m.title, sub: m.day ? `${fmt.dateLong(S.parseISO(m.day))}${m.slot === "midi" ? ", midi" : ""}${m.special_label ? `, ${m.special_label}` : ""}` : "Pas encore planifié", open: () => openMealSheet(m) })),
      ...(D.savedRecipes || []).filter((r) => hit(r.title, ...(r.ingredients || []).map((i) => i.name))).map((r) => ({ icon: "heart", title: r.title, sub: "Mes recettes", open: () => openRecipe(r.id) })),
      ...(D.shopping || []).filter((x) => hit(x.name)).map((x) => ({ icon: "basket", title: x.name, sub: x.checked ? "Courses, déjà pris" : "Courses, à acheter", open: go("courses") })),
      ...(D.pantry || []).filter((x) => hit(x.name)).map((x) => ({ icon: "fridge", title: x.name, sub: "Frigo et placards", open: go("frigo") })),
    ]],
  ];
  return groups.filter(([, rows]) => rows.length).map(([u, rows]) => ({ u, rows: rows.slice(0, 12) }));
}

export function openSearch() {
  const body = el(html`<div>
    <label class="search-field">${ic("search")}<input class="input" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Un plat, une sortie, un article" aria-label="Rechercher"></label>
    <div data-res class="search-res" aria-live="polite"></div>
  </div>`);
  const sheet = openSheet({ className: "u-search", title: "Rechercher", body, full: true, focus: "input" });
  const input = body.querySelector("input"), res = body.querySelector("[data-res]");
  const draw = () => {
    const q = input.value, groups = searchAll(q);
    if (q.trim().length < 2) { res.replaceChildren(el(html`<p class="t-note c2 search-hint">Cherche dans le carnet, nos envies, les soirées, les repas, les courses et le frigo.</p>`)); return; }
    if (!groups.length) { res.replaceChildren(el(html`<div class="search-empty">${ic("search")}<p class="t-head">Rien pour « ${q.trim()} »</p><p class="t-note c2">Essaie un mot plus court, ou sans accent.</p></div>`)); return; }
    res.replaceChildren(...groups.map((g) => {
      const sec = el(html`<section class="grp ${g.u}"><h2 class="grp-h"><span class="grp-ic emo-t">${ico(HEAD[g.u][0], "sm")}</span><span>${HEAD[g.u][1]}</span><span class="grp-n">${g.rows.length}</span></h2>
        <div class="card grp-card">${g.rows.map((r, i) => html`<button type="button" class="li grp-row pressable" data-i="${i}">${ic(r.icon)}<span class="grow"><b>${r.title}</b><small>${r.sub}</small></span>${ic("right", "sm chev")}</button>`)}</div></section>`);
      sec.querySelectorAll("[data-i]").forEach((b) => b.onclick = () => { const r = g.rows[Number(b.dataset.i)]; sheet.close(); setTimeout(r.open, 320); });
      return sec;
    }));
  };
  input.addEventListener("input", draw); draw();
}
