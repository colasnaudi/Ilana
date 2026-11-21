/**
 * Parcours réel de la carte 2D dans Chrome (pile docker compose lancée, réseau requis) :
 * recherche par commune + section/numéro, estimation, clic sur une parcelle, dessin d'une zone,
 * captures bureau / tablette / mobile.
 *
 *   pnpm e2e                         # captures dans e2e/screenshots/
 *   CHROME_PATH=/chemin/chrome pnpm e2e
 *
 * Utilise playwright-core avec le Chrome installé (aucun navigateur téléchargé). Hors CI.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const OUT = process.argv[2] ?? "e2e/screenshots";
const BASE = process.env.SYLVA_URL ?? "http://localhost:5173/carte";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  // GPU réel si disponible (macOS : Metal), sinon rendu logiciel.
  args: process.env.SYLVA_E2E_SOFTWARE
    ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    : ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 860 } });
const errors = [];
// Les erreurs de chargement sont classées par URL : une tuile IGN absente (404 en bord de
// couverture) ou une source IGN momentanément indisponible (502 de notre API, message clair à
// l'écran) ne sont pas des défauts de Sylva ; tout le reste fait échouer le scénario.
const external = [];
page.on("console", (m) => {
  if (m.type() === "error" && !m.text().startsWith("Failed to load resource"))
    errors.push(m.text());
});
page.on("response", (r) => {
  if (r.status() < 400) return;
  const u = r.url();
  const line = `${r.status()} ${u.slice(0, 140)}`;
  if (u.includes("data.geopf.fr/wmts")) external.push(line);
  else if (r.status() === 502 && u.includes("/api/"))
    external.push(`${line} (source IGN indisponible)`);
  else errors.push(line);
});
page.on("pageerror", (e) => errors.push(String(e)));
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });

await page.goto(BASE, { waitUntil: "load" });
await page.getByText("Services opérationnels").waitFor({ timeout: 20000 });
await page.waitForTimeout(1500);
await shot("1-accueil");

await page.getByRole("combobox", { name: "Où se trouve la parcelle ?" }).fill("Escource");
await page
  .getByRole("button", { name: /Escource/ })
  .first()
  .click();
await page.getByRole("textbox", { name: "Section" }).fill("B");
await page.getByRole("textbox", { name: "Numéro" }).fill("141");
await page.getByRole("button", { name: "Trouver" }).click();
await page.getByRole("heading", { name: "Parcelle B 141" }).waitFor();
await page.getByText("Forêt fermée de pin maritime pur").waitFor();
await page.waitForTimeout(2500);
await shot("2-parcelle");

await page.getByRole("button", { name: "Estimer cette parcelle" }).click();
// Fin du traitement : le panneau de résultats s'affiche.
await page.locator("#value-title").waitFor({ timeout: 120000 });
// Vue 3D : affichée automatiquement, arbres survolables.
await page.getByRole("radio", { name: "Vue 3D", checked: true }).waitFor();
await page.locator("canvas[data-engine]").waitFor();
await page.waitForTimeout(1500);
const c3d = await page.locator("canvas[data-engine]").boundingBox();
let card = false;
for (let i = 0; i < 12 && !card; i++) {
  await page.mouse.move(
    c3d.x + c3d.width * (0.42 + i * 0.015),
    c3d.y + c3d.height * (0.5 + i * 0.01),
  );
  await page.waitForTimeout(150);
  card = await page
    .getByText(/^Arbre n°/)
    .first()
    .isVisible();
}
console.log("3D : fiche arbre au survol :", card ? "oui" : "NON");
if (!card) errors.push("aucune fiche d'arbre au survol de la vue 3D");
await page.screenshot({ path: `${OUT}/3-vue-3d.png` });
await page.getByRole("radio", { name: "Carte" }).click();
await page.waitForTimeout(800);
console.log(
  "résultat :",
  await page.locator("#value-title").locator("xpath=following-sibling::p[1]").innerText(),
);

// Clic sur une parcelle voisine (au nord-est de la sélection)
const map = page.getByRole("application");
const box = await map.boundingBox();
await page.mouse.click(box.x + box.width * 0.5 + 260, box.y + box.height * 0.5 - 160);
await page.waitForTimeout(2500);
console.log(
  "après clic :",
  await page
    .locator("#parcel-title")
    .innerText()
    .catch(() => "?"),
);
await shot("4-clic");

// Dessin d'un polygone
await page.getByRole("button", { name: "Dessiner une zone" }).click();
const cx = box.x + box.width / 2,
  cy = box.y + box.height / 2;
const pts = [
  [-120, -80],
  [100, -100],
  [140, 90],
  [-90, 110],
];
for (const [dx, dy] of pts) {
  await page.mouse.click(cx + dx, cy + dy);
  await page.waitForTimeout(150);
}
await shot("5-dessin-en-cours");
await page.mouse.click(cx + pts[0][0], cy + pts[0][1]);
await page.getByRole("heading", { name: "Zone dessinée" }).waitFor();
await page.waitForTimeout(1500);
console.log(
  "zone dessinée :",
  (await page.locator("dl").first().innerText()).replace(/\n/g, " | "),
);
await shot("6-zone-dessinee");

await page.setViewportSize({ width: 820, height: 1180 });
await page.waitForTimeout(1500);
await shot("7-tablette");
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(1200);
await shot("8-mobile");

console.log("erreurs :", errors.length ? errors : "aucune");
if (external.length) console.log("incidents externes (non bloquants) :", external);
await browser.close();
if (errors.length) process.exit(1);
