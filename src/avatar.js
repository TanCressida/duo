// Avatars : couleur de fond au choix et photo facultative, par membre.
import * as S from "./store.js";
import { html } from "./ui.js";

export const AV_COLORS = [
  { id: "azur", name: "Azur", bg: "#2F62E0", fg: "#FFFFFF" },
  { id: "orange", name: "Orange", bg: "#F0A33A", fg: "#2B1A02" },
  { id: "emeraude", name: "Émeraude", bg: "#12875A", fg: "#FFFFFF" },
  { id: "violet", name: "Violet", bg: "#6D4BE0", fg: "#FFFFFF" },
  { id: "turquoise", name: "Turquoise", bg: "#18B7C4", fg: "#04252A" },
  { id: "citron", name: "Citron", bg: "#D4D83A", fg: "#242600" },
  { id: "ardoise", name: "Ardoise", bg: "#3B4252", fg: "#FFFFFF" },
  { id: "sable", name: "Sable", bg: "#CDB98F", fg: "#2A2110" },
];

const HEX = /^#[0-9a-f]{6}$/i;

// Couleurs proposées dans Réglages pour identifier chaque personne dans toute l'appli.
export const MEMBER_COLORS = [
  { id: "framboise", name: "Framboise", hex: "#C4006B" },
  { id: "prune", name: "Prune", hex: "#7A1768" },
  { id: "nuit", name: "Violet nuit", hex: "#5B1D9A" },
  { id: "indigo", name: "Indigo", hex: "#3A2FA3" },
  { id: "turquoise", name: "Turquoise", hex: "#0A7C77" },
  { id: "soleil", name: "Soleil", hex: "#C2410C" },
  { id: "corail", name: "Corail", hex: "#D8334A" },
  { id: "ardoise", name: "Nuit profonde", hex: "#2D1250" },
];
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function colorSpec(v) {
  const c = AV_COLORS.find((x) => x.id === v);
  if (c) return c;
  if (HEX.test(v || "")) return { bg: v, fg: lum(v) > 0.4 ? "#1A1A1F" : "#FFFFFF" };
  return null;
}

// Style en ligne d'un avatar : vide quand la couleur d'identité du thème s'applique.
export function avatarOf(userId) {
  const m = S.members().find((x) => x.user_id === userId);
  return {
    initial: (m?.display_name || "?").charAt(0),
    img: m?.avatar_img || null,
    custom: false,
    style: "",
    pillStyle: "",
  };
}

// Couleur dominante d'une image : on pondère par la saturation pour éviter le gris moyen.
export function dominantColor(drawable) {
  const c = document.createElement("canvas");
  c.width = c.height = 24;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(drawable, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data;
  const buckets = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    const sat = mx ? (mx - mn) / mx : 0;
    const w = 0.15 + sat * sat * 2 + (mx > 30 && mx < 235 ? 0.2 : 0);
    const k = (r >> 5) * 64 + (gg >> 5) * 8 + (b >> 5);
    const e = buckets.get(k) || { w: 0, r: 0, g: 0, b: 0 };
    e.w += w; e.r += r * w; e.g += gg * w; e.b += b * w;
    buckets.set(k, e);
  }
  const best = [...buckets.values()].sort((x, y) => y.w - x.w)[0];
  const h = (v) => Math.round(v / best.w).toString(16).padStart(2, "0");
  return `#${h(best.r)}${h(best.g)}${h(best.b)}`;
}

// Photos enregistrées avant le calcul automatique : on déduit la couleur une fois.
export async function ensureAvatarColor() {
  const m = S.members().find((x) => x.user_id === S.meId());
  if (!m?.avatar_img || HEX.test(m.avatar_color || "")) return;
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = m.avatar_img; });
    const color = dominantColor(img);
    const { api } = await import("./api.js");
    await S.write(() => api.update("members", { user_id: S.meId() }, { avatar_color: color }), (D) => { const x = D.members.find((y) => y.user_id === S.meId()); if (x) x.avatar_color = color; });
  } catch { /* pas bloquant */ }
}

// Redimensionne et recadre en carré 256 px, JPEG. La photo ne quitte l'appareil que sous cette forme.
export async function photoToAvatar(file) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch {
    src = await new Promise((ok, ko) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); ko(new Error("photo")); };
      img.src = url;
    });
  }
  const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
  const s = Math.min(w, h);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(src, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 256, 256);
  return { img: c.toDataURL("image/jpeg", 0.82), color: dominantColor(c) };
}

/* ---------- Couleur d'identité tirée de la photo ---------- */
const DARK = ["minuit", "graphite", "cobalt", "amethyste"];
function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, s, l];
}
function hslToHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return "#" + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
}
// La couleur de la photo devient la couleur de la personne partout (pastilles, créneaux, puces), lisible sur le thème courant.
export function applyMemberColors() {
  const root = document.documentElement;
  const dark = DARK.includes(root.dataset.theme);
  const mem = S.members().slice(0, 2);
  // Teinte de chacun : celle de la photo quand elle en a une, sinon (photo grise ou très sombre) une teinte écartée de l'autre.
  const chosen = mem.map((m) => HEX.test(m.member_color || ""));
  // Sans choix explicite, la teinte vient du thème (violet nuit et turquoise), pas de la photo.
  const base = mem.map((m, i) => (chosen[i] ? hexToHsl(m.member_color) : null));
  const hue = base.map((c, i) => (chosen[i] ? c[0] : c && c[1] >= 0.12 ? c[0] : null));
  const gap = (x, y) => { const d = Math.abs(x - y) % 360; return Math.min(d, 360 - d); };
  if (hue[0] == null && hue[1] == null) { if (base[0]) hue[0] = 25; if (base[1]) hue[1] = 175; }
  else if (hue[0] == null && base[0]) hue[0] = (hue[1] + 150) % 360;
  else if (hue[1] == null && base[1]) hue[1] = (hue[0] + 150) % 360;
  if (hue[0] != null && hue[1] != null && gap(hue[0], hue[1]) < 60 && !chosen[1]) hue[1] = (hue[0] + 150) % 360;
  mem.forEach((m, i) => {
    const k = i === 0 ? "a" : "b";
    const keys = [`--${k}`, `--on-${k}`, `--${k}-soft`, `--${k}-line`];
    if (!base[i]) { keys.forEach((p) => root.style.removeProperty(p)); return; }
    let [, s, l] = base[i];
    const h = hue[i] ?? base[i][0];
    // Couleur choisie : respectée telle quelle en clair, éclaircie seulement en thème sombre pour rester lisible.
    if (chosen[i]) { s = Math.max(0.4, s); l = dark ? Math.min(0.72, Math.max(0.56, l + 0.08)) : Math.min(0.5, Math.max(0.26, l)); }
    else { s = Math.min(0.78, Math.max(0.5, s)); l = dark ? Math.min(0.72, Math.max(0.58, l)) : Math.min(0.44, Math.max(0.3, l)); }
    const bg = hslToHex(h, s, l);
    const rgb = [1, 3, 5].map((j) => parseInt(bg.slice(j, j + 2), 16)).join(",");
    root.style.setProperty(`--${k}`, bg);
    root.style.setProperty(`--on-${k}`, dark ? "#0B0B12" : "#FFFFFF");
    root.style.setProperty(`--${k}-soft`, `rgba(${rgb},${dark ? 0.2 : 0.14})`);
    root.style.setProperty(`--${k}-line`, dark ? bg : hslToHex(h, s, Math.max(0.16, l - 0.1)));
  });
}
new MutationObserver(applyMemberColors).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

// Petite photo ronde, seulement quand la personne en a une (sinon rien, le nom suffit à côté).
export function photoDot(userId, cls = "") {
  const img = S.members().find((x) => x.user_id === userId)?.avatar_img;
  return img ? html`<span class="pdot ${cls}" aria-hidden="true"><img src="${img}" alt=""></span>` : "";
}
