/**
 * Mesure de fluidité de la scène 3D avec le mode démonstration (?demo3d=N&perf) :
 * images par seconde en rotation continue, délai d'apparition de la fiche au survol.
 *
 *   pnpm perf3d                  # 50 000 et 100 000 arbres
 *   pnpm perf3d 200000
 *
 * Utilise le GPU réel via Chrome (macOS : ANGLE Metal). Pile docker compose lancée (front seul
 * suffit : la démo ne sollicite pas le serveur, hormis la config des essences).
 */
import { chromium } from "playwright-core";

const SIZES = process.argv.slice(2).map(Number).filter(Boolean);
const BASE = process.env.SYLVA_URL ?? "http://localhost:5173/carte";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});

let failed = false;
for (const n of SIZES.length ? SIZES : [50_000, 100_000]) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}?demo3d=${n}&perf`, { waitUntil: "load" });
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  });
  await page.waitForFunction(() => document.body.innerText.includes("Hauteur des arbres"));
  // Attendre la fin de la diffusion (le bandeau d'avancement disparaît).
  const t0 = Date.now();
  await page.waitForFunction(() => !document.body.innerText.includes("Repérage des arbres"), null, {
    timeout: 120_000,
  });
  const streamS = (Date.now() - t0) / 1000;
  await page.waitForTimeout(1000);
  const fps = await page.evaluate(async () => {
    const f0 = window.__sylvaFrames ?? 0;
    const t0 = performance.now();
    await new Promise((r) => setTimeout(r, 5000));
    return ((window.__sylvaFrames ?? 0) - f0) / ((performance.now() - t0) / 1000);
  });
  const box = await page.locator("canvas[data-engine]").boundingBox();
  const lat = [];
  for (let i = 0; i < 8; i++) {
    const t = Date.now();
    await page.mouse.move(
      box.x + box.width * (0.4 + i * 0.03),
      box.y + box.height * (0.55 + i * 0.02),
    );
    try {
      await page
        .getByText(/^Arbre n°/)
        .first()
        .waitFor({ timeout: 2000 });
      lat.push(Date.now() - t);
    } catch {
      lat.push(NaN);
    }
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.waitForTimeout(150);
  }
  lat.sort((a, b) => a - b);
  console.log(
    `${n.toLocaleString("fr-FR")} arbres : diffusion ${streamS.toFixed(1)} s, ${fps.toFixed(0)} img/s, survol → fiche médian ${lat[4]} ms (${renderer})`,
  );
  if (errors.length || fps < 50) failed = true;
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
