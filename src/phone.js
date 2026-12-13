// Numéros de téléphone : stockage en chiffres bruts, affichage par paires (06 12 34 56 78).
const NBSP = " ";

// Chiffres bruts, "+" initial conservé. 00 33 devient +33, +33 0 6 devient +33 6, 15 chiffres au plus.
export function phoneDigits(raw) {
  const s = String(raw ?? "").trim();
  let plus = s.startsWith("+");
  let d = s.replace(/\D/g, "");
  if (!plus && d.startsWith("00")) { plus = true; d = d.slice(2); }
  if (plus && d.startsWith("330")) d = "33" + d.slice(3);
  return (plus ? "+" : "") + d.slice(0, 15);
}

// sep : espace insécable par défaut (lecture seule), " " dans un champ de saisie.
export function formatPhone(raw, sep = NBSP) {
  const p = phoneDigits(raw);
  if (!p) return "";
  const pairs = (x) => (x.match(/\d{1,2}/g) || []).join(sep);
  if (!p.startsWith("+")) return pairs(p);
  const d = p.slice(1);
  if (!d) return "+";
  if (d.startsWith("33")) {
    const r = d.slice(2);
    return ["+33", r.slice(0, 1), pairs(r.slice(1))].filter(Boolean).join(sep);
  }
  const cl = /^[17]/.test(d) ? 1 : /^(2(?![07])|3[5789]|42|5[09]|6[789]|88|9[679])/.test(d) ? 3 : 2;
  return ["+" + d.slice(0, cl), (d.slice(cl).match(/\d{1,3}/g) || []).join(sep)].filter(Boolean).join(sep);
}

// Formate pendant la frappe sans déplacer le curseur au mauvais endroit.
export function bindPhoneInput(inp) {
  inp.value = formatPhone(inp.value, " ");
  inp._last = inp.value;
  inp.addEventListener("input", (e) => {
    let raw = inp.value;
    let caret = inp.selectionStart ?? raw.length;
    if (e.inputType === "deleteContentBackward" && phoneDigits(raw) === phoneDigits(inp._last || "")) {
      // Retour arrière sur une espace : on retire le chiffre qui précède.
      const before = raw.slice(0, caret).replace(/\s+$/, "");
      raw = before.slice(0, -1) + raw.slice(caret);
      caret = Math.max(0, before.length - 1);
    }
    const n = raw.slice(0, caret).replace(/[^\d+]/g, "").length;
    const out = formatPhone(raw, " ");
    let i = 0, seen = 0;
    while (i < out.length && seen < n) { if (/[\d+]/.test(out[i])) seen++; i++; }
    inp.value = out; inp._last = out;
    inp.setSelectionRange(i, i);
  });
}
