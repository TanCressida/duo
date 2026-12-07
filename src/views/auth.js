// Connexion et activation par lien à usage unique.
import { api } from "../api.js";
import { state } from "../store.js";
import { el, html, ic } from "../ui.js";
import { standalone, inAppBrowser } from "../push.js";

const logo = html`<img class="logo" src="icons/icon-192.png" alt="" width="76" height="76">`;

export function renderLogin(root) {
  const view = el(html`<main class="auth enter">
    <div class="brand">${logo}<div><h1 class="t-1">Tandem</h1><p class="c2 t-sub" style="margin:6px 0 0">Les trajets de la semaine, à deux.</p></div></div>
    <form novalidate>
      <div class="field"><label for="email">E-mail</label><input class="input" id="email" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" required></div>
      <div class="field"><label for="pw">Mot de passe</label><input class="input" id="pw" name="password" type="password" autocomplete="current-password" required></div>
      <p class="err" role="alert"></p>
      <button class="btn primary block" type="submit">Se connecter</button>
      <p class="c2 t-note" style="text-align:center;margin:6px 0 0">Mot de passe oublié ? Demande à l'autre membre un lien de récupération depuis ses réglages.</p>
    </form>
  </main>`);
  const form = view.querySelector("form");
  const err = view.querySelector(".err");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    err.textContent = "";
    const email = form.email.value.trim(), pw = form.password.value;
    if (!email || !pw) { err.textContent = "Renseigne ton e-mail et ton mot de passe."; return; }
    btn.disabled = true; btn.textContent = "Connexion";
    try { await api.signIn(email, pw); }
    catch (ex) {
      err.textContent = /fetch|network/i.test(String(ex?.message)) ? "Pas de réseau. Réessaie dans un instant." : "E-mail ou mot de passe incorrect.";
      btn.disabled = false; btn.textContent = "Se connecter";
    }
  };
  root.replaceChildren(view);
}

export async function renderActivation(root, token) {
  root.innerHTML = '<div class="splash"><img class="logo" src="icons/icon-192.png" alt=""></div>';
  let info;
  try { info = await api.checkToken(token); } catch { info = { valid: false, offline: true }; }
  if (!info.valid) {
    root.replaceChildren(el(html`<main class="auth enter"><div class="brand">${logo}
      <h1 class="t-2">${info.offline ? "Pas de réseau" : "Ce lien a déjà servi"}</h1>
      <p class="c2" style="margin:0">${info.offline ? "Vérifie ta connexion puis rouvre le lien." : "Pour des raisons de sécurité, chaque lien ne fonctionne qu'une fois. Demande à l'autre membre d'en générer un nouveau depuis ses réglages."}</p></div>
      <a class="btn secondary block" href="#/">Aller à la connexion</a></main>`));
    return;
  }
  const recovery = info.kind === "recovery";
  let step = recovery ? 2 : 0;
  let name = info.display_name && info.display_name !== "Elle" ? info.display_name : "";

  const steps = [
    () => html`<div class="brand left">${logo}<h1 class="t-1">Bienvenue dans Tandem</h1>
        <p class="c2" style="margin:0">Une appli privée pour vous deux : qui dépose et qui récupère votre fils, le carnet de l'école, les repas et vos soirées.</p></div>
        ${inAppBrowser() ? html`<div class="banner">${ic("share", "sm")}<span>Ouvre ce lien dans Safari pour pouvoir installer Tandem sur ton écran d'accueil.</span></div>
          <button class="btn secondary block" data-copy type="button">${ic("copy", "sm")} Copier le lien</button>` : ""}
        <button class="btn primary block" data-next type="button">Commencer</button>`,
    () => html`<h1 class="t-2" style="margin-bottom:18px">Ce que Tandem garde</h1>
        <ul class="steps" style="padding:0;margin:0 0 24px">
          <li><span class="n">${ic("lock", "sm")}</span><span>Votre planning, le carnet, les repas et les courses. Rien d'autre : ni position, ni contacts, ni photos.</span></li>
          <li><span class="n">${ic("people", "sm")}</span><span>Seuls vos deux comptes y ont accès. Ton mot de passe n'est connu que de toi.</span></li>
          <li><span class="n">${ic("target", "sm")}</span><span>Données hébergées à Paris (Supabase, région eu-west-3). Aucune publicité, aucune mesure d'audience.</span></li>
          <li><span class="n">${ic("trash", "sm")}</span><span>Tu peux supprimer ton compte depuis les réglages à tout moment.</span></li>
        </ul>
        <button class="btn primary block" data-next type="button">Continuer</button>`,
    () => html`<h1 class="t-2" style="margin-bottom:6px">${recovery ? "Nouveau mot de passe" : "Choisis ton mot de passe"}</h1>
        <p class="c2 t-sub" style="margin:0 0 18px">Ton iPhone peut en proposer un et le garder dans le trousseau.</p>
        <form novalidate style="display:flex;flex-direction:column;gap:14px">
          <p class="t-sub c2" style="margin:0 4px">Compte : ${info.email}</p>
          <input type="email" name="username" autocomplete="username" value="${info.email}" readonly class="input ro-account" aria-hidden="true" tabindex="-1" style="height:1px;min-height:1px!important;opacity:0;position:absolute;pointer-events:none">
          ${recovery ? "" : html`<div class="field"><label for="nm">Ton prénom dans l'appli</label><input class="input" id="nm" name="name" autocomplete="given-name" maxlength="20" value="${name}" required></div>`}
          <div class="field"><label for="np">Mot de passe</label><input class="input" id="np" name="password" type="password" autocomplete="new-password" minlength="8" required aria-describedby="nph"><span id="nph" class="t-note c3" style="padding-left:4px">8 caractères minimum.</span></div>
          <p class="err" role="alert"></p>
          <button class="btn primary block" type="submit">Enregistrer</button>
        </form>`,
    () => html`<h1 class="t-2" style="margin-bottom:6px">Installe Tandem</h1>
        <p class="c2 t-sub" style="margin:0 0 20px">Tandem s'utilise depuis ton écran d'accueil, en plein écran, avec les notifications.</p>
        <ol class="steps" style="padding:0;margin:0 0 20px">
          <li><span class="n">1</span><span>Touche ${ic("share", "sm")} Partager dans Safari.</span></li>
          <li><span class="n">2</span><span>Choisis « Sur l'écran d'accueil », puis Ajouter.</span></li>
          <li><span class="n">3</span><span>Ouvre Tandem depuis ton écran d'accueil et connecte-toi une 2ème fois : ton trousseau remplira tout.</span></li>
        </ol>
        <a class="btn secondary block" href="#/">J'ai installé l'appli</a>`,
  ];

  const draw = () => {
    const dots = recovery ? "" : html`<div class="stepdots" aria-hidden="true">${[0, 1, 2, 3].map((i) => html`<i class="${i === step ? "on" : ""}"></i>`)}</div>`;
    const v = el(html`<main class="auth enter">${dots}${steps[step]()}</main>`);
    v.querySelector("[data-next]")?.addEventListener("click", () => { step++; draw(); });
    v.querySelector('a[href="#/"]')?.addEventListener("click", () => { state.hold = false; setTimeout(() => dispatchEvent(new HashChangeEvent("hashchange")), 0); });
    v.querySelector("[data-copy]")?.addEventListener("click", async (e) => {
      try { await navigator.clipboard.writeText(location.href); e.currentTarget.textContent = "Lien copié"; } catch { /* refusé */ }
    });
    const form = v.querySelector("form");
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const err = form.querySelector(".err");
        const pw = form.password.value;
        const nm = form.name ? form.name.value.trim() : "";
        if (form.name && !nm) { err.textContent = "Indique ton prénom."; return; }
        if (pw.length < 8) { err.textContent = "8 caractères minimum."; return; }
        const btn = form.querySelector("button");
        btn.disabled = true;
        try {
          state.hold = true;
          const r = await api.activate(token, pw);
          history.replaceState(null, "", "#/");
          await api.signIn(r.email, pw);
          if (nm) {
            const s = await api.session();
            if (s) await api.update("members", { user_id: s.userId }, { display_name: nm, onboarded: true });
          }
          if (!standalone()) { step = 3; draw(); }
          else { state.hold = false; location.hash = "#/"; dispatchEvent(new HashChangeEvent("hashchange")); }
        } catch (ex) {
          state.hold = false;
          btn.disabled = false;
          err.textContent = ex?.code === "invalid" ? "Ce lien a expiré ou a déjà servi." : ex?.code === "weak" ? "Mot de passe trop faible, choisis-en un plus long." : "Échec de l'enregistrement. Réessaie.";
        }
      };
    }
    root.replaceChildren(v);
  };
  draw();
}
