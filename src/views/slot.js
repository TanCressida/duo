// Feuille d'un créneau : personne, heure, accusé de lecture, historique.
import { api } from "../api.js";
import { phoneDigits } from "../phone.js";
import * as S from "../store.js";
import { el, html, ic, openSheet, fmt, toast } from "../ui.js";

export const EVENING = ["16:30", "17:30", "18:30"];
export const EVENING_NOTE = { "16:30": "Sortie", "17:30": "Garderie", "18:30": "Dernière limite" };
export const defaultTime = (day, kind) => (kind === "matin" ? "08:30" : S.parseISO(day).getDay() === 3 ? "17:00" : "16:30");

export function slotTitle(day, kind) {
  const d = S.parseISO(day);
  return `${fmt.jourCap(d)} ${fmt.date(d)}, ${S.kindLabel(day, kind).toLowerCase()}`;
}

export async function answerSwap(sw, accept) {
  try {
    await api.rpc("answer_swap", { p_id: sw.id, p_accept: accept });
    api.notify({ mode: "swap", swap_id: sw.id });
    toast(accept ? "C'est noté, tu t'en occupes" : "Le créneau revient à " + S.nameOf(sw.from_user));
    S.sync();
  } catch { toast("Déjà traité ou pas de réseau"); S.sync(); }
}

export function openSlot(day, kind) {
  const d = S.parseISO(day);
  const sd = S.schoolDay(day);
  const past = new Date(`${day}T${(S.slotOf(day, kind)?.time || defaultTime(day, kind))}:00`) < new Date();
  const s = openSheet({ className: "u-school", title: slotTitle(day, kind) });
  const draw = () => {
    const slot = S.slotOf(day, kind);
    const w = S.who(slot);
    const time = slot?.time || defaultTime(day, kind);
    const sw = S.pendingSwapFor(day, kind);
    const o = S.other();
    const readonly = past || (!sd.school && !(sd.wednesday && sd.on));
    const choice = (label, cls, sel, data) => html`<button class="chip ${cls}" aria-pressed="${sel ? "true" : "false"}" ${readonly ? "disabled" : ""} data-pick='${JSON.stringify(data)}'>${label}</button>`;
    const body = el(html`<div>
      ${!sd.school && !sd.wednesday ? html`<div class="banner">${ic("flag", "sm")}<span>Pas d'école ce jour-là : ${sd.label}.</span></div>` : ""}
      ${sw && sw.to_user === S.meId() ? html`<div class="card" style="background:var(--inset);box-shadow:none">
          <p style="margin:0 0 4px" class="t-head">${S.nameOf(sw.from_user)} t'a confié ce créneau</p>
          ${sw.message ? html`<p class="c2 t-sub" style="margin:0">« ${sw.message} »</p>` : ""}
          <div class="row" style="margin-top:12px"><button class="btn primary small" data-ack>Je m'en occupe</button><button class="btn secondary small" data-nack>Je ne peux pas</button></div></div>` : ""}
      ${sw && sw.from_user === S.meId() ? html`<div class="banner">${ic("clock", "sm")}<span class="grow" style="flex:1">En attente de ${S.nameOf(sw.to_user)}. Tu restes en charge tant que ce n'est pas confirmé.</span><button class="link" data-cancel>Annuler</button></div>` : ""}
      <div>
        <p class="label" style="margin-top:0">Qui s'en occupe</p>
        <div class="chips">
          ${choice("Moi", "p-" + S.colorOf(S.meId()), w.kind === "member" && w.id === S.meId(), { member: S.meId() })}
          ${o ? choice(o.display_name, "p-" + S.colorOf(o.user_id), w.kind === "member" && w.id === o.user_id, { member: o.user_id }) : ""}
          ${S.helpers().map((h) => choice(h.name, "p-t", w.kind === "helper" && w.id === h.id, { helper: h.id }))}
          ${choice("À trouver", "", w.kind === "tbd", { tbd: true })}
          ${w.kind !== "none" && !readonly ? html`<button class="chip" data-clear>Personne</button>` : ""}
        </div>
      </div>
      ${kind === "soir" && d.getDay() !== 3 ? html`<div>
        <p class="label">Heure</p>
        <div class="seg" role="group" aria-label="Heure de récupération">${EVENING.map((t) => html`<button aria-pressed="${t === time}" data-time="${t}" ${readonly ? "disabled" : ""}>${fmt.heure(t)}<br><span class="t-cap2 c2">${EVENING_NOTE[t]}</span></button>`)}</div>
      </div>` : html`<div class="field"><label for="tm">Heure</label><input class="input" id="tm" type="time" value="${time}" ${readonly ? "readonly" : ""} step="300"></div>`}
      <div class="field" ${w.kind === "member" && w.id !== S.meId() ? "" : "hidden"} data-msgwrap><label for="msg">Un mot pour ${o?.display_name || ""} (facultatif)</label><input class="input" id="msg" maxlength="80" placeholder="Réunion tardive"></div>
      ${o?.phone && w.kind !== "none" ? html`<a class="btn secondary block" href="tel:${phoneDigits(o.phone)}">${ic("people", "sm")} Appeler ${o.display_name}</a>` : ""}
      ${slot?.updated_by ? html`<p class="t-note c3" style="margin-top:20px">Modifié par ${S.nameOf(slot.updated_by, { self: "toi" })}, ${fmt.dateLong(new Date(slot.updated_at))} à ${new Date(slot.updated_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", "h")}</p>` : ""}
    </div>`);
    s.body.replaceChildren(body);
    const msgEl = () => body.querySelector("#msg")?.value;
    body.querySelectorAll("[data-pick]").forEach((b) => b.onclick = async () => {
      const t = JSON.parse(b.dataset.pick);
      const willAck = t.member && t.member !== S.meId();
      await S.assign(day, kind, S.slotOf(day, kind)?.time || time, t, willAck ? msgEl() : null);
      draw();
    });
    body.querySelector("[data-clear]")?.addEventListener("click", async () => { await S.assign(day, kind, time, null); draw(); });
    body.querySelectorAll("[data-time]").forEach((b) => b.onclick = async () => {
      const cur = S.slotOf(day, kind);
      if (!cur) { b.closest(".seg").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); return; }
      const ww = S.who(cur);
      await S.assign(day, kind, b.dataset.time, ww.kind === "member" ? { member: ww.id } : ww.kind === "helper" ? { helper: ww.id } : { tbd: true });
      draw();
    });
    const tm = body.querySelector("#tm");
    if (tm) {
      let t = null;
      const save = async () => {
        const v = (tm.value || "").slice(0, 5);
        if (!/^[0-2][0-9]:[0-5][0-9]$/.test(v)) return;
        const cur = S.slotOf(day, kind);
        if (!cur) return toast("Choisis d'abord qui s'en occupe");
        if ((cur.time || "").slice(0, 5) === v) return;
        const ww = S.who(cur);
        await S.assign(day, kind, v, ww.kind === "member" ? { member: ww.id } : ww.kind === "helper" ? { helper: ww.id } : { tbd: true });
      };
      tm.addEventListener("input", () => { clearTimeout(t); t = setTimeout(save, 700); });
      tm.addEventListener("change", () => { clearTimeout(t); save(); });
      tm.addEventListener("blur", () => { clearTimeout(t); save(); });
    }
    body.querySelector("[data-ack]")?.addEventListener("click", async () => { await answerSwap(sw, true); s.close(); });
    body.querySelector("[data-nack]")?.addEventListener("click", async () => { await answerSwap(sw, false); s.close(); });
    body.querySelector("[data-cancel]")?.addEventListener("click", async () => {
      try { await api.rpc("cancel_swap", { p_id: sw.id }); } catch { /* déjà traité */ }
      S.sync();
      toast("Demande annulée. Le créneau revient à son état précédent.");
    });
  };
  draw();
  const off = S.onChange((why) => { if (why === "data" && document.activeElement?.id !== "tm") draw(); });
  const origClose = s.close;
  s.close = (r) => { off(); origClose(r); };
  return s;
}
