// Thèmes : application et préférence locale (pour un 1er rendu sans flash).
export const THEMES = [
  { id: "auto", name: "Automatique", note: "Ardoise le jour, Minuit le soir" },
  { id: "ardoise", name: "Ardoise", bg: "#F4F5F7", s: "#FFFFFF", acc: "#17181D" },
  { id: "sauge", name: "Sauge", bg: "#F1F4F1", s: "#FFFFFF", acc: "#2F6A4F" },
  { id: "sable", name: "Sable", bg: "#F7F3EC", s: "#FFFDF9", acc: "#4A3426" },
  { id: "cobalt", name: "Cobalt", bg: "linear-gradient(135deg,#0B1236,#3A3FB8)", s: "#121A44", acc: "linear-gradient(90deg,#4F7BFF,#7A5CFF)" },
  { id: "lagon", name: "Lagon", bg: "linear-gradient(135deg,#D3EEF0,#7FDDD6)", s: "#FFFFFF", acc: "linear-gradient(90deg,#07786F,#0C8FB4)" },
  { id: "minuit", name: "Minuit", bg: "#0B1113", s: "#151D20", acc: "#74C7A5" },
  { id: "graphite", name: "Graphite", bg: "#000000", s: "#121214", acc: "#ECECF1" },
];
const dark = matchMedia("(prefers-color-scheme: dark)");
let chosen = "auto";
export function resolve(id) {
  if (!id || id === "auto") return dark.matches ? "minuit" : "ardoise";
  return id;
}
export function applyTheme(id, animate = false) {
  chosen = id || "auto";
  try { localStorage.setItem("tandem-theme", chosen); } catch { /* privé */ }
  const t = resolve(chosen);
  if (document.documentElement.dataset.theme !== t) {
    const go = () => { document.documentElement.dataset.theme = t; };
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (animate && document.startViewTransition && !calm) document.startViewTransition(go); else go();
  }
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", bg));
}
dark.addEventListener("change", () => applyTheme(chosen));
