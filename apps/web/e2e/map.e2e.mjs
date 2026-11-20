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
const BASE = process.env.SYLVA_URL ?? "http://localhost:5173/";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 860 } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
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
await page.getByText("Estimation terminée").waitFor({ timeout: 120000 });
await shot("3-estimation");
console.log("résultat :", (await page.locator("dl").last().innerText()).replace(/\n/g, " | "));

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

console.log("erreurs console :", errors.length ? errors : "aucune");
await browser.close();
if (errors.length) process.exit(1);
