// Écran d'attente des appels à l'IA : petite scène animée, messages qui tournent, barre de progression calée sur les durées réellement observées.
import { el, html, raw } from "../ui.js";

const KEY = "tandem-ai-ms";
const DEFAULT_MS = { recipes: 12000, scan: 14000, card: 16000, date: 12000 };
const MESSAGES = {
  recipes: ["Je fouille le frigo", "J'interroge les yaourts sur leur date limite", "Je goûte pour vous, à distance", "Je mets les légumes en réunion", "Je réchauffe quelques idées", "Je règle la toque, ça aide à réfléchir"],
  scan: ["Je lis les étiquettes à la loupe", "Je déchiffre les dates, même les minuscules", "Je compte les yaourts, deux fois", "Je range tout ça par ordre de fraîcheur"],
  card: ["Je déchiffre la carte recette", "Je recopie les ingrédients sans y goûter", "Je numérote les étapes une par une", "Je vérifie que le four est bien chaud"],
  date: ["Je cherche une table imaginaire", "Je pèse le pour et le contre du cinéma", "Je réserve la lune pour deux", "Je prépare une soirée sans enfant"],
};

/* ---------- Durées observées : médiane glissante par type d'appel ---------- */
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } };
export function medianMs(mode) {
  const a = (read()[mode] || []).filter((n) => n > 0).sort((x, y) => x - y);
  if (!a.length) return DEFAULT_MS[mode] || 12000;
  const m = a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
  return Math.max(3000, Math.min(45000, m));
}
function remember(mode, ms) {
  if (!(ms > 1500 && ms < 60000)) return;
  try { const all = read(); all[mode] = [...(all[mode] || []), Math.round(ms)].slice(-7); localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* stockage indisponible */ }
}
// Avance asymptotique : 80 % à la durée médiane, plafond à 92 % tant que rien n'est arrivé, puis lente avance jusqu'à 97 %.
export function progressAt(t, med) {
  const tau = med / 2.037;
  let p = 0.92 * (1 - Math.exp(-t / tau));
  if (t > 2 * med) p += 0.05 * (1 - Math.exp(-(t - 2 * med) / med));
  return Math.min(p, 0.97);
}

const SCENE = `<svg class="ai-scene" viewBox="0 0 260 176" aria-hidden="true" focusable="false">
  <ellipse class="ai-glow" cx="130" cy="150" rx="104" ry="16"/>
  <g class="ai-falls">
    <g class="ai-f f1"><path d="M0 0c4-1 7 2 6 6-1 3-4 5-6 8-2-3-5-5-6-8-1-4 2-7 6-6z" transform="translate(0 0) scale(.9)" fill="#E8553A"/></g>
    <g class="ai-f f2"><ellipse rx="5" ry="7" fill="#fff" stroke="currentColor" stroke-opacity=".5" stroke-width="1.4"/></g>
    <g class="ai-f f3"><path d="M0-8c6 3 7 10 0 16-7-6-6-13 0-16z" fill="#3E9B5B"/></g>
    <g class="ai-f f4"><path d="M-3-9 3-9 1 7-1 7z" fill="#F08A24" transform="rotate(25)"/></g>
  </g>
  <g class="ai-bot">
    <path class="ai-ant" d="M130 62v-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="94" y="62" width="72" height="54" rx="20" fill="var(--surface)" stroke="currentColor" stroke-width="2.6"/>
    <rect x="104" y="73" width="52" height="30" rx="12" fill="color-mix(in oklab, var(--u-cuisine, var(--accent)) 14%, var(--surface))"/>
    <g class="ai-eyes" fill="currentColor"><ellipse cx="119" cy="87" rx="4" ry="5"/><ellipse cx="141" cy="87" rx="4" ry="5"/></g>
    <path d="M122 97c5 4 11 4 16 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
    <g class="ai-toque"><path d="M104 61c-12 0-17-13-8-19 2-9 14-12 21-6 5-9 21-9 25 1 11-1 17 13 7 20-3 3-6 4-9 4z" fill="#fff" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><path d="M106 56h48" stroke="currentColor" stroke-opacity=".28" stroke-width="2" stroke-linecap="round"/></g>
    <g class="ai-spark"><path d="M130 53l1.6 3.4 3.4 1.6-3.4 1.6L130 63l-1.6-3.4-3.4-1.6 3.4-1.6z" fill="var(--u-cuisine, var(--accent))"/></g>
  </g>
  <g class="ai-steam" fill="none" stroke="currentColor" stroke-opacity=".38" stroke-width="2.4" stroke-linecap="round">
    <path class="s1" d="M104 128c-5-6 5-9 0-15"/><path class="s2" d="M130 128c-5-6 5-9 0-15"/><path class="s3" d="M156 128c-5-6 5-9 0-15"/>
  </g>
  <g class="ai-pot">
    <g class="ai-spoon"><path d="M172 112 150 138" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="148" cy="141" rx="6" ry="3.6" transform="rotate(-48 148 141)" fill="currentColor"/></g>
    <path d="M86 132h88v6a24 24 0 0 1-24 24h-40a24 24 0 0 1-24-24z" fill="var(--u-cuisine, var(--accent))" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M80 133h100" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M86 135H74a4 4 0 0 0 0 8h12M174 135h12a4 4 0 0 1 0 8h-12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M98 142c0 8 4 13 9 16" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round" fill="none"/>
  </g>
  <g class="ai-think"><circle class="t1" cx="176" cy="66" r="2.6"/><circle class="t2" cx="186" cy="56" r="3.8"/>
    <rect x="190" y="26" width="50" height="26" rx="13" fill="var(--surface)" stroke="currentColor" stroke-width="2.2"/><g class="ai-dots" fill="currentColor"><circle cx="205" cy="39" r="2.6"/><circle cx="215" cy="39" r="2.6"/><circle cx="225" cy="39" r="2.6"/></g></g>
</svg>`;

export function aiLoading({ mode = "recipes", messages } = {}) {
  const msgs = messages || MESSAGES[mode] || MESSAGES.recipes;
  const med = medianMs(mode);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = el(html`<div class="ai-load" aria-busy="true">
    <p class="sr" role="status" aria-live="polite" data-live></p>
    ${raw(SCENE)}
    <p class="ai-msg" data-msg aria-hidden="true">${msgs[0]}</p>
    <div class="ai-bar" role="progressbar" aria-label="Progression de la recherche" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i data-fill></i></div>
    <p class="ai-slow t-note c2" data-slow aria-hidden="true">&nbsp;</p>
  </div>`);
  const live = root.querySelector("[data-live]"), msg = root.querySelector("[data-msg]"), fill = root.querySelector("[data-fill]"), bar = root.querySelector(".ai-bar"), slow = root.querySelector("[data-slow]");
  const say = (t) => { live.textContent = ""; setTimeout(() => { live.textContent = t; }, 50); };
  say("Recherche en cours.");

  const t0 = performance.now();
  let p = 0, shown = 0, lastAria = 0, mi = 0, stopped = false, slowShown = false, raf = 0, rot = 0, tick = 0;
  const paint = (v) => {
    fill.style.transform = `scaleX(${v})`;
    if (v - lastAria >= 0.1 || v >= 1) { lastAria = v; bar.setAttribute("aria-valuenow", String(Math.round(v * 100))); }
  };
  const step = () => {
    if (stopped) return;
    const t = performance.now() - t0;
    const target = progressAt(t, med);
    p = Math.max(p, target);
    const v = reduce ? Math.floor(p * 20) / 20 : p;
    if (v !== shown) { shown = v; paint(v); }
    if (!slowShown && t > 2.2 * med) { slowShown = true; slow.textContent = "Ça mijote un peu plus longtemps que d'habitude."; say("Ça mijote un peu plus longtemps que d'habitude."); }
    if (!reduce) raf = requestAnimationFrame(step);
  };
  if (reduce) tick = setInterval(step, 1000); else raf = requestAnimationFrame(step);
  step();
  rot = setInterval(() => { mi = (mi + 1) % msgs.length; msg.classList.add("swap"); setTimeout(() => { msg.textContent = msgs[mi]; msg.classList.remove("swap"); }, reduce ? 0 : 160); }, reduce ? 4000 : 2500);

  const stop = () => { stopped = true; cancelAnimationFrame(raf); clearInterval(rot); clearInterval(tick); root.setAttribute("aria-busy", "false"); };
  return {
    el: root,
    stop,
    // La réponse est arrivée : la barre file à 100 % sans reculer, puis la promesse se résout.
    finish(ok = true) {
      if (stopped) return Promise.resolve();
      if (ok) remember(mode, performance.now() - t0);
      return new Promise((resolve) => {
        const from = Math.max(p, shown);
        stopped = true; cancelAnimationFrame(raf); clearInterval(rot); clearInterval(tick);
        if (!ok || reduce) { paint(ok ? 1 : from); root.setAttribute("aria-busy", "false"); resolve(); return; }
        const a = performance.now(), dur = 320;
        const go = (now) => {
          const k = Math.min(1, (now - a) / dur);
          paint(from + (1 - from) * (1 - Math.pow(1 - k, 3)));
          if (k < 1) requestAnimationFrame(go); else { root.setAttribute("aria-busy", "false"); setTimeout(resolve, 120); }
        };
        requestAnimationFrame(go);
      });
    },
  };
}
