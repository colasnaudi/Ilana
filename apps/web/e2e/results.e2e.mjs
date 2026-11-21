/**
 * Panneau de résultats en conditions réelles (pile lancée, réseau) : parcelle d'Escource,
 * réglages (prix, prélèvement, essence), export CSV, résumé imprimé en PDF par Chrome.
 *
 *   pnpm --filter web e2e:results      # fichiers dans e2e/screenshots/
 */
import { mkdirSync, readFileSync } from "node:fs";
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
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error" && !m.text().startsWith("Failed to load resource"))
    errors.push(m.text());
});

const valueText = () =>
  page.locator("#value-title").locator("xpath=following-sibling::p[1]").innerText();
const low = async () => Number((await valueText()).split(" à ")[0].replace(/[^\d]/g, ""));

await page.goto(BASE, { waitUntil: "load" });
await page.getByRole("combobox", { name: "Où se trouve la parcelle ?" }).fill("40094 B 141");
await page.keyboard.press("Enter");
await page.getByRole("heading", { name: "Parcelle B 141" }).waitFor();
await page.getByRole("button", { name: "Estimer cette parcelle" }).click();
// Le résumé imprimable (masqué à l'écran) porte le même titre : on vise celui du panneau.
await page.locator("#value-title").waitFor({ timeout: 120_000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/r1-resultats.png` });
const v0 = await low();
console.log("valeur :", await valueText());
console.log("confiance :", await page.getByRole("heading", { name: /^Confiance/ }).innerText());

// Onglet « Valeur et prix ». Prix ×1,5 : la valeur suit (arrondi d'affichage à la centaine)
await page.getByRole("tab", { name: "Valeur et prix" }).click();
const t0 = Date.now();
await page.getByRole("slider", { name: /Prix du bois/ }).fill("1.5");
await page.getByText("150 % des barèmes", { exact: true }).waitFor();
const v1 = await low();
console.log(`prix 150 % : ${v0} → ${v1} € (${Date.now() - t0} ms)`);
if (Math.abs(v1 - 1.5 * v0) > 150)
  errors.push(`valeur incohérente après changement de prix : ${v0} → ${v1}`);

await page.getByRole("slider", { name: /Part du volume récoltée/ }).fill("0.35");
console.log(
  "récolte :",
  await page
    .getByText(/^Récolte de/)
    .first()
    .innerText(),
);
// Onglet « Peuplement » : âge et essence ; puis la synthèse pour l'accroissement.
await page.getByRole("tab", { name: "Peuplement" }).click();
await page.getByRole("spinbutton", { name: /Âge du peuplement/ }).fill("30");
await page.getByRole("tab", { name: "Synthèse" }).click();
console.log(
  "accroissement :",
  (
    await page
      .getByRole("complementary", { name: "Parcelle" })
      .getByText("Accroissement", { exact: true })
      .locator("..")
      .innerText()
  ).replace(/\n/g, " | "),
);
await page.getByRole("tab", { name: "Peuplement" }).click();
await page.getByRole("combobox", { name: "Essence principale" }).selectOption("chene");
console.log(
  "bandeau feuillus :",
  (await page.getByRole("button", { name: "Relancer le repérage" }).count()) === 1 ? "oui" : "NON",
);
await page.getByRole("combobox", { name: "Essence principale" }).selectOption("pin_maritime");
await page.screenshot({ path: `${OUT}/r2-reglages.png`, fullPage: true });

// Export CSV réel
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "Arbres (CSV)" }).click(),
]);
const csvPath = `${OUT}/${download.suggestedFilename()}`;
await download.saveAs(csvPath);
const csv = readFileSync(csvPath, "utf8").split("\r\n");
console.log(
  `CSV : ${download.suggestedFilename()}, ${csv.length - 3} arbres ; en-tête : ${csv[1].slice(0, 60)}… ; 1re ligne : ${csv[2]}`,
);

// Résumé imprimé : rendu « print » réel de Chrome, en PDF
await page.emulateMedia({ media: "print" });
await page.screenshot({ path: `${OUT}/r3-impression.png`, fullPage: true });
await page.pdf({ path: `${OUT}/resume.pdf`, format: "A4" });
await page.emulateMedia({ media: "screen" });
console.log("PDF :", `${OUT}/resume.pdf`);

console.log("erreurs :", errors.length ? errors : "aucune");
await browser.close();
process.exit(errors.length ? 1 : 0);
