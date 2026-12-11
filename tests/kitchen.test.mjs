// Tests de correspondance des ingrédients (src/kitchen.js) : on charge le module
// en retirant ses imports navigateur (api, store) pour tester les fonctions pures.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
let src = readFileSync(join(here, "../src/kitchen.js"), "utf8").replace(/^import .*$/gm, "");
src = 'const S={iso:()=>"",D:()=>({}),meId:()=>"",write:()=>{}};const api={};\n' + src;
const dir = mkdtempSync(join(tmpdir(), "kitchen-"));
const file = join(dir, "k.mjs");
writeFileSync(file, src);
const { splitQty, bestMatch, matchPantry, parseLines } = await import(file);

let failed = 0;
const eq = (a, b, m) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) { console.log("FAIL", m, JSON.stringify(a), "!=", JSON.stringify(b)); failed++; }
  else console.log("ok", m);
};
eq(splitQty("3 cuillères à soupe de chapelure"),{qty:"3 cuillères à soupe",name:"chapelure"},"qty cuillères");
eq(splitQty("6 œufs"),{qty:"6",name:"œufs"},"qty oeufs");
eq(splitQty("250 g de pâtes"),{qty:"250 g",name:"pâtes"},"qty g");
eq(splitQty("1 oignon"),{qty:"1",name:"oignon"},"qty oignon");
eq(splitQty("Sel"),{qty:null,name:"Sel"},"no qty");
eq(splitQty("une pincée de sel"),{qty:"une pincée",name:"sel"},"pincee");
const P=[["Œufs"],["Poulet (blancs)"],["Pâtes"],["Tomates concassées"],["Pommes de terre"],["Pommes"],["Courgettes"],["Fromage râpé"],["Lait demi-écrémé"],["Riz"],["Sauce tomate"],["Crème fraîche"]].map(([n],i)=>({id:i,name:n}));
const m=(n)=>bestMatch(n,P)?.name||null;
eq(m("oeuf"),"Œufs","oeuf~Œufs");
eq(m("Œufs"),"Œufs","Œufs");
eq(m("Poulet"),"Poulet (blancs)","poulet");
eq(m("Blanc de poulet"),"Poulet (blancs)","blanc de poulet");
eq(m("Pâtes"),"Pâtes","pates");
eq(m("pâte"),"Pâtes","pate sing");
eq(m("Tomates concassées"),"Tomates concassées","tomates concassees");
eq(m("tomate"),"Tomates concassées","tomate~concassees (tête)");
eq(m("Pomme de terre"),"Pommes de terre","pdt");
eq(m("Pommes"),"Pommes","pommes");
eq(m("pomme"),"Pommes","pomme");
eq(m("Courgette"),"Courgettes","courgette");
eq(m("Fromage"),"Fromage râpé","fromage");
eq(m("lait"),"Lait demi-écrémé","lait");
eq(m("Citron"),null,"citron absent");
eq(m("Sauce soja"),null,"soja absent");
eq(m("Crème"),"Crème fraîche","crème");
eq(m("Pâtes complètes"),"Pâtes","pates completes (le nom du stock est inclus)");
const r=matchPantry([{name:"Œufs"},{name:"Œuf"}],P);
eq(r.map(x=>x.item?.name||null),["Œufs",null],"un produit une fois");
eq(parseLines("- 2 oeufs\n3 c. à soupe miso\n\nSel").length,3,"parseLines");
if (failed) { console.log(failed + " échec(s)"); process.exit(1); }
