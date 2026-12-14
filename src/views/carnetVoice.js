// Carnet à la voix : une phrase suffit, l'IA classe et remplit toute la fiche, on relit puis on ajoute.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, ico, toast } from "../ui.js";
import { AI_COPY } from "../aiCopy.js";
import { parseCarnetLocal } from "../voiceParse.js";
import { KINDS, kindInfo, customTypes } from "../carnetTypes.js";
import { openVoiceFlow } from "./voiceFlow.js";

const C = AI_COPY.carnet;
const OK_KIND = Object.keys(KINDS);

export function openCarnetVoice() {
  const me = S.meId(), other = S.other();
  const names = [other?.display_name].filter(Boolean);
  const ownerOf = (w) => (w === "other" && other ? other.user_id : w === "both" ? null : me);

  async function parse(text) {
    const payload = { text, today: S.iso(new Date()), names: { me: S.nameOf(me), other: other?.display_name || null } };
    let entries, note;
    try { entries = (await api.parseVoice("carnet", payload)).entries; note = "Classé par l'IA. Vérifie avant d'ajouter."; }
    catch (e) {
      entries = parseCarnetLocal(text, { today: new Date(), names });
      note = e.code === "limit" ? "La limite du jour pour l'IA est atteinte. Phrase lue localement, vérifie bien." : "L'IA n'a pas répondu. Phrase lue localement, vérifie bien.";
    }
    const items = (entries || []).filter((x) => x.title).map((x) => ({
      kind: OK_KIND.includes(x.kind) ? x.kind : "mot", title: String(x.title).slice(0, 120),
      due_date: /^\d{4}-\d{2}-\d{2}$/.test(x.due_date || "") ? x.due_date : null, due_time: /^\d{2}:\d{2}$/.test(x.due_time || "") ? x.due_time : null,
      amount_cents: Number.isFinite(x.amount_cents) && x.amount_cents > 0 ? Math.round(x.amount_cents) : null,
      owner_id: ownerOf(x.owner), notes: x.notes ? String(x.notes).slice(0, 500) : null,
    }));
    return { items, note, empty: "Je n'ai trouvé aucun élément à noter. Essaie avec une phrase complète, par exemple « autorisation de sortie à signer pour vendredi »." };
  }

  function review(host, items, ctx) {
    const draw = () => {
      host.replaceChildren(el(html`<div>
        <div class="ai-line" role="status"><span class="ai-spark" aria-hidden="true">${ic("sparkle", "xs")}</span><span>${ctx.note}</span></div>
        ${items.map((it, i) => html`<section class="card cv-card" data-i="${i}">
          <div class="cv-head"><span class="cv-ic" aria-hidden="true">${ico(kindInfo(it).icon, "sm")}</span><input class="input cv-title" data-f="title" maxlength="120" value="${it.title}" aria-label="Intitulé"><button type="button" class="ms-act" data-rm aria-label="Retirer">${ic("close", "sm")}</button></div>
          <div class="cv-grid">
            <label class="cv-f"><span>Type</span><select class="input" data-f="kind">${OK_KIND.map((k) => html`<option value="${k}" ${k === it.kind ? "selected" : ""}>${KINDS[k].label}</option>`)}${customTypes().map((t) => html`<option value="perso:${t.label}" ${it.kind === "perso" && it.kind_label === t.label ? "selected" : ""}>${t.label}</option>`)}</select></label>
            <label class="cv-f ${it.due_date ? "" : "todo"}"><span>Échéance${it.due_date ? "" : html` <em class="vw-flag">${C.missing}</em>`}</span><input class="input" type="date" data-f="due_date" value="${it.due_date || ""}"></label>
            ${it.kind === "rdv" || it.kind === "sortie" ? html`<label class="cv-f ${it.due_time ? "" : "todo"}"><span>Heure${it.due_time ? "" : html` <em class="vw-flag">${C.missing}</em>`}</span><input class="input" type="time" step="300" data-f="due_time" value="${it.due_time || ""}"></label>` : ""}
            ${it.kind === "argent" || it.kind === "sortie" ? html`<label class="cv-f"><span>Montant</span><div class="input-suffix"><input class="input" inputmode="decimal" data-f="amount" placeholder="15" value="${it.amount_cents != null ? String(it.amount_cents / 100).replace(".", ",") : ""}" style="padding-right:32px"><span>€</span></div></label>` : ""}
            <label class="cv-f"><span>Qui s'en occupe</span><select class="input" data-f="owner"><option value="${me}" ${it.owner_id === me ? "selected" : ""}>Moi</option>${other ? html`<option value="${other.user_id}" ${it.owner_id === other.user_id ? "selected" : ""}>${other.display_name}</option>` : ""}<option value="" ${it.owner_id == null ? "selected" : ""}>Les deux</option></select></label>
          </div></section>`)}
      </div>`));
      host.querySelectorAll(".cv-card").forEach((card) => {
        const it = items[Number(card.dataset.i)];
        card.querySelector("[data-rm]").onclick = () => { items.splice(Number(card.dataset.i), 1); if (!items.length) return ctx.back(); draw(); };
        card.querySelectorAll("[data-f]").forEach((f) => f.addEventListener("change", () => {
          const k = f.dataset.f, v = f.value;
          if (k === "title") it.title = v.trim().slice(0, 120) || it.title;
          else if (k === "kind") { if (v.startsWith("perso:")) { it.kind = "perso"; it.kind_label = v.slice(6); } else { it.kind = v; it.kind_label = null; } draw(); }
          else if (k === "due_date") { it.due_date = v || null; draw(); }
          else if (k === "due_time") { it.due_time = v || null; draw(); }
          else if (k === "amount") { const a = v.replace(",", ".").replace(/[^0-9.]/g, ""); it.amount_cents = a ? Math.round(parseFloat(a) * 100) : null; }
          else if (k === "owner") it.owner_id = v || null;
        }));
      });
      ctx.setOk(items.length > 1 ? `${C.ok} (${items.length})` : C.ok);
    };
    draw();
  }

  async function commit(items) {
    const rows = items.map((it) => ({
      kind: it.kind, kind_label: it.kind === "perso" ? it.kind_label : null, title: it.title, due_date: it.due_date, owner_id: it.owner_id,
      due_time: it.kind === "rdv" || it.kind === "sortie" ? it.due_time : null,
      amount_cents: it.kind === "argent" || it.kind === "sortie" ? it.amount_cents : null, notes: it.notes,
    }));
    const saved = await S.write(() => api.insert("liaison", rows), (D) => D.liaison.push(...rows.map((r, i) => ({ id: "tmp-" + Date.now() + i, done: false, ...r }))));
    saved?.forEach((s, i) => { const r = rows[i]; if (s?.id && r?.owner_id && r.owner_id !== me) api.notify({ mode: "entry", entry_id: s.id }); });
    const ids = (saved || []).map((s) => s?.id).filter(Boolean);
    toast(C.done, ids.length ? { label: "Annuler", duration: 7000, run: () => S.write(async () => { for (const id of ids) await api.remove("liaison", { id }); }, (D) => { D.liaison = D.liaison.filter((x) => !ids.includes(x.id)); }) } : undefined);
  }

  return openVoiceFlow({
    cls: "u-carnet", sheetTitle: "Dicter au carnet", reviewTitle: C.review, title: C.title, sub: C.sub, placeholder: C.placeholder,
    busy: C.busy, backLabel: C.back, fail: C.fail, empty: "Je n'ai rien compris. Essaie avec une phrase complète.", parse, review, commit,
  });
}
