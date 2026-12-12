// Thème appliqué avant le premier rendu pour éviter un flash, et barre d'état adaptée.
(function () {
  var t = "auto";
  try { t = localStorage.getItem("tandem-theme") || "auto"; } catch (e) {}
  var dark = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
  if (t === "auto") t = dark ? "minuit" : "ardoise";
  document.documentElement.dataset.theme = t;
  document.documentElement.classList.add("intro");
  var isDark = t === "minuit" || t === "graphite" || t === "cobalt" || t === "amethyste";
  // Thème sombre : contenu sous la barre d'état (symboles blancs). Thème clair : barre standard (symboles noirs).
  document.write('<meta name="apple-mobile-web-app-status-bar-style" content="' + (isDark ? "black-translucent" : "default") + '">');
})();
