// Ajout d'un tiers (sa sœur, la voisine, une baby-sitter) sans passer par un développeur.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, openSheet, toast, confirmSheet } from "../ui.js";
import { ic } from "../ui.js";

const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function openHelperSheet(onAdded) {
  const body = el(html`<form novalidate>
    <div class="field"><label for="hn">Nom</label><input class="input" id="hn" maxlength="20" autocomplete="off" placeholder="La voisine" enterkeyhint="next" required></div>
    <div class="field" style="margin-top:14px"><label for="hr">Lien (facultatif)</label><input class="input" id="hr" maxlength="30" autocomplete="off" placeholder="Voisine du dessous" enterkeyhint="done"></div>
    <p class="t-note c2" style="margin:10px 4px 0">Un nom court s'affiche mieux dans la grille. Les tiers n'ont pas de compte et ne voient rien.</p>
    <button class="btn primary block" type="submit" style="margin-top:18px">Ajouter</button>
  </form>`);
  const s = openSheet({ title: "Nouveau tiers", body });
  body.onsubmit = async (e) => {
    e.preventDefault();
    const name = body.querySelector("#hn").value.trim();
    if (!name) return;
    const relation = body.querySelector("#hr").value.trim() || null;
    // Pas de doublon : un nom déjà enregistré (même archivé) est réutilisé.
    const twin = (S.D().helpers || []).find((x) => norm(x.name) === norm(name));
    if (twin) {
      if (twin.archived) await S.write(() => api.update("helpers", { id: twin.id }, { archived: false }), () => { twin.archived = false; });
      toast(`${twin.name} existe déjà`);
      s.close();
      onAdded && onAdded(twin);
      return;
    }
    const r = await S.write(() => api.insert("helpers", { name, relation }));
    const h = r?.[0];
    if (h) {
      if (!S.D().helpers.find((x) => x.id === h.id)) S.D().helpers.push(h);
      toast(`${name} ajouté aux tiers`);
      s.close();
      onAdded && onAdded(h);
    }
  };
  return s;
}

// Retrait d'un tiers enregistré : il est archivé, donc il disparaît des choix
// mais les créneaux passés qui le citent gardent son nom.
export function openManageHelpers(onDone) {
  const sh = openSheet({ title: "Gérer les tiers", body: el(html`<div></div>`) });
  const draw = () => {
    const list = S.helpers();
    const body = el(html`<div>
      ${list.length ? html`<ul class="mh-list" style="list-style:none;margin:0;padding:0">${list.map((h) => html`<li class="mh-row" style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--inset)"><span style="flex:1;min-width:0"><b>${h.name}</b>${h.relation ? html`<br><small class="c2">${h.relation}</small>` : ""}</span><button type="button" class="btn ghost small danger-soft" data-rm="${h.id}" aria-label="Retirer ${h.name}">${ic("trash", "sm")}</button></li>`)}</ul>`
        : html`<p class="c2">Aucun tiers enregistré.</p>`}
      <p class="t-note c2" style="margin:12px 4px 0">Retirer un tiers ne modifie pas les créneaux déjà posés.</p>
    </div>`);
    sh.body.replaceChildren(body);
    body.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => {
      const h = S.helperById(b.dataset.rm);
      if (!h) return;
      confirmSheet({ title: `Retirer ${h.name} ?`, text: "Il ne sera plus proposé dans les choix.", ok: "Retirer", danger: true }).then(async (ok) => {
        if (!ok) return;
        await S.write(() => api.update("helpers", { id: h.id }, { archived: true }), () => { h.archived = true; });
        toast(`${h.name} retiré des tiers`);
        draw();
        onDone && onDone(h);
      });
    });
  };
  draw();
  return sh;
}
