// Construit le site statique dans docs/ (publié par GitHub Pages).
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const version = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
rmSync("docs", { recursive: true, force: true });
mkdirSync("docs/icons", { recursive: true });

await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  format: "esm",
  target: ["safari16"],
  outfile: "docs/app.js",
  legalComments: "none",
});
await build({ entryPoints: ["src/app.css"], bundle: true, minify: true, outfile: "docs/app.css", target: ["safari16"] });

writeFileSync("docs/sw.js", readFileSync("src/sw.js", "utf8").replace("__VERSION__", version));
writeFileSync("docs/index.html", readFileSync("src/index.html", "utf8").replaceAll("__VERSION__", version));
cpSync("src/manifest.webmanifest", "docs/manifest.webmanifest");
cpSync("src/theme.js", "docs/theme.js");
cpSync("src/icons", "docs/icons", { recursive: true });
writeFileSync("docs/.nojekyll", "");
// Version classique figée (avant la refonte), servie sous /classic/.
cpSync("classic-dist", "docs/classic", { recursive: true });
console.log("build", version);
