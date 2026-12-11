// Dicter ou écrire une liste en vrac : l'IA sépare les articles, complète les quantités et choisit le rayon, puis on vérifie avant d'ajouter.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, openSheet, toast } from "../ui.js";
import { CATEGORIES, categoryOf, isCategory, norm } from "../categories.js";
import { withCategory, scheduleAI } from "../shopcat.js";
import { parseLocal } from "../listparse.js";
import { createListener, speechSupported } from "../voice.js";

const ERR = {
  denied: "Le micro est refusé pour cette appli. Utilise le micro du clavier iPhone, ou autorise-le dans les réglages de Safari.",
  nomic: "Aucun micro n'est disponible sur cet appareil.",
  net: "La dictée a besoin du réseau. Réessaie, ou utilise le micro du clavier.",
  unavailable: "La dictée ne démarre pas ici. Utilise le micro du clavier iPhone, ou écris la liste.",
};

export function openDictate({ auto = false } = {}) {
  const can = speechSupported();
  let items = [], usedAI = false, dups = 0, listening = false;
  const body = el(html`<div class="dict">
    <section data-step="say">
      <p class="c2 t-sub" style="margin:0 0 14px">Dis ou écris tout ce qu'il te faut, dans le désordre. L'IA sépare les articles, ajoute les quantités et les range par rayon.</p>
      ${can ? html`<div class="dict-mic"><button type="button" class="mic-big" data-mic aria-pressed="false" aria-label="Dicter la liste"><span class="mic-ic">${ic("mic")}</span></button><p class="dict-state" data-state role="status" aria-live="polite">Touche pour dicter</p></div>` : ""}
      <div class="field"><label for="dtx" class="sr">Liste de courses</label><textarea class="input" id="dtx" rows="${can ? 5 : 7}" maxlength="3000" autocomplete="off" autocapitalize="sentences" placeholder="Ex. deux litres de lait, des pâtes, six œufs, du chocolat noir, du liquide vaisselle"></textarea></div>
      <p class="c2 t-note" style="margin:8px 2px 0" data-hint>${can ? "Tu peux corriger le texte à la main avant de lancer l'analyse." : "Touche le champ, puis le micro du clavier iPhone pour dicter."}</p>
      <p class="banner" data-err role="alert" hidden></p>
    </section>
    <section data-step="review" hidden></section>
  </div>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-go disabled>${ic("sparkle", "sm")} Ranger avec l'IA</button><button class="btn ghost block" data-back hidden>Modifier le texte</button></div>`);
  const s = openSheet({ className: "u-cuisine", title: "Dicter une liste", body, foot, full: true, focus: can ? null : "#dtx", onClose: () => ear?.stop() });
  const ta = body.querySelector("#dtx"), say = body.querySelector('[data-step="say"]'), review = body.querySelector('[data-step="review"]');
  const go = foot.querySelector("[data-go]"), back = foot.querySelector("[data-back]");
  const errBox = body.querySelector("[data-err]"), stateEl = body.querySelector("[data-state]"), micBtn = body.querySelector("[data-mic]");
  const showErr = (m) => { errBox.hidden = !m; errBox.textContent = m || ""; };
  const sync = () => { go.disabled = ta.value.trim().length < 2; };

  const ear = can ? createListener({
    onText: (t) => { ta.value = t; ta.scrollTop = ta.scrollHeight; sync(); },
    onState: (st) => {
      listening = st === "listening";
      micBtn.setAttribute("aria-pressed", String(listening));
      micBtn.setAttribute("aria-label", listening ? "Arrêter la dictée" : "Dicter la liste");
      micBtn.classList.toggle("live", listening);
      micBtn.querySelector(".mic-ic").innerHTML = ic(listening ? "stop" : "mic").s;
      stateEl.textContent = listening ? "Je t'écoute. Touche pour arrêter." : ta.value.trim() ? "Touche pour continuer à dicter" : "Touche pour dicter";
    },
    onError: (e) => showErr(ERR[e] || ERR.unavailable),
  }) : null;
  micBtn?.addEventListener("click", () => {
    showErr("");
    if (listening) { ear.stop(); return; }
    ta.blur();
    ear.start(ta.value.trim());
  });
  ta.addEventListener("input", sync);
  // Ouvert depuis un tap sur le micro : l'écoute démarre tout de suite, sans second tap.
  if (auto && ear) ear.start("");
  ta.addEventListener("focus", () => { if (listening) ear.stop(); });
  sync();

  const live = () => (S.D().shopping || []).filter((x) => !x.archived_at && !x.checked);
  function drawReview(note) {
    const groups = new Map();
    items.forEach((it, i) => { const k = it.category && isCategory(it.category) ? it.category : "_"; (groups.get(k) || groups.set(k, []).get(k)).push([it, i]); });
    const order = [...CATEGORIES.map((c) => c.key), "_"].filter((k) => groups.has(k));
    review.replaceChildren(el(html`<div>
      <div class="ai-line" role="status"><span class="ai-spark" aria-hidden="true">${ic("sparkle", "xs")}</span><span>${note}</span></div>
      ${order.map((k) => { const c = categoryOf(k) || { emoji: "✦", label: "À classer", tint: "#6B7280" }; return html`<section class="shop-group" aria-label="${c.label}"><h3 class="shop-cat" style="--ct:${c.tint}"><span class="e" aria-hidden="true">${c.emoji}</span><span>${c.label}</span><span class="n">${groups.get(k).length}</span></h3>
        <div class="list">${groups.get(k).map(([it, i]) => html`<div class="dq-item" data-i="${i}"><div class="li dq-row"><button type="button" class="dq-main" data-ed="${i}" aria-expanded="false" aria-label="Modifier ${it.name}"><b class="title ellipsis" style="display:block">${it.name}</b>${it.qty ? html`<span class="t-note c2">${it.qty}</span>` : ""}</button><button type="button" class="ms-act" data-rm="${i}" aria-label="Retirer ${it.name}">${ic("close", "sm")}</button></div>
          <div class="dq-edit" hidden><input class="input" data-n maxlength="80" value="${it.name}" aria-label="Nom de l'article"><input class="input" data-q maxlength="30" value="${it.qty || ""}" placeholder="Qté" aria-label="Quantité"><select class="input" data-c aria-label="Rayon">${CATEGORIES.map((c) => html`<option value="${c.key}">${c.emoji} ${c.label}</option>`)}</select></div></div>`)}</div></section>`; })}
    </div>`));
    review.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => { items.splice(Number(b.dataset.rm), 1); if (!items.length) return toStep("say"); drawReview(note); paintGo(); });
    review.querySelectorAll(".dq-item").forEach((row) => {
      const it = items[Number(row.dataset.i)], panel = row.querySelector(".dq-edit"), main = row.querySelector("[data-ed]"), sel = row.querySelector("[data-c]");
      sel.value = it.category && isCategory(it.category) ? it.category : CATEGORIES[0].key;
      main.onclick = () => {
        const open = panel.hidden;
        if (!open) { redrawKeep(); return; }
        panel.hidden = false; main.setAttribute("aria-expanded", "true");
        row.querySelector("[data-n]").focus();
      };
      const redrawKeep = () => { drawReview(note); paintGo(); };
      row.querySelector("[data-n]").oninput = (e) => { it.name = e.target.value.trim().slice(0, 80) || it.name; };
      row.querySelector("[data-q]").oninput = (e) => { it.qty = e.target.value.trim() || null; };
      sel.onchange = () => { it.category = sel.value; it.userCat = true; };
      row.querySelectorAll(".dq-edit input").forEach((inp) => inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); redrawKeep(); } }));
      panel.addEventListener("focusout", () => setTimeout(() => { if (!panel.hidden && !panel.contains(document.activeElement)) redrawKeep(); }, 250));
    });
  }
  const paintGo = () => { go.innerHTML = `${ic("plus", "sm").s} Ajouter ${items.length} article${items.length > 1 ? "s" : ""} à la liste`; go.disabled = !items.length; };
  function toStep(step) {
    say.hidden = step !== "say"; review.hidden = step !== "review"; back.hidden = step !== "review";
    if (step === "say") { go.innerHTML = `${ic("sparkle", "sm").s} Ranger avec l'IA`; sync(); }
    else paintGo();
    body.closest(".s-body")?.scrollTo?.({ top: 0 });
  }

  let busy = false;
  async function analyse() {
    if (busy) return;
    const text = ta.value.trim();
    if (text.length < 2) return;
    ear?.stop();
    busy = true; go.disabled = true; showErr("");
    review.hidden = false; say.hidden = true;
    review.replaceChildren(el(html`<div class="dict-busy" role="status" aria-live="polite"><span class="ai-spark twinkle" aria-hidden="true">${ic("sparkle")}</span><b>L'IA lit ta liste…</b><span class="c2 t-note">Elle sépare les articles, complète les quantités et choisit les rayons.</span><i class="ai-bar" aria-hidden="true"></i></div>`));
    let res = null, note = "";
    try { res = (await api.parseList(text)).items; usedAI = true; note = "Lu et rangé par l'IA. Vérifie avant d'ajouter."; }
    catch (e) {
      usedAI = false;
      res = parseLocal(text);
      note = e.code === "limit" ? "La limite du jour pour l'IA est atteinte. Liste lue localement, l'IA rangera les articles inconnus plus tard." : "L'IA n'a pas répondu. Liste lue localement, vérifie bien avant d'ajouter.";
    }
    busy = false;
    const have = new Set(live().map((x) => norm(x.name)));
    items = res.filter((x) => x.name && !have.has(norm(x.name)));
    dups = res.length - items.length;
    if (dups) note += ` ${dups} article${dups > 1 ? "s" : ""} déjà sur la liste, ignoré${dups > 1 ? "s" : ""}.`;
    if (!items.length) { showErr(dups ? "Tout ce que tu as cité est déjà sur la liste." : "Je n'ai trouvé aucun article. Essaie avec des mots plus simples, par exemple « du lait, des pâtes »."); toStep("say"); return; }
    drawReview(note); toStep("review");
  }

  async function add() {
    if (!items.length) return;
    const rows = items.map((it) => {
      const base = withCategory({ name: it.name.slice(0, 80), qty: it.qty || null });
      if (base.category_source === "user") return base;
      if (it.userCat && isCategory(it.category)) return { ...base, category: it.category, category_source: "user", classified_at: new Date().toISOString() };
      if (usedAI && it.category && isCategory(it.category)) return { ...base, category: it.category, category_source: "ia", classified_at: new Date().toISOString() };
      return base;
    });
    s.close();
    await S.write(() => api.insert("shopping", rows), (D) => D.shopping.unshift(...rows.map((r, i) => ({ id: "tmp" + i + Date.now(), checked: false, added_by: S.meId(), created_at: new Date().toISOString(), ...r }))));
    toast(`${rows.length} article${rows.length > 1 ? "s ajoutés" : " ajouté"}, rangé${rows.length > 1 ? "s" : ""} par rayon`);
    scheduleAI(1500);
  }
  go.onclick = () => (review.hidden ? analyse() : add());
  back.onclick = () => { showErr(""); toStep("say"); };
  return s;
}
