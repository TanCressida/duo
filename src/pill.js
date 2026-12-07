// Pastille « qui s'en occupe » : initiale ou photo, couleur du membre.
import { html } from "./ui.js";
import { avatarOf } from "./avatar.js";

export function pillHtml(w, extra = "", mini = "") {
  const av = w.kind === "member" ? avatarOf(w.id) : null;
  const inner = av?.img ? html`<img src="${av.img}" alt="">` : w.initial;
  return html`<span class="who ${w.color}" style="${av?.pillStyle || ""}${mini ? ";height:22px" : ""}"><span class="mini" style="${av?.style || ""}${mini}">${inner}</span><span class="nm">${w.name}</span>${extra}</span>`;
}
