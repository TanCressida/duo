// Soirée à deux : date, heure, qui garde Guddu.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, raw, fmt, openSheet, toast } from "../ui.js";
import { openHelperSheet } from "./helpers.js";
import { openWishes, wishes } from "./envies.js";
import { artEvening } from "../art.js";

function upcoming(dow) {
  const d = new Date();
  for (let i = 0; i < 8; i++) { const x = S.addDays(d, i); if (x.getDay() === dow) return x; }
  return d;
}

export function openDateNight(night, defaultDay) {
  const isNew = !night;
  const n = night ? { ...night } : { day: defaultDay || S.iso(upcoming(5)), time: "20:00", helper_id: S.helpers()[0]?.id || null, note: "" };
  const fri = S.iso(upcoming(5)), sat = S.iso(upcoming(6));
  let alsoPickup = false;
  const s = openSheet({ title: isNew ? "Soirée à deux" : "Votre soirée" });
  const draw = () => {
    const sd = S.schoolDay(n.day);
    const pickup = S.slotOf(n.day, "soir");
    const canPickup = sd.school && n.helper_id && !(pickup && (pickup.member_id || pickup.helper_id));
    const h = n.helper_id && S.helperById(n.helper_id);
    const body = el(html`<form novalidate>
      ${isNew ? html`<div class="art-wrap" style="margin-bottom:14px">${raw(artEvening())}</div>` : ""}
      <p class="t-cap c2 upper" style="margin:0 0 8px">Quand</p>
      <div class="chips">
        <button type="button" class="chip" data-d="${fri}" aria-pressed="${n.day === fri}">Vendredi ${S.parseISO(fri).getDate()}</button>
        <button type="button" class="chip" data-d="${sat}" aria-pressed="${n.day === sat}">Samedi ${S.parseISO(sat).getDate()}</button>
        <label class="chip ${n.day !== fri && n.day !== sat ? "on" : ""}" style="position:relative">${ic("week", "xs")} ${n.day !== fri && n.day !== sat ? fmt.dateLong(S.parseISO(n.day)) : "Autre jour"}<input type="date" data-pick value="${n.day}" style="position:absolute;inset:0;opacity:0;font-size:16px"></label>
      </div>
      <div class="field" style="margin-top:16px"><label for="dt">Heure de départ</label><input class="input" id="dt" type="time" value="${n.time || ""}"></div>
      <p class="t-cap c2 upper" style="margin:16px 0 8px">Qui garde ${S.kidName()}</p>
      <div class="chips">${S.helpers().map((x) => html`<button type="button" class="chip p-t" data-h="${x.id}" aria-pressed="${x.id === n.helper_id}">${x.name}</button>`)}
        <button type="button" class="chip" data-addh>${ic("plus", "xs")} Ajouter</button></div>
      ${canPickup ? html`<label class="row" style="margin-top:16px;gap:12px"><span class="switch"><input type="checkbox" data-pickup ${alsoPickup ? "checked" : ""}><span></span></span><span class="t-sub">Confier aussi la récupération de l'école à ${h.name}</span></label>` : ""}
      <div class="field" style="margin-top:16px"><label for="dn">Note</label><input class="input" id="dn" maxlength="120" value="${n.note || ""}" placeholder="Restaurant, cinéma" autocomplete="off">${wishes().length ? html`<button type="button" class="btn ghost small" data-wish style="margin-top:6px">${ic("heart", "xs")} Piocher dans nos envies</button>` : ""}</div>
    </form>`);
    s.body.replaceChildren(body);
    body.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { n.day = b.dataset.d; draw(); });
    body.querySelector("[data-pick]").onchange = (e) => { if (e.target.value) { n.day = e.target.value; draw(); } };
    body.querySelectorAll("[data-h]").forEach((b) => b.onclick = () => { n.helper_id = n.helper_id === b.dataset.h ? null : b.dataset.h; draw(); });
    body.querySelector("[data-addh]").onclick = () => openHelperSheet((x) => { n.helper_id = x.id; draw(); });
    body.querySelector("[data-pickup]")?.addEventListener("change", (e) => { alsoPickup = e.target.checked; });
    body.querySelector("[data-wish]")?.addEventListener("click", () => openWishes({ onPick: (w) => { n.note = w.title; draw(); } }));
    body.querySelector("#dt").onchange = (e) => (n.time = e.target.value || null);
    body.querySelector("#dn").oninput = (e) => (n.note = e.target.value);
    body.onsubmit = (e) => { e.preventDefault(); save(); };
  };
  const foot = el(html`<div class="stack"><button class="btn primary block" data-save>${isNew ? "Bloquer la soirée" : "Enregistrer"}</button>${!isNew ? html`<button class="btn ghost danger block" data-del>Annuler la soirée</button>` : ""}</div>`);
  s.foot.hidden = false; s.foot.replaceChildren(foot);
  async function save() {
    const row = { day: n.day, time: n.time || null, helper_id: n.helper_id, note: (n.note || "").trim() || null };
    s.close();
    if (isNew) {
      const r = await S.write(() => api.insert("date_nights", row), (D) => D.dateNights.push({ id: "tmp" + Date.now(), ...row }));
      if (r?.[0]) api.notify({ mode: "night", night_id: r[0].id });
      if (alsoPickup && n.helper_id) S.assign(n.day, "soir", "18:30", { helper: n.helper_id });
      toast("Soirée bloquée");
    } else {
      await S.write(() => api.update("date_nights", { id: night.id }, row), (D) => Object.assign(D.dateNights.find((x) => x.id === night.id) || {}, row));
    }
  }
  foot.querySelector("[data-save]").onclick = save;
  foot.querySelector("[data-del]")?.addEventListener("click", async () => {
    s.close();
    await S.write(() => api.remove("date_nights", { id: night.id }), (D) => { D.dateNights = D.dateNights.filter((x) => x.id !== night.id); });
    toast("Soirée annulée");
  });
  draw();
  return s;
}
