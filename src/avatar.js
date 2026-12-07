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

// Style en ligne d'un avatar : vide quand la couleur par défaut du thème s'applique.
export function avatarOf(userId) {
  const m = S.members().find((x) => x.user_id === userId);
  const c = AV_COLORS.find((x) => x.id === m?.avatar_color);
  return {
    initial: (m?.display_name || "?").charAt(0),
    img: m?.avatar_img || null,
    custom: !!c,
    style: c ? `background:${c.bg};color:${c.fg}` : "",
    pillStyle: c ? `background:color-mix(in oklab, ${c.bg} 20%, transparent)` : "",
  };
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
  return c.toDataURL("image/jpeg", 0.82);
}
