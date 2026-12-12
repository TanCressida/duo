// Invitation aux notifications : jamais au lancement, toujours après un moment utile, demande système au tap.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, openSheet, toast } from "../ui.js";
import { enablePush, permission, standalone, pushSupported } from "../push.js";

const KEY = "tandem-notif-invite";
export function notifState() {
  if (!standalone()) return "browser";
  if (!pushSupported()) return "unsupported";
  return permission(); // default | granted | denied
}

export function maybeInviteNotifications(reason) {
  if (notifState() !== "default") return;
  const n = Number(localStorage.getItem(KEY) || 0);
  if (n >= 2) return;
  localStorage.setItem(KEY, String(n + 1));
  openNotifSheet(reason);
}

export function openNotifSheet() {
  const o = S.other();
  const st = notifState();
  const body = el(html`<div>
    <p class="c2" style="margin:0">Golday ne te dérange que pour trois choses :</p>
    <ul class="steps" style="padding:0;margin:16px 0 0">
      <li><span class="n">${ic("week", "sm")}</span><span>Le dimanche à 17h, si la semaine qui vient n'est pas encore répartie. Jamais pendant les vacances.</span></li>
      <li><span class="n">${ic("swap", "sm")}</span><span>Quand ${o?.display_name || "l'autre"} te confie un trajet, pour que tu confirmes.</span></li>
      <li><span class="n">${ic("heart", "sm")}</span><span>Quand une soirée à deux est proposée.</span></li>
    </ul>
    ${st === "browser" ? html`<div class="banner" style="margin-top:18px">${ic("addhome", "sm")}<span>Sur iPhone, les notifications ne marchent qu'une fois Golday ajouté à l'écran d'accueil : Partager, puis « Sur l'écran d'accueil ».</span></div>` : ""}
    ${st === "denied" ? html`<div class="banner" style="margin-top:18px">${ic("bell", "sm")}<span>Les notifications sont bloquées. Pour les réactiver : Réglages iOS, Notifications, Golday. Si Golday n'y figure pas, supprime l'appli de l'écran d'accueil puis ajoute-la à nouveau depuis Safari.</span></div>` : ""}
  </div>`);
  const foot = el(html`<div class="stack">
    ${st === "default" ? html`<button class="btn primary block" data-on>Activer les notifications</button>` : ""}
    <button class="btn ghost block" data-later>${st === "default" ? "Plus tard" : "Compris"}</button>
  </div>`);
  const s = openSheet({ title: "Être prévenu au bon moment", body, foot });
  foot.querySelector("[data-later]").onclick = () => s.close();
  foot.querySelector("[data-on]")?.addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try {
      const r = await enablePush(); // appelé dans le geste
      if (r.ok) {
        toast("Notifications activées");
        api.notify({ mode: "test" });
        S.sync();
      } else if (r.reason === "denied") toast("Notifications refusées. Tu pourras changer d'avis dans les réglages iOS.");
      else toast("Impossible d'activer les notifications ici");
    } catch { toast("Échec de l'activation, réessaie plus tard"); }
    s.close();
  });
}
