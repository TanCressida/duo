// Avatars : couleur de fond au choix et photo facultative, par membre.
import * as S from "./store.js";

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
  const c = colorSpec(m?.avatar_color);
  return {
    initial: (m?.display_name || "?").charAt(0),
    img: m?.avatar_img || null,
    custom: !!c,
    style: c ? `background:${c.bg};color:${c.fg}` : "",
    pillStyle: c ? `background:color-mix(in oklab, ${c.bg} 20%, transparent)` : "",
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
