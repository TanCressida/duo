// Emojis d'ingrédients et de plats : dictionnaire local, sans réseau. Purement décoratif : le nom reste toujours écrit à côté.
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").replace(/\s+/g, " ").trim();

// Les entrées les plus longues passent en premier (« pomme de terre » avant « pomme », « sauce tomate » avant « tomate »).
const FOOD = [
  ["pomme de terre", "🥔"], ["pommes de terre", "🥔"], ["sauce tomate", "🥫"], ["tomates concassees", "🥫"], ["creme fraiche", "🥛"], ["fromage rape", "🧀"],
  ["petits pois", "🫛"], ["haricots verts", "🫛"], ["haricot", "🫘"], ["lentille", "🫘"], ["pois chiche", "🫘"],
  ["poulet", "🍗"], ["dinde", "🍗"], ["porc", "🥩"], ["boeuf", "🥩"], ["steak", "🥩"], ["veau", "🥩"], ["agneau", "🥩"], ["jambon", "🍖"], ["lardon", "🥓"], ["bacon", "🥓"], ["saucisse", "🌭"], ["merguez", "🌭"],
  ["saumon", "🐟"], ["poisson", "🐟"], ["thon", "🐟"], ["cabillaud", "🐟"], ["crevette", "🦐"],
  ["oeuf", "🥚"], ["lait", "🥛"], ["fromage", "🧀"], ["mozzarella", "🧀"], ["emmental", "🧀"], ["parmesan", "🧀"], ["beurre", "🧈"], ["yaourt", "🥛"], ["creme", "🥛"],
  ["courgette", "🥒"], ["concombre", "🥒"], ["aubergine", "🍆"], ["poivron", "🫑"], ["tomate", "🍅"], ["carotte", "🥕"], ["oignon", "🧅"], ["echalote", "🧅"], ["ail", "🧄"], ["champignon", "🍄"], ["brocoli", "🥦"], ["chou", "🥬"], ["salade", "🥬"], ["epinard", "🥬"], ["mais", "🌽"], ["avocat", "🥑"], ["patate douce", "🍠"], ["potiron", "🎃"], ["courge", "🎃"], ["poireau", "🥬"],
  ["riz", "🍚"], ["pate", "🍝"], ["spaghetti", "🍝"], ["tagliatelle", "🍝"], ["nouille", "🍜"], ["semoule", "🌾"], ["quinoa", "🌾"], ["farine", "🌾"], ["chapelure", "🍞"], ["pain", "🍞"], ["tortilla", "🫓"], ["wrap", "🫓"],
  ["miso", "🥣"], ["soja", "🥢"], ["huile", "🫒"], ["olive", "🫒"], ["moutarde", "🟡"], ["vinaigre", "🍶"], ["miel", "🍯"], ["sucre", "🍬"], ["chocolat", "🍫"], ["sel", "🧂"], ["poivre", "🧂"],
  ["citron", "🍋"], ["pomme", "🍎"], ["banane", "🍌"], ["fraise", "🍓"], ["orange", "🍊"], ["poire", "🍐"], ["raisin", "🍇"],
];
const DISH = [
  ["gratin", "🧀"], ["lasagne", "🍝"], ["spaghetti", "🍝"], ["carbonara", "🍝"], ["pate", "🍝"], ["poulet", "🍗"], ["poisson", "🐟"], ["saumon", "🐟"], ["risotto", "🍚"], ["riz", "🍚"], ["omelette", "🍳"], ["oeuf", "🍳"], ["quiche", "🥧"], ["tarte", "🥧"],
  ["salade", "🥗"], ["soupe", "🍲"], ["veloute", "🍲"], ["potage", "🍲"], ["pizza", "🍕"], ["burger", "🍔"], ["tacos", "🌮"], ["wrap", "🌯"], ["curry", "🍛"], ["poulet", "🍗"], ["poisson", "🐟"], ["saumon", "🐟"],
  ["saute", "🥘"], ["mijote", "🥘"], ["ratatouille", "🥘"], ["boulette", "🧆"], ["croque", "🥪"], ["sandwich", "🥪"], ["tomate", "🍅"], ["courgette", "🥒"], ["pomme de terre", "🥔"], ["porc", "🥩"], ["boeuf", "🥩"],
];
const find = (table, text) => { const t = ` ${norm(text)}`; const hit = table.find(([k]) => t.includes(` ${k}`)); return hit ? hit[1] : ""; };
// Variante tolérante : « courgettes », « poulet (blancs) », « œufs »…
const loose = (table, text) => { const t = norm(text); const hit = table.find(([k]) => k.length >= 5 && t.includes(k)); return hit ? hit[1] : ""; };

export const foodEmoji = (name) => find(FOOD, name) || loose(FOOD, name);
export const dishEmoji = (title) => find(DISH, title) || loose(DISH, title) || "🍽️";
export const imageSearchUrl = (q) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`;
