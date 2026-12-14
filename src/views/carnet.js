// Cahier de liaison : mots à signer, sorties, argent, rendez-vous.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, ico, raw, fmt, openSheet, toast, swipeable, confirmSheet } from "../ui.js";
import { artNotes } from "../art.js";
import { avatarOf } from "../avatar.js";
import { pillHtml, duoPillHtml } from "../pill.js";

import { KINDS, kindInfo, customTypes, openTypesSheet } from "../carnetTypes.js";
export { KINDS, kindInfo };

function nextSchoolDayIso() {
  for (let i = 1; i < 30; i++) { const d = S.iso(S.addDays(new Date(), i)); if (S.schoolDay(d).school) return d; }
  return S.iso(S.addDays(new Date(), 1));
}
function isUrgent(e) {
  if (e.done || !e.due_date) return false;
  return e.due_date <= S.iso(S.addDays(new Date(), 1));
}
function dueLabel(e) {
  if (!e.due_date) return "Sans échéance";
  const t = S.iso(new Date()), tm = S.iso(S.addDays(new Date(), 1));
  const d = S.parseISO(e.due_date);
  const base = e.due_date === t ? "Aujourd'hui" : e.due_date === tm ? "Demain" : e.due_date < t ? `En retard, ${fmt.date(d)}` : fmt.dateLong(d).replace(/^./, (c) => c.toUpperCase());
  return base + (e.due_time ? ` à ${fmt.heure(e.due_time)}` : "");
}

export async function markDone(e, done) {
  await S.write(() => api.update("liaison", { id: e.id }, { done, done_by: done ? S.meId() : null, done_at: done ? new Date().toISOString() : null }),
    (D) => { const x = D.liaison.find((y) => y.id === e.id); if (x) Object.assign(x, { done, done_by: done ? S.meId() : null }); });
}

function entryRow(e) {
  const k = kindInfo(e);
  const ownerPill = e.owner_id ? pillHtml(S.who({ member_id: e.owner_id }), "", ";width:16px;height:16px;font-size:9px") : (S.other() ? duoPillHtml(S.who({ member_id: S.meId() }), S.who({ member_id: S.other().user_id }), ";width:16px;height:16px;font-size:9px") : html`<span class="c3">Les deux</span>`);
  const row = el(html`<div class="entry ${e.done ? "done" : ""}" data-id="${e.id}">
    <button class="tick ${e.done ? "on" : ""}" aria-label="${e.done ? "Marquer à faire" : "Marquer fait"}" aria-pressed="${e.done}"><i>${ic("check", "xs")}</i></button>
    <button class="grow" style="text-align:left" data-open><span class="title" style="display:block">${e.title}</span>
      <span class="meta">${ico(k.icon, "xs")}<span class="${isUrgent(e) ? "due-soon" : ""}">${dueLabel(e)}</span>${e.amount_cents ? html`<span>· ${fmt.euros(e.amount_cents)}</span>` : ""}<span>·</span>${ownerPill}</span></button>
  </div>`);
  row.querySelector(".tick").onclick = () => {
    const t = row.querySelector(".tick");
    const nowDone = !t.classList.contains("on");
    t.classList.toggle("on", nowDone);
    row.classList.toggle("done", nowDone);
    clearTimeout(row._t);
    row._t = setTimeout(() => { row.classList.add("leaving"); setTimeout(() => markDone(e, nowDone), 300); }, 1200);
  };
  row.querySelector("[data-open]").onclick = () => openEntry(e);
  return swipeable(row, { label: "Supprimer", onAction: () => removeEntry(e) });
}

async function removeEntry(e) {
  await S.write(() => api.remove("liaison", { id: e.id }), (D) => { D.liaison = D.liaison.filter((x) => x.id !== e.id); });
  toast("Supprimé");
}

let showDone = false;
export function renderCarnet() {
  const L = S.D().liaison;
  const t = S.iso(new Date());
  const endWeek = S.iso(S.addDays(S.mondayOf(new Date()), 6));
  const open = L.filter((e) => !e.done).sort((a, b) => (a.due_date || "9999").localeCompare(b.due_date || "9999"));
  const groups = [
    ["Aujourd'hui et en retard", open.filter((e) => e.due_date && e.due_date <= t)],
    ["Cette semaine", open.filter((e) => e.due_date && e.due_date > t && e.due_date <= endWeek)],
    ["Plus tard", open.filter((e) => !e.due_date || e.due_date > endWeek)],
  ].filter(([, items]) => items.length);
  const done = L.filter((e) => e.done).slice(0, 30);
  const view = el(html`<main class="screen">
    <header class="head"><div><h1 class="t-large"><span class="pastille lg emo-p" aria-hidden="true"><span class="emo">📓</span></span>Carnet</h1><p class="sub c2 t-sub" style="margin:2px 0 0">Ce que l'école attend de toi</p></div>
      <button class="icon-btn" data-add aria-label="Ajouter au carnet">${ic("plus")}</button></header>
    <div data-groups></div>
    ${!open.length ? html`<section class="card empty-state"><div class="es-disc" aria-hidden="true">📓</div><p class="es-t">Rien d'urgent pour l'instant</p><p class="es-s">Les mots à signer, les sorties, l'argent à donner et les rendez-vous arriveront ici.</p><button class="btn primary" data-add2>Ajouter</button></section>` : ""}
    ${done.length ? html`<button class="section-title t-sub c2" data-toggle style="width:100%">Fait (${done.length})${ic(showDone ? "down" : "right", "sm")}</button>` : ""}
    <div data-done></div>
  </main>`);
  const g = view.querySelector("[data-groups]");
  for (const [title, items] of groups) {
    g.append(el(html`<h2 class="section-title t-cap c2 upper">${title}</h2>`));
    const list = el('<div class="list"></div>');
    items.forEach((e) => list.append(entryRow(e)));
    g.append(list);
  }
  if (showDone && done.length) {
    const list = el('<div class="list"></div>');
    done.forEach((e) => list.append(entryRow(e)));
    view.querySelector("[data-done]").append(list);
  }
  view.querySelector("[data-toggle]")?.addEventListener("click", () => { showDone = !showDone; const app = document.getElementById("app"); app.replaceChildren(renderCarnet()); });
  view.querySelector("[data-add]").onclick = () => openNewEntry({});
  view.querySelector("[data-add2]")?.addEventListener("click", () => openNewEntry({}));
  return view;
}

function ownerChip(userId, label) {
  const av = avatarOf(userId);
  return html`<button type="button" class="chip p-${S.colorOf(userId)}" data-o="${userId}"><span class="mini-av" style="${av.style}">${av.img ? html`<img src="${av.img}" alt="">` : av.initial}</span>${label}</button>`;
}

export function openNewEntry(prefill) { return openEntry({ kind: "mot", owner_id: S.meId(), ...prefill }, true); }

export function openEntry(e, isNew = false) {
  let kind = e.kind || "mot";
  let kindLabel = e.kind === "perso" ? e.kind_label || null : null;
  let due = e.due_date || null;
  let owner = e.owner_id === undefined ? S.meId() : e.owner_id;
  const nextSchool = nextSchoolDayIso();
  const tomorrow = S.iso(S.addDays(new Date(), 1));
  const o = S.other();
  const body = el(html`<form novalidate>
    <div class="chips types" role="group" aria-label="Type" data-types></div>
    <div class="field" style="margin-top:16px"><label for="et">Intitulé</label><input class="input" id="et" maxlength="120" value="${e.title || ""}" placeholder="Autorisation de sortie" enterkeyhint="done" autocomplete="off"></div>
    <div><p class="label">Échéance</p>
      <div class="chips" data-due>
        <button type="button" class="chip" data-d="${tomorrow}">Demain</button>
        ${nextSchool !== tomorrow ? html`<button type="button" class="chip" data-d="${nextSchool}">${fmt.jourCap(S.parseISO(nextSchool))} ${S.parseISO(nextSchool).getDate()}</button>` : ""}
        <label class="chip" style="position:relative">${ic("week", "xs")} <span data-dlabel>Choisir</span><input type="date" data-pick style="position:absolute;inset:0;opacity:0;font-size:16px" value="${due || ""}"></label>
        <button type="button" class="chip" data-d="">Sans date</button>
      </div></div>
    <div class="row" style="margin-top:16px;gap:12px" data-extra>
      <div class="field" style="flex:1" data-amount><label for="ea">Montant</label><div class="input-suffix"><input class="input" id="ea" inputmode="decimal" placeholder="15" value="${e.amount_cents != null ? String(e.amount_cents / 100).replace(".", ",") : ""}" style="padding-right:32px"><span>€</span></div></div>
      <div class="field" style="flex:1" data-time><label for="eh">Heure</label><input class="input" id="eh" type="time" value="${e.due_time || ""}"></div>
    </div>
    <div><p class="label">Qui s'en occupe</p>
      <div class="chips" data-owner>
        ${ownerChip(S.meId(), "Moi")}
        ${o ? ownerChip(o.user_id, o.display_name) : ""}
        <button type="button" class="chip" data-o="">Les deux</button>
      </div>
      ${o ? html`<p class="t-note c2" style="margin:8px 4px 0" data-ownerhint></p>` : ""}</div>
    <div class="field" style="margin-top:16px"><label for="en">Note</label><textarea class="input" id="en" maxlength="500" placeholder="Pique-nique, tenue de sport">${e.notes || ""}</textarea></div>
  </form>`);
  const foot = el(html`<div class="stack"><button class="btn primary block" data-save>${isNew ? "Ajouter" : "Enregistrer"}</button>${!isNew ? html`<button class="btn ghost danger block" data-del>Supprimer</button>` : ""}</div>`);
  const s = openSheet({ className: "u-carnet", title: isNew ? "Nouvelle entrée" : kindInfo({ kind, kind_label: kindLabel }).label, body, foot });

  const drawTypes = () => {
    const customs = customTypes().map((t) => t.label);
    if (kind === "perso" && kindLabel && !customs.includes(kindLabel)) customs.push(kindLabel); // type retiré de la liste mais encore porté par cette entrée
    body.querySelector("[data-types]").innerHTML = [
      ...Object.entries(KINDS).map(([k, v]) => html`<button type="button" class="chip" data-kind="${k}">${ic(v.icon, "xs")} ${v.label}</button>`),
      ...customs.map((l) => html`<button type="button" class="chip" data-kind="perso" data-label="${l}">${ic("dots", "xs")} ${l}</button>`),
      html`<button type="button" class="chip" data-typesheet aria-label="Personnaliser les types">${ic("plus", "xs")} Type</button>`,
    ].map((r) => r.s).join("");
    body.querySelectorAll("[data-kind]").forEach((b) => b.onclick = () => { kind = b.dataset.kind; kindLabel = kind === "perso" ? b.dataset.label : null; refresh(); });
    body.querySelector("[data-typesheet]").onclick = () => openTypesSheet((added) => { if (added) { kind = "perso"; kindLabel = added; } drawTypes(); refresh(); });
  };
  const refresh = () => {
    body.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.kind === kind && (kind !== "perso" || b.dataset.label === kindLabel)));
    body.querySelector("[data-amount]").hidden = !(kind === "argent" || kind === "sortie");
    body.querySelector("[data-time]").hidden = !(kind === "rdv" || kind === "sortie");
    let matched = false;
    body.querySelectorAll("[data-d]").forEach((b) => { const on = (b.dataset.d || null) === due; matched ||= on; b.setAttribute("aria-pressed", on); });
    const lbl = body.querySelector("[data-dlabel]");
    lbl.textContent = due && !matched ? fmt.dateLong(S.parseISO(due)) : "Choisir";
    lbl.parentElement.classList.toggle("on", !!due && !matched);
    body.querySelectorAll("[data-o]").forEach((b) => b.setAttribute("aria-pressed", (b.dataset.o || null) === owner));
    const hint = body.querySelector("[data-ownerhint]");
    if (hint) hint.textContent = o && owner === o.user_id ? `Une notification sera envoyée à ${o.display_name}.` : "";
  };
  body.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { due = b.dataset.d || null; refresh(); });
  body.querySelector("[data-pick]").onchange = (ev) => { due = ev.target.value || null; refresh(); };
  body.querySelectorAll("[data-o]").forEach((b) => b.onclick = () => { owner = b.dataset.o || null; refresh(); });
  body.onsubmit = (ev) => { ev.preventDefault(); save(); };
  drawTypes();
  refresh();

  async function save() {
    const title = body.querySelector("#et").value.trim();
    if (!title) { body.querySelector("#et").focus(); return; }
    const amt = body.querySelector("#ea").value.replace(",", ".").replace(/[^0-9.]/g, "");
    const row = {
      kind, kind_label: kind === "perso" ? kindLabel : null, title, due_date: due, owner_id: owner,
      due_time: (kind === "rdv" || kind === "sortie") ? body.querySelector("#eh").value || null : null,
      amount_cents: (kind === "argent" || kind === "sortie") && amt ? Math.round(parseFloat(amt) * 100) : null,
      notes: body.querySelector("#en").value.trim() || null,
    };
    s.close();
    const toOther = row.owner_id && row.owner_id !== S.meId() && row.owner_id !== e.owner_id;
    let saved;
    if (isNew) saved = await S.write(() => api.insert("liaison", row), (D) => D.liaison.push({ id: "tmp-" + Date.now(), done: false, ...row }));
    else { await S.write(() => api.update("liaison", { id: e.id }, row), (D) => Object.assign(D.liaison.find((x) => x.id === e.id) || {}, row)); saved = [{ id: e.id }]; }
    if (toOther && saved?.[0]?.id) api.notify({ mode: "entry", entry_id: saved[0].id });
    toast(isNew ? "Ajouté au carnet" : "Enregistré");
  }
  foot.querySelector("[data-save]").onclick = save;
  foot.querySelector("[data-del]")?.addEventListener("click", async () => {
    s.close();
    if (await confirmSheet({ title: "Supprimer cette entrée ?", text: e.title, ok: "Supprimer", danger: true })) removeEntry(e);
  });
}
