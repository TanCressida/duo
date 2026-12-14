// Types d'entrées du carnet : cinq types de base et des types personnalisés propres au foyer.
// Une entrée personnalisée est stockée avec kind = "perso" et son libellé dans kind_label.
import { api } from "./api.js";
import * as S from "./store.js";
import { bindAddField } from "./addField.js";
import { el, html, ic, openSheet, toast } from "./ui.js";

export const KINDS = {
  mot: { label: "Mot à signer", icon: "pen" },
  sortie: { label: "Sortie scolaire", icon: "bus" },
  argent: { label: "Argent à donner", icon: "euro" },
  rdv: { label: "RDV médical", icon: "stetho" },
  achat: { label: "Achat à réaliser", icon: "basket" },
};
export const PERSO = { label: "Autre", icon: "dots" };

// Libellé et icône d'une entrée, quel que soit son type.
export const kindInfo = (e) => (e?.kind === "perso" ? { label: e.kind_label || PERSO.label, icon: PERSO.icon } : KINDS[e?.kind] || KINDS.mot);

const clean = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 30);
const key = (v) => clean(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Types personnalisés enregistrés : [{ id, label }]
export const customTypes = () => (Array.isArray(S.D()?.household?.carnet_types) ? S.D().household.carnet_types : []);

async function saveCustom(list) {
  const hh = S.D().household;
  await S.write(() => api.update("households", { id: hh.id }, { carnet_types: list }), (D) => { D.household.carnet_types = list; });
}

// Ajoute un type s'il n'existe pas déjà (types de base compris). Renvoie son libellé, ou null.
export async function addCustomType(label) {
  const l = clean(label);
  if (!l) return null;
  const twin = [...Object.values(KINDS).map((k) => k.label), ...customTypes().map((t) => t.label)].find((x) => key(x) === key(l));
  if (twin) return twin;
  await saveCustom([...customTypes(), { id: "t" + Date.now().toString(36), label: l }]);
  return l;
}

// Feuille de gestion : ajouter un type, retirer un type enregistré (les entrées existantes gardent leur libellé).
export function openTypesSheet(onChange) {
  const sh = openSheet({ className: "u-carnet", title: "Types du carnet", body: el(html`<div></div>`) });
  const draw = () => {
    const list = customTypes();
    const body = el(html`<div>
      <p class="label" style="margin-top:0">Types de base</p>
      <div class="chips">${Object.values(KINDS).map((k) => html`<span class="chip" aria-disabled="true">${ic(k.icon, "xs")} ${k.label}</span>`)}</div>
      <p class="label">Vos types</p>
      ${list.length ? html`<ul style="list-style:none;margin:0;padding:0">${list.map((t) => html`<li style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--inset)"><span style="flex:1">${t.label}</span><button type="button" class="btn ghost small danger-soft" data-rm="${t.id}" aria-label="Retirer ${t.label}">${ic("trash", "sm")}</button></li>`)}</ul>` : html`<p class="c2" style="margin:0">Aucun type personnalisé.</p>`}
      <form novalidate class="add-row" style="margin-top:16px"><div class="field" style="flex:1"><label for="tn">Nouveau type</label><input class="input" id="tn" name="tn" maxlength="30" autocomplete="off" placeholder="Anniversaire, Cantine" enterkeyhint="done"></div>
        <button class="btn primary" type="submit" aria-label="Ajouter">${ic("plus")}</button></form>
      <p class="t-note c2" style="margin:12px 4px 0">Retirer un type ne modifie pas les entrées déjà créées.</p>
    </div>`);
    sh.body.replaceChildren(body);
    body.querySelectorAll("[data-rm]").forEach((b) => b.onclick = async () => { await saveCustom(customTypes().filter((t) => t.id !== b.dataset.rm)); draw(); onChange && onChange(); });
    bindAddField(body.querySelector("form"), { label: "Ajouter le type" });
    body.querySelector("form").onsubmit = async (ev) => {
      ev.preventDefault();
      const v = body.querySelector("#tn").value;
      if (!clean(v)) return;
      const had = customTypes().length;
      const l = await addCustomType(v);
      if (l && customTypes().length === had) toast(`${l} existe déjà`);
      draw(); onChange && onChange(l);
    };
  };
  draw();
  return sh;
}
