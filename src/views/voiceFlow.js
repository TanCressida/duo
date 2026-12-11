// Dictée guidée commune à Semaine et Carnet : le micro démarre (jamais le clavier), l'IA lit, on relit un récapitulatif, puis on valide.
import * as S from "../store.js";
import { el, html, ic, openSheet, toast } from "../ui.js";
import { createListener, speechSupported } from "../voice.js";

const ERR = {
  denied: "Le micro est refusé pour cette appli. Utilise le micro du clavier iPhone, ou autorise-le dans les réglages de Safari.",
  nomic: "Aucun micro n'est disponible sur cet appareil.",
  net: "La dictée a besoin du réseau. Réessaie, ou utilise le micro du clavier.",
  unavailable: "La dictée ne démarre pas ici. Utilise le micro du clavier iPhone, ou écris ta phrase.",
};

// o : { cls, title, sub, placeholder, busy: [], reviewTitle, okLabel, backLabel, empty, parse(text) -> {items, note}, review(host, items, ctx), commit(items) }
export function openVoiceFlow(o) {
  const can = speechSupported();
  let items = [], listening = false, busy = false, spin = 0;
  const body = el(html`<div class="dict">
    <section data-step="say">
      <p class="c2 t-sub" style="margin:0 0 14px"><b style="color:var(--text);display:block;margin-bottom:4px">${o.title}</b>${o.sub}</p>
      ${can ? html`<div class="dict-mic"><button type="button" class="mic-big" data-mic aria-pressed="false" aria-label="Dicter"><span class="mic-ic">${ic("mic")}</span></button><p class="dict-state" data-state role="status" aria-live="polite">Touche pour dicter</p></div>` : ""}
      <div class="field"><label for="vtx" class="sr">Ta phrase</label><textarea class="input" id="vtx" rows="${can ? 5 : 7}" maxlength="3000" autocomplete="off" autocapitalize="sentences" placeholder="${o.placeholder}"></textarea></div>
      <p class="c2 t-note" style="margin:8px 2px 0">${can ? "Tu peux corriger le texte à la main avant de lancer l'analyse." : "Touche le champ, puis le micro du clavier iPhone pour dicter."}</p>
      <p class="banner" data-err role="alert" hidden></p>
    </section>
    <section data-step="review" hidden></section>
  </div>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-go disabled>${ic("sparkle", "sm")} Analyser avec l'IA</button><button class="btn ghost block" data-back hidden>${o.backLabel || "Modifier le texte"}</button></div>`);
  const s = openSheet({ className: o.cls, title: o.sheetTitle, body, foot, full: true, onClose: () => { ear?.stop(); clearInterval(spin); } });
  const ta = body.querySelector("#vtx"), say = body.querySelector('[data-step="say"]'), review = body.querySelector('[data-step="review"]');
  const go = foot.querySelector("[data-go]"), back = foot.querySelector("[data-back]");
  const errBox = body.querySelector("[data-err]"), stateEl = body.querySelector("[data-state]"), micBtn = body.querySelector("[data-mic]");
  const showErr = (m) => { errBox.hidden = !m; errBox.textContent = m || ""; };
  const sync = () => { go.disabled = ta.value.trim().length < 2; };

  const ear = can ? createListener({
    onText: (t) => { ta.value = t; ta.scrollTop = ta.scrollHeight; sync(); },
    onState: (st) => {
      listening = st === "listening";
      micBtn.setAttribute("aria-pressed", String(listening));
      micBtn.setAttribute("aria-label", listening ? "Arrêter la dictée" : "Dicter");
      micBtn.classList.toggle("live", listening);
      micBtn.querySelector(".mic-ic").innerHTML = ic(listening ? "stop" : "mic").s;
      stateEl.textContent = listening ? "Je t'écoute. Touche pour arrêter." : ta.value.trim() ? "Touche pour continuer à dicter" : "Touche pour dicter";
    },
    onError: (e) => showErr(ERR[e] || ERR.unavailable),
  }) : null;
  micBtn?.addEventListener("click", () => { showErr(""); if (listening) { ear.stop(); return; } ta.blur(); ear.start(ta.value.trim()); });
  ta.addEventListener("input", sync);
  ta.addEventListener("focus", () => { if (listening) ear.stop(); });
  if (ear) ear.start("");
  sync();

  function toStep(step) {
    say.hidden = step !== "say"; review.hidden = step !== "review"; back.hidden = step !== "review";
    if (step === "say") { s.setTitle(o.sheetTitle); go.innerHTML = `${ic("sparkle", "sm").s} Analyser avec l'IA`; sync(); }
    else s.setTitle(o.reviewTitle);
    body.closest(".s-body")?.scrollTo?.({ top: 0 });
  }
  const ctx = {
    setOk: (label, disabled = false) => { go.innerHTML = `${ic("check", "sm").s} ${label}`; go.disabled = !!disabled; },
    back: () => toStep("say"),
  };

  async function analyse() {
    if (busy) return;
    const text = ta.value.trim();
    if (text.length < 2) return;
    ear?.stop();
    busy = true; go.disabled = true; showErr("");
    review.hidden = false; say.hidden = true; back.hidden = true;
    let k = 0;
    const msgs = o.busy;
    review.replaceChildren(el(html`<div class="dict-busy" role="status" aria-live="polite"><span class="ai-spark twinkle" aria-hidden="true">${ic("sparkle")}</span><b data-msg>${msgs[0]}</b><i class="ai-bar" aria-hidden="true"></i></div>`));
    clearInterval(spin);
    spin = setInterval(() => { k = Math.min(k + 1, msgs.length - 1); const m = review.querySelector("[data-msg]"); if (m) m.textContent = msgs[k]; }, 1700);
    let res = null, err = null;
    try { res = await o.parse(text); } catch (e) { err = e; }
    clearInterval(spin);
    busy = false;
    if (err || !res?.items?.length) {
      showErr(res?.empty || err?.message || o.empty);
      toStep("say");
      return;
    }
    items = res.items;
    review.replaceChildren();
    o.review(review, items, { ...ctx, note: res.note });
    toStep("review");
  }
  go.onclick = async () => {
    if (!review.hidden && !busy) {
      const list = items;
      s.close();
      try { await o.commit(list); } catch (e) { console.error(e); toast(o.fail); }
      return;
    }
    analyse();
  };
  back.onclick = () => { showErr(""); toStep("say"); };
  return s;
}
