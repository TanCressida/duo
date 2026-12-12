import { shareIcs } from "../ics.js";
// Réglages : profil, thème, notifications, équilibre, tiers, Guddu, sécurité.
import { api, DEMO } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, openSheet, toast, confirmSheet } from "../ui.js";
import { THEMES, applyTheme } from "../themes.js";
import { notifState, openNotifSheet } from "./notifs.js";
import { enablePush, dropPush } from "../push.js";
import { openHelperSheet } from "./helpers.js";
import { avatarOf, photoToAvatar, MEMBER_COLORS, applyMemberColors } from "../avatar.js";

export function openSettings() {
  const s = openSheet({ title: "Réglages", full: true });
  let log = [];
  if (!DEMO) api.rpc("my_security_log").then((r) => { log = r || []; draw(); }).catch(() => {});
  const draw = () => {
    const me = S.me();
    const o = S.other();
    const hh = S.D().household;
    const ns = notifState();
    const otherPush = S.state.pushStatus.find((p) => p.user_id === o?.user_id);
    const mem = S.members();
    const mav = avatarOf(S.meId());
    const otherColor = (S.other()?.member_color || "").toLowerCase();
    const myIsA = mem[0]?.user_id === S.meId();
    const myTarget = myIsA ? hh.target_a : 100 - hh.target_a;
    const body = el(html`<div>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Profil</h3>
        <div class="card avatar-edit">
          <div class="row" style="gap:16px;align-items:center">
            <div class="avatar big av-${S.colorOf(S.meId())}" style="${mav.style}" data-avprev>${mav.img ? html`<img src="${mav.img}" alt="">` : mav.initial}</div>
            <div class="grow stack" style="gap:6px;align-items:flex-start">
              <label class="btn secondary small" style="position:relative;overflow:hidden">${ic("camera", "sm")} ${mav.img ? "Changer la photo" : "Ajouter une photo"}<input type="file" accept="image/*" data-photo style="position:absolute;inset:0;opacity:0;font-size:16px;width:100%"></label>
              ${mav.img ? html`<button class="link" data-photo-rm>Retirer la photo</button>` : ""}
            </div>
          </div>
          <div class="mcolors" style="margin-top:14px">
            <p class="t-head" style="margin:0 0 4px">Ta couleur dans l'appli</p>
            <p class="t-note c2" style="margin:0 0 10px">Pastilles, répartition de la semaine et récap du mois.</p>
            <div class="swatches" role="radiogroup" aria-label="Ma couleur">${MEMBER_COLORS.map((c) => html`<button type="button" class="mswatch" role="radio" aria-checked="${(me.member_color || "").toLowerCase() === c.hex.toLowerCase()}" aria-label="${c.name}" title="${c.name}" data-mcolor="${c.hex}" ${otherColor === c.hex.toLowerCase() ? "disabled" : ""} style="--sw:${c.hex}"></button>`)}<button type="button" class="mswatch auto" role="radio" aria-checked="${!me.member_color}" aria-label="Automatique" title="Automatique${mav.img ? ", d'après ta photo" : ""}" data-mcolor="">A</button></div>
          </div>
        </div>
        <div class="list" style="margin-top:12px">
          <label class="li plain"><span class="grow">Prénom</span><input class="input" data-f="display_name" value="${me.display_name}" maxlength="14" style="max-width:55%;min-height:44px;text-align:right;border:0;background:transparent;padding:0"></label>
          <label class="li plain"><span class="grow">${hh.child_name} t'appelle</span><input class="input" data-f="kid_label" value="${me.kid_label || ""}" placeholder="Papa, Maman" maxlength="20" style="max-width:55%;min-height:44px;text-align:right;border:0;background:transparent;padding:0"></label>
          <label class="li plain"><span class="grow">Téléphone</span><input class="input" data-f="phone" type="tel" value="${me.phone || ""}" placeholder="Pour le bouton Appeler" maxlength="20" style="max-width:55%;min-height:44px;text-align:right;border:0;background:transparent;padding:0"></label>
        </div>
      </section>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Thème</h3>
        <div class="themes" role="radiogroup" aria-label="Thème">${THEMES.map((t) => html`<button class="theme-tile" role="radio" aria-checked="${(me.theme || "auto") === t.id}" data-theme-id="${t.id}">
          <span class="sw" style="${t.id === "auto" ? "background:linear-gradient(135deg,#F4F5F7 50%,#0B1113 50%)" : `background:${t.bg};box-shadow:inset 0 0 0 1px rgba(127,127,127,.25)`}">${t.id === "auto" ? "" : html`<i style="background:${t.s}"></i><i style="background:${t.s}"></i><i style="background:${t.acc}"></i>`}</span>
          <b>${t.name}</b></button>`)}</div>
      </section>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Notifications</h3>
        <div class="list">
          <button class="li plain" data-notif>${ic("bell")}<span class="grow">${ns === "granted" ? "Activées sur cet iPhone" : ns === "denied" ? "Bloquées sur cet iPhone" : ns === "browser" ? "À activer depuis l'appli installée" : "Pas encore activées"}</span>${ic("right", "sm chev")}</button>
          <label class="li plain"><span class="grow">Rappel du dimanche à 17h</span><span class="switch"><input type="checkbox" data-t="notify_sunday" ${me.notify_sunday ? "checked" : ""}><span></span></span></label>
          <label class="li plain"><span class="grow">Veille au soir, si c'est à moi le lendemain<small class="c2" style="display:block;font-weight:400">À 20h, seulement pour mes trajets.</small></span><span class="switch"><input type="checkbox" data-t="notify_trips_eve" ${me.notify_trips_eve !== false ? "checked" : ""}><span></span></span></label>
          <label class="li plain"><span class="grow">45 minutes avant mon trajet<small class="c2" style="display:block;font-weight:400">Dépôt ou récupération qui m'est confié.</small></span><span class="switch"><input type="checkbox" data-t="notify_trips_soon" ${me.notify_trips_soon !== false ? "checked" : ""}><span></span></span></label>
          <label class="li plain"><span class="grow">Trajets confiés et réponses</span><span class="switch"><input type="checkbox" data-t="notify_swaps" ${me.notify_swaps ? "checked" : ""}><span></span></span></label>
          ${ns === "granted" ? html`<button class="li plain" data-test><span class="grow">Envoyer une notification de test</span></button>` : ""}
        </div>
        ${o && otherPush && !otherPush.enabled ? html`<p class="t-note c2" style="margin:8px 4px 0">Notifications de ${o.display_name} : pas encore activées.</p>` : ""}
      </section>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Agenda</h3>
        <div class="list">
          <button class="li plain" data-ics="me">${ic("week")}<span class="grow">Exporter mes trajets et échéances</span>${ic("share", "sm chev")}</button>
          <button class="li plain" data-ics="all">${ic("people")}<span class="grow">Exporter tout le foyer</span>${ic("share", "sm chev")}</button>
        </div>
        <p class="t-note c2" style="margin:8px 4px 0">Un fichier .ics à ouvrir dans Calendrier. Les événements sont une copie du jour : à refaire après un changement.</p>
      </section>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Équilibre</h3>
        <div class="card">
          <div class="row"><span class="grow t-sub">Ta part visée des trajets</span><b class="num" data-tv>${myTarget}%</b></div>
          <input type="range" min="30" max="70" step="5" value="${myTarget}" data-target style="width:100%;margin-top:12px;accent-color:var(--accent)" aria-label="Ta part visée">
          <p class="t-note c2" style="margin:6px 0 0">Réglage commun : ${o?.display_name || "l'autre"} voit la même cible, de son côté.</p>
        </div>
      </section>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Tiers</h3>
        <div class="list">${S.helpers().map((h) => html`<div class="li plain"><span class="dot t"></span><span class="grow">${h.name}${h.relation ? html` <span class="c3 t-sub">· ${h.relation}</span>` : ""}</span><button class="icon-btn" data-arch="${h.id}" aria-label="Retirer ${h.name}">${ic("trash", "sm")}</button></div>`)}
          <button class="li plain" data-addh>${ic("plus")}<span class="grow">Ajouter un tiers</span></button></div>
      </section>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Notre fils</h3>
        <div class="list"><label class="li plain"><span class="grow">Surnom dans l'appli</span><input class="input" data-kid value="${hh.child_name}" maxlength="20" style="max-width:55%;min-height:44px;text-align:right;border:0;background:transparent;padding:0"></label></div>
        <p class="t-note c2" style="margin:8px 4px 0">Le mercredi s'active jour par jour dans la semaine.</p>
      </section>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Calendrier scolaire</h3>
        <div class="seg" role="group" aria-label="Zone de vacances" data-zone>${["A", "B", "C"].map((z) => html`<button type="button" data-z="${z}" aria-pressed="${(hh.school_zone || "C") === z}">Zone ${z}</button>`)}</div>
        <p class="t-note c2" style="margin:8px 4px 0">Vacances 2026-2028 et jours fériés intégrés. Un jour sans école ne génère aucun trajet à répartir ; tu peux le modifier jour par jour dans la semaine.</p>
      </section>
      <section>
        <h3 class="t-cap c2 upper" style="margin:0 4px 8px">Sécurité</h3>
        <div class="list">
          <button class="li plain" data-pw>${ic("key")}<span class="grow">Changer mon mot de passe</span>${ic("right", "sm chev")}</button>
          ${o ? html`<button class="li plain" data-rec>${ic("link")}<span class="grow">Aider ${o.display_name} à se reconnecter</span>${ic("right", "sm chev")}</button>` : ""}
          <button class="li plain" data-refresh>${ic("sync")}<span class="grow">Recharger la dernière version</span><span class="c3 t-sub">${(document.querySelector('script[src*="app.js"]')?.src.match(/v=(\d+)/) || [])[1] || ""}</span></button>
          <button class="li plain" data-classic>${ic("sync")}<span class="grow">Revenir à l'ancienne version</span><span class="c3 t-sub">Aspect d'avant</span></button>
          <button class="li plain" data-out>${ic("logout")}<span class="grow">Se déconnecter</span></button>
        </div>
        ${log.length ? html`<div class="card" style="margin-top:12px"><p class="t-head" style="margin:0 0 6px">Liens de récupération créés pour ton compte</p>${log.map((l) => html`<p class="t-note c2" style="margin:4px 0 0">Par ${l.by_name || "?"} le ${new Date(l.created_at).toLocaleDateString("fr-FR")}${l.used_at && new Date(l.used_at) - new Date(l.created_at) > 1000 ? `, utilisé le ${new Date(l.used_at).toLocaleDateString("fr-FR")}` : ""}</p>`)}</div>` : ""}
        <button class="btn ghost danger block" data-del style="margin-top:12px">Supprimer mon compte</button>
      </section>
      <p class="t-note c3" style="text-align:center;margin-top:28px">Golday, données hébergées à Paris. Aucune publicité, aucune mesure d'audience.</p>
    </div>`);
    body.style.display = "flex"; body.style.flexDirection = "column"; body.style.gap = "26px";
    s.body.replaceChildren(body);

    body.querySelector("[data-classic]").onclick = () => {
      try { localStorage.setItem("golday-ui", "classic"); } catch {}
      location.replace("./classic/" + (location.hash || ""));
    };
    // Profil : enregistrement à la sortie du champ.
    body.querySelectorAll("[data-f]").forEach((inp) => inp.addEventListener("change", async () => {
      const f = inp.dataset.f;
      let v = inp.value.trim() || null;
      if (f === "display_name" && !v) { inp.value = me.display_name; return; }
      await S.write(() => api.update("members", { user_id: S.meId() }, { [f]: v }), (D) => { D.members.find((m) => m.user_id === S.meId())[f] = v; });
      toast("Enregistré");
    }));
    const saveAvatar = (patch) => S.write(() => api.update("members", { user_id: S.meId() }, patch), (D) => Object.assign(D.members.find((m) => m.user_id === S.meId()), patch)).then(() => draw());
    body.querySelector("[data-photo]").onchange = async (ev) => {
      const f = ev.target.files?.[0];
      if (!f) return;
      try { const p = await photoToAvatar(f); await saveAvatar({ avatar_img: p.img, avatar_color: p.color }); toast("Photo enregistrée"); }
      catch { toast("Cette photo ne peut pas être lue"); }
    };
    body.querySelectorAll("[data-mcolor]").forEach((b) => b.onclick = async () => {
      const v = b.dataset.mcolor || null;
      await saveAvatar({ member_color: v });
      applyMemberColors();
      toast("Couleur enregistrée");
    });
    body.querySelector("[data-photo-rm]")?.addEventListener("click", () => saveAvatar({ avatar_img: null, avatar_color: null }));
    body.querySelectorAll("[data-theme-id]").forEach((b) => b.onclick = async () => {
      const id = b.dataset.themeId;
      applyTheme(id, true);
      body.querySelectorAll("[data-theme-id]").forEach((x) => x.setAttribute("aria-checked", x === b));
      await S.write(() => api.update("members", { user_id: S.meId() }, { theme: id }), (D) => { D.members.find((m) => m.user_id === S.meId()).theme = id; });
    });
    body.querySelectorAll("[data-ics]").forEach((b) => b.onclick = async () => {
      const r = await shareIcs(b.dataset.ics);
      if (!r.count) toast("Rien à exporter pour l'instant");
      else if (!r.cancelled) toast(`${r.count} événement${r.count > 1 ? "s" : ""} exporté${r.count > 1 ? "s" : ""}`);
    });
    body.querySelector("[data-notif]").onclick = async () => {
      if (notifState() !== "granted") return openNotifSheet();
      // Déjà autorisé : on vérifie et on renouvelle l'abonnement de cet iPhone.
      try { const r = await enablePush(); toast(r.ok ? "Abonnement vérifié sur cet iPhone" : "Impossible de vérifier l'abonnement"); S.sync(); }
      catch { toast("Impossible de vérifier l'abonnement"); }
    };
    body.querySelectorAll("[data-t]").forEach((c) => c.onchange = () => S.write(() => api.update("members", { user_id: S.meId() }, { [c.dataset.t]: c.checked }), (D) => { D.members.find((m) => m.user_id === S.meId())[c.dataset.t] = c.checked; }));
    body.querySelector("[data-test]")?.addEventListener("click", async () => { const r = await api.notify({ mode: "test" }); toast(r?.sent ? "Notification envoyée" : "Aucun appareil abonné trouvé"); });
    const range = body.querySelector("[data-target]");
    range.oninput = () => (body.querySelector("[data-tv]").textContent = range.value + "%");
    range.onchange = () => {
      const mine = Number(range.value);
      const a = myIsA ? mine : 100 - mine;
      S.write(() => api.update("households", { id: hh.id }, { target_a: a }), (D) => { D.household.target_a = a; });
    };
    body.querySelectorAll("[data-arch]").forEach((b) => b.onclick = async () => {
      const id = b.dataset.arch;
      const h = S.helperById(id);
      const future = S.D().slots.some((x) => x.helper_id === id && x.day >= S.iso(new Date()));
      if (future) { toast(`${h.name} a encore des trajets à venir`); return; }
      if (!(await confirmSheet({ title: `Retirer ${h.name} ?`, text: "Ce tiers ne sera plus proposé. L'historique reste intact.", ok: "Retirer", danger: true }))) return;
      await S.write(() => api.update("helpers", { id }, { archived: true }), (D) => { D.helpers.find((x) => x.id === id).archived = true; });
      draw();
    });
    body.querySelector("[data-addh]").onclick = () => openHelperSheet(() => draw());
    body.querySelector("[data-kid]").addEventListener("change", async (e) => {
      const v = e.target.value.trim();
      if (!v) { e.target.value = hh.child_name; return; }
      await S.write(() => api.update("households", { id: hh.id }, { child_name: v }), (D) => { D.household.child_name = v; });
      toast("Enregistré");
    });
    body.querySelectorAll("[data-z]").forEach((b) => b.onclick = async () => {
      const z = b.dataset.z;
      body.querySelectorAll("[data-z]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      await S.write(() => api.update("households", { id: hh.id }, { school_zone: z }), (D) => { D.household.school_zone = z; });
      toast("Zone " + z + " enregistrée");
    });
    body.querySelector("[data-pw]").onclick = openPassword;
    body.querySelector("[data-rec]")?.addEventListener("click", () => openRecovery(o));
    body.querySelector("[data-refresh]").onclick = async () => {
      try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); } catch { /* ignoré */ }
      location.reload();
    };
    body.querySelector("[data-out]").onclick = async () => { if (await confirmSheet({ title: "Se déconnecter ?", text: "Ton trousseau iCloud te permettra de te reconnecter en un geste.", ok: "Se déconnecter" })) { s.close(); await dropPush(); api.signOut(); } };
    body.querySelector("[data-del]").onclick = async () => {
      if (!(await confirmSheet({ title: "Supprimer ton compte ?", text: "Ton accès et tes réglages sont supprimés. Le planning commun reste visible pour l'autre membre. Action définitive.", ok: "Supprimer définitivement", danger: true }))) return;
      try {
        await dropPush();
        await api.deleteMe();
        s.close(); api.signOut(); toast("Compte supprimé");
      } catch { toast("Échec de la suppression"); }
    };
  };
  draw();
  const off = S.onChange((why) => { if (why === "data") { const a = document.activeElement; if (!(a && s.el.contains(a) && a.tagName === "INPUT")) draw(); } });
  const close = s.close; s.close = (r) => { off(); close(r); };
}

function openPassword() {
  const body = el(html`<form novalidate>
    <input type="email" autocomplete="username" value="${S.state.session?.email || ""}" readonly hidden>
    <div class="field"><label for="p1">Nouveau mot de passe</label><input class="input" id="p1" type="password" autocomplete="new-password" minlength="8"></div>
    <div class="field" style="margin-top:14px"><label for="p2">Confirmation</label><input class="input" id="p2" type="password" autocomplete="new-password" minlength="8"></div>
    <p class="err" role="alert" style="margin-top:8px"></p>
    <button class="btn primary block" type="submit" style="margin-top:8px">Enregistrer</button>
  </form>`);
  const s = openSheet({ title: "Mot de passe", body });
  body.onsubmit = async (e) => {
    e.preventDefault();
    const a = body.querySelector("#p1").value, b = body.querySelector("#p2").value, err = body.querySelector(".err");
    if (a.length < 8) { err.textContent = "8 caractères minimum."; return; }
    if (a !== b) { err.textContent = "Les deux saisies sont différentes."; return; }
    try { await api.changePassword(a); s.close(); toast("Mot de passe changé"); }
    catch (ex) { err.textContent = /same|different/i.test(ex?.message || "") ? "Choisis un mot de passe différent de l'actuel." : "Échec. Reconnecte-toi puis réessaie."; }
  };
}

async function openRecovery(o) {
  const body = el(html`<div>
    <p class="c2" style="margin:0">Si ${o.display_name} a oublié son mot de passe, crée un lien à usage unique, valable 24 h, et envoie-le-lui.</p>
    <div class="banner" style="margin-top:14px">${ic("lock", "sm")}<span>${o.display_name} sera prévenu${o.display_name.endsWith("e") ? "e" : ""} par notification et le verra dans ses réglages. Ses sessions ouvertes seront fermées quand le lien servira.</span></div>
  </div>`);
  const foot = el(html`<div><button class="btn primary block" data-go>Créer le lien</button></div>`);
  const s = openSheet({ title: `Aider ${o.display_name}`, body, foot });
  foot.querySelector("[data-go]").onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const r = await api.recoveryLink();
      const share = el(html`<div class="stack"><button class="btn primary block" data-share>${ic("share", "sm")} Envoyer le lien</button><button class="btn secondary block" data-copy>${ic("copy", "sm")} Copier</button></div>`);
      foot.replaceChildren(share);
      share.querySelector("[data-share]").onclick = async () => {
        try { await navigator.share({ title: "Golday", text: "Ton lien pour choisir un nouveau mot de passe Golday (à ouvrir dans Safari) :", url: r.link }); }
        catch { /* annulé */ }
      };
      share.querySelector("[data-copy]").onclick = async () => { try { await navigator.clipboard.writeText(r.link); toast("Lien copié"); } catch { toast("Copie impossible"); } };
      if (!navigator.share) share.querySelector("[data-share]").remove();
    } catch { toast("Échec de la création du lien"); s.close(); }
  };
}
