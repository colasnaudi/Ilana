/**
 * Page d'accueil et « Mes parcelles » en conditions réelles (pile lancée, réseau) :
 * accueil → exemple → estimation → ajout de deux parcelles → total, export CSV,
 * persistance après rechargement, réouverture, retrait.
 *
 *   pnpm --filter web e2e:portfolio      # captures dans e2e/screenshots/
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const OUT = process.argv[2] ?? "e2e/screenshots";
const ORIGIN = new URL(process.env.SYLVA_URL ?? "http://localhost:5173/carte").origin;
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2, // captures nettes (image de l'accueil)
  acceptDownloads: true,
});
const errors = [];
const check = (ok, msg) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) errors.push(msg);
};
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error" && !m.text().startsWith("Failed to load resource"))
    errors.push(m.text());
});
const panel = () => page.getByRole("complementary", { name: "Parcelle" });
// Le panneau de la parcelle reste dans la page (masqué) : on vise la région « Mes parcelles ».
const mine = () => page.getByRole("region", { name: "Mes parcelles" });
const euros = (t) => t.split(" à ").map((x) => Number(x.replace(/[^\d]/g, "")));

async function estimate(ref, heading) {
  await page.getByRole("combobox", { name: "Où se trouve la parcelle ?" }).fill(ref);
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: heading }).waitFor();
  await page.getByRole("button", { name: "Estimer cette parcelle" }).click();
  await page.getByRole("button", { name: "Ajouter à Mes parcelles" }).waitFor({ timeout: 180_000 });
}

// 1. Accueil
await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
await page.waitForTimeout(2200);
await page.screenshot({ path: `${OUT}/p1-accueil.png` });
// Images chargées à la demande : on fait défiler la page avant la capture complète.
for (let y = 0; y < 8000; y += 600) {
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(80);
}
await page.waitForLoadState("networkidle");
check(
  await page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)),
  "accueil : toutes les images chargées",
);
await page.screenshot({ path: `${OUT}/p1-accueil-complet.png`, fullPage: true });
await page.evaluate(() => window.scrollTo(0, 0));
check(
  (await page.getByRole("heading", { level: 1 }).innerText()) === "Ta forêt,\narbre par arbre.",
  "accueil : titre",
);
check(
  (await page.locator(".crown-map .crown").count()) > 1000,
  "accueil : houppiers réels dessinés",
);
check(
  (await page.locator("script[src*='maplibre'], link[href*='maplibre']").count()) === 0,
  "accueil : MapLibre non chargé",
);
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto(`${ORIGIN}/`, { waitUntil: "load" });
await mobile.waitForTimeout(2200);
await mobile.screenshot({ path: `${OUT}/p1-accueil-mobile.png`, fullPage: true });
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth);
check(!overflow, "accueil mobile : pas de défilement horizontal");
await mobile.close();

// 2. Exemple → la carte affiche directement la parcelle
await page.getByRole("link", { name: "Essaie avec 40094 B 141" }).click();
await page.getByRole("heading", { name: "Parcelle B 141" }).waitFor({ timeout: 20_000 });
check(new URL(page.url()).search === "", "exemple : parcelle affichée, adresse nettoyée");

// 3. Deux parcelles ajoutées
await page.getByRole("button", { name: "Estimer cette parcelle" }).click();
await page.getByRole("button", { name: "Ajouter à Mes parcelles" }).waitFor({ timeout: 180_000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/p2-resultats.png` });
await page.getByRole("button", { name: "Ajouter à Mes parcelles" }).click();
await panel().getByText("Dans Mes parcelles.").waitFor();
check(true, "B 141 ajoutée");
await estimate("40094 B 249", "Parcelle B 249");
await page.getByRole("button", { name: "Ajouter à Mes parcelles" }).click();
const banner = await panel()
  .getByText(/Total de tes 2 parcelles/)
  .innerText();
console.log("  ", banner);
check(/Total de tes 2 parcelles/.test(banner), "B 249 ajoutée, total de 2 parcelles");
check(
  (await page.getByRole("button", { name: /^Mes parcelles/ }).innerText()).includes("2"),
  "compteur d'en-tête à 2",
);

// 4. Panneau Mes parcelles : total = somme des parcelles
await page.getByRole("button", { name: "Voir le total" }).click();
await page.getByRole("heading", { name: "Mes parcelles" }).waitFor();
const total = euros(await mine().locator(".kpi").innerText());
const rows = await panel()
  .getByRole("list", { name: "Parcelles gardées" })
  .getByRole("listitem")
  .all();
let low = 0;
let high = 0;
for (const li of rows) {
  const [l, h] = euros(await li.locator("p").nth(1).innerText());
  low += l;
  high += h;
}
console.log(`   total ${total.join(" à ")} € ; somme des lignes ${low} à ${high} €`);
check(rows.length === 2, "deux lignes");
check(
  Math.abs(total[0] - low) <= 200 && Math.abs(total[1] - high) <= 200,
  "total cohérent (arrondis)",
);
await page.screenshot({ path: `${OUT}/p3-mes-parcelles.png` });
await panel().screenshot({ path: `${OUT}/p3-panneau.png` }); // panneau entier

// 5. Export CSV
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "Exporter le total (CSV)" }).click(),
]);
const csvPath = `${OUT}/${download.suggestedFilename()}`;
await download.saveAs(csvPath);
const csv = readFileSync(csvPath, "utf8").trim().split("\r\n");
console.log("  ", csv.slice(1).join("\n    "));
check(
  csv[0].includes("Estimation indicative") && csv.length === 5,
  "CSV : avertissement, 2 lignes + total",
);

// 6. Persistance, réouverture, retrait
await page.goto(`${ORIGIN}/carte?vue=mes-parcelles`, { waitUntil: "load" });
await page.getByRole("heading", { name: "Mes parcelles" }).waitFor();
check(
  (await mine().getByRole("list", { name: "Parcelles gardées" }).getByRole("listitem").count()) ===
    2,
  "après rechargement : 2 parcelles",
);
await page.getByRole("button", { name: /^Ouvrir Parcelle B 141/ }).click();
await page.locator("#value-title").waitFor({ timeout: 60_000 });
await panel().getByText("Dans Mes parcelles.").waitFor({ timeout: 30_000 });
check(true, "réouverture de B 141 : résultats et statut « Dans Mes parcelles »");
await page.getByRole("button", { name: /^Mes parcelles/ }).click();
await page.getByRole("button", { name: /^Retirer Parcelle B 249/ }).click();
check(
  (await mine().getByRole("list", { name: "Parcelles gardées" }).getByRole("listitem").count()) ===
    1,
  "retrait de B 249",
);
await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
// L'accueil est chargé à la demande : on attend son rendu.
const link = await page
  .getByRole("link", { name: "Mes parcelles (1)" })
  .waitFor({ timeout: 10_000 })
  .then(() => true)
  .catch(() => false);
check(link, "accueil : lien Mes parcelles (1)");

console.log("erreurs :", errors.length ? errors : "aucune");
await browser.close();
process.exit(errors.length ? 1 : 0);
