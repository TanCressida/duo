// Thème unique appliqué avant le premier rendu. Choix de version : ?ui=new revient à la nouvelle, « classique » renvoie vers /classic/.
(function () {
  try {
    if (/[?&]ui=new/.test(location.search)) { localStorage.removeItem("golday-ui"); history.replaceState(null, "", location.pathname + location.hash); }
    else if (localStorage.getItem("golday-ui") === "classic" && !/[?&]demo/.test(location.search)) { location.replace("./classic/" + location.hash); return; }
  } catch (e) {}
  document.documentElement.dataset.theme = "vice";
  document.documentElement.classList.add("intro");
})();
