// Couche de données : Supabase en production, mémoire locale en mode démo (tests et revues design).
import { createClient } from "@supabase/supabase-js";
import { addDays, iso } from "./calendar.js";
import { classify } from "./categories.js";
import { parseLocal } from "./listparse.js";
import { parseWeekLocal, parseCarnetLocal } from "./voiceParse.js";

export const SUPABASE_URL = "https://zjzvkrfncjdnbywuwhdh.supabase.co";
const SUPABASE_KEY = "sb_publishable_RlrfZ7RQsypXBTPUTKl29A_VLaj87CR";
export const VAPID_PUBLIC = "BE_bSPsz-QnQcdwkESVuXKHpNAVo4yDiIQbfeSqrAReT42eeN20SN0ckkiWRwIxeif2Sch_NGzqhX7Ssu9e4bjY";

export const DEMO = new URLSearchParams(location.search).has("demo");

const TABLES = ["members", "helpers", "slots", "day_overrides", "swaps", "liaison", "meals", "shopping", "date_nights", "pantry", "wishes", "saved_recipes", "category_rules"];

/* ---------------- Supabase ---------------- */
function realBackend() {
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "tandem-auth" },
  });
  const fn = async (name, body, auth = false) => {
    const headers = { "Content-Type": "application/json", apikey: SUPABASE_KEY };
    if (auth) {
      const { data } = await sb.auth.getSession();
      if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
    }
    const r = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || "server"), { code: j.error || "server" });
    return j;
  };
  const must = ({ data, error }) => {
    if (error) throw error;
    return data;
  };
  return {
    async session() {
      const { data } = await sb.auth.getSession();
      return data.session ? { userId: data.session.user.id, email: data.session.user.email } : null;
    },
    onAuth(cb) {
      sb.auth.onAuthStateChange((ev, s) => cb(ev, s ? { userId: s.user.id, email: s.user.email } : null));
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    signOut: () => sb.auth.signOut(),
    async changePassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw error;
    },
    checkToken: (token) => fn("account", { action: "check", token }),
    activate: (token, password) => fn("account", { action: "activate", token, password }),
    recoveryLink: () => fn("account", { action: "recovery" }, true),
    deleteMe: () => fn("account", { action: "delete_me" }, true),
    notify: (body) => fn("notify", body, true).catch(() => null),
    recipes: (wish) => fn("recipes", { wish }, true),
    dateIdeas: (when, wish) => fn("recipes", { mode: "date", when, wish }, true),
    scanPantry: (image) => fn("recipes", { mode: "scan", image }, true),
    recipeCard: ({ image, text }) => fn("recipes", { mode: "card", ...(image ? { image } : { text }) }, true),
    categorize: (items) => fn("categorize", { items }, true),
    parseList: (text) => fn("parse_list", { text }, true),
    parseVoice: (mode, payload) => fn("parse_voice", { mode, ...payload }, true),
    async loadAll() {
      const from = iso(addDays(new Date(), -190));
      const [household, members, helpers, slots, overrides, swaps, liaison, meals, shopping, dateNights, pantry, wishes, savedRecipes, categoryRules] = await Promise.all([
        sb.from("households").select("*").single().then(must),
        sb.from("members").select("*").order("created_at").then(must),
        sb.from("helpers").select("*").order("created_at").then(must),
        sb.from("slots").select("*").gte("day", from).then(must),
        sb.from("day_overrides").select("*").gte("day", from).then(must),
        sb.from("swaps").select("*").order("created_at", { ascending: false }).limit(50).then(must),
        sb.from("liaison").select("*").order("due_date", { ascending: true, nullsFirst: false }).then(must),
        sb.from("meals").select("*").order("created_at", { ascending: false }).limit(1500).then(must),
        sb.from("shopping").select("*").order("created_at", { ascending: false }).limit(300).then(must),
        sb.from("date_nights").select("*").order("day").then(must),
        sb.from("pantry").select("*").order("created_at", { ascending: false }).limit(300).then(must),
        sb.from("wishes").select("*").order("created_at", { ascending: false }).limit(200).then(must),
        sb.from("saved_recipes").select("*").order("created_at", { ascending: false }).limit(500).then(must),
        sb.from("category_rules").select("*").limit(1000).then(must),
      ]);
      return { household, members, helpers, slots, overrides, swaps, liaison, meals, shopping, dateNights, pantry, wishes, savedRecipes, categoryRules };
    },
    subscribe(onChange) {
      const ch = sb.channel("tandem-db");
      for (const t of TABLES) ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => onChange(t));
      ch.subscribe();
      return () => sb.removeChannel(ch);
    },
    upsert: (table, row, onConflict) =>
      sb.from(table).upsert(row, onConflict ? { onConflict } : undefined).select().then(must),
    insert: (table, row) => sb.from(table).insert(row).select().then(must),
    update: (table, match, patch) => {
      let q = sb.from(table).update(patch);
      for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
      return q.select().then(must);
    },
    remove: (table, match) => {
      let q = sb.from(table).delete();
      for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
      return q.then(must);
    },
    rpc: (name, args) => sb.rpc(name, args).then(must),
    async savePush(sub) {
      const j = sub.toJSON();
      const { error } = await sb.from("push_subscriptions").upsert(
        { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 200) },
        { onConflict: "endpoint" },
      );
      if (error) throw error;
    },
    deletePush: (endpoint) => sb.from("push_subscriptions").delete().eq("endpoint", endpoint).then(must),
  };
}

/* ---------------- Démo en mémoire ---------------- */
function demoBackend() {
  const uid = () => crypto.randomUUID();
  const ME = "u-leroy", HER = "u-elle", HH = "hh-1";
  const today = new Date();
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const db = {
    household: { id: HH, child_name: "Guddu", target_a: 50 },
    members: [
      { user_id: ME, household_id: HH, display_name: "Alex", theme: localStorage.getItem("tandem-theme") || "auto", share_target: 50, notify_sunday: true, notify_trips_eve: true, notify_trips_soon: true, notify_swaps: true, onboarded: true },
      { user_id: HER, household_id: HH, display_name: "Sam", theme: "ardoise", share_target: 50, notify_sunday: true, notify_trips_eve: true, notify_trips_soon: true, notify_swaps: true, onboarded: true },
    ],
    helpers: [
      { id: "h-soeur", household_id: HH, name: "Sa sœur", relation: "Tante", archived: false },
      { id: "h-voisine", household_id: HH, name: "La voisine", relation: "Voisine du dessous", archived: false },
    ],
    slots: [],
    overrides: [],
    swaps: [],
    liaison: [
      { id: uid(), kind: "sortie", title: "Sortie au musée des Arts et Métiers", due_date: iso(addDays(today, 3)), due_time: null, amount_cents: null, owner_id: null, done: false, notes: "Prévoir un pique-nique" },
      { id: uid(), kind: "mot", title: "Signer l'autorisation de sortie", due_date: iso(addDays(today, 1)), owner_id: ME, done: false },
      { id: uid(), kind: "argent", title: "Coopérative scolaire", due_date: iso(addDays(today, 6)), amount_cents: 1500, owner_id: HER, done: false },
      { id: uid(), kind: "rdv", title: "Pédiatre, vaccin", due_date: iso(addDays(today, 12)), due_time: "17:45", owner_id: HER, done: false },
    ],
    meals: [
      { id: uid(), title: "Poulet teriyaki et riz jasmin", source: "hellofresh", day: iso(addDays(today, 1)), cook_id: ME, box_month: iso(new Date(today.getFullYear(), today.getMonth(), 1)) },
      { id: uid(), title: "Risotto aux champignons", source: "hellofresh", day: null, cook_id: null, box_month: iso(new Date(today.getFullYear(), today.getMonth(), 1)) },
      { id: uid(), title: "Chapon rôti et marrons", source: "maison", slot: "soir", day: iso(new Date(today.getFullYear() + (today > new Date(today.getFullYear(), 11, 25, 23) ? 1 : 0), 11, 25, 12)), cook_id: HER, together: false, box_month: null, special_label: "Repas de Noël" },
    ],
    shopping: [
      { id: uid(), name: "Lait demi-écrémé", qty: "2 L", checked: false, added_by: HER, created_at: new Date().toISOString() },
      { id: uid(), name: "Pommes", qty: "1 kg", checked: false, added_by: ME, created_at: new Date().toISOString() },
      { id: uid(), name: "Pain de mie", qty: null, checked: true, checked_by: HER, checked_at: new Date().toISOString(), added_by: ME, created_at: new Date().toISOString() },
    ],
    pantry: [
      ["Œufs", "6", "frigo", 5], ["Lait demi-écrémé", "1 L", "frigo", 3], ["Courgettes", "2", "frigo", 2], ["Poulet (blancs)", "400 g", "frigo", 1],
      ["Fromage râpé", null, "frigo", null], ["Pâtes", "1 kg", "placard", null], ["Riz", null, "placard", null], ["Tomates concassées", "2 boîtes", "placard", null], ["Petits pois", null, "congelo", null],
    ].map(([name, qty, zone, d]) => ({ id: uid(), household_id: HH, name, qty, zone, expires_on: d == null ? null : iso(addDays(today, d)), added_by: ME, created_at: new Date().toISOString() })),
    wishes: [
      { id: uid(), title: "Le bistrot du coin de la rue Oberkampf", kind: "resto", done_on: null, added_by: ME, created_at: new Date().toISOString() },
      { id: uid(), title: "Week-end à Lisbonne", kind: "escapade", done_on: null, added_by: ME, created_at: new Date().toISOString() },
      { id: uid(), title: "Séance de cinéma en VO", kind: "film", done_on: null, added_by: ME, created_at: new Date().toISOString() },
    ],
    savedRecipes: [
      { id: uid(), household_id: HH, title: "Chili sin carne", emoji: "🌶️", image_query: "chili sin carne", source: "manuel", servings: 4, minutes: 40, ingredients: [{ name: "Haricots rouges", qty: "2 boîtes" }, { name: "Tomates concassées", qty: "1 boîte" }, { name: "Riz", qty: "300 g" }, { name: "Oignon", qty: "2" }], steps: ["Faire revenir les oignons.", "Ajouter les tomates et les haricots, mijoter 25 minutes.", "Servir sur le riz."], tip: "Meilleur réchauffé le lendemain.", notes: null, rating: 4, ratings: { [ME]: 4, [HER]: 3 }, favorite: true, tags: [], times_cooked: 3, last_cooked_on: iso(addDays(today, -12)), created_by: ME, created_at: new Date(Date.now() - 864e5 * 20).toISOString() },
      { id: uid(), household_id: HH, title: "Poulet teriyaki et riz jasmin", emoji: "🍗", image_query: "poulet teriyaki riz jasmin", source: "hellofresh", servings: 3, minutes: 30, ingredients: [{ name: "Poulet (blancs)", qty: "400 g" }, { name: "Riz", qty: "250 g" }, { name: "Sauce teriyaki", qty: "4 cuillères à soupe" }, { name: "Brocoli", qty: "1" }], steps: ["Cuire le riz.", "Dorer le poulet en dés.", "Ajouter la sauce teriyaki et le brocoli vapeur."], tip: null, notes: null, rating: 3, ratings: { [ME]: 3 }, favorite: false, tags: [], times_cooked: 1, last_cooked_on: iso(addDays(today, -30)), created_by: ME, created_at: new Date(Date.now() - 864e5 * 40).toISOString() },
    ],
    categoryRules: [],
    dateNights: [{ id: uid(), day: iso(addDays(today, 9)), time: "20:00", title: "Dîner au restaurant", helper_id: "h-soeur", note: null }],
  };
  // Semaine passée répartie, semaine en cours à moitié, semaine suivante vide.
  const prev = addDays(monday, -7);
  const pattern = [[ME, HER], [HER, ME], null, [ME, "h-voisine"], [HER, HER]];
  for (const base of [prev, monday]) {
    pattern.forEach((p, i) => {
      if (!p) return;
      const d = iso(addDays(base, i));
      if (base === monday && i > 1) return;
      const mk = (kind, who, time) => ({
        id: uid(), household_id: HH, day: d, kind, time,
        member_id: who.startsWith("u-") ? who : null, helper_id: who.startsWith("h-") ? who : null,
        updated_by: ME, updated_at: new Date().toISOString(),
      });
      db.slots.push(mk("matin", p[0], "08:30"), mk("soir", p[1], i === 4 ? "17:30" : "16:30"));
    });
  }
  const tableKey = { day_overrides: "overrides", date_nights: "dateNights", saved_recipes: "savedRecipes", category_rules: "categoryRules" };
  const key = (t) => tableKey[t] || t;
  let listener = null;
  const emit = (t) => setTimeout(() => listener && listener(t), 0);
  const matches = (row, m) => Object.entries(m).every(([k, v]) => row[k] === v);
  const conflictKeys = { slots: ["day", "kind"], day_overrides: ["day"], members: ["user_id"], category_rules: ["name_norm"] };
  const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
  let session = localStorage.getItem("tandem-demo-session") === "out" ? null : { userId: ME, email: "alex@example.com" };
  let authCb = null;
  return {
    demo: true,
    async session() { return session; },
    onAuth(cb) { authCb = cb; },
    async signIn(email, password) {
      await wait(500);
      if (password !== "demo1234") throw new Error("Invalid login credentials");
      session = { userId: ME, email };
      localStorage.removeItem("tandem-demo-session");
      authCb && authCb("SIGNED_IN", session);
    },
    async signOut() { session = null; localStorage.setItem("tandem-demo-session", "out"); authCb && authCb("SIGNED_OUT", null); },
    async changePassword() { await wait(400); },
    async checkToken(token) { await wait(300); return token === "demo-token-valide-pour-les-tests-0000" ? { valid: true, kind: "activation", email: "sam@example.com", display_name: "Sam" } : { valid: false }; },
    async activate() { await wait(500); return { email: "sam@example.com" }; },
    async recoveryLink() { await wait(300); return { link: location.origin + location.pathname + "#/activer/demo", display_name: "Sam" }; },
    async notify() { return { sent: 0 }; },
    async recipes(wish) {
      await wait(1400);
      if (/météo|capitale|bitcoin|politique|code|impôt|foot/i.test(wish || "")) return { off_topic: true, message: "Moi, je suis fait pour le frigo et les casseroles, pas pour ça. Demande-moi plutôt ce qu'on fait des courgettes." };
      // Chaque ingrédient est chiffré pour 3 personnes et chaque étape cite ses quantités, comme le demande le prompt serveur.
      const mk = (r) => {
        const st = (n) => /^(sel|poivre|huile|eau)\b/i.test(n);
        const lab = (i) => `${i.qty} ${i.name}`;
        return { ...r, uses: r.ingredients.filter((i) => i.in_stock && !st(i.name)).map(lab), missing: r.ingredients.filter((i) => !i.in_stock && !st(i.name)).map(lab) };
      };
      const POOL = [
        mk({ title: "Gratin de pâtes aux courgettes", emoji: "🧀", image_query: "gratin de pâtes aux courgettes", servings: 3, tags: "pâtes gratin courgette", minutes: 30,
          ingredients: [{ name: "Pâtes", qty: "300 g", in_stock: true }, { name: "Courgettes", qty: "2", in_stock: true }, { name: "Lait demi-écrémé", qty: "20 cl", in_stock: true }, { name: "Fromage râpé", qty: "80 g", in_stock: true }, { name: "Sel", qty: "1 pincée", in_stock: true }],
          steps: ["Cuire 300 g de pâtes 8 minutes dans 2 litres d'eau salée.", "Faire revenir 2 courgettes en rondelles 6 minutes avec 1 cuillère à soupe d'huile.", "Mélanger pâtes et courgettes avec 20 cl de lait, couvrir de 80 g de fromage râpé et gratiner 10 minutes à 200 °C."], tip: "Les courgettes sont à finir cette semaine." }),
        // Sans emoji, sans requête d'image ni portions : le client doit s'en sortir seul.
        mk({ title: "Poulet à la tomate et riz", tags: "poulet riz viande", minutes: 35,
          ingredients: [{ name: "Poulet (blancs)", qty: "400 g", in_stock: true }, { name: "Tomates concassées", qty: "400 g", in_stock: true }, { name: "Riz", qty: "250 g", in_stock: true }, { name: "Oignon", qty: "1", in_stock: false }],
          steps: ["Dorer 400 g de poulet en dés avec 1 oignon émincé, 8 minutes.", "Ajouter 400 g de tomates concassées et laisser mijoter 15 minutes.", "Servir avec 250 g de riz cuit 12 minutes dans 50 cl d'eau salée."], tip: "" }),
        mk({ title: "Omelette garnie", emoji: "🍳", image_query: "omelette au fromage et petits pois", servings: 3, tags: "léger rapide oeuf omelette", minutes: 15,
          ingredients: [{ name: "Œufs", qty: "6", in_stock: true }, { name: "Fromage râpé", qty: "60 g", in_stock: true }, { name: "Petits pois", qty: "150 g", in_stock: true }, { name: "Poivre", qty: "1 pincée", in_stock: true }],
          steps: ["Battre 6 œufs avec 1 pincée de poivre.", "Cuire à feu moyen avec 150 g de petits pois, 5 minutes.", "Parsemer de 60 g de fromage râpé et plier."], tip: "" }),
        mk({ title: "Salade tiède de pâtes et petits pois", emoji: "🥗", image_query: "salade de pâtes petits pois", servings: 3, tags: "léger coloré frais pâtes salade", minutes: 20,
          ingredients: [{ name: "Pâtes", qty: "250 g", in_stock: true }, { name: "Petits pois", qty: "150 g", in_stock: true }, { name: "Tomates concassées", qty: "200 g", in_stock: true }, { name: "Citron", qty: "1", in_stock: false }, { name: "Basilic", qty: "1 poignée", in_stock: false }],
          steps: ["Cuire 250 g de pâtes 8 minutes, en ajoutant 150 g de petits pois pour les 3 dernières minutes.", "Égoutter et laisser tiédir.", "Mélanger avec 200 g de tomates concassées, le jus de 1 citron et 1 poignée de basilic."], tip: "Se garde 2 jours au frais." }),
        mk({ title: "Riz sauté au porc et au miso", emoji: "🍚", image_query: "riz sauté porc miso", servings: 3, tags: "riz porc viande rapide", minutes: 35,
          ingredients: [{ name: "Porc haché", qty: "300 g", in_stock: true }, { name: "Riz", qty: "250 g", in_stock: true }, { name: "Sauce soja", qty: "2 cuillères à soupe", in_stock: true }, { name: "Œufs", qty: "2", in_stock: false }, { name: "Miso", qty: "3 cuillères à soupe", in_stock: false }],
          steps: ["Cuire 250 g de riz 12 minutes et le laisser refroidir.", "Faire revenir 300 g de porc haché 6 minutes.", "Ajouter le riz, 3 cuillères à soupe de miso diluées dans 2 cuillères à soupe de sauce soja et 2 œufs battus, saisir 5 minutes."], tip: "Un riz de la veille donne un meilleur résultat." }),
        mk({ title: "Soupe de courgettes au fromage", emoji: "🍲", image_query: "velouté de courgettes", servings: 3, tags: "léger soupe courgette chaud", minutes: 25,
          ingredients: [{ name: "Courgettes", qty: "3", in_stock: true }, { name: "Pommes de terre", qty: "2", in_stock: true }, { name: "Fromage râpé", qty: "40 g", in_stock: true }, { name: "Eau", qty: "75 cl", in_stock: true }, { name: "Sel", qty: "1 pincée", in_stock: true }],
          steps: ["Couper 3 courgettes et 2 pommes de terre en cubes.", "Cuire 15 minutes dans 75 cl d'eau salée avec 1 pincée de sel.", "Mixer avec 40 g de fromage râpé."], tip: "" }),
      ];
      const w = (wish || "").toLowerCase();
      const hit = POOL.filter((r) => w && w.split(/\s+/).some((k) => k.length > 2 && r.tags.includes(k.replace(/s$/, ""))));
      const pick = (hit.length ? hit.concat(POOL.filter((r) => !hit.includes(r))) : POOL).slice(0, 3);
      return { recipes: pick.map(({ tags, ...r }) => r) };
    },
    async recipeCard({ image, text }) {
      await wait(2400);
      if (!image && (text || "").length < 20) throw Object.assign(new Error("format"), { code: "format" });
      return { title: "Gratin dauphinois de courge et lardons", emoji: "🥔", image_query: "gratin de courge et lardons", servings: 2, minutes: 45, ingredients: [{ name: "Courge butternut", qty: "1" }, { name: "Lardons fumés", qty: "150 g" }, { name: "Crème fraîche", qty: "20 cl" }, { name: "Gruyère râpé", qty: "60 g" }, { name: "Oignon", qty: "1" }, { name: "Ail", qty: "2 gousses" }], steps: ["Préchauffer le four à 200 °C.", "Éplucher la courge, la couper en fines lamelles.", "Faire revenir l'oignon et les lardons 5 minutes.", "Disposer en couches avec la crème et l'ail.", "Parsemer de gruyère, enfourner 30 minutes."], tip: "Ajoute de la noix de muscade dans la crème." };
    },
    async parseList(text) {
      await wait(1500);
      const items = parseLocal(text).map((x) => ({ ...x, category: x.category || "epicerie_salee" }));
      if (!items.length) throw Object.assign(new Error("nothing"), { code: "nothing" });
      return { items };
    },
    async parseVoice(mode, p) {
      await wait(1600);
      if (mode === "week") {
        const nm = p.names || {};
        const slots = parseWeekLocal(p.text, { monday: p.monday, avail: p.avail || [], names: [nm.other, ...(nm.helpers || [])].filter(Boolean) });
        if (!slots.length) throw Object.assign(new Error("nothing"), { code: "nothing" });
        return { slots };
      }
      const entries = parseCarnetLocal(p.text, { today: new Date(p.today + "T12:00:00"), names: [p.names?.other].filter(Boolean) });
      if (!entries.length) throw Object.assign(new Error("nothing"), { code: "nothing" });
      return { entries };
    },
    async categorize(items) {
      await wait(1300);
      return { items: items.map((x) => ({ id: x.id, category: classify(x.name) || "epicerie_salee" })) };
    },
    async scanPantry() {
      await wait(1300);
      const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
      return { items: [{ name: "Yaourts nature", qty: "8", expires_on: day(9) }, { name: "Jambon blanc", qty: "4 tranches", expires_on: day(4) }, { name: "Houmous", qty: null, expires_on: null }] };
    },
    async dateIdeas() {
      await wait(1300);
      return { ideas: [
        { title: "Cocktails puis dîner tardif", mood: "Festive", plan: "Un bar à cocktails sans réservation vers 20h, puis un dîner tardif dans un quartier que vous ne connaissez pas.", duration: "3 h", budget: "60 à 90 €", from_wish: false },
        { title: "Séance de cinéma en VO", mood: "Calme", plan: "Une séance en VO tirée de notre liste, suivie d'un verre pour en parler.", duration: "3 h", budget: "40 à 60 €", from_wish: true },
        { title: "Atelier à faire ensemble", mood: "Active", plan: "Un atelier d'initiation (poterie, cuisine, escalade) réservé à l'avance, puis une crêpe sur le chemin du retour.", duration: "2 h 30", budget: "50 à 80 €", from_wish: false },
      ] };
    },
    async deleteMe() { await wait(300); },
    async loadAll() { await wait(250); return structuredClone(db); },
    subscribe(cb) { listener = cb; return () => (listener = null); },
    async upsert(table, row) {
      await wait(60);
      const arr = db[key(table)];
      const ck = conflictKeys[table] || ["id"];
      const i = arr.findIndex((r) => ck.every((k) => r[k] === row[k]));
      const full = { id: uid(), household_id: HH, updated_by: ME, updated_at: new Date().toISOString(), ...(i >= 0 ? arr[i] : {}), ...row };
      if (i >= 0) arr[i] = full; else arr.push(full);
      emit(table);
      return [full];
    },
    async insert(table, row) {
      await wait(60);
      const rows = (Array.isArray(row) ? row : [row]).map((r) => ({ id: uid(), household_id: HH, created_at: new Date().toISOString(), created_by: ME, added_by: ME, from_user: table === "swaps" ? ME : undefined, status: table === "swaps" ? "pending" : undefined, ...r }));
      db[key(table)].push(...rows);
      emit(table);
      return rows;
    },
    async update(table, m, patch) {
      await wait(60);
      if (table === "households") { Object.assign(db.household, patch); emit(table); return [db.household]; }
      const out = [];
      db[key(table)].forEach((r, i, a) => { if (matches(r, m)) { a[i] = { ...r, ...patch }; out.push(a[i]); } });
      emit(table);
      return out;
    },
    async remove(table, m) {
      await wait(60);
      const k = key(table);
      db[k] = db[k].filter((r) => !matches(r, m));
      emit(table);
    },
    async rpc(name, args) {
      await wait(100);
      if (name === "answer_swap") {
        const s = db.swaps.find((x) => x.id === args.p_id);
        s.status = args.p_accept ? "accepted" : "declined";
        if (args.p_accept) {
          const slot = db.slots.find((x) => x.day === s.day && x.kind === s.kind);
          if (slot) Object.assign(slot, { member_id: s.to_user, helper_id: null });
        }
        emit("swaps"); emit("slots");
      }
    },
    async savePush() {},
    async deletePush() {},
    // Outils de test : simuler une demande d'échange reçue.
    _receiveSwap(day, kind) {
      db.swaps.push({ id: uid(), household_id: HH, day, kind, from_user: HER, to_user: ME, message: "Réunion tardive", status: "pending", created_at: new Date().toISOString() });
      emit("swaps");
    },
  };
}

export const api = DEMO ? demoBackend() : realBackend();
if (DEMO) window.__api = api;
