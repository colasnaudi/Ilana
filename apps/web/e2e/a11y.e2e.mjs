/**
 * Audit d'accessibilité (axe-core, règles WCAG 2.1 A/AA) sur les écrans clés :
 * page d'accueil, carte, parcelle choisie, résultats, Mes parcelles. Pile lancée, réseau requis.
 *
 *   pnpm --filter web e2e:a11y
 */
import { createRequire } from "node:module";
import { chromium } from "playwright-core";

const require = createRequire(import.meta.url);
const AXE = require.resolve("axe-core/axe.min.js");
const BASE = process.env.SYLVA_URL ?? "http://localhost:5173/carte";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

async function audit(label) {
  await page.addScriptTag({ path: AXE });
  const res = await page.evaluate(async () => {
    // Les canevas WebGL (carte, 3D) et leurs commandes tierces sont exclus : non auditables.
    const r = await window.axe.run(
      { exclude: [[".maplibregl-canvas-container"], ["canvas"]] },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } },
    );
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes
        .slice(0, 3)
        .map((n) => `${n.target.join(" ")} — ${n.failureSummary.split("\n")[1] ?? ""}`),
      count: v.nodes.length,
    }));
  });
  console.log(
    `\n## ${label} : ${res.length ? `${res.length} règle(s) en échec` : "aucune violation"}`,
  );
  for (const v of res) {
    console.log(`- [${v.impact}] ${v.id} (${v.count}) : ${v.help}`);
    for (const n of v.nodes) console.log(`    ${n}`);
  }
  return res.length;
}

let total = 0;
await page.goto(new URL("/", BASE).href, { waitUntil: "load" });
await page.getByRole("heading", { level: 1 }).waitFor();
await page.waitForTimeout(2000); // fin de l'apparition des houppiers
total += await audit("Page d'accueil");

await page.goto(BASE, { waitUntil: "load" });
await page.getByText("Services opérationnels").waitFor({ timeout: 20_000 });
total += await audit("Carte");

await page.getByRole("combobox", { name: "Où se trouve la parcelle ?" }).fill("40094 B 141");
await page.keyboard.press("Enter");
await page.getByRole("heading", { name: "Parcelle B 141" }).waitFor();
await page
  .getByText(/Forêt fermée/)
  .first()
  .waitFor();
total += await audit("Parcelle choisie");

await page.getByRole("button", { name: "Estimer cette parcelle" }).click();
await page.locator("#value-title").waitFor({ timeout: 120_000 });
await page.waitForTimeout(1500);
total += await audit("Résultats (vue 3D)");

await page.getByRole("button", { name: "Ajouter à Mes parcelles" }).click();
await page.getByRole("button", { name: "Dans Mes parcelles" }).click();
await page.getByRole("heading", { name: "Mes parcelles" }).waitFor();
total += await audit("Mes parcelles");

const search = page.getByRole("combobox", { name: "Où se trouve la parcelle ?" });
await search.fill("");
await search.click();
await page.getByRole("region", { name: "Recherches récentes" }).waitFor();
total += await audit("Recherches récentes");

await browser.close();
process.exit(total ? 1 : 0);
