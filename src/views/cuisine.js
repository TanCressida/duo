// Cuisine : liste de courses partagée et repas (box HelloFresh du mois, plats maison).
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, fmt, openSheet, toast, swipeable, esc, raw } from "../ui.js";
import { artBasket, artTable } from "../art.js";
import { renderFrigo, openRecipes, pantry, pending, boughtRow, openTidy } from "./frigo.js";

let segment = localStorage.getItem("tandem-cuisine") || "courses";

/* ---------- Box du mois ---------- */
function firstSunday(y, m) {
  const d = new Date(y, m, 1, 12);
  while (d.getDay() !== 0) d.setDate(d.getDate() + 1);
  return d;
}
const monthKey = (d) => S.iso(new Date(d.getFullYear(), d.getMonth(), 1, 12));
export function boxCardVisible(now = new Date()) {
  const fs = firstSunday(now.getFullYear(), now.getMonth());
  const startT = new Date(fs); startT.setHours(14, 0, 0, 0);
  const endT = S.addDays(fs, 3);
  if (now < startT || now > endT) return false;
  const n = S.D().meals.filter((m) => m.source === "hellofresh" && m.box_month === monthKey(now)).length;
  return n < 2;
}

function cookLabel(m) {
  if (m.together) return "Ensemble";
  if (m.cook_id) return S.nameOf(m.cook_id);
  return "Qui cuisine ?";
}
function nextEvenings(n = 7) {
  return Array.from({ length: n }, (_, i) => S.addDays(new Date(), i));
}

export function openBoxSheet() {
  const now = new Date();
  const known = [...new Set(S.D().meals.filter((m) => m.source === "hellofresh").map((m) => m.title))].slice(0, 40);
  const draft = [{ title: "", day: null, cook: null, together: false }, { title: "", day: null, cook: null, together: false }];
  const o = S.other();
  const cycle = (p) => {
    // Moi, l'autre, Ensemble, personne
    const order = [{ cook: S.meId() }, o ? { cook: o.user_id } : null, { together: true }, {}].filter(Boolean);
    const idx = order.findIndex((x) => (x.cook || null) === (p.cook || null) && !!x.together === !!p.together);
    const nx = order[(idx + 1) % order.length];
    p.cook = nx.cook || null; p.together = !!nx.together;
  };
  const body = el(html`<form novalidate>
    <datalist id="known">${known.map((k) => html`<option value="${k}">`)}</datalist>
    ${[0, 1].map((i) => html`<div class="card" style="background:var(--inset);box-shadow:none;margin-top:${i ? 14 : 0}px" data-i="${i}">
      <div class="field"><label for="p${i}">Plat ${i + 1}</label><input class="input" id="p${i}" list="known" maxlength="120" autocomplete="off" enterkeyhint="${i ? "done" : "next"}" placeholder="${i ? "Risotto aux champignons" : "Poulet teriyaki"}"></div>
      <p class="label" style="margin-top:14px">Quel soir</p>
      <div class="suggest" data-days>${nextEvenings().map((d) => html`<button type="button" class="chip" data-day="${S.iso(d)}">${fmt.jourCap(d)} ${d.getDate()}</button>`)}</div>
      <button type="button" class="chip" data-cook style="margin-top:12px">${ic("plate", "xs")} <span>Qui cuisine ?</span></button>
    </div>`)}
  </form>`);
  const foot = el(html`<div><button class="btn primary block" data-save>Enregistrer la box</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Box du mois", body, foot, focus: "#p0" });
  body.querySelectorAll("[data-i]").forEach((card) => {
    const p = draft[Number(card.dataset.i)];
    card.querySelectorAll("[data-day]").forEach((b) => b.onclick = () => {
      p.day = p.day === b.dataset.day ? null : b.dataset.day;
      card.querySelectorAll("[data-day]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.day === p.day));
    });
    const cb = card.querySelector("[data-cook]");
    cb.onclick = () => { cycle(p); cb.querySelector("span").textContent = p.together ? "Ensemble" : p.cook ? S.nameOf(p.cook) : "Qui cuisine ?"; cb.setAttribute("aria-pressed", !!(p.cook || p.together)); };
  });
  body.querySelector("#p0").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); body.querySelector("#p1").focus(); } });
  body.onsubmit = (e) => { e.preventDefault(); save(); };
  async function save() {
    draft[0].title = body.querySelector("#p0").value.trim();
    draft[1].title = body.querySelector("#p1").value.trim();
    const rows = draft.filter((d) => d.title).map((d) => ({ title: d.title, source: "hellofresh", day: d.day, cook_id: d.cook, together: d.together, box_month: monthKey(now) }));
    if (!rows.length) { body.querySelector("#p0").focus(); return; }
    s.close();
    await S.write(() => api.insert("meals", rows), (D) => D.meals.unshift(...rows.map((r, i) => ({ id: "tmp" + i + Date.now(), ...r }))));
    toast(rows.length > 1 ? "Les 2 plats sont notés" : "Plat noté");
  }
  foot.querySelector("[data-save]").onclick = save;
}

export function openMealSheet(meal, day) {
  const isNew = !meal;
  const m = meal ? { ...meal } : { title: "", source: "maison", day: day || S.iso(new Date()), cook_id: S.meId(), together: false };
  const o = S.other();
  const body = el(html`<form novalidate>
    <div class="field"><label for="mt">Plat</label><input class="input" id="mt" maxlength="120" value="${m.title}" autocomplete="off" enterkeyhint="done" placeholder="Gratin de pâtes"></div>
    <p class="t-cap c2 upper" style="margin:16px 0 8px">Quel soir</p>
    <div class="suggest" data-days>${nextEvenings(10).map((d) => html`<button type="button" class="chip" data-day="${S.iso(d)}" aria-pressed="${S.iso(d) === m.day}">${fmt.jourCap(d)} ${d.getDate()}</button>`)}<button type="button" class="chip" data-day="" aria-pressed="${!m.day}">Pas encore</button></div>
    <p class="t-cap c2 upper" style="margin:16px 0 8px">Qui cuisine</p>
    <div class="chips" data-cooks>
      <button type="button" class="chip p-${S.colorOf(S.meId())}" data-c="${S.meId()}">Moi</button>
      ${o ? html`<button type="button" class="chip p-${S.colorOf(o.user_id)}" data-c="${o.user_id}">${o.display_name}</button>` : ""}
      <button type="button" class="chip" data-c="together">Ensemble</button>
    </div>
    <p class="t-cap c2 upper" style="margin:16px 0 8px">Origine</p>
    <div class="seg" data-src><button type="button" data-s="hellofresh">HelloFresh</button><button type="button" data-s="maison">Maison</button></div>
  </form>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-save>${isNew ? "Ajouter" : "Enregistrer"}</button>${!isNew ? html`<button class="btn ghost danger block" data-del>Supprimer</button>` : ""}</div>`);
  const s = openSheet({ className: "u-cuisine", title: isNew ? "Nouveau repas" : "Repas", body, foot, focus: isNew ? "#mt" : null });
  const refresh = () => {
    body.querySelectorAll("[data-day]").forEach((b) => b.setAttribute("aria-pressed", (b.dataset.day || null) === (m.day || null)));
    body.querySelectorAll("[data-c]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.c === "together" ? m.together : !m.together && b.dataset.c === m.cook_id));
    body.querySelectorAll("[data-s]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === m.source));
  };
  body.querySelectorAll("[data-day]").forEach((b) => b.onclick = () => { m.day = b.dataset.day || null; refresh(); });
  body.querySelectorAll("[data-c]").forEach((b) => b.onclick = () => { if (b.dataset.c === "together") { m.together = !m.together; m.cook_id = null; } else { m.together = false; m.cook_id = m.cook_id === b.dataset.c ? null : b.dataset.c; } refresh(); });
  body.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => { m.source = b.dataset.s; refresh(); });
  refresh();
  body.onsubmit = (e) => { e.preventDefault(); save(); };
  async function save() {
    m.title = body.querySelector("#mt").value.trim();
    if (!m.title) { body.querySelector("#mt").focus(); return; }
    const row = { title: m.title, source: m.source, day: m.day, cook_id: m.cook_id, together: m.together, box_month: m.source === "hellofresh" ? (m.box_month || monthKey(new Date())) : null };
    s.close();
    if (isNew) await S.write(() => api.insert("meals", row), (D) => D.meals.unshift({ id: "tmp" + Date.now(), ...row }));
    else await S.write(() => api.update("meals", { id: meal.id }, row), (D) => Object.assign(D.meals.find((x) => x.id === meal.id) || {}, row));
  }
  foot.querySelector("[data-save]").onclick = save;
  foot.querySelector("[data-del]")?.addEventListener("click", async () => {
    s.close();
    await S.write(() => api.remove("meals", { id: meal.id }), (D) => { D.meals = D.meals.filter((x) => x.id !== meal.id); });
    toast("Repas supprimé");
  });
}

/* ---------- Courses ---------- */
function parseItem(text) {
  const m = text.trim().match(/^(\d+(?:[.,]\d+)?\s*(?:kg|g|l|cl|ml|x)?)\s+(.+)$/i);
  if (m) return { qty: m[1].replace(/\s+/g, " "), name: m[2].trim() };
  return { qty: null, name: text.trim() };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

async function addItem(text) {
  const { qty, name } = parseItem(text);
  if (!name) return;
  const row = { name: cap(name).slice(0, 80), qty };
  await S.write(() => api.insert("shopping", row), (D) => D.shopping.unshift({ id: "tmp" + Date.now(), checked: false, added_by: S.meId(), created_at: new Date().toISOString(), ...row }));
}
async function toggleItem(it) {
  const checked = !it.checked;
  const bought = checked && !pantry().some((p) => p.from_shopping === it.id) ? boughtRow(it) : null;
  await S.write(async () => {
    await api.update("shopping", { id: it.id }, { checked, checked_by: checked ? S.meId() : null, checked_at: checked ? new Date().toISOString() : null });
    // Acheté : le produit part au frigo, à compléter. Remis dans la liste : on retire ce qui n'a pas encore été complété.
    if (bought) await api.insert("pantry", bought);
    if (!checked) await api.remove("pantry", { from_shopping: it.id, needs_info: true });
  }, (D) => {
    Object.assign(D.shopping.find((x) => x.id === it.id) || {}, { checked, checked_by: checked ? S.meId() : null });
    if (bought) (D.pantry ||= []).unshift({ id: "tmp" + Date.now(), added_by: S.meId(), created_at: new Date().toISOString(), ...bought });
    if (!checked) D.pantry = (D.pantry || []).filter((p) => !(p.from_shopping === it.id && p.needs_info));
  });
  if (bought) toast(`${it.name} ajouté au frigo, à compléter`);
}
function suggestions(prefix, current) {
  const counts = new Map();
  for (const it of S.D().shopping) { const k = it.name; counts.set(k, (counts.get(k) || 0) + 1); }
  const inList = new Set(current.map((x) => x.name.toLowerCase()));
  return [...counts.entries()].filter(([n]) => !inList.has(n.toLowerCase()) && (!prefix || n.toLowerCase().startsWith(prefix.toLowerCase()))).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n);
}

function itemRow(it) {
  const row = el(html`<div class="entry ${it.checked ? "done" : ""}">
    <button class="tick ${it.checked ? "on" : ""}" aria-label="${it.checked ? "Remettre dans la liste" : "Acheté"}" aria-pressed="${it.checked}"><i>${ic("check", "xs")}</i></button>
    <div class="grow"><span class="title">${it.name}</span>${it.qty ? html` <span class="c2 t-sub">${it.qty}</span>` : ""}
      ${it.checked ? html`<span class="meta">${it.checked_by ? `Par ${S.nameOf(it.checked_by, { self: "toi" })}, ` : ""}rangé au frigo</span>` : ""}</div>
  </div>`);
  row.querySelector(".tick").onclick = () => { row.querySelector(".tick").classList.toggle("on"); row.classList.add("leaving"); setTimeout(() => toggleItem(it), 280); };
  return swipeable(row, { label: "Supprimer", onAction: () => S.write(() => api.remove("shopping", { id: it.id }), (D) => { D.shopping = D.shopping.filter((x) => x.id !== it.id); }) });
}

function openHistory() {
  const old = S.D().shopping.filter((x) => x.archived_at);
  const byDay = new Map();
  for (const it of old) { const k = it.archived_at.slice(0, 10); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(it); }
  const body = el(html`<div>${byDay.size ? [...byDay.entries()].slice(0, 12).map(([d, items]) => html`<h3 class="t-cap c2 upper" style="margin:16px 4px 8px">${fmt.dateLong(S.parseISO(d))}</h3>
    <div class="chips">${items.map((it) => html`<button class="chip" data-n="${it.name}">${ic("plus", "xs")} ${it.name}</button>`)}</div>`) : html`<div style="text-align:center;padding:8px 0 4px"><div class="art-wrap">${raw(artBasket())}</div><p class="c2" style="margin:12px 0 0">Les courses terminées apparaîtront ici. Un tap remet un article dans la liste.</p></div>`}</div>`);
  openSheet({ className: "u-cuisine", title: "Historique des courses", body });
  body.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => { addItem(b.dataset.n); b.disabled = true; b.style.opacity = ".4"; toast(`${b.dataset.n} remis dans la liste`); });
}

/* ---------- Écran ---------- */
export function renderCuisine() {
  const D = S.D();
  document.documentElement.dataset.cseg = segment;
  const view = el(html`<main class="screen">
    <header class="head"><div><h1 class="t-large"><span class="pastille lg" aria-hidden="true">${ic("cuisine", "sm")}</span>Cuisine</h1></div>
      ${segment === "courses" ? html`<button class="icon-btn" data-hist aria-label="Historique">${ic("history")}</button>` : ""}</header>
    <div class="seg" role="group" aria-label="Section" style="margin-bottom:18px">
      <button data-seg="courses" aria-pressed="${segment === "courses"}">Courses</button>
      <button data-seg="frigo" aria-pressed="${segment === "frigo"}">Frigo${pending().length ? html` <span class="count">${pending().length}</span>` : ""}</button>
      <button data-seg="repas" aria-pressed="${segment === "repas"}">Repas</button>
    </div>
    <div data-body></div>
  </main>`);
  view.querySelectorAll("[data-seg]").forEach((b) => b.onclick = () => {
    segment = b.dataset.seg; localStorage.setItem("tandem-cuisine", segment);
    document.getElementById("app").replaceChildren(renderCuisine());
  });
  view.querySelector("[data-hist]")?.addEventListener("click", openHistory);
  view.querySelector("[data-addmeal]")?.addEventListener("click", () => openMealSheet(null));
  const bodyEl = view.querySelector("[data-body]");
  if (segment === "courses") {
    const live = D.shopping.filter((x) => !x.archived_at);
    const todo = live.filter((x) => !x.checked);
    const cart = live.filter((x) => x.checked);
    const block = el(html`<div>
      <form class="add-row" novalidate><input class="input" name="item" placeholder="Ajouter un article, ex. 2 lait" autocomplete="off" enterkeyhint="enter" aria-label="Ajouter un article"><button class="btn primary" aria-label="Ajouter">${ic("plus")}</button></form>
      <div class="suggest" data-sug></div>
      ${todo.length ? html`<h2 class="section-title t-cap c2 upper">À acheter <span>${todo.length}</span></h2>` : html`<section class="card" style="text-align:center;margin-top:16px;padding:20px"><div class="art-wrap">${raw(artBasket())}</div><p class="t-head" style="margin:12px 0 4px">La liste est vide</p><p class="c2 t-sub" style="margin:0">Tape un article, il apparaît chez vous deux.</p></section>`}
      <div class="list" data-todo ${todo.length ? "" : "hidden"}></div>
      ${cart.length ? html`<h2 class="section-title t-cap c2 upper">Dans le panier <span>${cart.length}</span></h2><div class="list" data-cart></div>
        <button class="btn secondary block" data-finish style="margin-top:14px">${ic("basket", "sm")} Terminer les courses</button>` : ""}
    </div>`);
    todo.forEach((it) => block.querySelector("[data-todo]").append(itemRow(it)));
    cart.forEach((it) => block.querySelector("[data-cart]").append(itemRow(it)));
    const form = block.querySelector("form");
    const input = form.item;
    const drawSug = () => {
      const sug = suggestions(input.value.trim(), live);
      block.querySelector("[data-sug]").innerHTML = sug.map((n) => `<button type="button" class="chip" data-s="${esc(n)}">${esc(n)}</button>`).join("");
      block.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => { addItem(b.dataset.s); input.value = ""; input.focus(); drawSug(); });
    };
    input.addEventListener("input", drawSug);
    drawSug();
    form.onsubmit = (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      input.value = "";
      addItem(v);
      input.focus(); // garde le clavier ouvert pour enchaîner
      drawSug();
    };
    block.querySelector("[data-finish]")?.addEventListener("click", async () => {
      const ids = cart.map((x) => x.id);
      const at = new Date().toISOString();
      await S.write(async () => { for (const id of ids) await api.update("shopping", { id }, { archived_at: at }); },
        (DD) => DD.shopping.forEach((x) => { if (ids.includes(x.id)) x.archived_at = at; }));
      toast("Courses terminées, rangées dans l'historique");
      if (pending().length) setTimeout(openTidy, 350);
    });
    bodyEl.append(block);
  } else if (segment === "frigo") {
    bodyEl.append(renderFrigo());
  } else {
    const days = Array.from({ length: 7 }, (_, i) => S.addDays(new Date(), i));
    const box = D.meals.filter((m) => m.source === "hellofresh" && m.box_month === monthKey(new Date()));
    const block = el(html`<div>
      <h2 class="section-title t-cap c2 upper">7 prochains soirs</h2>
      <div class="list">${days.map((d) => {
        const meal = D.meals.find((m) => m.day === S.iso(d));
        return html`<button class="li" data-day="${S.iso(d)}" ${meal ? html`data-meal="${meal.id}"` : ""}>
          <span class="kind-ic" style="width:40px;flex-direction:column;gap:0"><b class="t-cap2">${fmt.jourC(d)}</b><b class="t-sub">${d.getDate()}</b></span>
          <span class="grow">${meal ? html`<span class="ellipsis" style="display:block;font-weight:500">${meal.title}</span><span class="t-note c2">${cookLabel(meal)}${meal.source === "hellofresh" ? " · HelloFresh" : ""}</span>` : html`<span class="c3 t-sub">Libre</span>`}</span>
          ${ic(meal ? "right" : "plus", "sm chev")}</button>`;
      })}</div>
      <h2 class="section-title t-cap c2 upper">Box du mois <button class="link t-sub" data-box style="text-transform:none;letter-spacing:0">${box.length ? "Ajouter" : "Saisir"}</button></h2>
      ${box.length ? html`<div class="list">${box.map((m) => html`<button class="li" data-meal="${m.id}">${ic("box")}<span class="grow"><span class="ellipsis" style="display:block;font-weight:500">${m.title}</span><span class="t-note c2">${m.day ? `${fmt.jourC(S.parseISO(m.day))} ${fmt.date(S.parseISO(m.day))} · ${cookLabel(m)}` : "À placer sur un soir"}</span></span>${ic("right", "sm chev")}</button>`)}</div>`
        : html`<section class="card" style="text-align:center;padding:18px"><div class="art-wrap">${raw(artTable())}</div><p class="c2 t-sub" style="margin:12px 0 0">Les 2 plats HelloFresh du mois arrivent le 1er dimanche. Une carte te le rappellera sur l'accueil.</p></section>`}
    </div>`);
    block.querySelectorAll("[data-meal]").forEach((b) => b.onclick = () => openMealSheet(D.meals.find((m) => m.id === b.dataset.meal)));
    block.querySelectorAll(".li[data-day]:not([data-meal])").forEach((b) => b.onclick = () => openMealSheet(null, b.dataset.day));
    block.querySelector("[data-box]").onclick = () => openBoxSheet();
    bodyEl.append(block);
  }
  return view;
}
