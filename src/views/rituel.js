// Le point du dimanche : six vérifications calculées à partir des données, chacune avec son action.
import * as S from "../store.js";
import { el, html, ic, fmt, openSheet } from "../ui.js";
import { openPaint } from "./paint.js";
import { openDateNight } from "./datenight.js";
import { openRecipes } from "./frigo.js";

export function weekItems(now = new Date()) {
  const D = S.D();
  const nextMon = S.addDays(S.mondayOf(now), now.getDay() === 0 || now.getDay() >= 4 ? 7 : 0);
  const from = S.iso(nextMon), to = S.iso(S.addDays(nextMon, 6));
  const st = S.weekStatus(nextMon);
  const nights = D.dateNights.filter((n) => n.day >= S.iso(now) && n.day <= to);
  const meals = D.meals.filter((m) => m.day >= from && m.day <= to);
  const shopping = D.shopping.filter((x) => !x.checked && !x.archived_at);
  const due = D.liaison.filter((e) => !e.done && e.due_date && e.due_date >= from && e.due_date <= to);
  const soon = (D.pantry || []).filter((p) => p.expires_on && p.expires_on <= S.iso(S.addDays(now, 4)));
  return { nextMon, items: [
    { id: "trajets", icon: "week", ok: !st.total || st.complete, title: "Trajets de la semaine", done: st.total ? "Chaque trajet a quelqu'un" : "Pas d'école", todo: `${st.total - st.filled} créneau${st.total - st.filled > 1 ? "x" : ""} sans personne`, action: "Répartir", run: () => openPaint(nextMon) },
    { id: "soiree", icon: "heart", ok: nights.length > 0, title: "Soirée à deux", done: `${fmt.dateLong(S.parseISO(nights[0]?.day || from))} déjà bloquée`, todo: "Aucune soirée prévue", action: "Prévoir", run: () => openDateNight(null, S.iso(S.addDays(nextMon, 4))) },
    { id: "repas", icon: "plate", ok: meals.length >= 3, title: "Repas", done: `${meals.length} repas prévus`, todo: meals.length ? `${meals.length} repas prévu${meals.length > 1 ? "s" : ""} sur 3 visés` : "Aucun repas prévu", action: "Planifier", run: () => { localStorage.setItem("tandem-cuisine", "repas"); location.hash = "#/cuisine"; } },
    { id: "courses", icon: "basket", ok: shopping.length > 0, title: "Courses", done: `${shopping.length} article${shopping.length > 1 ? "s" : ""} sur la liste`, todo: "Liste vide", action: "Ouvrir", run: () => { localStorage.setItem("tandem-cuisine", "courses"); location.hash = "#/cuisine"; } },
    { id: "carnet", icon: "carnet", ok: true, info: due.length ? `${due.length} échéance${due.length > 1 ? "s" : ""} cette semaine` : "Aucune échéance du carnet", title: "Carnet", action: "Ouvrir", run: () => { location.hash = "#/carnet"; } },
    { id: "frigo", icon: "fridge", ok: !soon.length, title: "Frigo", done: "Rien à finir en urgence", todo: `${soon.length} produit${soon.length > 1 ? "s" : ""} à consommer vite`, action: "Des idées", run: () => openRecipes() },
  ] };
}
export const ritualOpen = (now = new Date()) => weekItems(now).items.filter((i) => !i.ok).length;

export function openRituel() {
  const s = openSheet({ className: "u-couple", title: "Le point de la semaine", full: true });
  const draw = () => {
    const { nextMon, items } = weekItems();
    const done = items.filter((i) => i.ok).length;
    const body = el(html`<div>
      <p class="c2 t-sub" style="margin:0 0 14px">Semaine du ${fmt.date(nextMon).replace(/\.$/, "")}. Cinq minutes à deux pour que la semaine roule.</p>
      <div class="segbar ${done === items.length ? "done" : ""}" aria-hidden="true">${[...items].sort((x, y) => Number(y.ok) - Number(x.ok)).map((i) => html`<i class="${i.ok ? "a" : "empty"}"></i>`)}</div>
      <p class="t-head" style="margin:10px 0 14px">${done === items.length ? "Tout est calé" : `${done} sur ${items.length} calés`}</p>
      <div class="list ritual-list">${items.map((i) => html`<button class="li plain" data-r="${i.id}" style="text-align:left"><span class="kind-ic ${i.ok ? "okc" : ""}">${ic(i.ok ? "check" : i.icon, "sm")}</span><span class="grow"><span class="title">${i.title}</span><br><span class="c2 t-sub">${i.info || (i.ok ? i.done : i.todo)}</span></span>${i.ok && !i.info ? "" : html`<span class="tag">${i.action}</span>`}</button>`)}</div>
    </div>`);
    body.querySelectorAll("[data-r]").forEach((b) => b.onclick = () => {
      const it = items.find((x) => x.id === b.dataset.r);
      s.close(); it.run();
    });
    s.body.replaceChildren(body);
  };
  draw();
  return s;
}
