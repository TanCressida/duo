// Outils d'interface : construction DOM, feuilles modales, toasts, formats de date.
import { icon } from "./icons.js";

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
export function html(strings, ...vals) {
  let out = "";
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) {
      const v = vals[i];
      if (v && v.__raw) out += v.s;
      else if (Array.isArray(v)) out += v.map((x) => (x && x.__raw ? x.s : esc(x))).join("");
      else out += esc(v);
    }
  });
  return { __raw: true, s: out };
}
export const raw = (s) => ({ __raw: true, s });
export const ic = (name, cls) => raw(icon(name, cls));
// Petit emoji d'accueil à la place d'un pictogramme quand il en existe un (purement décoratif, le texte reste à côté).
const EMO = { pen: "✍️", bus: "🚌", euro: "🪙", stetho: "🩺", brush: "🗓️", week: "🗓️", swap: "🔄", clock: "⏰", people: "👨‍👩‍👦", target: "🎯", heart: "🥂", hearts: "💞", box: "📦", plate: "🍽️", bell: "🔔", basket: "🧺", sparkle: "✨", star: "⭐", school: "🎒", carnet: "📒", cuisine: "🍳", cook: "🍳", suitcase: "🧳", sun: "🌤️", moon: "🌙" };
export const hasEmo = (name) => name in EMO;
export const ico = (name, cls) => (EMO[name] ? html`<span class="emo" aria-hidden="true">${EMO[name]}</span>` : ic(name, cls));

export function el(markup) {
  const t = document.createElement("template");
  t.innerHTML = (markup.__raw ? markup.s : markup).trim();
  return t.content.firstElementChild;
}

/* ---------- Dates ---------- */
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const JOURS_C = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const MOIS_L = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const fmt = {
  jour: (d) => JOURS[d.getDay()],
  jourC: (d) => JOURS_C[d.getDay()],
  jourCap: (d) => JOURS_C[d.getDay()].charAt(0).toUpperCase() + JOURS_C[d.getDay()].slice(1),
  date: (d) => `${d.getDate() === 1 ? "1er" : d.getDate()} ${MOIS[d.getMonth()]}`,
  dateLong: (d) => `${JOURS[d.getDay()]} ${d.getDate() === 1 ? "1er" : d.getDate()} ${MOIS[d.getMonth()]}`,
  mois: (d) => MOIS_L[d.getMonth()],
  heure: (t) => (t ? t.replace(/^0(\d)/, "$1").replace(":", "h").replace(/h00$/, "h") : ""),
  euros: (c) => (c == null ? "" : `${(c / 100).toLocaleString("fr-FR", { minimumFractionDigits: c % 100 ? 2 : 0 })}€`),
};
export function relTime(target) {
  const diff = Math.round((target - Date.now()) / 60000);
  if (diff < -5) return "Passé";
  if (diff <= 5) return "Maintenant";
  if (diff < 60) return `dans ${diff} min`;
  const h = Math.floor(diff / 60), m = diff % 60;
  return m ? `dans ${h} h ${String(m).padStart(2, "0")}` : `dans ${h} h`;
}

/* ---------- Toasts ---------- */
export function clearToasts() { document.getElementById("toasts").replaceChildren(); }
export function toast(text, action) {
  const root = document.getElementById("toasts");
  const t = el(html`<div class="toast"><span>${text}</span>${action ? html`<button type="button">${action.label}</button>` : ""}</div>`);
  if (action) t.querySelector("button").onclick = () => { action.run(); close(); };
  root.appendChild(t);
  const close = () => { t.classList.add("out"); setTimeout(() => t.remove(), 220); };
  setTimeout(close, action ? (action.duration || 5000) : 3200);
  return close;
}

/* ---------- Feuilles modales ---------- */
const stack = [];
export function openSheet({ title, body, foot, full = false, onClose, label, className = "", focus }) {
  const host = document.getElementById("sheets");
  const prevFocus = document.activeElement;
  const scrim = el('<div class="scrim"></div>');
  const sheet = el(html`<section class="sheet ${full ? "full" : ""} ${className}" role="dialog" aria-modal="true" aria-label="${label || title || ""}">
    <div class="grab" aria-hidden="true"></div>
    <header class="s-head no-select">
      <h2 class="t-3">${title || ""}</h2>
      <button class="icon-btn s-close" type="button" aria-label="Fermer">${ic("close")}</button>
    </header>
    <div class="s-body"></div>
    <div class="s-foot" hidden></div>
  </section>`);
  const bodyEl = sheet.querySelector(".s-body");
  const footEl = sheet.querySelector(".s-foot");
  if (body) typeof body === "string" ? (bodyEl.innerHTML = body) : bodyEl.append(body);
  if (foot) { footEl.hidden = false; typeof foot === "string" ? (footEl.innerHTML = foot) : footEl.append(foot); }
  const parent = stack[stack.length - 1];
  if (parent) { parent.el.classList.add("under"); scrim.style.background = "rgb(0 0 0 / .18)"; }
  host.append(scrim, sheet);
  document.getElementById("app").setAttribute("aria-hidden", "true");
  document.getElementById("app").inert = true;
  document.querySelector(".tabbar")?.setAttribute("inert", "");
  // Focus synchrone (dans la pile du tap) pour que le clavier iOS s'ouvre.
  const focusEl = focus ? sheet.querySelector(focus) : null;
  if (focusEl) focusEl.focus({ preventScroll: true });
  requestAnimationFrame(() => requestAnimationFrame(() => { scrim.classList.add("open"); sheet.classList.add("open"); }));

  let closed = false;
  const api = {
    el: sheet, body: bodyEl, foot: footEl,
    setTitle: (t) => (sheet.querySelector("h2").textContent = t),
    close(reason) {
      if (closed) return;
      closed = true;
      sheet.classList.add("closing");
      sheet.classList.remove("open");
      sheet.style.transform = "";
      scrim.classList.remove("open");
      setTimeout(() => { scrim.remove(); sheet.remove(); }, 320);
      stack.splice(stack.indexOf(api), 1);
      if (stack.length) stack[stack.length - 1].el.classList.remove("under");
      if (!stack.length) {
        document.getElementById("app").removeAttribute("aria-hidden");
        document.getElementById("app").inert = false;
        document.querySelector(".tabbar")?.removeAttribute("inert");
      }
      prevFocus && prevFocus.focus && prevFocus.focus({ preventScroll: true });
      onClose && onClose(reason);
    },
  };
  stack.push(api);
  scrim.onclick = () => api.close("scrim");
  sheet.querySelector(".s-close").onclick = () => api.close("button");


  // Glisser vers le bas depuis l'en-tête pour fermer.
  const head = sheet.querySelector(".s-head");
  let y0 = null, t0 = 0, dy = 0;
  head.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    y0 = e.clientY; t0 = performance.now(); dy = 0;
    sheet.style.transition = "none";
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener("pointermove", (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.clientY - y0);
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 == null) return;
    const v = dy / Math.max(1, performance.now() - t0);
    y0 = null;
    sheet.style.transition = "";
    if (dy > sheet.offsetHeight * 0.3 || v > 0.5) api.close("drag");
    else { sheet.style.transition = "transform 320ms var(--ease-spring)"; sheet.style.transform = ""; setTimeout(() => (sheet.style.transition = ""), 330); }
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);

  if (!focusEl) setTimeout(() => { const f = sheet.querySelector(".s-close"); f && f.focus({ preventScroll: true }); }, 60);
  return api;
}
addEventListener("keydown", (e) => { if (e.key === "Escape" && stack.length) stack[stack.length - 1].close("esc"); });
export function closeAllSheets() { [...stack].forEach((s) => s.close("nav")); }
export const sheetsOpen = () => stack.length > 0;

/* Feuille de confirmation compacte */
export function confirmSheet({ title, text, ok = "Confirmer", danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const body = el(html`<div><p class="c2" style="margin:0">${text}</p></div>`);
    const foot = el(html`<div class="stack"><button class="btn block ${danger ? "secondary danger" : "primary"}" data-ok>${ok}</button><button class="btn block ghost" data-no>Annuler</button></div>`);
    const s = openSheet({ title, body, foot, onClose: () => !answered && resolve(false) });
    foot.querySelector("[data-ok]").onclick = () => { answered = true; resolve(true); s.close(); };
    foot.querySelector("[data-no]").onclick = () => { answered = true; resolve(false); s.close(); };
  });
}

/* Balayage à gauche pour révéler une action */
export function swipeable(content, { label = "Supprimer", onAction }) {
  const wrap = el(html`<div class="swipe-wrap"><div class="swipe-actions"><button type="button">${label}</button></div></div>`);
  content.classList.add("swipe-content");
  wrap.append(content);
  let x0 = null, y0 = 0, dx = 0, open = false, locked = null;
  content.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; dx = 0; locked = null; content.style.transition = "none"; });
  content.addEventListener("pointermove", (e) => {
    if (x0 == null) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (locked == null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) locked = Math.abs(mx) > Math.abs(my) ? "x" : "y";
    if (locked !== "x") return;
    wrap.classList.add("swiping");
    dx = Math.min(0, Math.max(-110, mx + (open ? -84 : 0)));
    content.style.transform = `translateX(${dx}px)`;
  });
  const end = () => {
    if (x0 == null) return;
    x0 = null;
    content.style.transition = "";
    if (locked === "x") { open = dx < -42; content.style.transform = open ? "translateX(-84px)" : ""; if (!open) setTimeout(() => wrap.classList.remove("swiping"), 270); }
  };
  content.addEventListener("pointerup", end);
  content.addEventListener("pointercancel", end);
  content.addEventListener("click", (e) => { if (open || locked === "x") { e.stopPropagation(); e.preventDefault(); if (open && locked !== "x") { open = false; content.style.transform = ""; setTimeout(() => wrap.classList.remove("swiping"), 270); } } }, true);
  wrap.querySelector(".swipe-actions button").onclick = () => onAction();
  return wrap;
}
