// Rayons de la liste de courses : définitions, classement local par mots-clés, ordre du parcours en magasin.
// La liste des clés est la même que dans supabase/functions/categorize/index.ts.

export const CATEGORIES = [
  { key: "fruits_legumes", label: "Fruits et légumes", emoji: "🥦", tint: "#2E8B57", zone: "frigo" },
  { key: "boucherie_poisson", label: "Viandes et poissons", emoji: "🥩", tint: "#B5483A", zone: "frigo" },
  { key: "cremerie", label: "Crèmerie et oeufs", emoji: "🧀", tint: "#C28A1E", zone: "frigo" },
  { key: "boulangerie", label: "Pain et pâtisserie", emoji: "🥖", tint: "#B7791F", zone: "placard" },
  { key: "epicerie_salee", label: "Épicerie salée", emoji: "🍝", tint: "#9A6212", zone: "placard" },
  { key: "epicerie_sucree", label: "Épicerie sucrée", emoji: "🍯", tint: "#C0651E", zone: "placard" },
  { key: "surgeles", label: "Surgelés", emoji: "🧊", tint: "#2F79B5", zone: "congelo" },
  { key: "boissons", label: "Boissons", emoji: "🥤", tint: "#2F5BD6", zone: "placard" },
  { key: "petits_plaisirs", label: "Petits plaisirs", emoji: "🍫", tint: "#A12356", zone: "placard" },
  { key: "bebe_enfant", label: "Enfant et école", emoji: "🧸", tint: "#6B4FC7", zone: null },
  { key: "hygiene_beaute", label: "Hygiène et beauté", emoji: "🧴", tint: "#0E8A8A", zone: null },
  { key: "maison", label: "Maison et entretien", emoji: "🧽", tint: "#5B6470", zone: null },
  { key: "autre", label: "Autre", emoji: "🛒", tint: "#6B7280", zone: null },
];
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
export const categoryOf = (key) => CATEGORIES.find((c) => c.key === key) || null;
export const isCategory = (key) => CATEGORY_KEYS.includes(key);
/** Zone de rangement suggérée (frigo, congelateur, placard) pour un rayon, ou null si le rayon ne se range pas. */
export const defaultZone = (key) => categoryOf(key)?.zone || null;

/** Minuscules, sans accents ni ligatures, ponctuation remplacée par des espaces. */
export function norm(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/œ/g, "oe").replace(/æ/g, "ae")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/['’`]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
// Singulier approximatif : « pommes » -> « pomme », « choux » -> « chou », « oeufs » -> « oeuf ».
const sing = (w) => (w.length > 3 && /[sx]$/.test(w) && !/(ss|us)$/.test(w) ? w.slice(0, -1) : w);

// Mots sans valeur de classement : conditionnements, unités, articles.
const NOISE = new Set(("de du des d la le les un une et au aux en a pour avec sans sur pack lot boite boites paquet paquets sachet sachets " +
  "bouteille bouteilles barquette barquettes bocal bocaux brique briques tube tubes filet filets plateau plateaux " +
  "kg g gr mg l cl ml dl x unite unites piece pieces tranche tranches douzaine bio frais fraiche fraiches petit petite petits petites gros grosse grand grande " +
  "nature maison").split(" ").map(sing));

// Qualificatif qui l'emporte sur le produit (« pizza surgelée » va aux surgelés).
const FROZEN = new Set(["surgele", "congele", "surgelee", "surgelees"].map(sing));

// Expressions à plusieurs mots, testées avant les mots isolés (la plus longue d'abord).
const PHRASES = {
  epicerie_salee: ["lait de coco", "creme de coco", "sauce tomate", "concentre de tomate", "pate a pizza", "pate brisee", "pate feuilletee", "pate sablee", "huile d olive", "pois chiche", "haricots rouges", "petit pois", "mais en boite", "thon en boite"],
  epicerie_sucree: ["pate a tartiner", "lait concentre", "sucre vanille", "sirop d erable", "creme de marron", "chocolat en poudre", "cacao en poudre", "chocolat chaud", "chocolat a cuire", "chocolat patissier"],
  boulangerie: ["pain de mie", "pain burger", "pain hot dog", "pain pita", "pain complet"],
  hygiene_beaute: ["papier toilette", "papier wc", "creme solaire", "creme hydratante", "gel douche", "coton tige", "brosse a dents"],
  maison: ["papier alu", "papier aluminium", "papier cuisson", "papier sulfurise", "sac poubelle", "film alimentaire", "liquide vaisselle", "essuie tout", "tablette lave vaisselle", "sel lave vaisselle", "produit vaisselle", "produit menager"],
  boissons: ["lait d amande", "lait de soja", "lait d avoine", "boisson vegetale", "eau gazeuse", "eau petillante", "the glace"],
  cremerie: ["creme fraiche", "creme liquide", "creme epaisse", "fromage blanc", "fromage rape", "pate fraiche", "jambon sous vide"],
  petits_plaisirs: ["biscuit apero", "gateau apero", "creme glacee", "bonbon haribo"],
  bebe_enfant: ["lingette bebe", "lait bebe", "lait infantile", "petit pot", "cahier d ecole", "trousse d ecole"],
  boucherie_poisson: ["jambon blanc", "jambon cru", "pave de saumon", "filet de poulet"],
};

// Mots isolés. Les mots sont déjà au singulier et sans accents (voir sing et norm).
const WORDS = {
  fruits_legumes: "pomme poire banane orange clementine mandarine citron citron-vert fraise framboise myrtille cerise raisin peche nectarine abricot prune kiwi mangue ananas melon pasteque avocat figue grenade " +
    "tomate courgette aubergine poivron carotte pomme-de-terre patate oignon echalote ail poireau chou brocoli chou-fleur epinard salade laitue roquette mache concombre radis betterave celeri fenouil champignon courge potiron butternut " +
    "haricot-vert artichaut asperge navet panais persil basilic coriandre menthe ciboulette thym romarin gingembre legume fruit herbe mais patate-douce endive cresson",
  boucherie_poisson: "poulet dinde canard porc boeuf veau agneau lapin steak escalope cote entrecote rumsteck bavette hache saucisse merguez chipolata lardon bacon jambon saucisson chorizo rillette pate-de-campagne " +
    "poisson saumon cabillaud colin merlu thon truite dorade bar sardine maquereau crevette gambas moule huitre calamar poulpe langoustine coquille-saint-jacques noix-de-saint-jacques saumon-fume cuisse blanc-de-poulet roti andouillette boudin foie viande volaille charcuterie",
  cremerie: "lait yaourt yogourt yoghourt fromage camembert brie emmental gruyere comte mozzarella parmesan chevre roquefort raclette reblochon mimolette cantal feta ricotta mascarpone boursin kiri vache-qui-rit beurre creme oeuf skyr faisselle petit-suisse flan danette liegeois fromage-blanc",
  boulangerie: "pain baguette croissant brioche pain-au-chocolat viennoiserie tortilla wrap burger-bun bun pita naan pain-de-mie tarte eclair madeleine financier chausson galette-des-rois religieuse",
  epicerie_salee: "pate spaghetti linguine tagliatelle penne fusilli macaroni coquillette farfalle lasagne raviolis tortellini gnocchi nouille vermicelle riz semoule couscous boulgour quinoa lentille pois-chiche farine maizena fecule polenta " +
    "huile vinaigre moutarde ketchup mayonnaise sauce pesto sel poivre epice curry paprika cumin cannelle herbes-de-provence bouillon cube miso sauce-soja soja nuoc-mam tabasco harissa " +
    "conserve thon sardine-en-boite cornichon olive capre tomate-pelee coulis passata concentre cassoulet raviolis-en-boite soupe knorr maggi levure bicarbonate gelatine chapelure tapenade houmous tahini lait-de-coco algue nori wasabi",
  epicerie_sucree: "sucre cassonade cereale muesli granola corn-flakes flocons-d-avoine avoine cafe the infusion cappuccino nesquik cacao confiture miel nutella pate-a-tartiner compote speculoos gaufre biscotte crepe sirop vanille levure-chimique pepites-de-chocolat sucre-glace",
  surgeles: "surgele glace-en-bac nugget poisson-pane frites-surgelees",
  boissons: "eau coca coca-cola cola pepsi fanta sprite orangina schweppes limonade soda ice-tea perrier badoit evian vittel volvic san-pellegrino jus biere vin rose champagne cidre whisky vodka rhum gin pastis ricard aperitif spiritueux liqueur sirop-de-fruit smoothie red-bull energy canette tonic kombucha",
  petits_plaisirs: "chocolat bonbon bonbons haribo sucette caramel nougat guimauve chips curly tuc bretzel cacahuete cacahuetes pistache noix-de-cajou amande-grillee gateau cookie brownie muffin cupcake biscuit oreo kinder kitkat snickers mars twix bounty m-m glace sorbet esquimau cornetto magnum macaron chouchou pop-corn popcorn confiserie friandise dessert mousse",
  bebe_enfant: "couche lingette-bebe petit-pot biberon tetine doudou cahier stylo crayon gomme colle trousse cartable feutre classeur surligneur compas regle",
  hygiene_beaute: "savon shampoing shampooing apres-shampoing dentifrice brosse deodorant parfum rasoir mousse-a-raser creme-visage maquillage mascara vernis coton demaquillant serviette-hygienique tampon protege-slip mouchoir gel-douche gel-hydroalcoolique",
  maison: "lessive adoucissant detergent eponge sopalin essuie-tout javel nettoyant degraissant desinfectant balai serpilliere sac-poubelle ampoule pile allumette bougie anticalcaire deboucheur lave-vitre vaisselle",
};

const toMap = (obj) => {
  const m = new Map();
  for (const [cat, words] of Object.entries(obj)) {
    for (const w of words.split(/\s+/).filter(Boolean)) {
      const k = norm(w.replace(/-/g, " ")).split(" ").map(sing).join(" ");
      if (!m.has(k)) m.set(k, cat);
    }
  }
  return m;
};
const WORD_MAP = toMap(WORDS);
const PHRASE_LIST = Object.entries(PHRASES)
  .flatMap(([cat, list]) => list.map((p) => [norm(p), cat]))
  .sort((a, b) => b[0].length - a[0].length);

/** Mots utiles d'un nom d'article, au singulier. */
function tokens(name) {
  return norm(name).split(" ").filter(Boolean).filter((t) => !/^\d+$/.test(t)).map(sing).filter((t) => !NOISE.has(t));
}

/**
 * Classement local par mots-clés. Renvoie la clé du rayon, ou null si l'article est inconnu.
 * Principe : un qualificatif « surgelé » l'emporte ; ensuite les expressions connues ; ensuite le premier mot qui désigne un produit
 * (en français le produit vient d'abord : « jus de pomme », « sauce tomate », « gâteau chocolat »).
 */
export function classify(name) {
  const toks = tokens(name);
  if (!toks.length) return null;
  if (toks.some((t) => FROZEN.has(t))) return "surgeles";
  const flat = " " + norm(name).split(" ").map(sing).join(" ") + " ";
  for (const [phrase, cat] of PHRASE_LIST) {
    const p = " " + phrase.split(" ").map(sing).join(" ") + " ";
    if (flat.includes(p)) return cat;
  }
  for (const t of toks) {
    const cat = WORD_MAP.get(t) || WORD_MAP.get(sing(t));
    if (cat) return cat;
  }
  return null;
}

/** Clé normalisée d'un article pour les règles du foyer (les corrections de l'utilisateur). */
export const ruleKey = (name) => tokens(name).join(" ") || norm(name);

/** Vrai si l'article acheté se range au frigo, au congélateur ou au placard (faux pour l'hygiène et l'entretien). */
export const isStock = (key) => key !== "hygiene_beaute" && key !== "maison";
