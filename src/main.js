// Point d'entrée : service worker, authentification, routeur, barre d'onglets.
import { api, DEMO } from "./api.js";
import { state, onChange, sync, loadCache, clearCache, startRealtime, stopRealtime, me, D, liveSwap } from "./store.js";
import { el, html, ic, closeAllSheets, sheetsOpen, clearToasts, toast } from "./ui.js";
import { applyTheme, THEMES } from "./themes.js";
import { ensureAvatarColor, applyMemberColors } from "./avatar.js";
import { renderLogin, renderActivation } from "./views/auth.js";
import { renderToday } from "./views/today.js";
import { renderWeek } from "./views/week.js";
import { openWeekVoice } from "./views/weekVoice.js";
import { openCarnetVoice } from "./views/carnetVoice.js";
import { initAiEntry, refreshAiEntry } from "./aiEntry.js";
import { AI_COPY } from "./aiCopy.js";
import { renderCarnet } from "./views/carnet.js";
import { renderCuisine } from "./views/cuisine.js";
import { openRecipes, pantry } from "./views/frigo.js";
import { openSettings } from "./views/settings.js";
import { maybeOpenSundayPaint } from "./views/paint.js";
import { updateBadge, refreshPush } from "./push.js";

const app = document.getElementById("app");
const TABS = [
  { id: "", label: "Aujourd'hui", icon: "today", render: renderToday },
  { id: "semaine", label: "Semaine", icon: "week", render: renderWeek },
  { id: "carnet", label: "Carnet", icon: "carnet", render: renderCarnet },
  { id: "cuisine", label: "Cuisine", icon: "cuisine", render: renderCuisine },
];

// Service worker : mise à jour vérifiée à chaque retour au premier plan, appliquée en arrière-plan.
if ("serviceWorker" in navigator && !DEMO && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    const applyNow = () => { if (reg.waiting && !sheetsOpen() && !typing()) reg.waiting.postMessage("apply"); };
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w?.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) applyNow(); });
    });
    applyNow();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") { reg.update().catch(() => {}); applyNow(); }
      else if (reg.waiting && !sheetsOpen()) reg.waiting.postMessage("apply");
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (document.visibilityState === "hidden" || (!sheetsOpen() && !typing())) location.reload();
  });
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data?.type === "navigate") location.hash = e.data.url;
  });
}

// Clavier iOS : la barre d'onglets s'efface pendant la saisie, la page revient en place ensuite.
// Au retour d'une autre appli, le clavier est fermé même si iOS n'a envoyé aucun événement : on recalcule.
const typing = () => !!document.activeElement?.matches?.("input, textarea, select");
function syncKeyboard() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const kb = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
  const open = typing() && kb > 120;
  root.style.setProperty("--kb", (open ? kb : 0) + "px");
  root.classList.toggle("kb-open", open);
}
if (window.visualViewport) window.visualViewport.addEventListener("resize", syncKeyboard);
function revive() {
  syncKeyboard();
  const tb = document.querySelector(".tabbar");
  if (state.session && me()) {
    if (!tb) { tabbar = null; show(true); }
    else tb.removeAttribute("inert");
    if (!sheetsOpen()) { document.getElementById("app")?.removeAttribute("inert"); document.getElementById("app")?.removeAttribute("aria-hidden"); }
  }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { revive(); setTimeout(revive, 300); } });
addEventListener("pageshow", revive);
addEventListener("focus", revive);
addEventListener("focusout", () => setTimeout(() => {
  syncKeyboard();
  if (!document.activeElement?.matches?.("input, textarea") && document.documentElement.classList.contains("kb-open") === false) window.scrollTo(0, 0);
}, 60));

function route() {
  const h = location.hash.replace(/^#\/?/, "");
  const [name, ...rest] = h.split("/");
  return { name, arg: rest.join("/") };
}

let current = null; // onglet affiché
let tabbar = null;

// Retour en haut : un bouton discret en haut d'écran, visible seulement quand on remonte (Semaine et Cuisine/Repas).
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function scrollTop0() { const sc = document.getElementById("app"); if (sc && sc.scrollTop > 0) sc.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" }); }
function initToTop() {
  const sc = document.getElementById("app");
  if (!sc || document.querySelector(".to-top")) return;
  const b = el(html`<button type="button" class="to-top" aria-label="Remonter en haut de la semaine" tabindex="-1">${ic("up", "sm")}<span>Haut de la semaine</span></button>`);
  document.body.append(b);
  let last = 0, up = 0, away = 0, timer = null, armed = true;
  const eligible = () => !!sc.querySelector(".day-card[data-day], .wk-day");
  const hide = () => { b.classList.remove("on"); b.tabIndex = -1; clearTimeout(timer); };
  const show = () => { b.classList.add("on"); b.tabIndex = 0; clearTimeout(timer); timer = setTimeout(hide, 3000); };
  sc.addEventListener("scroll", () => {
    const y = sc.scrollTop, dy = y - last; last = y;
    if (!eligible() || y < 24) { up = 0; if (y < 24) { armed = true; away = 0; } return hide(); }
    if (dy > 0) { away = Math.max(away, y); up = 0; if (dy > 24) hide(); return; }
    if (!armed && away > 160 + 0 && y < away - 40) armed = true;
    up += -dy;
    if (armed && y > 160 && up > 40) show();
  }, { passive: true });
  b.addEventListener("click", () => { hide(); armed = false; away = 0; up = 0; scrollTop0(); });
  addEventListener("hashchange", () => { hide(); up = 0; });
  new MutationObserver(() => { if (document.querySelector("#sheets")?.children.length) hide(); }).observe(document.body, { childList: true, subtree: true });
  window.__toTop = { show, hide };
}

function renderTabbar(active) {
  if (!tabbar) {
    tabbar = el(html`<nav class="tabbar glass no-select" aria-label="Navigation">
      <span class="pill" aria-hidden="true"></span>
      ${TABS.map((t, i) => html`${i === 2 ? html`<span class="dock-gap" aria-hidden="true"></span>` : ""}<a class="tab" href="#/${t.id}" data-tab="${t.id}">${ic(t.icon)}<span>${t.label}</span></a>`)}
    </nav>`);
    document.body.append(tabbar);
    document.body.classList.add("has-tabs");
  }
  const tabs = [...tabbar.querySelectorAll(".tab")];
  if (!tabbar.dataset.topBound) { tabbar.dataset.topBound = "1"; tabbar.addEventListener("click", (e) => { const a = e.target.closest(".tab"); if (a && a.hasAttribute("aria-current")) { e.preventDefault(); scrollTop0(); } }); initToTop(); }
  tabs.forEach((a) => a.toggleAttribute("aria-current", false));
  const act = tabs.find((a) => a.dataset.tab === active);
  if (act) {
    act.setAttribute("aria-current", "page");
    const pill = tabbar.querySelector(".pill");
    pill.style.width = act.offsetWidth + "px";
    pill.style.transform = `translateX(${act.offsetLeft - 6}px)`;
    pill.style.left = "6px";
  }
  const pending = (D()?.swaps || []).filter((s) => liveSwap(s) && s.to_user === state.session?.userId).length;
  const todayTab = tabbar.querySelector('[data-tab=""]');
  todayTab.querySelector(".badge")?.remove();
  if (pending) todayTab.append(el(`<span class="badge" aria-label="${pending} à confirmer">${pending}</span>`));
  const toTidy = (D()?.pantry || []).filter((x) => x.needs_info).length;
  const cuisineTab = tabbar.querySelector('[data-tab="cuisine"]');
  cuisineTab?.querySelector(".badge")?.remove();
  if (toTidy) cuisineTab?.append(el(`<span class="badge" aria-label="${toTidy} produit${toTidy > 1 ? "s" : ""} à ranger">${toTidy}</span>`));
  updateBadge(pending);
}

function show(force = false) {
  if (state.hold) return;
  const r = route();
  if (r.name === "activer") { tabbar?.remove(); tabbar = null; current = null; document.body.classList.remove("has-tabs"); return renderActivation(app, r.arg); }
  if (!state.session) { tabbar?.remove(); tabbar = null; document.body.classList.remove("has-tabs"); return renderLogin(app); }
  if (!state.data) { app.innerHTML = '<div class="splash"><img class="logo" src="icons/icon-192.png" alt=""></div>'; return; }
  if (r.name === "reglages") { history.replaceState(null, "", "#/"); setTimeout(openSettings, 50); return show(); }
  const tab = TABS.find((t) => t.id === r.name) || TABS[0];
  const changed = current !== tab.id;
  if (!changed && force) {
    // Ne jamais remplacer l'écran pendant une saisie : on attend la sortie du champ.
    const a = document.activeElement;
    if (a && app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
      a.addEventListener("blur", () => setTimeout(() => show(true), 0), { once: true });
      renderTabbar(tab.id);
      return;
    }
  }
  if (changed || force) {
    if (changed && sheetsOpen()) closeAllSheets();
    if (changed) clearToasts();
    current = tab.id;
    const scroller = app;
    const y = changed ? 0 : scroller.scrollTop;
    app.replaceChildren(tab.render({ fresh: changed }));
    scroller.scrollTop = y;
    if (changed) app.firstElementChild?.classList.add("enter");
  }
  document.documentElement.dataset.tab = tab.id || "today";
  ensureFab();
  renderTabbar(tab.id);
}

// Voile du haut d'écran : la teinte suit le moment de la journée, le fond reste fixe.
function setMoment() {
  const h = new Date().getHours();
  document.documentElement.dataset.moment = h < 6 ? "nuit" : h < 10 ? "matin" : h < 16 ? "jour" : h < 19 ? "doree" : h < 22 ? "soir" : "nuit";
}
setMoment(); setInterval(setMoment, 5 * 60e3);

// Bouton IA commun : un seul exemplaire, piloté par l'univers affiché (voir aiEntry.js).
let aiReady = false;
function ensureFab() {
  if (aiReady) return refreshAiEntry();
  aiReady = true;
  initAiEntry({
    today: { cap: "Dicter", tease: AI_COPY.today.tease, aria: AI_COPY.today.aria, icon: "mic", onTap: () => openCarnetVoice() },
    cuisine: {
      cap: AI_COPY.cuisine.cap,
      tease: AI_COPY.cuisine.tease, aria: AI_COPY.cuisine.aria,
      visible: () => true,
      soft: () => pantry().length < 3,
      onTap: () => {
        if (pantry().length >= 3) return openRecipes();
        location.hash = "#/cuisine";
        localStorage.setItem("tandem-cuisine", "frigo");
        toast("Ajoute au moins 3 produits à ton stock pour lancer les recettes");
      },
    },
    semaine: { cap: "Dicter", tease: AI_COPY.semaine.tease, aria: AI_COPY.semaine.aria, icon: "mic", onTap: () => openWeekVoice() },
    carnet: { cap: "Dicter", tease: AI_COPY.carnet.tease, aria: AI_COPY.carnet.aria, icon: "mic", onTap: () => openCarnetVoice() },
  });
}

addEventListener("hashchange", () => show());
onChange((why) => {
  if (why === "theme") return;
  if (["data", "local", "push"].includes(why)) {
    syncTheme();
    applyMemberColors();
    show(true);
  }
  if (why === "syncing" || why === "synced" || why === "data" || why === "net") {
    document.querySelector(".progress-line")?.remove();
    if (why === "syncing" && state.data) document.body.append(el('<div class="progress-line" aria-hidden="true"></div>'));
  }
});

// Thème : le choix local (cet appareil) fait foi et est renvoyé vers la base ; sans choix local, la base s'applique.
let pushingTheme = null;
function syncTheme() {
  const m = me();
  if (!m) return;
  let local = null;
  try { local = localStorage.getItem("tandem-theme"); } catch { /* privé */ }
  if (local && THEMES.some((t) => t.id === local)) {
    applyTheme(local);
    if (m.theme !== local && pushingTheme !== local) {
      pushingTheme = local;
      api.update("members", { user_id: m.user_id }, { theme: local }).then(() => { m.theme = local; }, () => { pushingTheme = null; });
    }
  } else applyTheme(m.theme);
}

// Ouverture : le voile se lève une fois le 1er écran posé, après au moins 700 ms de relais.
function reveal() {
  const L = document.getElementById("launch");
  const root = document.documentElement;
  if (!L) { root.classList.remove("intro"); return; }
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = calm ? 0 : Math.max(0, 500 - performance.now());
  setTimeout(() => {
    root.classList.add("go");
    L.classList.add("go");
    setTimeout(() => { L.remove(); root.classList.remove("intro", "go"); }, 1600);
  }, wait);
}

// Filet de sécurité : quoi qu'il arrive, le voile d'ouverture et la barre de chargement disparaissent.
setTimeout(() => {
  document.getElementById("launch")?.remove();
  document.documentElement.classList.remove("intro", "go");
  if (!state.syncing) document.querySelector(".progress-line")?.remove();
}, 3000);

async function start() {
  try { await boot(); } catch (e) {
    console.error(e);
    reveal();
    if (!app.firstElementChild || app.querySelector(".splash")) app.innerHTML = `<div class="auth"><p class="c2">Golday a rencontré un problème au démarrage.</p><p class="c3 t-note" style="word-break:break-word">${String(e?.message || e).slice(0, 160).replace(/[<>&]/g, "")}</p></div>`;
  }
}
async function boot() {
  state.session = await api.session();
  if (state.session) {
    loadCache();
    syncTheme();
    applyMemberColors();
    show(true);
    reveal();
    startRealtime();
    try { await sync(); } catch { if (!state.data) app.innerHTML = '<div class="auth"><p class="c2">Connexion impossible. Vérifie le réseau puis rouvre Golday.</p></div>'; }
    ensureAvatarColor();
    maybeOpenSundayPaint();
    refreshPush();
    try { navigator.storage?.persist?.(); } catch { /* non supporté */ }
  } else { show(true); reveal(); }
}

api.onAuth(async (ev, session) => {
  if (ev === "SIGNED_IN" && !state.session && session) {
    state.session = session;
    loadCache();
    show(true);
    startRealtime();
    try { await sync(); } catch { /* le cache ou la prochaine ouverture prendront le relais */ }
    location.hash = "#/";
    refreshPush();
  }
  if (ev === "SIGNED_OUT") {
    state.session = null; state.data = null; current = null;
    clearCache();
    updateBadge(0);
    stopRealtime();
    closeAllSheets();
    show(true);
  }
});

start();
