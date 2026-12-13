// Dictée vocale : reconnaissance du navigateur (Safari iPhone compris), en français, avec relance automatique après un silence.
const SR = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const speechSupported = () => !!SR;

const join = (base, add) => `${base ? base.replace(/\s+$/, "") + " " : ""}${add.trim()}`.trim();

/** onText(texte complet), onState("idle" | "listening"), onError("denied" | "nomic" | "net" | "unavailable"). */
export function createListener({ onText, onState, onError }) {
  let rec = null, want = false, base = "", latest = "", startedAt = 0, quick = 0;
  const finish = (err) => { want = false; rec = null; onState("idle"); if (err) onError(err); };
  function spawn() {
    rec = new SR();
    rec.lang = "fr-FR"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onstart = () => { startedAt = Date.now(); onState("listening"); };
    rec.onresult = (e) => {
      // Chaque segment est séparé par une espace : Safari iPhone ne la fournit pas.
      const parts = [];
      for (let i = 0; i < e.results.length; i++) { const w = e.results[i][0].transcript.trim(); if (w) parts.push(w); }
      const t = parts.join(" ");
      latest = join(base, t);
      onText(latest);
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") return finish("denied");
      if (e.error === "audio-capture") return finish("nomic");
      if (e.error === "network") return finish("net");
      finish("unavailable");
    };
    rec.onend = () => {
      if (!want) return finish();
      // Safari coupe après un silence : on repart, sauf si ça coupe tout de suite à répétition.
      quick = Date.now() - startedAt < 700 ? quick + 1 : 0;
      if (quick >= 3) return finish("unavailable");
      base = latest;
      try { spawn(); rec.start(); } catch { finish("unavailable"); }
    };
  }
  return {
    start(text = "") { if (!SR || want) return; base = text; latest = text; quick = 0; want = true; spawn(); try { rec.start(); } catch { finish("unavailable"); } },
    stop() { want = false; try { rec?.stop(); } catch { /* déjà arrêté */ } },
    get active() { return want; },
  };
}
