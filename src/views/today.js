// Accueil : qui dépose et qui récupère, puis ce qui demande une action.
import { avatarOf } from "../avatar.js";
import { pillHtml } from "../pill.js";
import * as S from "../store.js";
import { el, html, ic, ico, raw, fmt, relTime, openSheet } from "../ui.js";
import { artDawn } from "../art.js";
import { openSlot, answerSwap, slotTitle } from "./slot.js";
import { openPaint, segGradient } from "./paint.js";
import { openSettings } from "./settings.js";
import { openSearch } from "./search.js";
import { kindInfo, openEntry } from "./carnet.js";
import { openBoxSheet, boxCardVisible } from "./cuisine.js";
import { upcomingSpecials, goToWeek, openMealSheet } from "./meals.js";
import { cookBadge, cookKind, cookSpoken, cookName, openCookQuick } from "./cook.js";
import { dishEmoji } from "../food.js";
import { openEaten, dismissEat, dismissedEat } from "./eaten.js";
import * as K from "../kitchen.js";
import { openDateNight } from "./datenight.js";
import { openWishes } from "./envies.js";
import { openRituel, ritualOpen } from "./rituel.js";
import { notifState, openNotifSheet } from "./notifs.js";

const at = (day, time) => new Date(`${day}T${time}:00`);

// Prochain jour d'école à partir de d (inclus)
function nextSchoolDay(from) {
  for (let i = 0; i < 120; i++) {
    const d = S.addDays(from, i);
    const sd = S.schoolDay(S.iso(d));
    if (sd.school || (sd.wednesday && sd.on)) return d;
  }
  return null;
}

// Phrase d'état : la seule ligne à lire en 2 secondes.
function statePhrase(now, todayIso, focusIso, isSchool, sdToday) {
  const kid = S.kidName(), meId = S.meId(), tomorrow = S.iso(S.addDays(now, 1));
  const subj = (w) => (w.kind === "member" ? (w.id === meId ? "Tu" : w.name) : w.kind === "helper" ? w.name : null);
  if (!focusIso) return sdToday.school ? "Aucun jour d'école à venir." : "Pas d'école à venir.";
  if (focusIso === todayIso) {
    for (const k of S.kindsOf(focusIso)) {
      const sl = S.slotOf(focusIso, k), time = sl?.time || (k === "matin" ? "08:30" : "16:30");
      if (at(focusIso, time) <= now) continue;
      const w = S.who(sl), who = subj(w);
      const verb = k === "matin" ? "dépose" : "récupère";
      if (!who) return `Le ${k === "matin" ? "dépôt" : "retour"} de ${fmt.heure(time)} reste à définir.`;
      return `${who} ${who === "Tu" ? verb + "s" : verb} ${kid} à ${fmt.heure(time)}.`;
    }
  }
  const missing = S.kindsOf(focusIso).filter((k) => { const w = S.who(S.slotOf(focusIso, k)); return !(w.kind === "member" || w.kind === "helper"); }).length;
  const label = focusIso === tomorrow ? "demain" : fmt.jour(S.parseISO(focusIso));
  if (!isSchool && focusIso !== tomorrow) return missing ? `${missing} trajet${missing > 1 ? "s" : ""} à définir ${label}.` : `Pas d'école aujourd'hui. Prochain jour : ${label}.`;
  return missing ? `${missing} trajet${missing > 1 ? "s" : ""} à définir ${label}.` : `Tout est calé pour ${label}.`;
}

// Cadran : la journée d'école en arc, le soleil à l'heure actuelle, une pastille par trajet.
const ARC = { cx: 175, cy: 150, r: 135, from: 6.5 * 60, to: 19.5 * 60 };
const arcPt = (f) => { const a = Math.PI * (1 - f); return [ARC.cx + ARC.r * Math.cos(a), ARC.cy - ARC.r * Math.sin(a)]; };
function cadranHtml(day, now) {
  const mins = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const frac = (m) => Math.min(1, Math.max(0, (m - ARC.from) / (ARC.to - ARC.from)));
  const nowF = frac(now.getHours() * 60 + now.getMinutes());
  const [sx, sy] = arcPt(nowF);
  const kinds = S.kindsOf(day);
  let next = null;
  const pins = kinds.map((k) => {
    const sl = S.slotOf(day, k), time = sl?.time || (k === "matin" ? "08:30" : "16:30");
    const f = frac(mins(time)), [x, y] = arcPt(f), past = at(day, time) <= now;
    if (!past && !next) next = { k, time, target: at(day, time) };
    const w = S.who(sl), av = w.kind === "member" ? avatarOf(w.id) : null;
    const inner = av?.img ? html`<img src="${av.img}" alt="">` : (w.initial || "?");
    return html`<span class="cd-pin ${w.kind === "member" ? "av-" + w.color : w.kind === "helper" ? "av-t" : "none"} ${past ? "past" : ""}" style="left:${(x / 350 * 100).toFixed(2)}%;top:${(y / 190 * 100).toFixed(2)}%">${inner}</span><span class="cd-lab ${f > .5 ? "r" : ""} ${past ? "past" : ""}" style="left:${(x / 350 * 100).toFixed(2)}%;top:${(y / 190 * 100).toFixed(2)}%">${fmt.heure(time)}</span>`;
  });
  const left = next ? Math.round((next.target - now) / 60000) : null;
  const big = next ? (left < 60 ? `${Math.max(left, 1)} min` : fmt.heure(next.time)) : "Terminé";
  const sub = next ? (left < 60 ? `avant ${next.k === "matin" ? "le dépôt" : "la récupération"}` : `${next.k === "matin" ? "Dépôt" : "Récupération"}, ${relTime(next.target)}`) : "Les trajets du jour sont faits";
  return html`<div class="cadran" role="img" aria-label="${big}, ${sub}">
    <svg viewBox="0 0 350 190" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <path class="cd-track" d="M ${arcPt(0)[0]} ${arcPt(0)[1]} A ${ARC.r} ${ARC.r} 0 0 1 ${arcPt(1)[0]} ${arcPt(1)[1]}"/>
      ${nowF > 0 ? html`<path class="cd-done" d="M ${arcPt(0)[0]} ${arcPt(0)[1]} A ${ARC.r} ${ARC.r} 0 0 1 ${sx} ${sy}"/>` : ""}
      <circle class="cd-halo" cx="${sx}" cy="${sy}" r="22"/><circle class="cd-sun" cx="${sx}" cy="${sy}" r="12"/>
    </svg>
    ${pins}
    <div class="cd-center"><b class="num">${big}</b><span>${sub}</span></div>
  </div>`;
}

function lineHtml(day, kind) {
  const slot = S.slotOf(day, kind);
  const w = S.who(slot, { self: "Moi" });
  const time = slot?.time || (kind === "matin" ? "08:30" : "16:30");
  const pend = S.pendingSwapFor(day, kind);
  const target = at(day, time);
  const isToday = day === S.iso(new Date());
  const whoHtml = w.kind === "member" || w.kind === "helper"
    ? pillHtml(w)
    : w.kind === "tbd" ? html`<span class="who none">À trouver</span>` : html`<span class="who none">À définir</span>`;
  return html`<button class="today-line pressable" data-day="${day}" data-kind="${kind}">
    <span class="kind-ic">${ic(kind === "matin" ? "sun" : "moon", "sm")}</span>
    <span class="lbl"><b class="rounded num">${S.kindLabel(day, kind)}${S.schoolDay(day).mode === "home" ? "" : " " + fmt.heure(time)}</b>
      <span class="t-note c2">${pend ? `En attente de ${S.nameOf(pend.to_user, { self: "toi" })}` : isToday ? relTime(target) : ""}</span></span>
    ${whoHtml}
  </button>`;
}

function eveningHtml(day) {
  // Le repas du soir d'aujourd'hui a sa propre carte en haut de l'écran.
  const meals = K.mealsOn(day).filter((m) => !(day === S.iso(new Date()) && K.slotOfMeal(m) === "soir"));
  const night = (S.D().dateNights || []).find((n) => n.day === day);
  if (!meals.length && !night) return "";
  const lone = meals.length === 1 && K.slotOfMeal(meals[0]) === "soir";
  return html`<div class="day-extra" style="border-top:1px solid var(--sep);padding:12px 0 6px">
    ${ic("plate", "sm")}<span style="flex:1">${meals.length ? meals.map((meal, i) => html`${i ? html`<br>` : ""}${lone ? "" : html`<span class="c3">${K.SLOT_LABEL[K.slotOfMeal(meal)]} · </span>`}${meal.title}${meal.cook_id ? html` <span class="c3">· ${S.nameOf(meal.cook_id, { self: "toi" })}</span>` : ""}`) : "Ce soir"}</span>
    ${night ? html`<span class="tag">${ic("heart", "xs")} Soirée à deux</span>` : ""}
  </div>`;
}

function kidView(day) {
  const d = S.parseISO(day);
  const label = (slot) => {
    const w = S.who(slot);
    if (w.kind === "member") return S.members().find((m) => m.user_id === w.id)?.kid_label || w.name;
    if (w.kind === "helper") return w.name;
    return "on ne sait pas encore";
  };
  const m = S.slotOf(day, "matin"), s = S.slotOf(day, "soir");
  const today = day === S.iso(new Date());
  const body = el(html`<div style="padding:12px 4px 24px">
    <p class="t-head c2" style="margin:0 0 18px">${today ? "Aujourd'hui" : fmt.dateLong(d)}</p>
    <p style="font-size:2rem;line-height:1.25;font-weight:700;margin:0" class="rounded">Le matin, c'est ${label(m)}.</p>
    <p style="font-size:2rem;line-height:1.25;font-weight:700;margin:18px 0 0" class="rounded">Le soir, ${label(s)} ${s ? `à ${fmt.heure(s.time)}` : ""}.</p>
  </div>`);
  openSheet({ className: "u-school", title: `Pour ${S.kidName()}`, body });
}


// Univers « À deux » et « Cuisine » : listes groupées, couleur d'accent propre à chaque univers.
const UNI = { swap: "school", clock: "school", brush: "school", week: "school", people: "school", target: "couple", heart: "couple", box: "cuisine", plate: "cuisine", bell: "other" };
const uniOf = (icon) => UNI[icon] || "carnet";
const HEAD = { school: ["school", "École"], couple: ["hearts", "À deux"], cuisine: ["cook", "Cuisine"], carnet: ["carnet", "Carnet"] };
function headHtml(u) { return html`<h2 class="grp-h"><span class="grp-ic emo-t">${ico(HEAD[u][0], "sm")}</span><span>${HEAD[u][1]}</span></h2>`; }
function groupHtml(u, rows, extra = []) {
  return html`<section class="grp ${u}">${headHtml(u)}${extra}${rows ? html`<div class="card grp-card">${rows.map((r) => html`<button type="button" class="li grp-row pressable" ${r.attr}>${ico(r.icon)}<span class="grow"><b>${r.title}</b><small>${r.sub}</small></span>${ic("right", "sm chev")}</button>`)}</div>` : ""}</section>`;
}
// Soirées à deux des 7 prochains jours (n'importe quel jour), de la plus proche à la plus lointaine.
function nightsSoon(now) {
  const t = S.iso(now), end = S.iso(S.addDays(now, 7));
  return (S.D().dateNights || []).filter((n) => n.day >= t && n.day <= end).sort((x, y) => x.day.localeCompare(y.day));
}
function nightWhen(day, now) {
  if (day === S.iso(now)) return "ce soir";
  if (day === S.iso(S.addDays(now, 1))) return "demain";
  return fmt.jour(S.parseISO(day));
}
const nightTitle = (n, now) => `Soirée ${nightWhen(n.day, now)}${n.time ? " à " + fmt.heure(n.time) : ""}`;
function coupleGroup(now, extra) {
  const D = S.D();
  const sat = S.addDays(now, (6 - now.getDay() + 7) % 7), sun = S.addDays(sat, 1);
  const first = nightsSoon(now)[0];
  // Une soirée sans garde devient une carte d'action (voir buildTasks) : jamais la carte et la ligne en même temps.
  const night = first && first.helper_id ? first : null;
  const h = night && S.helperById(night.helper_id);
  const wishes = (D.wishes || []).filter((w) => !w.done_on);
  const rows = [];
  if (night) rows.push({ attr: `data-night=${night.id} data-nday=${night.day}`, icon: "heart", title: nightTitle(night, now), sub: [night.note, night.time ? "" : "Heure à caler.", h ? `${h.name} garde ${S.kidName()}.` : ""].filter(Boolean).join(" ") });
  else if (!first) rows.push({ attr: "data-newnight", icon: "heart", title: "Week-end sans programme", sub: `${fmt.jourC(sat)} ${sat.getDate()} et ${fmt.jourC(sun)} ${sun.getDate()}, prévoir une soirée` });
  rows.push({ attr: "data-wishes", icon: "sparkle", title: "Nos envies", sub: wishes.length ? `${wishes.length} à tester${wishes[0] ? ", dont « " + wishes[0].title + " »" : ""}` : "Sorties, restos, films à tester ensemble" });
  return { sat, night, html: groupHtml("couple", rows, extra) };
}
function tonightHtml(todayIso, now) {
  const meal = K.mealsOn(todayIso).find((m) => K.slotOfMeal(m) === "soir");
  if (!meal) {
    return html`<section class="card tonight tn-empty" aria-label="Ce soir"><p class="t-cap c2 upper tn-lab">Ce soir</p>
      <div class="tn-row"><span class="r-dish" aria-hidden="true">🍽️</span><span class="grow"><b class="title" style="display:block">Rien de prévu</b></span></div>
      <div class="tn-actions"><button type="button" class="btn primary small" data-tn-new>Choisir un repas</button><button type="button" class="btn secondary small" data-goto="frigo">Idées avec le frigo</button></div></section>`;
  }
  const none = cookKind(meal) === "none", eaten = !!meal.consumed_at, late = now.getHours() >= 19;
  return html`<section class="card tonight" aria-label="Ce soir"><p class="t-cap c2 upper tn-lab">Ce soir${eaten ? " · mangé" : ""}</p>
    <div class="tn-row"><button type="button" class="tn-main" data-tn-open="${meal.id}" aria-label="Ouvrir ${meal.title}"><span class="r-dish" aria-hidden="true">${dishEmoji(meal.title)}</span><span class="grow"><b class="title" style="display:block">${meal.title}</b><span class="t-note ${none ? "ms-ask" : "c2"}">${none ? "Qui cuisine ? À choisir" : cookSpoken(meal)}</span></span></button>
      <button type="button" class="ms-act ms-cook" data-tn-cook="${meal.id}" aria-label="${cookSpoken(meal)}. Changer">${cookBadge(meal)}</button></div>
    ${!eaten && (none || late) ? html`<div class="tn-actions">${none ? html`<button type="button" class="btn primary small" data-tn-cook="${meal.id}">Choisir qui cuisine</button>` : ""}${late ? html`<button type="button" class="btn secondary small" data-tn-eat="${meal.id}">${ic("check", "sm")} On l'a cuisiné</button>` : ""}</div>` : ""}</section>`;
}
function cuisineGroup(todayIso, extra) {
  const D = S.D();
  const todays = K.mealsOn(todayIso);
  const special = upcomingSpecials().find((m) => m.day !== todayIso && S.parseISO(m.day) - S.parseISO(todayIso) <= 30 * 864e5);
  const toBuy = (D.shopping || []).filter((x) => !x.checked && !x.archived_at).length;
  const soonItems = (D.pantry || []).filter((x) => { if (!x.expires_on) return false; const t = new Date(); t.setHours(12, 0, 0, 0); return Math.round((S.parseISO(x.expires_on) - t) / 864e5) <= 2; });
  const soonNames = soonItems.slice(0, 3).map((x) => x.name.toLowerCase().replace(/\s*\(.*\)/, "")).join(", ") + (soonItems.length > 3 ? ", etc." : "");
  return groupHtml("cuisine", [
    ...todays.filter((meal) => K.slotOfMeal(meal) === "midi").map((meal) => ({ attr: 'data-goto="repas"', icon: "plate", title: meal.title, sub: `${K.SLOT_LABEL.midi} · ${cookSpoken(meal)}` })),
    ...(special ? [{ attr: `data-special="${special.day}"`, icon: "star", title: `${special.special_label}, ${inDays(S.parseISO(special.day))}`, sub: `${fmt.dateLong(S.parseISO(special.day))} · voir la semaine` }] : []),
    { attr: 'data-goto="courses"', icon: "basket", title: "Courses", sub: toBuy ? `${toBuy} article${toBuy > 1 ? "s" : ""} à acheter` : "Liste vide" },
    ...(soonItems.length ? [{ attr: 'data-goto="frigo"', icon: "clock", title: "À consommer vite", sub: soonNames }] : []),
  ], extra);
}

const inDays = (d) => { const n = Math.round((S.parseISO(S.iso(d)) - S.parseISO(S.iso(new Date()))) / 864e5); return n <= 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} jours`; };
export function renderToday() {
  const now = new Date();
  const todayIso = S.iso(now);
  const sdToday = S.schoolDay(todayIso);
  const isSchool = sdToday.school || (sdToday.wednesday && sdToday.on);
  // Après le dernier créneau du jour, la carte bascule sur le prochain jour d'école.
  let focusDay = now;
  if (isSchool) {
    const last = S.slotOf(todayIso, "soir")?.time || "18:30";
    if (at(todayIso, last) < now) focusDay = nextSchoolDay(S.addDays(now, 1));
  } else focusDay = nextSchoolDay(now);
  const focusIso = focusDay ? S.iso(focusDay) : null;
  const tomorrow = S.iso(S.addDays(now, 1));
  const cardTitle = !focusIso ? "" : focusIso === todayIso ? "Trajets du jour" : focusIso === tomorrow ? "Demain" : fmt.dateLong(focusDay).replace(/^./, (c) => c.toUpperCase());

  // Couleur de l'aura : la personne du prochain trajet.
  let next = null;
  if (focusIso) for (const k of ["matin", "soir"]) { const s = S.slotOf(focusIso, k); if (s && at(focusIso, s.time) > now) { next = S.who(s); break; } }
  const auraVar = next?.color ? `var(--${next.color})` : "var(--accent)";

  const me = S.me();
  const tasks = buildTasks(now);
  const of = (u) => tasks.filter((t) => t.uni === u);
  const couple = coupleGroup(now, []);
  const hasTonight = K.mealsOn(todayIso).some((m) => K.slotOfMeal(m) === "soir");
  const view = el(html`<main class="screen">
    <div class="aura" style="--next:${auraVar}" aria-hidden="true"></div>
    <header class="head head-v2">
      <div class="hd-top"><span class="hd-date">${fmt.dateLong(now)}</span>
        <div class="head-actions"><button class="icon-btn head-search" data-search aria-label="Rechercher">${ic("search")}</button>
        <button class="avatar av-${S.colorOf(S.meId())}" style="${avatarOf(S.meId()).style}" data-settings aria-label="Réglages">${avatarOf(S.meId()).img ? html`<img src="${avatarOf(S.meId()).img}" alt="">` : (me?.display_name || "?").charAt(0)}</button></div></div>
      <h1 class="phrase">${statePhrase(now, todayIso, focusIso, isSchool, sdToday)}</h1>
    </header>
    ${!S.state.online ? html`<div class="banner">${ic("cloudoff", "sm")}<span>Hors ligne : tes modifications ne seront pas enregistrées avant le retour du réseau.</span></div>` : ""}
    ${!isSchool ? html`<div class="banner">${ic(sdToday.type === "vacances" ? "suitcase" : sdToday.wednesday ? "ball" : "flag", "sm")}<span>Pas d'école aujourd'hui${sdToday.label && sdToday.type !== "weekend" ? ` : ${sdToday.label.toLowerCase()}` : ""}.</span></div>` : ""}
    <div class="stack stagger">
      ${focusIso ? html`<section class="card today-card hero" aria-label="${cardTitle}">
        <div class="row" style="padding:2px 0 0"><h2 class="t-3" style="flex:1">${cardTitle}</h2><button class="btn ghost small" data-kid style="margin-right:-12px">Pour ${S.kidName()} ${ic("right", "xs")}</button></div>
        ${focusIso === todayIso ? cadranHtml(focusIso, now) : ""}
        ${S.kindsOf(focusIso).map((k) => lineHtml(focusIso, k))}
        ${eveningHtml(focusIso)}
      </section>` : html`<section class="card"><p class="c2" style="margin:0">Aucun jour d'école à venir dans le calendrier.</p></section>`}
      ${tasks.length ? html`<section class="todo-sec" aria-label="À faire"><h2 class="sect-h">À faire <span class="n">${tasks.length}</span></h2>
        <div class="todo-list">${tasks.slice(0, 3)}</div>
        ${tasks.length > 3 ? html`<div class="todo-list more" hidden>${tasks.slice(3)}</div><button type="button" class="more-btn" data-more aria-expanded="false">Voir les ${tasks.length - 3} autres</button>` : ""}</section>` : ""}
      ${tonightHtml(todayIso, now)}
      ${couple.html}
      ${cuisineGroup(todayIso, [])}
    </div>
  </main>`);
  view.querySelector("[data-settings]").onclick = openSettings;
  view.querySelector("[data-search]").onclick = openSearch;
  view.querySelector("[data-kid]")?.addEventListener("click", () => kidView(focusIso));
  view.querySelectorAll(".today-line").forEach((b) => b.onclick = () => openSlot(b.dataset.day, b.dataset.kind));
  view.querySelectorAll("[data-night]").forEach((b) => b.onclick = () => openDateNight((S.D().dateNights || []).find((n) => n.id === b.dataset.night) || (S.D().dateNights || []).find((n) => n.day === b.dataset.nday)));
  view.querySelector("[data-newnight]")?.addEventListener("click", () => openDateNight(null, S.iso(couple.sat)));
  view.querySelector("[data-wishes]")?.addEventListener("click", () => openWishes());
  view.querySelectorAll("[data-special]").forEach((b) => b.onclick = () => { goToWeek(b.dataset.special); localStorage.setItem("tandem-cuisine", "repas"); location.hash = "#/cuisine"; });
  view.querySelector("[data-tn-new]")?.addEventListener("click", () => openMealSheet(null, todayIso, "soir"));
  view.querySelectorAll("[data-tn-open]").forEach((b) => b.onclick = () => openMealSheet(S.D().meals.find((m) => m.id === b.dataset.tnOpen)));
  view.querySelectorAll("[data-tn-cook]").forEach((b) => b.onclick = () => openCookQuick(S.D().meals.find((m) => m.id === b.dataset.tnCook)));
  view.querySelectorAll("[data-tn-eat]").forEach((b) => b.onclick = () => openEaten(b.dataset.tnEat));
  view.querySelectorAll("[data-goto]").forEach((b) => b.onclick = () => { localStorage.setItem("tandem-cuisine", b.dataset.goto); location.hash = "#/cuisine"; });
  view.querySelector("[data-more]")?.addEventListener("click", (e) => {
    const b = e.currentTarget, more = view.querySelector(".todo-list.more"), open = more.hidden;
    more.hidden = !open; b.setAttribute("aria-expanded", String(open)); b.textContent = open ? "Voir moins" : `Voir les ${tasks.length - 3} autres`;
  });
  bindTasks(view);
  return view;
}

/* ---------- Cartes « À traiter » ---------- */
let handlers = {};
let primaryUsed = false;
function task({ icon, title, text, actions = [], key, cls = "", badge = "" }) {
  const id = Math.random().toString(36).slice(2);
  handlers[id] = actions;
  const primaryHere = actions.length > 0;
  const card = html`<section class="card task u-${uniOf(icon)} ${cls}" data-task="${id}" ${key ? html`data-key="${key}"` : ""}>
    <span class="kind-ic">${ico(icon, "sm")}</span>
    <div class="grow">${badge ? html`<span class="todo-badge">${badge}</span>` : ""}<p class="t-head" style="margin:0">${title}</p>${text ? html`<p class="t-sub c2" style="margin:2px 0 0">${text.replace(/\.\.$/, ".")}</p>` : ""}
      ${actions.length ? html`<div class="actions">${actions.map((a, i) => html`<button class="btn small ${i === 0 && primaryHere ? "primary" : "secondary"}" data-a="${i}">${a.label}</button>`)}</div>` : ""}
    </div>
  </section>`;
  card.uni = uniOf(icon);
  return card;
}
function bindTasks(root) {
  root.querySelectorAll("[data-task]").forEach((card) => {
    const acts = handlers[card.dataset.task] || [];
    card.querySelectorAll("[data-a]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); acts[Number(b.dataset.a)].run(card); });
  });
}

function buildTasks(now) {
  handlers = {};
  primaryUsed = false;
  const out = [];
  const D = S.D();
  const me = S.meId();
  // 1. Créneaux confiés à moi, à confirmer.
  for (const sw of D.swaps.filter((s) => S.liveSwap(s) && s.to_user === me)) {
    const d = S.parseISO(sw.day);
    out.push(task({
      icon: "swap", cls: `swap from-${S.colorOf(sw.from_user)}`,
      title: `${S.nameOf(sw.from_user)} te confie ${fmt.jour(d)} ${sw.kind === "matin" ? "matin" : "soir"}${sw.time ? " à " + fmt.heure(sw.time) : ""}`,
      text: sw.message ? `« ${sw.message} »` : "Confirme pour qu'il ou elle sache que c'est pris.",
      actions: [{ label: "Je m'en occupe", run: () => answerSwap(sw, true) }, { label: "Je ne peux pas", run: () => answerSwap(sw, false) }],
    }));
  }
  // 2. Mes demandes en attente.
  for (const sw of D.swaps.filter((s) => S.liveSwap(s) && s.from_user === me)) {
    out.push(task({ icon: "clock", title: `En attente de ${S.nameOf(sw.to_user)}`, text: `${slotTitle(sw.day, sw.kind)}. Tu restes en charge tant que ce n'est pas confirmé.`, actions: [{ label: "Voir", run: () => openSlot(sw.day, sw.kind) }] }));
  }
  // 2b. Le point du dimanche, du samedi au dimanche.
  if ((now.getDay() === 0 || now.getDay() === 6) && ritualOpen(now)) out.push(task({ icon: "target", key: "ritual", title: "Le point de la semaine à deux", text: `${ritualOpen(now)} sujet${ritualOpen(now) > 1 ? "s" : ""} à caler avant lundi.`, actions: [{ label: "Faire le point", run: () => openRituel() }] }));
  // 3. Semaine à répartir : la semaine en cours si incomplète, la suivante à partir du jeudi.
  const thisMon = S.mondayOf(now);
  const nextMon = S.addDays(thisMon, 7);
  const cur = S.weekStatus(thisMon);
  const remainingThisWeek = cur.school.filter((d) => d >= S.iso(now));
  const curMissing = remainingThisWeek.reduce((n, d) => n + ["matin", "soir"].filter((k) => { const w = S.who(S.slotOf(d, k)); return !(w.kind === "member" || w.kind === "helper"); }).length, 0);
  if (curMissing) out.push(task({ icon: "brush", title: "Qui fait quoi cette semaine ?", cls: "todo-card", badge: "À définir", text: `${curMissing} trajet${curMissing > 1 ? "s" : ""} attend${curMissing > 1 ? "ent" : ""} quelqu'un.`, actions: [{ label: "Définir", run: () => openPaint(thisMon) }] }));
  const wd = now.getDay();
  if (wd === 0 || wd >= 4) {
    const nx = S.weekStatus(nextMon);
    if (nx.total && !nx.complete) out.push(task({ icon: "week", title: `Qui fait quoi la semaine du ${fmt.date(nextMon).replace(/ /g, "\u00a0")} ?`, cls: "todo-card", badge: "À définir", text: `${nx.total - nx.filled} trajet${nx.total - nx.filled > 1 ? "s" : ""} sans personne pour l'instant.`, actions: [{ label: "Définir", run: () => openPaint(nextMon) }] }));
  }
  // 4. Créneaux « À trouver ».
  for (const s of D.slots.filter((x) => x.tbd && x.day >= S.iso(now) && x.day < S.iso(S.addDays(nextMon, 7)))) {
    const d = S.parseISO(s.day);
    const days = Math.round((d - new Date(S.iso(now) + "T12:00")) / 864e5);
    out.push(task({ icon: "people", title: `${fmt.jourCap(d)} ${s.kind === "matin" ? "matin" : "soir"} : personne de vous deux`, text: days > 0 ? `${days} jour${days > 1 ? "s" : ""} pour trouver une solution.` : "C'est aujourd'hui.", actions: [{ label: "Choisir", run: () => openSlot(s.day, s.kind) }] }));
  }
  // 5. Carnet : échéances proches.
  const soon = (iso, n) => iso && iso <= S.iso(S.addDays(now, n));
  for (const e of D.liaison.filter((x) => !x.done && x.due_date && x.due_date >= S.iso(S.addDays(now, -7))).sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0))) {
    const window = e.kind === "sortie" ? 3 : 2;
    if (!soon(e.due_date, window)) continue;
    const k = kindInfo(e);
    const d = S.parseISO(e.due_date);
    const late = e.due_date < S.iso(now);
    out.push(task({ icon: k.icon, title: e.title, text: `${k.label}, ${late ? "en retard depuis " : ""}${e.due_date === S.iso(now) ? "aujourd'hui" : e.due_date === S.iso(S.addDays(now, 1)) ? "demain" : `${fmt.dateLong(d)}, ${inDays(d)}`}${e.amount_cents ? `, ${fmt.euros(e.amount_cents)}` : ""}${e.owner_id ? `, pour ${S.nameOf(e.owner_id, { self: "toi" })}` : ""}.`, cls: e.due_date <= S.iso(S.addDays(now, 1)) ? "due-soon-card" : "", actions: [{ label: "Fait", run: async () => { const { markDone } = await import("./carnet.js"); markDone(e, true); } }, { label: "Ouvrir", run: () => openEntry(e) }] }));
  }
  // 6. Soirée à deux des 7 jours sans garde décidée : seule carte d'action. Quand tout est réglé, la ligne du groupe « À deux » suffit.
  for (const n of nightsSoon(now).filter((x) => !x.helper_id)) {
    const k = Math.round((S.parseISO(n.day) - new Date(S.iso(now) + "T12:00")) / 864e5);
    const when = k <= 0 ? "Aujourd'hui" : k === 1 ? "Demain" : `Dans ${k} jours`;
    out.push(task({ icon: "heart", title: nightTitle(n, now), text: n.time ? `${when}, il reste à trouver qui garde ${S.kidName()}.` : `Heure à caler et garde de ${S.kidName()} à trouver.`, actions: [{ label: n.time ? `Choisir qui garde ${S.kidName()}` : "Compléter la soirée", run: () => openDateNight(n) }] }));
  }
  // 7. Box HelloFresh.
  if (boxCardVisible(now)) out.push(task({ icon: "box", title: "La box du mois est arrivée ?", text: "Ajoute les 2 plats, en deux mots.", actions: [{ label: "Ajouter", run: () => openBoxSheet() }] }));
  // 7b. Repas passé : proposer de mettre le frigo à jour (écartable).
  const gone = dismissedEat();
  for (const meal of K.mealsOn(S.iso(now)).filter((m) => !m.consumed_at && !gone.has(m.id) && K.mealPassed(m, now)).slice(0, 1)) {
    const midi = K.slotOfMeal(meal) === "midi";
    out.push(task({ icon: "plate", key: "eaten", title: `Qu'a-t-on mangé ${midi ? "ce midi" : "ce soir"} ?`, text: `${meal.title}. Le frigo se met à jour en quelques taps.`, actions: [{ label: "Mettre à jour", run: () => openEaten(meal.id) }, { label: "Pas maintenant", run: (card) => { dismissEat(meal.id); card.remove(); } }] }));
  }
  // 8. Notifications.
  if (notifState() === "default") out.push(task({ icon: "bell", title: "Active les notifications", text: "Pour le rappel du dimanche et les trajets qu'on te confie.", actions: [{ label: "Activer", run: () => openNotifSheet() }] }));
  return out;
}
export { segGradient };
