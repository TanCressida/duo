// Répartir la semaine « au pinceau » : choisir une personne, toucher les créneaux.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, ic, openSheet, fmt, toast, esc } from "../ui.js";
import { EVENING, defaultTime, openSlot } from "./slot.js";
import { maybeInviteNotifications } from "./notifs.js";
import { openHelperSheet } from "./helpers.js";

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
  const myColor = S.colorOf(S.meId());
  const other = S.other();
  let brush = { member: S.meId() };
  let lastHelper = S.helpers()[0]?.id || null;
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
      <div class="tools"><button class="btn secondary small" data-reprise>${ic("history", "sm")}<span>Reprendre la semaine passée</span></button></div>
      <p class="info t-note c2" aria-live="polite"></p>
    </div>
    <div class="fillspace"></div>
    <div class="grid-wrap"><div class="pgrid" role="group" aria-label="Créneaux de la semaine"></div></div>
    <div class="helper-row" hidden></div>
    <div class="palette" role="group" aria-label="Pinceau"></div>
    <p class="sr" aria-live="polite" data-live></p>
  </div>`);
  const grid = root.querySelector(".pgrid");
  const live = root.querySelector("[data-live]");

  const sheet = openSheet({
    title: `Semaine du ${fmt.date(mon)}`, full: true, body: root, className: "paint-sheet",
    onClose: () => { open = null; off(); },
  });
  sheet.body.style.padding = "0";
  sheet.body.style.overflow = "hidden";
  sheet.body.style.display = "flex";
  sheet.body.style.flexDirection = "column";
  open = sheet;

  /* ---------- Rendu ---------- */
  const days = [0, 1, 2, 3, 4].map((i) => S.addDays(mon, i));
  function cellTarget(slot) {
    const w = S.who(slot, { self: "Moi" });
    if (w.kind === "member") return { cls: "p-" + w.color, label: w.id === S.meId() ? "Moi" : w.name };
    if (w.kind === "helper") return { cls: "p-t", label: w.name };
    if (w.kind === "tbd") return { cls: "tbd", label: "À trouver" };
    return { cls: "empty", label: "" };
  }
  function cellHtml(day, kind, labelKind) {
    const slot = S.slotOf(day, kind);
    const t = cellTarget(slot);
    const time = slot?.time || defaultTime(day, kind);
    const pend = S.pendingSwapFor(day, kind);
    const showTime = true;
    const aria = `${fmt.jour(S.parseISO(day))}, ${labelKind} ${fmt.heure(time)}, ${t.label || "non attribué"}${pend ? ", à confirmer" : ""}`;
    return html`<button type="button" class="cell ${t.cls} ${pend ? "pend" : ""}" data-day="${day}" data-kind="${kind}" aria-label="${aria}">
      <span class="ink"></span>
      <span class="lbl">${t.label ? html`<span>${t.label}</span>` : html`<span class="t-cap">${labelKind}</span>`}${showTime && t.label ? html`<small class="time" data-time-edit>${fmt.heure(time)}</small>` : ""}</span>
    </button>`;
  }
  function openTimeSheet(day, kind) {
    const slot = S.slotOf(day, kind);
    if (!slot) return;
    const presets = kind === "matin" ? ["08:00", "08:30", "09:00"] : EVENING;
    const cur = (slot.time || defaultTime(day, kind)).slice(0, 5);
    const body = el(html`<div>
      <div class="chips">${presets.map((t) => html`<button type="button" class="chip" data-t="${t}" aria-pressed="${t === cur}">${fmt.heure(t)}</button>`)}</div>
      <div class="field" style="margin-top:16px"><label for="pt">Autre heure</label><input class="input" id="pt" type="time" step="300" value="${cur}"></div>
    </div>`);
    const foot = el(html`<div><button class="btn primary block" data-ok>Valider</button></div>`);
    const sh = openSheet({ title: `${fmt.jourCap(S.parseISO(day))} ${S.parseISO(day).getDate()}, ${kind === "matin" ? "heure du matin" : "heure du soir"}`, body, foot });
    const save = async (v) => {
      v = (v || "").slice(0, 5);
      if (!/^[0-2][0-9]:[0-5][0-9]$/.test(v)) return;
      const c = S.slotOf(day, kind);
      if (!c) return;
      const w = S.who(c);
      sh.close();
      await S.assign(day, kind, v, w.kind === "member" ? { member: w.id } : w.kind === "helper" ? { helper: w.id } : { tbd: true });
      drawGrid(); drawStatus();
    };
    body.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => save(b.dataset.t));
    foot.querySelector("[data-ok]").onclick = () => save(body.querySelector("#pt").value);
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
        if (sd.on) rows.push(html`${head}${cellHtml(day, "matin", "Aller")}${cellHtml(day, "soir", "Retour")}`);
        else rows.push(html`${head}<div class="wedrow"><span>${ic("ball", "xs")} Centre de loisirs</span><button class="btn ghost small" data-wed="${day}">Activer</button></div>`);
      } else if (!sd.school) {
        rows.push(html`${head}<div class="offrow">${ic(sd.type === "vacances" ? "suitcase" : "flag", "xs")} ${sd.label}</div>`);
      } else rows.push(html`${head}${cellHtml(day, "matin", "Matin")}${cellHtml(day, "soir", "Soir")}`);
    }
    grid.innerHTML = rows.map((r) => r.s).join("");
    grid.querySelectorAll("[data-wed]").forEach((b) => b.onclick = async () => {
      await S.write(() => api.upsert("day_overrides", { day: b.dataset.wed, wednesday_on: true }, "household_id,day"),
        (D) => { const o = D.overrides.find((x) => x.day === b.dataset.wed); o ? (o.wednesday_on = true) : D.overrides.push({ day: b.dataset.wed, wednesday_on: true, no_school: false }); });
      drawGrid();
    });
  }
  function drawStatus() {
    const st = S.weekStatus(mon);
    const ring = root.querySelector(".ring");
    const fg = ring.querySelector(".fg");
    const pct = st.total ? st.filled / st.total : 0;
    fg.style.strokeDashoffset = String(94.25 * (1 - pct));
    ring.querySelector("b").innerHTML = st.complete ? ic("check").s : `${st.filled}/${st.total}`;
    const tbd = days.flatMap((d) => ["matin", "soir"].map((k) => S.slotOf(S.iso(d), k))).filter((s) => s?.tbd).length;
    root.querySelector("[data-st]").textContent = !st.total ? "Pas d'école cette semaine" : st.complete ? "Semaine bouclée" : `${st.total - st.filled} créneau${st.total - st.filled > 1 ? "x" : ""} à répartir`;
    root.querySelector("[data-sub]").textContent = st.complete ? "Rien à faire jusqu'à lundi." : tbd ? `${tbd} à trouver, pense aux tiers.` : "Touche un créneau pour le remplir ou le retirer, touche l'heure pour la changer.";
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
  function drawPalette() {
    const pal = root.querySelector(".palette");
    const hel = lastHelper && S.helperById(lastHelper);
    const isSel = (b) => JSON.stringify(b) === JSON.stringify(brush);
    pal.innerHTML = html`
      <button class="brush ${myColor}" aria-pressed="${isSel({ member: S.meId() })}" data-b='${JSON.stringify({ member: S.meId() })}'><span>Moi</span></button>
      ${other ? html`<button class="brush ${S.colorOf(other.user_id)}" aria-pressed="${isSel({ member: other.user_id })}" data-b='${JSON.stringify({ member: other.user_id })}'><span>${other.display_name}</span></button>` : ""}
      <button class="brush t" aria-pressed="${!!brush.helper}" data-tiers aria-label="Tiers${hel ? " : " + hel.name : ""}"><span>${hel ? hel.name : "Tiers"}</span>${hel ? "" : html`<small>Ajouter</small>`}</button>
      <button class="brush tool tbd" aria-pressed="${!!brush.tbd}" aria-label="À trouver" data-b='${JSON.stringify({ tbd: true })}'><span>?</span><small>À trouver</small></button>
      <button class="brush tool" aria-pressed="${!!brush.erase}" aria-label="Gomme" data-b='${JSON.stringify({ erase: true })}'>${ic("eraser", "sm")}<small>Gomme</small></button>
`.s;
    pal.insertAdjacentHTML("beforeend", html`<button class="brush tool" aria-label="Annuler le dernier geste" data-undo ${undo.length ? "" : "disabled"} style="${undo.length ? "" : "opacity:.4"}">${ic("undo", "sm")}<small>Annuler</small></button>`.s);
    pal.querySelectorAll("[data-b]").forEach((b) => b.onclick = () => { brush = JSON.parse(b.dataset.b); drawPalette(); drawHelpers(); });
    pal.querySelector("[data-tiers]").onclick = () => {
      if (!S.helpers().length) { addHelper(); return; }
      brush = { helper: lastHelper || S.helpers()[0].id };
      lastHelper = brush.helper;
      drawPalette(); drawHelpers();
    };
    root.querySelector("[data-undo]").onclick = () => doUndo();
  }
  function drawHelpers() {
    const row = root.querySelector(".helper-row");
    row.hidden = !brush.helper;
    if (!brush.helper) return;
    row.innerHTML = html`${S.helpers().map((h) => html`<button class="chip p-t" aria-pressed="${h.id === brush.helper}" data-h="${h.id}">${h.name}</button>`)}<button class="chip" data-add>${ic("plus", "xs")} Ajouter</button>`.s;
    row.querySelectorAll("[data-h]").forEach((b) => b.onclick = () => { brush = { helper: b.dataset.h }; lastHelper = b.dataset.h; drawPalette(); drawHelpers(); });
    row.querySelector("[data-add]").onclick = addHelper;
  }
  function addHelper() {
    openHelperSheet((h) => { brush = { helper: h.id }; lastHelper = h.id; drawPalette(); drawHelpers(); });
  }

  /* ---------- Peinture ---------- */
  const targetOf = (b) => (b.member ? { member: b.member } : b.helper ? { helper: b.helper } : b.tbd ? { tbd: true } : null);
  const same = (slot, t) => {
    if (!slot || !t) return false;
    return (t.member && slot.member_id === t.member) || (t.helper && slot.helper_id === t.helper) || (t.tbd && slot.tbd);
  };
  function snapshot(day, kind) {
    const s = S.slotOf(day, kind);
    return s ? { time: s.time, t: s.member_id ? { member: s.member_id } : s.helper_id ? { helper: s.helper_id } : s.tbd ? { tbd: true } : null } : { time: null, t: null };
  }
  function paintCell(btn, ev, stroke, { cycle = false } = {}) {
    const { day, kind } = btn.dataset;
    const slot = S.slotOf(day, kind);
    const t = brush.erase ? null : targetOf(brush);
    let time = slot?.time || defaultTime(day, kind);
    const wed = S.parseISO(day).getDay() === 3;
    if (t && same(slot, t)) {
      // Même personne déjà posée : un tap ailleurs que sur l'heure la retire.
      stroke.push({ day, kind, before: snapshot(day, kind), at: Date.now() });
      S.assign(day, kind, time, null);
      const empty = el(cellHtml(day, kind, kind === "matin" ? (wed ? "Aller" : "Matin") : wed ? "Retour" : "Soir"));
      empty.style.cssText = btn.style.cssText;
      empty.classList.add("animate", "bump");
      btn.replaceWith(empty);
      drawStatus();
      return;
    }
    if (!t && !slot) return;
    stroke.push({ day, kind, before: snapshot(day, kind), at: Date.now() });
    if (ev) {
      const r = btn.getBoundingClientRect();
      btn.style.setProperty("--x", `${ev.clientX - r.left}px`);
      btn.style.setProperty("--y", `${ev.clientY - r.top}px`);
    }
    S.assign(day, kind, time, t);
    const fresh = el(cellHtml(day, kind, kind === "matin" ? (wed ? "Aller" : "Matin") : wed ? "Retour" : "Soir"));
    fresh.style.cssText = btn.style.cssText;
    fresh.classList.add("animate", "bump");
    btn.replaceWith(fresh);
    drawStatus();
  }

  // Gestes : un tap remplit une case, un appui long ouvre le détail. Aucun glisser ne peint.
  let start = null, longT = null, moved = false;
  const cellAt = (x, y) => {
    const e = document.elementFromPoint(x, y);
    return e && e.closest && e.closest(".cell");
  };
  grid.addEventListener("contextmenu", (e) => e.preventDefault());
  grid.addEventListener("pointerdown", (e) => {
    const c = e.target.closest(".cell");
    if (!c) return;
    moved = false;
    start = { x: e.clientX, y: e.clientY, cell: c };
    longT = setTimeout(() => { if (!moved && start) { const { day, kind } = c.dataset; start = null; openSlot(day, kind); } }, 480);
  });
  grid.addEventListener("pointermove", (e) => {
    if (!start || moved) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) { moved = true; clearTimeout(longT); }
  });
  const finish = (e) => {
    clearTimeout(longT);
    const st = start; start = null;
    if (!st || moved || e.type !== "pointerup") return;
    const c = cellAt(e.clientX, e.clientY) || st.cell;
    if (!c) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if (hit?.closest?.("[data-time-edit]") && S.slotOf(c.dataset.day, c.dataset.kind)) { openTimeSheet(c.dataset.day, c.dataset.kind); return; }
    const stroke = [];
    paintCell(c, e, stroke, { cycle: true });
    if (stroke.length) { undo.push(stroke); if (undo.length > 20) undo.shift(); drawPalette(); drawStatus(); }
    if (brush.erase && stroke.length) { brush = { member: S.meId() }; drawPalette(); drawHelpers(); }
  };
  grid.addEventListener("pointerup", finish);
  grid.addEventListener("pointercancel", finish);
  // Accessibilité clavier et VoiceOver : activation simple.
  grid.addEventListener("keydown", (e) => {
    const c = e.target.closest(".cell");
    if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); const st = []; paintCell(c, null, st, { cycle: true }); if (st.length) undo.push(st); }
  });

  function doUndo() {
    const st = undo.pop();
    if (!st) return;
    for (const c of st.slice().reverse()) {
      const cur = S.slotOf(c.day, c.kind);
      if (cur && cur.updated_by && cur.updated_by !== S.meId() && new Date(cur.updated_at).getTime() > c.at) continue; // modifié par l'autre entre-temps
      S.assign(c.day, c.kind, c.before.time || defaultTime(c.day, c.kind), c.before.t);
    }
    drawGrid(); drawStatus(); drawPalette();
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
    undo.push(st); drawPalette();
    const uniq = [...new Set(skipped)];
    root.querySelector(".info").textContent = uniq.length ? `${uniq.map((j) => j.charAt(0).toUpperCase() + j.slice(1)).join(", ")} : pas d'école la semaine passée, il reste à répartir.` : "";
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
    if (stroke) return;
    drawGrid(); drawStatus();
    const after = JSON.parse(snap);
    days.forEach((d, i) => ["matin", "soir"].forEach((k, j) => {
      if (JSON.stringify(before[i][j]) !== JSON.stringify(after[i][j])) {
        const s = S.slotOf(S.iso(d), k);
        if (s?.updated_by && s.updated_by !== S.meId()) grid.querySelector(`.cell[data-day="${S.iso(d)}"][data-kind="${k}"]`)?.classList.add("remote");
      }
    }));
  });

  drawGrid(); drawStatus(); drawPalette(); drawHelpers();
  return sheet;
}
