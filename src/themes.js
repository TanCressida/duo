// Thème unique : Vice City (rose clair, contrastes nuit, néon discret).
export function applyTheme() {
  document.documentElement.dataset.theme = "vice";
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", bg));
}
