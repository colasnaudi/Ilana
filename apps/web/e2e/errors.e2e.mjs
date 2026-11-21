/**
 * Cas d'erreur en conditions réelles : zone trop grande, zone sans couverture LiDAR (en mer),
 * parcelle coupée à blanc. Pile lancée, réseau requis.
 *
 *   pnpm --filter web e2e:errors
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
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const check = (ok, label) => {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) errors.push(label);
};

async function draw(points) {
  await page.getByRole("button", { name: "Dessiner une zone" }).click();
  const box = await page.getByRole("application").boundingBox();
  for (const [fx, fy] of points) {
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await page.waitForTimeout(120);
  }
  await page.keyboard.press("Enter");
}

await page.goto(BASE, { waitUntil: "load" });
await page.getByText("Services opérationnels").waitFor({ timeout: 20_000 });
await page.waitForTimeout(1500);

// 1. Zone trop grande (vue initiale : tout le littoral landais)
await draw([
  [0.5, 0.3],
  [0.8, 0.3],
  [0.8, 0.7],
  [0.5, 0.7],
]);
await page.getByRole("heading", { name: "Zone dessinée" }).waitFor();
const tooBig = page.getByText(/dépasse 200 ha/);
await tooBig.waitFor();
check(
  await page.getByRole("button", { name: "Estimer cette parcelle" }).isDisabled(),
  "zone trop grande : bouton désactivé et message",
);
await page.screenshot({ path: `${OUT}/e1-trop-grande.png` });

// 2. Zone en mer : zoom au large puis petit polygone
const box = await page.getByRole("application").boundingBox();
const sea = { x: box.x + box.width * 0.08, y: box.y + box.height * 0.5 };
await page.mouse.move(sea.x, sea.y);
for (let i = 0; i < 12; i++) {
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(150);
}
await page.waitForTimeout(1500);
await draw([
  [0.45, 0.45],
  [0.55, 0.45],
  [0.55, 0.55],
  [0.45, 0.55],
]);
await page.getByRole("heading", { name: "Zone dessinée" }).waitFor();
await page.waitForTimeout(800);
console.log(
  "  surface en mer :",
  await page.getByText("Surface", { exact: true }).locator("..").innerText(),
);
await page.getByRole("button", { name: "Estimer cette parcelle" }).click();
const alert = page.getByRole("alert").filter({ hasText: "LiDAR" });
await alert.waitFor({ timeout: 60_000 });
console.log("  message :", (await alert.innerText()).replace(/\n/g, " / "));
check(
  (await alert.innerText()).includes("ne couvre pas encore"),
  "pas de couverture : message et consigne",
);
check(
  (await page.getByRole("radio", { name: "Photo aérienne", checked: true }).count()) === 1,
  "pas de couverture : retour à la carte",
);
await page.screenshot({ path: `${OUT}/e2-sans-lidar.png` });

// 3. Parcelle coupée à blanc
await page.getByRole("combobox", { name: "Où se trouve la parcelle ?" }).fill("40094 B 248");
await page.keyboard.press("Enter");
await page.getByRole("heading", { name: "Parcelle B 248" }).waitFor();
await page.getByRole("button", { name: "Estimer cette parcelle" }).click();
await page
  .getByText(/Aucun arbre de plus de 5 m repéré|Zone peu boisée|Valeur indicative du bois sur pied/)
  .first()
  .waitFor({ timeout: 180_000 });
await page.waitForTimeout(1000);
const panel = await page.getByRole("complementary", { name: "Parcelle" }).innerText();
const state = panel.includes("Aucun arbre de plus de 5 m")
  ? "aucun arbre"
  : panel.includes("Zone peu boisée")
    ? "zone peu boisée"
    : "boisée";
console.log(
  "  B 248 :",
  state,
  "—",
  panel
    .split("\n")
    .filter((l) => /arbre|boisée|couvrent|€/.test(l))
    .slice(0, 4)
    .join(" / "),
);
check(state !== "boisée", "coupe rase : état explicite (aucun arbre ou peu boisée)");
await page.getByRole("radio", { name: "Photo aérienne" }).click();
await page.screenshot({ path: `${OUT}/e3-coupe.png` });

console.log("erreurs :", errors.length ? errors : "aucune");
await browser.close();
process.exit(errors.length ? 1 : 0);
