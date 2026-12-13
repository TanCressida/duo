// Champ d'ajout commun (Courses, Frigo) : le + reste grisé tant que rien n'est saisi.
// aria-disabled plutôt que disabled : le bouton reste atteignable au lecteur d'écran et un appui renvoie au champ.
export function bindAddField(form, { label = "Ajouter" } = {}) {
  const input = form.querySelector("input[name]");
  const btn = form.querySelector(".btn.primary");
  const live = form.querySelector("[data-added]");
  form.classList.add("add-plus");
  const sync = () => {
    const v = input.value.trim();
    form.classList.toggle("has-text", !!v);
    btn.setAttribute("aria-disabled", v ? "false" : "true");
    btn.setAttribute("aria-label", v ? `${label} ${v.length > 40 ? v.slice(0, 40) + ", etc." : v}` : label);
  };
  input.addEventListener("input", sync);
  btn.addEventListener("click", (e) => { if (!input.value.trim()) { e.preventDefault(); input.focus(); } });
  form.addEventListener("submit", () => {
    const v = input.value.trim();
    if (v && live) { live.textContent = ""; setTimeout(() => { live.textContent = `${v} ajouté`; }, 30); }
    queueMicrotask(sync);
  });
  sync();
  return sync;
}
