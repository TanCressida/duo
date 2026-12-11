// Semaine à la voix : on dicte qui dépose et qui récupère, l'IA remplit la grille, on valide le récapitulatif.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, fmt, toast } from "../ui.js";
import { AI_COPY } from "../aiCopy.js";
import { parseWeekLocal } from "../voiceParse.js";
import { defaultTime, EVENING } from "./slot.js";
import { currentMonday } from "./week.js";
import { openVoiceFlow } from "./voiceFlow.js";

const C = AI_COPY.semaine;
const hhmm = (t) => String(t || "").slice(0, 5);

export function openWeekVoice() {
  const mon = S.mondayOf(currentMonday());
  const monIso = S.iso(mon);
  const me = S.meId(), other = S.other(), helpers = S.helpers();
  const avail = [];
  for (let i = 0; i < 5; i++) {
    const day = S.iso(S.addDays(mon, i)), sd = S.schoolDay(day);
    if (!sd.school && !(sd.wednesday && sd.on)) continue;
    for (const kind of S.kindsOf(day)) avail.push({ day, kind });
  }
  const names = [other?.display_name, ...helpers.map((h) => h.name)].filter(Boolean);

  async function parse(text) {
    const payload = { text, today: S.iso(new Date()), monday: monIso, names: { me: S.nameOf(me), other: other?.display_name || null, helpers: helpers.map((h) => h.name) }, avail };
    let slots, note;
    try { slots = (await api.parseVoice("week", payload)).slots; note = "Lu par l'IA. Vérifie avant de valider."; }
    catch (e) {
      slots = parseWeekLocal(text, { monday: monIso, avail, names });
      note = e.code === "limit" ? "La limite du jour pour l'IA est atteinte. Phrase lue localement, vérifie bien." : "L'IA n'a pas répondu. Phrase lue localement, vérifie bien.";
    }
    const items = [];
    let skipped = 0;
    for (const x of slots || []) {
      if (!avail.some((a) => a.day === x.day && a.kind === x.kind)) { skipped++; continue; }
      const t = whoTarget(x.who);
      if (!t) { skipped++; continue; }
      if (items.some((i) => i.day === x.day && i.kind === x.kind)) continue;
      const time = /^\d{2}:\d{2}$/.test(x.time || "") ? x.time : null;
      items.push({ day: x.day, kind: x.kind, t, time, set: !!time });
    }
    items.sort((a, b) => a.day.localeCompare(b.day) || (a.kind === "matin" ? -1 : 1));
    if (skipped) note += ` ${skipped} créneau${skipped > 1 ? "x" : ""} hors de la semaine ou sans école, ignoré${skipped > 1 ? "s" : ""}.`;
    return { items, note, empty: "Je n'ai trouvé aucun trajet pour cette semaine. Essaie avec les jours, par exemple « lundi je dépose, mardi je récupère »." };
  }
  function whoTarget(w) {
    const k = String(w || "").toLowerCase();
    if (k === "me") return { member: me };
    if (k === "other") return other ? { member: other.user_id } : null;
    if (k === "tbd") return { tbd: true };
    const h = helpers.find((x) => x.name.toLowerCase() === k);
    return h ? { helper: h.id } : null;
  }
  const same = (a, b) => (a.member && a.member === b.member) || (a.helper && a.helper === b.helper) || (a.tbd && b.tbd);
  const label = (t) => (t.member ? (t.member === me ? "Moi" : S.nameOf(t.member)) : t.helper ? S.helperById(t.helper)?.name || "Tiers" : "À trouver");

  function review(host, items, ctx) {
    const choices = [{ t: { member: me }, l: "Moi", c: "p-" + S.colorOf(me) }, ...(other ? [{ t: { member: other.user_id }, l: other.display_name, c: "p-" + S.colorOf(other.user_id) }] : []), ...helpers.map((h) => ({ t: { helper: h.id }, l: h.name, c: "p-t" })), { t: { tbd: true }, l: "À trouver", c: "" }];
    const draw = () => {
      const byDay = new Map();
      items.forEach((it, i) => (byDay.get(it.day) || byDay.set(it.day, []).get(it.day)).push([it, i]));
      const left = avail.filter((a) => !items.some((i) => i.day === a.day && i.kind === a.kind) && !S.slotOf(a.day, a.kind)).length;
      const todo = items.filter((i) => !i.set).length;
      host.replaceChildren(el(html`<div>
        <div class="ai-line" role="status"><span class="ai-spark" aria-hidden="true">${ic("sparkle", "xs")}</span><span>${ctx.note}${todo ? ` ${todo} heure${todo > 1 ? "s" : ""} à préciser : l'heure habituelle est proposée.` : ""}</span></div>
        ${[...byDay].map(([day, rows]) => html`<section class="card vw-day"><h3 class="vw-h">${fmt.jourCap(S.parseISO(day))} ${S.parseISO(day).getDate()}</h3>
          ${rows.map(([it, i]) => {
            const cur = S.slotOf(it.day, it.kind), curT = cur ? (cur.member_id ? { member: cur.member_id } : cur.helper_id ? { helper: cur.helper_id } : cur.tbd ? { tbd: true } : null) : null;
            const time = it.time || defaultTime(it.day, it.kind);
            return html`<div class="vw-row" data-i="${i}"><div class="vw-top"><span class="vw-k"><b>${S.kindLabel(it.day, it.kind)}</b>${curT && !same(curT, it.t) ? html`<span class="t-note c3">remplace ${label(curT)}</span>` : ""}</span>
              <span class="vw-time ${it.set ? "" : "todo"}">${it.set ? "" : html`<span class="vw-flag">${C.missing}</span>`}<label class="sr" for="vt${i}">Heure</label><input class="input" id="vt${i}" type="time" step="300" value="${time}" data-t></span></div>
              <div class="chips">${choices.map((c, j) => html`<button type="button" class="chip ${c.c}" data-w="${j}" aria-pressed="${same(c.t, it.t) ? "true" : "false"}">${c.l}</button>`)}</div></div>`;
          })}</section>`)}
        ${left ? html`<p class="t-note c2" style="margin:10px 4px 0">Il restera ${left} créneau${left > 1 ? "x" : ""} vide${left > 1 ? "s" : ""} dans la semaine.</p>` : ""}
      </div>`));
      host.querySelectorAll(".vw-row").forEach((row) => {
        const it = items[Number(row.dataset.i)];
        row.querySelectorAll("[data-w]").forEach((b) => b.onclick = () => { it.t = choices[Number(b.dataset.w)].t; draw(); });
        row.querySelector("[data-t]").onchange = (e) => { it.time = e.target.value || null; it.set = !!it.time; draw(); };
      });
      ctx.setOk(C.ok);
    };
    draw();
  }

  async function commit(items) {
    const before = items.map((it) => { const s = S.slotOf(it.day, it.kind); return { day: it.day, kind: it.kind, time: s?.time || null, t: s ? (s.member_id ? { member: s.member_id } : s.helper_id ? { helper: s.helper_id } : s.tbd ? { tbd: true } : null) : null }; });
    for (const it of items) await S.assign(it.day, it.kind, it.time || defaultTime(it.day, it.kind), it.t);
    toast(C.done, { label: "Annuler", duration: 9000, run: async () => { for (const b of before) await S.assign(b.day, b.kind, b.time || defaultTime(b.day, b.kind), b.t); } });
  }

  return openVoiceFlow({
    cls: "u-school", sheetTitle: "Dicter la semaine", reviewTitle: C.review, title: C.title, sub: C.sub, placeholder: C.placeholder,
    busy: C.busy, backLabel: C.back, fail: C.fail, empty: "Je n'ai rien compris. Essaie avec les jours.", parse, review, commit,
  });
}
