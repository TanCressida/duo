// Point d'entrée IA commun à Cuisine, Semaine et Carnet : un seul bouton rond, une seule animation.
// Au 1er passage dans chaque univers après l'ouverture de l'appli, une pastille de texte s'affiche brièvement puis se replie dans le bouton.
// Une fois vue, elle ne revient plus tant que l'appli reste ouverte (ou qu'elle n'a pas dormi plus de 20 minutes en arrière-plan).
import { el, html, ic } from "./ui.js";

export const TEASE_MS = 2600;      // durée d'affichage de la pastille
const START_MS = 650;               // délai après l'arrivée dans l'univers
const INTRO_MS = 1500;              // délai supplémentaire pendant le voile d'ouverture
const AWAY_MS = 20 * 60e3;          // absence qui compte comme une nouvelle ouverture

let cfg = {};
let fab = null, curId = null, startT = 0, foldT = 0, landT = 0, hiddenAt = 0;
const seen = new Set();
const root = document.documentElement;

function ensureEl() {
  if (fab) return fab;
  fab = el(html`<button class="ai-fab" type="button"><span class="ai-fab-lab" aria-hidden="true"></span><span class="ai-fab-ic" aria-hidden="true">${ic("sparkle", "sm")}</span></button>`);
  fab.addEventListener("click", () => {
    endTease(false);
    cfg[curId]?.onTap?.();
  });
  document.body.append(fab);
  return fab;
}

function endTease(instant) {
  clearTimeout(startT); clearTimeout(foldT);
  if (!fab || !fab.classList.contains("tease")) return;
  if (instant) { fab.classList.add("snap"); fab.classList.remove("tease"); requestAnimationFrame(() => requestAnimationFrame(() => fab.classList.remove("snap"))); return; }
  fab.classList.remove("tease");
  clearTimeout(landT);
  landT = setTimeout(() => {
    fab.classList.add("landed");
    landT = setTimeout(() => fab.classList.remove("landed"), 900);
  }, 420);
}

function startTease(id) {
  clearTimeout(startT);
  const wait = START_MS + (root.classList.contains("intro") ? INTRO_MS : 0);
  startT = setTimeout(() => {
    if (curId !== id || seen.has(id) || document.hidden) return;
    seen.add(id);
    fab.classList.add("tease");
    foldT = setTimeout(() => endTease(false), TEASE_MS);
  }, wait);
}

function update() {
  const id = root.dataset.tab, seg = root.dataset.cseg;
  const u = cfg[id];
  const visible = !!u && (!u.visible || u.visible(seg));
  if (!visible) {
    root.dataset.aifab = "off";
    if (curId) { endTease(true); curId = null; clearTimeout(startT); }
    return;
  }
  ensureEl();
  if (curId !== id) {
    endTease(true); clearTimeout(startT);
    curId = id;
    fab.querySelector(".ai-fab-lab").textContent = u.cap || "Dicter";
    fab.querySelector(".ai-fab-ic").innerHTML = ic(u.icon || "sparkle", "sm").s;
    fab.setAttribute("aria-label", u.aria);
  }
  fab.classList.toggle("soft", !!u.soft?.());
  root.dataset.aifab = "on";
}

// cfg : { cuisine: { tease, aria, visible(seg), onTap, soft() }, semaine: {...}, carnet: {...} }
export function initAiEntry(config) {
  cfg = config;
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ["data-tab", "data-cseg"] });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) seen.clear();
    hiddenAt = 0;
    update();
  });
  update();
}
export const refreshAiEntry = () => update();
