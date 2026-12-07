// Ajout d'un tiers (sa sœur, la voisine, une baby-sitter) sans passer par un développeur.
import { api } from "../api.js";
import * as S from "../store.js";
import { el, html, openSheet, toast } from "../ui.js";

export function openHelperSheet(onAdded) {
  const body = el(html`<form novalidate>
    <div class="field"><label for="hn">Nom</label><input class="input" id="hn" maxlength="14" autocomplete="off" placeholder="La voisine" enterkeyhint="next" required></div>
    <div class="field" style="margin-top:14px"><label for="hr">Lien (facultatif)</label><input class="input" id="hr" maxlength="30" autocomplete="off" placeholder="Voisine du dessous" enterkeyhint="done"></div>
    <p class="t-note c2" style="margin:10px 4px 0">Un nom court s'affiche mieux dans la grille. Les tiers n'ont pas de compte et ne voient rien.</p>
    <button class="btn primary block" type="submit" style="margin-top:18px">Ajouter</button>
  </form>`);
  const s = openSheet({ title: "Nouveau tiers", body, focus: "#hn" });
  body.onsubmit = async (e) => {
    e.preventDefault();
    const name = body.querySelector("#hn").value.trim();
    if (!name) return;
    const relation = body.querySelector("#hr").value.trim() || null;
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
