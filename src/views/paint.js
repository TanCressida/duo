// Répartir la semaine : on touche un créneau, on choisit la personne et l'heure. Rien ne bouge sans choix explicite.
import { photoDot } from "../avatar.js";
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, openSheet, fmt, toast, esc } from "../ui.js";
import { EVENING, defaultTime, openSlot } from "./slot.js";
import { maybeInviteNotifications } from "./notifs.js";
import { openHelperSheet, openManageHelpers } from "./helpers.js";

let open = null;

function segHtml(st) {
  return html`${st.segs.map((c) => html`<i class="${c}"></i>`)}<span class="cont"></span>`;
}
export function segGradient(st) {
  const n = st.segs.length || 1;
  const col = (c) => (c === "a" ? "var(--a)" : c === "b" ? "var(--b)" : "var(--t)");
  return `linear-gradient(90deg, ${st.segs.map((c, i) => `${col(c)} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(", ")})`;
}

// Heure du soir la plus fréquente pour cette personne ce jour de semaine sur les 4 dernières semaines.
function usualEvening(day, target) {
  const d = S.parseISO(day);
  const counts = {};
  for (let w = 1; w <= 4; w++) {
    const prev = S.iso(S.addDays(d, -7 * w));
    const s = S.slotOf(prev, "soir");
    if (!s) continue;
    const same = (target.member && s.member_id === target.member) || (target.helper && s.helper_id === target.helper);
    if (same) counts[s.time] = (counts[s.time] || 0) + 1;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : defaultTime(day, "soir");
}

export function maybeOpenSundayPaint() {
  // Le dimanche après 16h, si la semaine suivante n'est pas bouclée, l'appli s'ouvre sur la grille (une fois par jour).
  const now = new Date();
  if (now.getDay() !== 0 || now.getHours() < 16 || location.hash.replace(/^#\/?/, "") !== "") return;
  const mon = S.nextMonday(now);
  const st = S.weekStatus(mon);
  const key = "tandem-sunday-open-" + S.iso(now);
  if (!st.total || st.complete || sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, "1");
  setTimeout(() => openPaint(mon), 350);
}

export function openPaint(monday) {
  if (open) return open;
  const mon = S.mondayOf(monday);
  const other = S.other();
  let undo = [];
  let wasComplete = S.weekStatus(mon).complete;
  let reprise = null; // { cells, timer }

  const root = el(html`<div class="paint">
    <div class="top">
      <div class="status">
        <div class="ring" aria-hidden="true"><svg viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15"/><circle class="fg" cx="18" cy="18" r="15" stroke-dasharray="94.25" stroke-dashoffset="94.25"/></svg><b class="num t-cap2"></b></div>
        <div class="txt"><p class="t-head" data-st style="margin:0"></p><p class="t-note c2" data-sub style="margin:2px 0 0"></p></div>
      </div>
      <div class="segbar" aria-hidden="true"></div>
      <div class="tools">
        <p class="label tl">Remplir d'un coup les cases vides</p>
        <div class="fills" role="group" aria-label="Remplir les cases vides">
          <button class="fillbtn ${S.colorOf(S.meId())}" data-fill="me" type="button">${photoDot(S.meId())}<span>Moi</span></button>
          ${other ? html`<button class="fillbtn ${S.colorOf(other.user_id)}" data-fill="other" type="button">${photoDot(other.user_id)}<span>${other.display_name}</span></button>` : ""}
          <button class="fillbtn" data-reprise type="button">${ic("history", "sm")}<span>Reprendre la semaine passée</span></button>
        </div>
      </div>
      <p class="info t-note c2" aria-live="polite"></p>
    </div>
    <div class="fillspace"></div>
    <div class="grid-wrap"><div class="pgrid" role="group" aria-label="Créneaux de la semaine"></div></div>
    <div class="dock"><button class="undo-big" type="button" data-undo disabled>${ic("undo")}<span><b>Annuler</b><small data-undo-desc>Rien à annuler</small></span></button></div>
    <p class="sr" aria-live="polite" data-live></p>
  </div>`);
  const grid = root.querySelector(".pgrid");
  const live = root.querySelector("[data-live]");

  const sheet = openSheet({
    title: `Semaine du ${fmt.date(mon)}`, full: true, body: root, className: "paint-sheet u-school",
    onClose: () => { open = null; off(); },
  });
  sheet.body.style.padding = "0";
  sheet.body.style.overflowY = "auto";
  open = sheet;

  /* ---------- Rendu ---------- */
  const days = [0, 1, 2, 3, 4].map((i) => S.addDays(mon, i));
  function cellTarget(slot) {
    const w = S.who(slot, { self: "Moi" });
    if (w.kind === "member") return { cls: "p-" + w.color, label: w.id === S.meId() ? "Moi" : w.name, who: w.id };
    if (w.kind === "helper") return { cls: "p-t", label: w.name };
    if (w.kind === "tbd") return { cls: "tbd", label: "À trouver" };
    return { cls: "empty", label: "" };
  }
  function cellHtml(day, kind, labelKind, wide) {
    const slot = S.slotOf(day, kind);
    const t = cellTarget(slot);
    const time = slot?.time || defaultTime(day, kind);
    const pend = S.pendingSwapFor(day, kind);
    const showTime = true;
    const aria = `${fmt.jour(S.parseISO(day))}, ${labelKind} ${fmt.heure(time)}, ${t.label || "non attribué"}${pend ? ", à confirmer" : ""}`;
    return html`<button type="button" class="cell ${t.cls} ${pend ? "pend" : ""} ${wide ? "wide" : ""}" data-day="${day}" data-kind="${kind}" aria-label="${aria}">
      <span class="ink"></span>${t.who ? photoDot(t.who, "cell-av") : ""}
      <span class="lbl">${t.label ? html`<span>${t.label}</span>` : html`<span class="t-cap">${labelKind}</span>`}${showTime && t.label ? html`<small class="time">${fmt.heure(time)}</small>` : ""}</span>
    </button>`;
  }
  function drawGrid() {
    const rows = [];
    rows.push(html`<div></div><div class="colh">${ic("sun", "xs")} Matin 8h30</div><div class="colh">${ic("moon", "xs")} Soir</div>`);
    for (const d of days) {
      const day = S.iso(d);
      const sd = S.schoolDay(day);
      const complete = sd.school && ["matin", "soir"].every((k) => { const w = S.who(S.slotOf(day, k)); return w.kind === "member" || w.kind === "helper"; });
      const head = html`<div class="rowh ${sd.school || sd.on ? "" : "off"}"><b>${fmt.jourCap(d)}${complete ? ic("check", "ok") : ""}</b><span>${d.getDate()}</span></div>`;
      if (sd.wednesday) {
        const chip = (m) => html`<button type="button" class="wm ${sd.mode === m ? "on" : ""}" data-wm="${m}" data-wday="${day}" aria-pressed="${sd.mode === m}">${S.WED_MODES[m]}${m === "other" && sd.mode === "other" && sd.place ? html`<small>${sd.place}</small>` : ""}</button>`;
        rows.push(html`${head}<div class="wedmode" role="group" aria-label="Où est-il mercredi ?"><p class="wq">${sd.mode ? "Mercredi" : "Mercredi : où est-il ?"}</p>${["home", "centre", "other"].map(chip)}</div>`);
        if (sd.mode === "centre") rows.push(html`<div></div>${cellHtml(day, "matin", S.kindLabel(day, "matin"))}${cellHtml(day, "soir", S.kindLabel(day, "soir"))}`);
        else if (sd.mode) rows.push(html`<div></div><div class="offrow wed-note">${ic("ball", "xs")} ${sd.mode === "home" ? "À la maison, aucun trajet à désigner" : html`${S.kindLabel(day, "matin")}, aucun trajet à désigner`}</div>`);
      } else if (!sd.school) {
        rows.push(html`${head}<div class="offrow">${ic(sd.type === "vacances" ? "suitcase" : "flag", "xs")} ${sd.label}</div>`);
      } else rows.push(html`${head}${cellHtml(day, "matin", "Matin")}${cellHtml(day, "soir", "Soir")}`);
    }
    grid.innerHTML = rows.map((r) => r.s).join("");
    grid.querySelectorAll("[data-wm]").forEach((b) => b.onclick = () => chooseWedMode(b.dataset.wday, b.dataset.wm));
  }
  async function saveWedMode(day, mode, place) {
    const patch = { wed_mode: mode, wed_place: place || null, wednesday_on: true };
    if (mode !== "centre") {
      for (const kind of ["matin", "soir"]) {
        if (!S.slotOf(day, kind)) continue;
        const stroke = [{ day, kind, before: snapshot(day, kind), at: Date.now() }];
        stroke.desc = `${slotName(day, kind)} retiré, plus de trajet ce mercredi`;
        undo.push(stroke);
        S.assign(day, kind, S.slotOf(day, kind).time, null);
      }
    }
    await S.write(() => api.upsert("day_overrides", { day, ...patch }, "household_id,day"),
      (D) => { const o = D.overrides.find((x) => x.day === day); o ? Object.assign(o, patch) : D.overrides.push({ day, no_school: false, ...patch }); });
    drawGrid(); drawStatus(); drawDock();
  }
  function chooseWedMode(day, mode) {
    if (mode !== "other") { saveWedMode(day, mode, ""); return; }
    const sd = S.schoolDay(day);
    const sh = openSheet({ className: "u-school", title: "Mercredi, chez quelqu'un ou ailleurs", body: el(html`<form novalidate>
      <div class="field"><label for="wp">Où ou chez qui ?</label><input class="input" id="wp" maxlength="40" value="${sd.place || ""}" placeholder="ex. chez Mamie, activité sportive" autocomplete="off"></div>
      <p class="t-note c2" style="margin:0 0 16px">Aucun trajet à désigner : indique seulement où il passe l'après-midi.</p>
      <button class="btn primary block" type="submit">Enregistrer</button></form>`) });
    const f = sh.body.querySelector("form");
    f.onsubmit = (e) => { e.preventDefault(); const v = f.querySelector("#wp").value.trim().slice(0, 40); sh.close(); saveWedMode(day, "other", v); };
  }
  function drawStatus() {
    const st = S.weekStatus(mon);
    const ring = root.querySelector(".ring");
    const fg = ring.querySelector(".fg");
    const pct = st.total ? st.filled / st.total : 0;
    fg.style.strokeDashoffset = String(94.25 * (1 - pct));
    ring.querySelector("b").innerHTML = st.complete ? ic("check").s : `${st.filled}/${st.total}`;
    const tbd = days.flatMap((d) => ["matin", "soir"].map((k) => S.slotOf(S.iso(d), k))).filter((s) => s?.tbd).length;
    root.querySelector("[data-st]").textContent = !st.total ? "Pas d'école cette semaine" : st.complete ? "Semaine bouclée" : `${st.total - st.filled} créneau${st.total - st.filled > 1 ? "x" : ""} à définir`;
    root.querySelector("[data-sub]").textContent = st.complete ? "Rien à faire jusqu'à lundi." : tbd ? `${tbd} à trouver, pense aux tiers.` : "Touche un créneau pour choisir qui et quelle heure.";
    const bar = root.querySelector(".segbar");
    bar.innerHTML = segHtml(st).s;
    bar.querySelector(".cont").style.background = segGradient(st);
    bar.classList.toggle("done", st.complete);
    if (st.complete && !wasComplete) celebrate();
    wasComplete = st.complete;
    live.textContent = `${st.filled} créneaux sur ${st.total}`;
    // Reprise
    const prevMon = S.addDays(mon, -7);
    const prevAny = [0, 1, 2, 3, 4].some((i) => ["matin", "soir"].some((k) => { const w = S.who(S.slotOf(S.iso(S.addDays(prevMon, i)), k)); return w.kind !== "none"; }));
    const rb = root.querySelector("[data-reprise]");
    if (reprise) { rb.disabled = false; rb.querySelector("span").textContent = "Annuler la reprise"; }
    else { rb.disabled = !prevAny; rb.hidden = st.complete; rb.querySelector("span").textContent = prevAny ? "Reprendre la semaine passée" : "Semaine passée vide"; }
  }
  const same = (slot, t) => !!slot && !!t && ((t.member && slot.member_id === t.member) || (t.helper && slot.helper_id === t.helper) || (t.tbd && slot.tbd));
  function snapshot(day, kind) {
    const s = S.slotOf(day, kind);
    return s ? { time: s.time, t: s.member_id ? { member: s.member_id } : s.helper_id ? { helper: s.helper_id } : s.tbd ? { tbd: true } : null } : { time: null, t: null };
  }
  const slotName = (day, kind) => `${fmt.jourCap(S.parseISO(day))} ${S.parseISO(day).getDate()}, ${kind === "matin" ? "matin" : "soir"}`;
  const targetName = (t) => (!t ? "vide" : t.member ? (t.member === S.meId() ? "Moi" : S.nameOf(t.member)) : t.helper ? (S.helperById(t.helper)?.name || "Tiers") : "À trouver");

  function drawDock() {
    const b = root.querySelector("[data-undo]");
    const last = undo[undo.length - 1];
    b.disabled = !last;
    root.querySelector("[data-undo-desc]").textContent = last ? last.desc : "Rien à annuler";
    b.onclick = () => doUndo();
  }
  function change(day, kind, time, t) {
    const stroke = [{ day, kind, before: snapshot(day, kind), at: Date.now() }];
    const b0 = snapshot(day, kind);
    stroke.desc = targetName(b0.t) === targetName(t) && b0.time && time && b0.time.slice(0, 5) !== String(time).slice(0, 5)
      ? `${slotName(day, kind)} : ${fmt.heure(b0.time.slice(0, 5))} → ${fmt.heure(String(time).slice(0, 5))}`
      : `${slotName(day, kind)} : ${targetName(b0.t)} → ${targetName(t)}`;
    undo.push(stroke); if (undo.length > 30) undo.shift();
    S.assign(day, kind, time, t);
    drawGrid(); drawStatus(); drawDock();
    const c = grid.querySelector(`.cell[data-day="${day}"][data-kind="${kind}"]`);
    if (c) { c.classList.add("animate", "bump"); }
  }
  // Remplir d'un coup toutes les cases vides avec une personne.
  function fillEmpty(t, who) {
    const stroke = [];
    for (const d of days) {
      const day = S.iso(d);
      const sd = S.schoolDay(day);
      if (!sd.school && !(sd.wednesday && sd.on)) continue;
      for (const kind of S.kindsOf(day)) {
        if (S.slotOf(day, kind)) continue;
        stroke.push({ day, kind, before: { time: null, t: null }, at: Date.now() });
        S.assign(day, kind, defaultTime(day, kind), t);
      }
    }
    if (!stroke.length) { toast("Aucune case vide à remplir"); return; }
    stroke.desc = `${stroke.length} case${stroke.length > 1 ? "s" : ""} remplie${stroke.length > 1 ? "s" : ""} avec ${who}`;
    undo.push(stroke);
    drawGrid(); drawStatus(); drawDock();
  }
  root.querySelector('[data-fill="me"]').onclick = () => fillEmpty({ member: S.meId() }, "moi");
  root.querySelector('[data-fill="other"]')?.addEventListener("click", () => fillEmpty({ member: other.user_id }, other.display_name));

  // Une case ouvre un choix explicite : rien ne change tant qu'une personne ou une heure n'est pas touchée.
  function openChooser(day, kind) {
    const wed = S.parseISO(day).getDay() === 3;
    let time = (S.slotOf(day, kind)?.time || defaultTime(day, kind)).slice(0, 5);
    const presets = kind === "matin" ? ["08:00", "08:30", "09:00"] : wed ? ["12:00", "17:00", "18:00"] : EVENING;
    const sh = openSheet({ className: "u-school", title: `${fmt.jourCap(S.parseISO(day))} ${S.parseISO(day).getDate()}, ${S.kindLabel(day, kind).toLowerCase()}`, body: el(html`<div></div>`) });
    const draw = () => {
      const slot = S.slotOf(day, kind);
      const cur = snapshot(day, kind).t;
      const opts = [
        { t: { member: S.meId() }, label: "Moi", cls: S.colorOf(S.meId()) },
        ...(other ? [{ t: { member: other.user_id }, label: other.display_name, cls: S.colorOf(other.user_id) }] : []),
        ...S.helpers().map((h) => ({ t: { helper: h.id }, label: h.name, cls: "t" })),
        { t: { tbd: true }, label: "À trouver", cls: "tbd" },
      ];
      const body = el(html`<div>
        <p class="label" style="margin-top:0">Qui s'en occupe</p>
        <div class="who-grid">${opts.map((o, i) => html`<button type="button" class="who-btn ${o.cls}" data-o="${i}" aria-pressed="${same(slot, o.t)}"><span>${o.label}</span>${same(slot, o.t) ? ic("check", "sm") : ""}</button>`)}
          <button type="button" class="who-btn add" data-addh>${ic("plus", "sm")}<span>Ajouter un tiers</span></button></div>
        ${S.helpers().length ? html`<button type="button" class="btn ghost small" data-mgh style="margin-top:6px">${ic("trash", "xs")} Gérer les tiers</button>` : ""}
        ${html`<p class="label">Heure</p>
        <div class="chips">${presets.map((t) => html`<button type="button" class="chip" data-t="${t}" aria-pressed="${t === time}">${fmt.heure(t)}</button>`)}</div>
        <div class="field" style="margin-top:12px"><label for="ct">Autre heure</label><input class="input" id="ct" type="time" step="300" value="${time}"></div>`}
        <div class="stack" style="margin-top:20px">
          ${slot ? html`<button type="button" class="btn secondary block danger-soft" data-rm>Retirer ce créneau</button>` : ""}
          <button type="button" class="btn ghost block" data-more>Détails, échange et appel</button>
        </div>
      </div>`);
      sh.body.replaceChildren(body);
      body.querySelectorAll("[data-o]").forEach((b) => b.onclick = () => { const o = opts[Number(b.dataset.o)]; sh.close(); change(day, kind, time, o.t); });
      body.querySelector("[data-mgh]")?.addEventListener("click", () => openManageHelpers(() => draw()));
      body.querySelector("[data-addh]").onclick = () => openHelperSheet((h) => { sh.close(); change(day, kind, time, { helper: h.id }); });
      const setTime = (v) => {
        v = (v || "").slice(0, 5);
        if (!/^[0-2][0-9]:[0-5][0-9]$/.test(v)) return;
        time = v;
        if (S.slotOf(day, kind)) { sh.close(); change(day, kind, v, snapshot(day, kind).t); } else draw();
      };
      body.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => setTime(b.dataset.t));
      const ct = body.querySelector("#ct");
      let tm = null;
      ct?.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(() => setTime(ct.value), 900); });
      ct?.addEventListener("change", () => { clearTimeout(tm); setTime(ct.value); });
      body.querySelector("[data-rm]")?.addEventListener("click", () => { sh.close(); change(day, kind, time, null); });
      body.querySelector("[data-more]").onclick = () => { sh.close(); openSlot(day, kind); };
    };
    draw();
  }
  grid.addEventListener("click", (e) => {
    const c = e.target.closest(".cell");
    if (c) openChooser(c.dataset.day, c.dataset.kind);
  });

  function doUndo() {
    const st = undo.pop();
    if (!st) return;
    for (const c of st.slice().reverse()) {
      const cur = S.slotOf(c.day, c.kind);
      if (cur && cur.updated_by && cur.updated_by !== S.meId() && new Date(cur.updated_at).getTime() > c.at) continue; // modifié par l'autre entre-temps
      S.assign(c.day, c.kind, c.before.time || defaultTime(c.day, c.kind), c.before.t);
    }
    drawGrid(); drawStatus(); drawDock();
  }

  /* ---------- Reprendre la semaine passée ---------- */
  root.querySelector("[data-reprise]").onclick = async () => {
    if (reprise) {
      clearTimeout(reprise.timer);
      for (const c of reprise.cells) S.assign(c.day, c.kind, defaultTime(c.day, c.kind), null);
      reprise = null; drawGrid(); drawStatus();
      return;
    }
    const cells = [];
    const skipped = [];
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    days.forEach((d, row) => {
      const day = S.iso(d);
      const sd = S.schoolDay(day);
      if (!sd.school && !(sd.wednesday && sd.on)) return;
      ["matin", "soir"].forEach((kind, col) => {
        if (S.slotOf(day, kind)) return;
        const prevDay = S.iso(S.addDays(d, -7));
        const p = S.slotOf(prevDay, kind);
        if (!p) { if (sd.school && !S.schoolDay(prevDay).school) skipped.push(fmt.jour(d)); return; }
        const t = p.member_id ? { member: p.member_id } : p.helper_id ? { helper: p.helper_id } : p.tbd ? { tbd: true } : null;
        if (!t) return;
        cells.push({ day, kind, time: p.time, t, delay: reduce ? 0 : (row + col) * 35 });
      });
    });
    if (!cells.length) { toast("Rien à reprendre : les créneaux vides n'existaient pas la semaine passée"); return; }
    const st = [];
    for (const c of cells) {
      st.push({ day: c.day, kind: c.kind, before: { time: null, t: null }, at: Date.now() });
      setTimeout(() => {
        S.assign(c.day, c.kind, c.time, c.t);
        const btn = grid.querySelector(`.cell[data-day="${c.day}"][data-kind="${c.kind}"]`);
        if (btn) {
          const fresh = el(cellHtml(c.day, c.kind, c.kind === "matin" ? "Matin" : "Soir"));
          fresh.classList.add("animate");
          btn.replaceWith(fresh);
        }
        drawStatus();
      }, c.delay);
    }
    undo.push(Object.assign(st, { desc: "Reprise de la semaine passée" })); drawDock();
    const uniq = [...new Set(skipped)];
    root.querySelector(".info").textContent = uniq.length ? `${uniq.map((j) => j.charAt(0).toUpperCase() + j.slice(1)).join(", ")} : pas d'école la semaine passée, il reste à définir.` : "";
    reprise = { cells, timer: setTimeout(() => { reprise = null; drawStatus(); }, 6000) };
    setTimeout(drawStatus, 500);
  };

  /* ---------- Célébration ---------- */
  function celebrate() {
    const n = Number(localStorage.getItem("tandem-celebrations") || 0);
    localStorage.setItem("tandem-celebrations", String(n + 1));
    if (n < 4 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      grid.querySelectorAll(".rowh").forEach((r, i) => setTimeout(() => { r.classList.remove("lift"); void r.offsetWidth; r.classList.add("lift"); }, 120 + i * 30));
    }
    const foot = el(html`<div><button class="btn primary block" type="button">Terminer</button></div>`);
    foot.querySelector("button").onclick = () => { sheet.close(); setTimeout(() => maybeInviteNotifications("week-done"), 400); };
    sheet.foot.hidden = false;
    sheet.foot.replaceChildren(foot);
  }

  // Mises à jour venues de l'autre téléphone : on redessine en signalant les cellules changées.
  let lastSnap = JSON.stringify(days.map((d) => ["matin", "soir"].map((k) => snapshot(S.iso(d), k))));
  const off = S.onChange((why) => {
    if (why !== "data") return;
    const snap = JSON.stringify(days.map((d) => ["matin", "soir"].map((k) => snapshot(S.iso(d), k))));
    if (snap === lastSnap) return;
    const before = JSON.parse(lastSnap);
    lastSnap = snap;
    drawGrid(); drawStatus();
    const after = JSON.parse(snap);
    days.forEach((d, i) => ["matin", "soir"].forEach((k, j) => {
      if (JSON.stringify(before[i][j]) !== JSON.stringify(after[i][j])) {
        const s = S.slotOf(S.iso(d), k);
        if (s?.updated_by && s.updated_by !== S.meId()) grid.querySelector(`.cell[data-day="${S.iso(d)}"][data-kind="${k}"]`)?.classList.add("remote");
      }
    }));
  });

  drawGrid(); drawStatus(); drawDock();
  return sheet;
}
