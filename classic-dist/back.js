// Version classique : lien discret pour retourner à la nouvelle version.
(function () {
  try { localStorage.setItem("golday-ui", "classic"); } catch (e) {}
  var a = document.createElement("a");
  a.href = "../?ui=new";
  a.textContent = "Nouvelle version";
  a.setAttribute("aria-label", "Revenir à la nouvelle version de l'application");
  a.style.cssText = "position:fixed;z-index:99999;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 2px);padding:2px 12px;border-radius:999px;font:700 11px/18px system-ui,-apple-system,sans-serif;color:#fff;background:rgba(20,22,28,.72);text-decoration:none;letter-spacing:.02em";
  document.addEventListener("DOMContentLoaded", function () { document.body.appendChild(a); });
})();
