// Pastille « qui s'en occupe » : initiale ou photo, couleur du membre.
import { html } from "./ui.js";
import { avatarOf } from "./avatar.js";

export function pillHtml(w, extra = "", mini = "") {
  const av = w.kind === "member" ? avatarOf(w.id) : null;
  const inner = av?.img ? html`<img src="${av.img}" alt="">` : w.initial;
  return html`<span class="who ${w.color}" style="${av?.pillStyle || ""}${mini ? ";height:22px" : ""}"><span class="mini" style="${av?.style || ""}${mini}">${inner}</span><span class="nm">${w.name}</span>${extra}</span>`;
}

// Pastille « les deux » : les deux photos côte à côte, légèrement superposées, dans la même pastille que celle d'une seule personne.
export function duoPillHtml(a, b, mini = "") {
  const part = (w) => {
    const av = w.kind === "member" ? avatarOf(w.id) : null;
    const inner = av?.img ? html`<img src="${av.img}" alt="">` : w.initial;
    return html`<span class="mini ${w.color}" style="${av?.style || ""}${mini}">${inner}</span>`;
  };
  return html`<span class="who duo" style="${mini ? "height:22px" : ""}"><span class="duo-av" aria-hidden="true">${part(a)}${part(b)}</span><span class="nm">Les deux</span></span>`;
}
