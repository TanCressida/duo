// Idées de recettes (frigo et placard) et idées de soirées à deux. La clé de l'API Anthropic reste dans app_secrets (anthropic_key).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const MODEL = "claude-haiku-5-5";
const FALLBACK_MODEL = "claude-sonnet-5-5";
const DAILY_LIMIT = 20;
const TIMEOUT_MS = 45_000;

async function secret(key: string) {
  const { data } = await admin.from("app_secrets").select("value").eq("key", key).maybeSingle();
  return (data?.value as string) || "";
}
const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v : []).map((x) => str(x, max)).filter(Boolean).slice(0, n);
// Un seul emoji de plat, ou rien.
const oneEmoji = (v: unknown) => { const m = String(v ?? "").match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?)*/u); return m ? m[0] : ""; };

// Appel à l'API Anthropic : délai maximal, un essai de repli sur un autre modèle, journal détaillé. Renvoie le texte ou une erreur lisible.
async function claude(apiKey: string, label: string, system: string, content: unknown, maxTokens: number): Promise<{ text?: string; err?: string }> {
  for (const model of [MODEL, FALLBACK_MODEL]) {
    const t0 = Date.now();
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content }] }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const raw = await r.text();
      console.log(`[${label}] ${model} -> ${r.status} en ${Date.now() - t0} ms`);
      if (r.ok) {
        const out = JSON.parse(raw);
        return { text: (out.content ?? []).map((c: { text?: string }) => c.text ?? "").join("") };
      }
      console.error(`[${label}] ${model} erreur`, r.status, raw.slice(0, 400));
      if (r.status === 401 || r.status === 403) return { err: `anthropic_${r.status}` };
    } catch (e) {
      console.error(`[${label}] ${model} exception après ${Date.now() - t0} ms`, String(e));
    }
  }
  return { err: "upstream" };
}

const OFF = "Garde-fou : tu n'es conçu que pour la cuisine, le frigo et les repas. Si l'envie du moment demande autre chose (question générale, culture, code, météo, conseil perso, etc.), " +
  'ne propose rien et réponds uniquement {"off_topic":true,"message":"<une seule phrase courte, drôle et bienveillante en français, sans emoji, qui dit que tu es fait pour le frigo et les casseroles et pas pour ça>"}. ';
const OFF_DATE = "Garde-fou : tu n'es conçu que pour les idées de soirées à deux et de sorties. Si l'envie du moment demande autre chose (question générale, cuisine du quotidien, code, météo, etc.), " +
  'ne propose rien et réponds uniquement {"off_topic":true,"message":"<une seule phrase courte, drôle et bienveillante en français, sans emoji, qui dit que tu es fait pour organiser des soirées et pas pour ça>"}. ';
const offTopic = (p: { off_topic?: unknown; message?: unknown }) =>
  p.off_topic === true ? json({ off_topic: true, message: str(p.message, 200) || "Moi, je suis fait pour le frigo et les casseroles, pas pour ça." }) : null;

const DATE_SYSTEM = OFF_DATE + "Tu proposes des idées de soirées à deux pour un couple de trentenaires actifs qui vivent en région parisienne et dont l'enfant est gardé. " +
  "Règles : 5 idées au plus, variées (calme, festive, active, gourmande, à la maison), réalisables en une soirée, avec un fil conducteur concret. " +
  "Ne jamais inventer un établissement, un spectacle ou un horaire précis : décris un format (ex. bar à cocktails sans réservation, atelier de poterie, film en VO suivi d'un dîner tardif). " +
  "Si une envie de la liste convient, réutilise-la telle quelle et mets from_wish à true. Ton chaleureux, direct, en français, sans emoji. " +
  'Réponds uniquement par un objet JSON valide : {"ideas":[{"title":"","mood":"","plan":"","duration":"","budget":"","from_wish":false}]}';

async function dateIdeas(household: string, apiKey: string, body: Record<string, unknown>) {
  const day = new Date().toISOString().slice(0, 10);
  const { count } = await admin.from("notif_log").select("key", { count: "exact", head: true }).like("key", `date:${household}:${day}:%`);
  if ((count ?? 0) >= DAILY_LIMIT) return json({ error: "limit" }, 429);
  await admin.from("notif_log").insert({ key: `date:${household}:${day}:${crypto.randomUUID()}` });
  const { data: wishes } = await admin.from("wishes").select("title, kind").eq("household_id", household).is("done_on", null).order("created_at", { ascending: false }).limit(25);
  const when = str(body.when, 40), wish = str(body.wish, 80);
  const user = `${when ? `Soirée prévue : ${when}.\n` : ""}${wish ? `Envie du moment : ${wish}.\n` : ""}Envies déjà notées par le couple :\n${(wishes ?? []).map((w) => `- ${w.title} (${w.kind})`).join("\n") || "(aucune)"}\n\nPropose jusqu'à 5 idées.`;
  const res = await claude(apiKey, "date", DATE_SYSTEM, user, 1600);
  if (res.err) return json({ error: res.err }, 502);
  const m = res.text!.match(/\{[\s\S]*\}/);
  let parsed: { ideas?: unknown[]; off_topic?: unknown; message?: unknown } = {};
  try { parsed = JSON.parse(m ? m[0] : "{}"); } catch { console.error("[date] JSON illisible", res.text!.slice(0, 300)); return json({ error: "format" }, 502); }
  { const o = offTopic(parsed); if (o) return o; }
  const ideas = (Array.isArray(parsed.ideas) ? parsed.ideas : []).slice(0, 5).map((x) => {
    const o = x as Record<string, unknown>;
    return { title: str(o.title, 90), mood: str(o.mood, 30), plan: str(o.plan, 260), duration: str(o.duration, 30), budget: str(o.budget, 30), from_wish: o.from_wish === true };
  }).filter((x) => x.title && x.plan);
  if (!ideas.length) return json({ error: "format" }, 502);
  return json({ ideas });
}

const SCAN_LIMIT = 40;
const SCAN_SYSTEM = "Tu lis des photos de produits alimentaires (emballage, étiquette, rayon du frigo, ticket de caisse) pour remplir un stock de cuisine. " +
  "Pour chaque produit visible et identifiable, donne son nom court en français (ex. Yaourts nature, Jambon blanc), la quantité si elle est lisible, et la date limite si elle est imprimée " +
  "(mentions « À consommer jusqu'au », « DLC », « À consommer de préférence avant », « DDM », « Use by », « Best before »). " +
  "Convertis la date en AAAA-MM-JJ. Si l'année n'a que 2 chiffres, ajoute 2000. Si seul mois et année sont imprimés, prends le dernier jour du mois. " +
  "Ne devine jamais une date : si elle n'est pas lisible ou absente, mets null. N'invente aucun produit. Sur un ticket de caisse, liste les denrées alimentaires seulement, avec expires_on à null. " +
  "Au plus 12 produits. Réponds uniquement par un objet JSON valide : " +
  '{"items":[{"name":"","qty":null,"expires_on":null}]}';

async function scan(household: string, apiKey: string, body: Record<string, unknown>) {
  const image = String(body.image ?? "");
  const m0 = image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m0 || m0[1].length > 1_800_000) return json({ error: "image" }, 422);
  const day = new Date().toISOString().slice(0, 10);
  const { count } = await admin.from("notif_log").select("key", { count: "exact", head: true }).like("key", `scan:${household}:${day}:%`);
  if ((count ?? 0) >= SCAN_LIMIT) return json({ error: "limit" }, 429);
  await admin.from("notif_log").insert({ key: `scan:${household}:${day}:${crypto.randomUUID()}` });
  const res = await claude(apiKey, "scan", SCAN_SYSTEM, [
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: m0[1] } },
    { type: "text", text: `Nous sommes le ${day}. Lis cette photo.` },
  ], 1200);
  if (res.err) return json({ error: res.err }, 502);
  const m = res.text!.match(/\{[\s\S]*\}/);
  let parsed: { items?: unknown[] } = {};
  try { parsed = JSON.parse(m ? m[0] : "{}"); } catch { return json({ error: "format" }, 502); }
  const items = (Array.isArray(parsed.items) ? parsed.items : []).slice(0, 12).map((x) => {
    const o = x as Record<string, unknown>;
    const d = str(o.expires_on, 10);
    return { name: str(o.name, 60), qty: str(o.qty, 20) || null, expires_on: /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d) ? d : null };
  }).filter((x) => x.name);
  return json({ items });
}

const CARD_LIMIT = 15;
const CARD_SYSTEM = "Tu lis une carte recette (photo d'une carte HelloFresh ou d'un livre) ou un texte de recette, pour la ranger dans un carnet de cuisine familial. " +
  "Recopie fidèlement ce qui est lisible : le titre, le nombre de portions, la durée totale en minutes, les ingrédients avec leur quantité telle qu'imprimée (ex. « 150 g » ou « 2 cuillères à soupe »), puis les étapes dans l'ordre, courtes, en français. " +
  "Ne rajoute aucun ingrédient ni aucune étape qui ne figure pas sur le document. Si une quantité est illisible, mets une chaîne vide. Si le document n'est pas une recette, réponds {\"error\":\"not_recipe\"}. " +
  "Le champ emoji contient un unique emoji qui représente le plat. Le champ image_query est une requête de recherche d'image courte en français qui décrit le plat fini. Le champ tip reprend une astuce imprimée, sinon une chaîne vide. " +
  "Au plus 25 ingrédients et 15 étapes. Aucun emoji ailleurs que dans le champ emoji. Réponds uniquement par un objet JSON valide : " +
  '{"title":"","emoji":"","image_query":"","servings":null,"minutes":null,"ingredients":[{"name":"","qty":""}],"steps":[""],"tip":""}';

async function card(household: string, apiKey: string, body: Record<string, unknown>) {
  const image = String(body.image ?? "");
  const text = String(body.text ?? "").replace(/[ \t]+/g, " ").trim().slice(0, 6000);
  const m0 = image ? image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/) : null;
  if (image && (!m0 || m0[1].length > 1_800_000)) return json({ error: "image" }, 422);
  if (!image && text.length < 20) return json({ error: "image" }, 422);
  const day = new Date().toISOString().slice(0, 10);
  const { count } = await admin.from("notif_log").select("key", { count: "exact", head: true }).like("key", `card:${household}:${day}:%`);
  if ((count ?? 0) >= CARD_LIMIT) return json({ error: "limit" }, 429);
  await admin.from("notif_log").insert({ key: `card:${household}:${day}:${crypto.randomUUID()}` });
  const content = m0
    ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: m0[1] } }, { type: "text", text: "Lis cette carte recette." }]
    : `Voici le texte d'une recette :\n\n${text}`;
  const res = await claude(apiKey, "card", CARD_SYSTEM, content, 2200);
  if (res.err) return json({ error: res.err }, 502);
  const m = res.text!.match(/\{[\s\S]*\}/);
  let p: Record<string, unknown> = {};
  try { p = JSON.parse(m ? m[0] : "{}"); } catch { console.error("[card] JSON illisible", res.text!.slice(0, 300)); return json({ error: "format" }, 502); }
  const ingredients = (Array.isArray(p.ingredients) ? p.ingredients : []).slice(0, 25).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    return { name: str(o.name, 70), qty: str(o.qty, 30) };
  }).filter((x) => x.name);
  const steps = list(p.steps, 15, 300);
  const title = str(p.title, 120);
  if (p.error === "not_recipe" || !title || (!ingredients.length && !steps.length)) return json({ error: "format" }, 502);
  const sv = Math.round(Number(p.servings)), mn = Math.round(Number(p.minutes));
  return json({ title, emoji: oneEmoji(p.emoji), image_query: str(p.image_query, 80), servings: sv >= 1 && sv <= 24 ? sv : null, minutes: mn >= 1 && mn <= 1440 ? mn : null, ingredients, steps, tip: str(p.tip, 200) });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* vide */ }
  try {
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: caller } = await admin.auth.getUser(jwt);
    if (!caller?.user) return json({ error: "auth" }, 401);
    const { data: me } = await admin.from("members").select("household_id").eq("user_id", caller.user.id).maybeSingle();
    if (!me) return json({ error: "auth" }, 401);

    const apiKey = await secret("anthropic_key");
    if (!apiKey) return json({ error: "no_key" }, 503);
    console.log(`[req] mode=${body.mode ?? "recipes"}`);

    if (body.mode === "scan") return await scan(me.household_id as string, apiKey, body);
    if (body.mode === "card") return await card(me.household_id as string, apiKey, body);
    const mode = body.mode === "date" ? "date" : "recipes";
    if (mode === "date") return await dateIdeas(me.household_id as string, apiKey, body);

    const { data: items } = await admin.from("pantry").select("name, qty, zone, expires_on").eq("household_id", me.household_id).order("zone").limit(120);
    if (!items || items.length < 3) return json({ error: "empty" }, 422);

    const day = new Date().toISOString().slice(0, 10);
    const { count } = await admin.from("notif_log").select("key", { count: "exact", head: true }).like("key", `recipes:${me.household_id}:${day}:%`);
    if ((count ?? 0) >= DAILY_LIMIT) return json({ error: "limit" }, 429);
    await admin.from("notif_log").insert({ key: `recipes:${me.household_id}:${day}:${crypto.randomUUID()}` });

    const today = new Date(day + "T12:00:00Z").getTime();
    const stock = items.map((i) => {
      let s = `- ${i.name}${i.qty ? ` (${i.qty})` : ""} [${i.zone}]`;
      if (i.expires_on) {
        const d = Math.round((new Date(i.expires_on + "T12:00:00Z").getTime() - today) / 864e5);
        s += d < 0 ? " (date dépassée)" : d <= 3 ? ` (à consommer sous ${d} jour${d > 1 ? "s" : ""})` : "";
      }
      return s;
    }).join("\n");
    const wish = str(body.wish, 80);

    const system = OFF + "Tu es un cuisinier de famille pragmatique. Tu proposes des recettes réalisables avec le stock indiqué. " +
      "Règles : au plus 4 recettes, classées de la plus complète à celle qui demande le plus d'achats. Priorité aux produits à consommer vite. " +
      "Tu peux supposer présents : sel, poivre, huile, eau. Tout autre ingrédient absent du stock est marqué in_stock false. " +
      "Repas pour 2 adultes et 1 enfant de 7 ans (servings vaut 3), 40 minutes maximum, au plus 5 étapes courtes et concrètes, en français. " +
      "Liste dans « ingredients » chaque ingrédient utilisé, avec sa quantité chiffrée pour 3 personnes (ex. « 300 g », « 2 », « 20 cl », « 1 cuillère à soupe », « 1 pincée ») : jamais de quantité vide, y compris pour le sel, le poivre, l'huile et l'eau. in_stock vaut true si l'ingrédient figure dans le stock ou s'il s'agit de sel, poivre, huile ou eau, false sinon. Ne dépasse jamais la quantité indiquée dans le stock. " +
      "Chaque étape cite les ingrédients qu'elle utilise avec leur quantité exacte, la même que dans « ingredients » (ex. « Cuire 300 g de pâtes 8 minutes dans 2 litres d'eau salée. »), ainsi que le feu ou la durée quand c'est utile. Une étape qui ne mentionne aucune quantité alors qu'elle utilise un ingrédient est une erreur. " +
      "Aucun emoji dans les textes ; seul le champ emoji contient un unique emoji qui représente le plat. " +
      "Le champ image_query est une requête de recherche d'image courte en français qui décrit le plat fini (ex. « gratin de pâtes aux courgettes »). " +
      "Ne jamais inventer un ingrédient en stock. Réponds uniquement par un objet JSON valide, sans texte autour, de la forme : " +
      '{"recipes":[{"title":"","emoji":"","image_query":"","servings":3,"minutes":0,"ingredients":[{"name":"","qty":"","in_stock":true}],"steps":[""],"tip":""}]}';
    const user = `Stock actuel :\n${stock}\n${wish ? `\nEnvie du moment : ${wish}\n` : ""}\nPropose jusqu'à 4 recettes.`;

    const res = await claude(apiKey, "recipes", system, user, 3600);
    if (res.err) return json({ error: res.err }, 502);
    const m = res.text!.match(/\{[\s\S]*\}/);
    let parsed: { recipes?: unknown[]; off_topic?: unknown; message?: unknown } = {};
    try { parsed = JSON.parse(m ? m[0] : "{}"); } catch { console.error("[recipes] JSON illisible", res.text!.slice(0, 300)); return json({ error: "format" }, 502); }
    { const o = offTopic(parsed); if (o) return o; }
    const recipes = (Array.isArray(parsed.recipes) ? parsed.recipes : []).slice(0, 5).map((x) => {
      const o = x as Record<string, unknown>;
      const sv = Math.round(Number(o.servings));
      const ingredients = (Array.isArray(o.ingredients) ? o.ingredients : []).slice(0, 16).map((y) => {
        const z = y as Record<string, unknown>;
        return { name: str(z.name, 60), qty: str(z.qty, 30), in_stock: z.in_stock !== false };
      }).filter((y) => y.name);
      const label = (y: { name: string; qty: string }) => (y.qty ? `${y.qty} ${y.name}` : y.name);
      // uses / missing restent fournis (avec la quantité) pour les écrans qui ne lisent que des libellés.
      const uses = ingredients.filter((y) => y.in_stock && !/^(sel|poivre|huile|eau)\b/i.test(y.name)).map(label);
      const missing = ingredients.filter((y) => !y.in_stock && !/^(sel|poivre|huile|eau)\b/i.test(y.name)).map(label);
      return {
        title: str(o.title, 90), minutes: Math.max(5, Math.min(90, Number(o.minutes) || 30)),
        emoji: oneEmoji(o.emoji), image_query: str(o.image_query, 80), servings: sv >= 1 && sv <= 12 ? sv : null,
        ingredients, uses, missing, steps: list(o.steps, 8, 280), tip: str(o.tip, 160),
      };
    }).filter((x) => x.title && x.steps.length);
    if (!recipes.length) return json({ error: "format" }, 502);
    return json({ recipes });
  } catch (e) {
    console.error("[server]", String(e), (e as Error)?.stack ?? "");
    return json({ error: "server" }, 500);
  }
});
