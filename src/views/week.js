// Semaine : consulter, ajuster, lancer la répartition, équilibre du mois.
import { pillHtml } from "../pill.js";
import { avatarOf } from "../avatar.js";
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, ico, fmt, openSheet, toast, raw } from "../ui.js";
import { artSchool } from "../art.js";
import { openSlot } from "./slot.js";
import { openPaint, segGradient } from "./paint.js";
import { KINDS, openEntry, openNewEntry } from "./carnet.js";
import { openDateNight } from "./datenight.js";
import { openRituel, ritualOpen } from "./rituel.js";
import { openMealSheet } from "./cuisine.js";
import * as K from "../kitchen.js";

let monday = null;
function defaultMonday() {
  const now = new Date();
  return now.getDay() === 0 ? S.addDays(S.mondayOf(now), 7) : S.mondayOf(now);
}

export const currentMonday = () => (monday ||= defaultMonday());

function whoPill(slot, day, kind) {
  const w = S.who(slot, { self: "Moi" });
  const pend = S.pendingSwapFor(day, kind);
  if (w.kind === "member" || w.kind === "helper") return pillHtml(w, pend ? html` <span class="c3 t-cap2">à confirmer</span>` : "");
  if (w.kind === "tbd") return html`<span class="who none">À trouver</span>`;
  return html`<span class="who none">À répartir</span>`;
}

// Comme dans Cuisine : à l'ouverture, l'écran se cale sur aujourd'hui, les jours passés restent au-dessus.
let scrolledFor = null;
function scrollToToday(root) {
  requestAnimationFrame(() => {
    const t = root.querySelector(".day-card.today, .we-card.today"), sc = document.getElementById("app");
    if (!t || !sc || !sc.contains(t)) return;
    const top = t.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 56;
    if (top > 80) sc.scrollTo({ top, behavior: "auto" });
  });
}

export function renderWeek({ fresh } = {}) {
  if (fresh) scrolledFor = null;
  if (!monday) monday = defaultMonday();
  const mon = monday;
  const now = new Date();
  const st = S.weekStatus(mon);
  const D = S.D();
  const isCurrent = S.iso(mon) === S.iso(S.mondayOf(now));
  const label = isCurrent ? "Cette semaine" : S.iso(mon) === S.iso(S.addDays(S.mondayOf(now), 7)) ? "Semaine prochaine" : `Sem. du ${fmt.date(mon)}`;
  const month = now;

  const dayCard = (d) => {
    const day = S.iso(d);
    const sd = S.schoolDay(day);
    const meals = K.mealsOn(day);
    const meal = meals[0];
    const night = D.dateNights.find((n) => n.day === day);
    const entries = D.liaison.filter((e) => e.due_date === day && !e.done);
    const isToday = day === S.iso(now);
    const past = day < S.iso(now);
    const school = sd.school || (sd.wednesday && sd.on);
    const tag = sd.school ? "" : sd.wednesday ? "" : sd.type === "vacances" ? "Vacances" : sd.type === "ferie" ? "Férié" : "Sans école";
    if (sd.wednesday && !sd.on && !meal && !night && !entries.length) {
      return html`<section class="card day-card off ${isToday ? "today" : ""} ${past ? "past" : ""}" data-day="${day}"><div class="dh"><b>${fmt.jourCap(d)} ${d.getDate()}</b><span class="t-note c2">Centre de loisirs</span><button class="btn ghost small" data-wed="${day}" style="margin-left:auto">Activer</button></div></section>`;
    }
    return html`<section class="card day-card ${school ? "" : "off"} ${isToday ? "today" : ""} ${past ? "past" : ""}" data-day="${day}" ${isToday ? "aria-current=date" : ""}>
      <div class="dh"><i class="dh-e" aria-hidden="true">${sd.type === "vacances" ? "🏖️" : sd.type === "ferie" ? "🎈" : sd.wednesday ? "🌳" : school ? "🎒" : "🛋️"}</i><b>${fmt.jourCap(d)} ${d.getDate()}</b>${isToday ? html`<span class="tag today">Aujourd'hui</span>` : ""}${tag ? html`<span class="tag">${tag}</span>` : ""}</div>
      ${sd.wednesday ? html`<div class="day-extra" style="border:0">${ic("ball", "sm")}<span>${sd.mode ? S.WED_MODES[sd.mode] + (sd.mode === "other" && sd.place ? " : " + sd.place : "") : "Mercredi : à préciser"}</span></div>` : ""}
      ${school ? S.kindsOf(day).map((k) => {
        const slot = S.slotOf(day, k);
        const time = slot?.time || (k === "matin" ? "08:30" : d.getDay() === 3 ? "17:00" : "16:30");
        return html`<button class="slot-row pressable" data-slot="${day}|${k}"><span class="when"><i class="se" aria-hidden="true">${k === "matin" ? "🌅" : "🌇"}</i><b class="num">${fmt.heure(time)}</b><span>${S.kindLabel(day, k)}</span></span><span class="grow">${whoPill(slot, day, k)}</span></button>`;
      }) : !sd.wednesday ? html`<div class="day-extra" style="border:0">${ic(sd.type === "vacances" ? "suitcase" : "flag", "sm")}<span>${sd.label}</span></div>` : ""}
      ${meals.map((meal) => html`<button class="day-extra" data-meal="${meal.id}" style="width:100%;text-align:left">${ic("plate", "sm")}<span style="flex:1">${meals.length > 1 || K.slotOfMeal(meal) === "midi" ? html`<span class="c3">${K.SLOT_LABEL[K.slotOfMeal(meal)]} · </span>` : ""}${meal.special_label ? html`<span aria-hidden="true">${ic("star", "xs")} </span>` : ""}${meal.title}</span>${meal.together ? html`<span class="c3">Ensemble</span>` : meal.cook_id ? html`<span class="c3">${S.nameOf(meal.cook_id)}</span>` : ""}</button>`)}
      ${night ? html`<button class="day-extra" data-night="${night.id}" style="width:100%;text-align:left">${ic("heart", "sm")}<span style="flex:1">Soirée à deux${night.time ? " à " + fmt.heure(night.time) : ""}</span>${night.helper_id ? html`<span class="c3">${S.helperById(night.helper_id)?.name || ""}</span>` : ""}</button>` : ""}
      ${entries.map((e) => html`<button class="day-extra" data-entry="${e.id}" style="width:100%;text-align:left">${ico(KINDS[e.kind].icon, "sm")}<span style="flex:1">${e.title}</span></button>`)}
    </section>`;
  };

  const sat = S.addDays(mon, 5), sun = S.addDays(mon, 6);
  const weToday = [S.iso(sat), S.iso(sun)].includes(S.iso(now)), wePast = S.iso(sun) < S.iso(now);
  const weMeals = D.meals.filter((m) => m.day === S.iso(sat) || m.day === S.iso(sun));
  const weNights = D.dateNights.filter((n) => n.day === S.iso(sat) || n.day === S.iso(sun));

  const view = el(html`<main class="screen">
    <header class="head">
      <div style="min-width:0"><h1 class="t-1 ${label.length > 14 ? "long" : ""}" style="white-space:nowrap"><span class="pastille lg emo-p" aria-hidden="true"><span class="emo">🗓️</span></span>${label}</h1><p class="sub c2 t-sub" style="margin:2px 0 0">du ${fmt.date(mon)} au ${fmt.date(S.addDays(mon, 4))}</p></div>
      <div class="week-nav">
        <button class="icon-btn" data-prev aria-label="Semaine précédente">${ic("left")}</button>
        <button class="icon-btn" data-next aria-label="Semaine suivante">${ic("right")}</button>
        <button class="icon-btn" data-add aria-label="Ajouter">${ic("plus")}</button>
      </div>
    </header>
    <div class="stack stagger" data-list style="touch-action:pan-y">
      ${(() => { const h = S.holidayInWeek(mon); return h ? html`<div class="banner">${ic("suitcase", "sm")}<span><b>${h.name}</b>, du ${fmt.date(S.parseISO(h.from))} au ${fmt.date(S.parseISO(h.to))} : aucun trajet à répartir ces jours-là.</span></div>` : ""; })()}
      ${st.total ? html`<section class="card completion">
        <div class="row"><div style="flex:1"><p class="t-head" style="margin:0">${st.complete ? "Semaine bouclée" : `${st.total - st.filled} créneau${st.total - st.filled > 1 ? "x" : ""} à répartir`}</p>
          <p class="t-note c2" style="margin:2px 0 0">${st.complete ? "Chaque trajet a quelqu'un." : "Deux minutes à deux, au pinceau."}</p></div>
          <button class="btn ${st.complete ? "secondary" : "primary"} small" data-paint>${st.complete ? "Modifier" : "Répartir"}</button></div>
        <div class="segbar ${st.complete ? "done" : ""}" aria-hidden="true">${st.segs.map((c) => html`<i class="${c}"></i>`)}<span class="cont" style="background:${segGradient(st)}"></span></div>
      </section>` : S.holidayInWeek(mon) ? "" : html`<section class="card" style="text-align:center;padding:20px"><div class="art-wrap">${raw(artSchool())}</div><p class="t-head" style="margin:12px 0 0">Pas d'école cette semaine</p><p class="t-note c2" style="margin:2px 0 0">Aucun trajet à prévoir.</p></section>`}
      ${[0, 1, 2, 3, 4].map((i) => dayCard(S.addDays(mon, i)))}
      <section class="card we-card ${weToday ? "today" : ""} ${wePast ? "past" : ""}" aria-label="Week-end">
        <span class="we-sun" aria-hidden="true"></span>
        <div class="we-head"><span class="we-emo" aria-hidden="true">🌿</span><div><b class="we-title">Week-end</b><span class="we-sub">${sat.getDate()} et ${sun.getDate()} ${fmt.mois(sun).toLowerCase()}</span></div>${weToday ? html`<span class="tag today">Aujourd'hui</span>` : ""}</div>
        ${weNights.map((n) => html`<button class="we-row night" data-night="${n.id}"><span class="we-ico">💞</span><span class="grow"><b>Soirée à deux</b><small>${fmt.jour(S.parseISO(n.day))}${n.time ? " à " + fmt.heure(n.time) : ""}${n.helper_id ? ", " + (S.helperById(n.helper_id)?.name || "") : ", garde à choisir"}</small></span>${ic("right", "sm chev")}</button>`)}
        ${weMeals.map((m) => html`<button class="we-row" data-meal="${m.id}"><span class="we-ico">🍽️</span><span class="grow"><b>${m.title}</b><small>${fmt.jour(S.parseISO(m.day))}</small></span>${ic("right", "sm chev")}</button>`)}
        <button class="we-add" data-newnight>${ic("plus", "sm")}<span>${weNights.length ? "Ajouter une autre soirée" : "Prévoir une soirée à deux"}</span></button>
      </section>
      <button class="card rit-card pressable" data-ritual><span class="rit-emo" aria-hidden="true">🎯</span><span class="grow"><b>Le point de la semaine</b><small>Dix minutes pour caler la suite</small></span>${ritualOpen() ? html`<span class="tag">${ritualOpen()} à caler</span>` : ""}${ic("right", "sm chev")}</button>
      ${(() => { const bl = S.balance(month.getFullYear(), month.getMonth()); const tt = bl.a + bl.b; const pa = tt ? Math.round((bl.a / tt) * 100) : 50; return html`<button class="card rec-card pressable" data-balance><span class="rec-ring" style="--pa:${pa}%" aria-hidden="true"><i></i></span><span class="grow"><b>Récap de ${fmt.mois(month)}</b><small>${tt ? "Qui a fait quoi, trajet après trajet" : "Le mois à deux, en un coup d'œil"}</small></span>${ic("right", "sm chev")}</button>`; })()}
    </div>
  </main>`);

  const go = (n) => { monday = S.addDays(monday, 7 * n); scrolledFor = null; const app = document.getElementById("app"); app.replaceChildren(renderWeek({ fresh: false })); app.firstElementChild.classList.add("enter"); };
  view.querySelector("[data-prev]").onclick = () => go(-1);
  view.querySelector("[data-next]").onclick = () => go(1);
  view.querySelector("[data-paint]")?.addEventListener("click", () => openPaint(mon));
  view.querySelectorAll("[data-slot]").forEach((b) => b.onclick = () => { const [d, k] = b.dataset.slot.split("|"); openSlot(d, k); });
  view.querySelectorAll("[data-meal]").forEach((b) => b.onclick = () => openMealSheet(D.meals.find((m) => m.id === b.dataset.meal)));
  view.querySelectorAll("[data-night]").forEach((b) => b.onclick = () => openDateNight(D.dateNights.find((n) => n.id === b.dataset.night)));
  view.querySelectorAll("[data-entry]").forEach((b) => b.onclick = () => openEntry(D.liaison.find((e) => e.id === b.dataset.entry)));
  view.querySelector("[data-newnight]").onclick = () => openDateNight(null, S.iso(sat));
  view.querySelector("[data-balance]").onclick = openBalance;
  view.querySelector("[data-ritual]").onclick = () => openRituel();
  view.querySelectorAll("[data-wed]").forEach((b) => b.onclick = () => setDay(b.dataset.wed, { wednesday_on: true }));
  view.querySelector("[data-add]").onclick = () => addMenu(mon);

  // Appui long sur un jour : options du jour.
  view.querySelectorAll(".day-card[data-day]").forEach((c) => {
    let t = null;
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("pointerdown", () => { t = setTimeout(() => dayMenu(c.dataset.day), 480); });
    ["pointerup", "pointercancel", "pointermove"].forEach((ev) => c.addEventListener(ev, (e) => { if (ev !== "pointermove" || Math.abs(e.movementX) + Math.abs(e.movementY) > 4) clearTimeout(t); }));
  });

  // Balayage horizontal pour changer de semaine (verrouillage d'axe à 10 px).
  const list = view.querySelector("[data-list]");
  let x0 = null, y0 = 0, lock = null, t0 = 0;
  list.addEventListener("pointerdown", (e) => { if (e.clientX < 20) return; x0 = e.clientX; y0 = e.clientY; lock = null; t0 = performance.now(); });
  list.addEventListener("pointermove", (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!lock && Math.hypot(dx, dy) > 10) lock = Math.abs(dx) > Math.abs(dy) * 1.3 ? "x" : "y";
    if (lock === "x") list.style.transform = `translateX(${dx * 0.5}px)`;
  });
  const end = (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0, v = Math.abs(dx) / Math.max(1, performance.now() - t0);
    list.style.transition = "transform 260ms var(--ease-out)"; list.style.transform = "";
    setTimeout(() => (list.style.transition = ""), 270);
    if (lock === "x" && (Math.abs(dx) > innerWidth * 0.3 || v > 0.5)) go(dx < 0 ? 1 : -1);
    x0 = null;
  };
  list.addEventListener("pointerup", end);
  list.addEventListener("pointercancel", () => { x0 = null; list.style.transform = ""; });
  if (isCurrent && scrolledFor !== S.iso(mon)) { scrolledFor = S.iso(mon); scrollToToday(view); }
  return view;
}

async function setDay(day, patch) {
  await S.write(() => api.upsert("day_overrides", { day, ...patch }, "household_id,day"), (D) => {
    const o = D.overrides.find((x) => x.day === day);
    o ? Object.assign(o, patch) : D.overrides.push({ day, no_school: false, wednesday_on: false, ...patch });
  });
}

function dayMenu(day) {
  const d = S.parseISO(day);
  const o = S.overrideOf(day);
  const body = el(html`<div class="list">
    ${(() => { const sd = S.schoolDay(day), off = sd.type === "vacances" || sd.type === "ferie" || sd.forced;
      if (off) return html`<button class="li plain" data-a="force">${ic("flag")}<span class="grow">${sd.forced ? "Remettre en " + (S.holidayLabel(day) || "jour sans école") : "Marquer jour d'école malgré " + sd.label.toLowerCase()}</span></button>`;
      return html`<button class="li plain" data-a="school">${ic("flag")}<span class="grow">${o?.no_school ? "Remettre en jour d'école" : "Marquer sans école (grève, journée pédagogique)"}</span></button>`; })()}
    <button class="li plain" data-a="night">${ic("heart")}<span class="grow">Bloquer une soirée à deux</span></button>
    <button class="li plain" data-a="entry">${ic("carnet")}<span class="grow">Ajouter au carnet</span></button>
  </div>`);
  const s = openSheet({ className: "u-school", title: `${fmt.jourCap(d)} ${fmt.date(d)}`, body });
  body.querySelector('[data-a="wed"]')?.addEventListener("click", () => { setDay(day, { wednesday_on: !o?.wednesday_on }); s.close(); });
  body.querySelector('[data-a="force"]')?.addEventListener("click", () => { const on = !o?.school_on; setDay(day, { school_on: on }); s.close(); toast(on ? "Jour d'école ajouté" : "Jour sans école rétabli"); });
  body.querySelector('[data-a="school"]')?.addEventListener("click", () => { setDay(day, { no_school: !o?.no_school }); s.close(); toast(o?.no_school ? "Jour d'école rétabli" : "Jour marqué sans école"); });
  body.querySelector('[data-a="night"]').onclick = () => { s.close(); setTimeout(() => openDateNight(null, day), 320); };
  body.querySelector('[data-a="entry"]').onclick = () => { s.close(); setTimeout(() => openNewEntry({ due_date: day }), 320); };
}

function addMenu(mon) {
  const body = el(html`<div class="list">
    <button class="li plain" data-a="night">${ic("heart")}<span class="grow">Soirée à deux</span></button>
    <button class="li plain" data-a="entry">${ic("carnet")}<span class="grow">Entrée du carnet</span></button>
    <button class="li plain" data-a="meal">${ic("plate")}<span class="grow">Repas</span></button>
  </div>`);
  const s = openSheet({ className: "u-school", title: "Ajouter", body });
  body.querySelector('[data-a="night"]').onclick = () => { s.close(); setTimeout(() => openDateNight(null, S.iso(S.addDays(mon, 4))), 320); };
  body.querySelector('[data-a="entry"]').onclick = () => { s.close(); setTimeout(() => openNewEntry({}), 320); };
  body.querySelector('[data-a="meal"]').onclick = () => { s.close(); setTimeout(() => openMealSheet(null), 320); };
}

export function openBalance() {
  const mem = S.members();
  const targetA = S.D().household?.target_a ?? 50;
  const nameA = S.nameOf(mem[0]?.user_id, { self: "Toi" }), nameB = S.nameOf(mem[1]?.user_id, { self: "Toi" });
  let ref = new Date(); ref = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const body = el(html`<div></div>`);
  const sh = openSheet({ className: "u-school", title: "Récap du mois", body });
  const ring = (a, b) => {
    const t = a + b, R = 52, C = 2 * Math.PI * R, la = t ? (a / t) * C : 0;
    return html`<svg viewBox="0 0 140 140" class="recap-ring" role="img" aria-label="${nameA} ${t ? Math.round((a / t) * 100) : 0} pour cent, ${nameB} ${t ? 100 - Math.round((a / t) * 100) : 0} pour cent">
      <circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--inset)" stroke-width="16"/>
      ${t ? html`<circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--b)" stroke-width="16"/>
      <circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--a)" stroke-width="16" stroke-linecap="round" stroke-dasharray="${Math.max(la - 4, 0)} ${C}" transform="rotate(-90 70 70)"/>` : ""}
      <text x="70" y="68" text-anchor="middle" class="rr-n">${t}</text><text x="70" y="88" text-anchor="middle" class="rr-l">trajets</text></svg>`;
  };
  const draw = () => {
    const y = ref.getFullYear(), m = ref.getMonth();
    const r = S.recap(y, m);
    const A = r.a.matin + r.a.soir, B = r.b.matin + r.b.soir, tot = A + B;
    const pa = tot ? Math.round((A / tot) * 100) : 0, pb = tot ? 100 - pa : 0;
    const expectedA = Math.round((tot * targetA) / 100), gap = Math.abs(A - expectedA);
    const months = [5, 4, 3, 2, 1, 0].map((i) => new Date(y, m - i, 1));
    const isNow = y === new Date().getFullYear() && m === new Date().getMonth();
    const row = (name, k, cls, p, x) => html`<div class="recap-row"><span class="who ${cls}"><span class="mini"></span><span class="nm">${name}</span></span><div class="rr-v"><b class="num">${p}%</b><span class="c2 t-sub">${x.matin} dépôt${x.matin > 1 ? "s" : ""}, ${x.soir} récupération${x.soir > 1 ? "s" : ""}</span></div></div>`;
    body.replaceChildren(el(html`<div>
      <div class="recap-nav"><button class="icon-btn" data-prev aria-label="Mois précédent">${ic("left")}</button><b class="t-head">${fmt.mois(ref)} ${y}</b><button class="icon-btn" data-next aria-label="Mois suivant" ${isNow ? "disabled" : ""}>${ic("right")}</button></div>
      <div class="recap-top">${ring(A, B)}<div class="recap-rows">${row(nameA, "a", "a", pa, r.a)}${row(nameB, "b", "b", pb, r.b)}</div></div>
      <p class="t-head recap-verdict" style="margin:16px 0 2px"><span aria-hidden="true">${!tot ? "🌱" : gap <= 2 ? "🤝" : "⚖️"}</span> ${!tot ? "Pas encore de trajet ce mois-ci" : gap <= 2 ? "Vous êtes dans votre cible" : `Écart de ${gap} créneau${gap > 1 ? "x" : ""} avec votre cible`}</p>
      <p class="t-note c2" style="margin:0 0 14px">Cible ${targetA}/${100 - targetA}, réglable dans les réglages. Lundis, mardis, jeudis et vendredis d'école.</p>
      <div class="recap-chips">
        <div class="rc"><i class="rc-e" aria-hidden="true">🎒</i><b class="num">${r.wa + r.wb}</b><span>mercredi${r.wa + r.wb > 1 ? "s" : ""} couverts${r.wa + r.wb ? html`<small>${nameA} ${r.wa}, ${nameB} ${r.wb}</small>` : ""}</span></div>
        <div class="rc"><i class="rc-e" aria-hidden="true">🫶</i><b class="num">${r.t + r.wt}</b><span>confié${r.t + r.wt > 1 ? "s" : ""} à un tiers</span></div>
      </div>
      <div class="mini-bars">${months.map((mo) => { const b = S.balance(mo.getFullYear(), mo.getMonth()); const t = b.a + b.b; return html`<div class="m"><div class="bb"><span style="background:var(--a);width:${t ? (b.a / t) * 100 : 0}%"></span><span style="background:var(--b);flex:1;${t ? "" : "opacity:0"}"></span></div><span class="t-cap2 c2">${fmt.mois(mo).slice(0, 3) + "."}</span></div>`; })}</div>
    </div>`));
    body.querySelector("[data-prev]").onclick = () => { ref = new Date(y, m - 1, 1); draw(); };
    body.querySelector("[data-next]").onclick = () => { ref = new Date(y, m + 1, 1); draw(); };
    body.querySelectorAll(".recap-row .who .mini").forEach((e, i) => { const id = mem[i]?.user_id; const av = id ? avatarOf(id) : null; e.style.cssText = av?.style || ""; e.innerHTML = av?.img ? `<img src="${av.img}" alt="">` : (S.nameOf(id, { self: "Toi" })[0] || ""); });
  };
  draw();
}
