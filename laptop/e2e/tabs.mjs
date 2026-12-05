import { chromium } from "playwright-core";
const BASE = process.env.UI_BASE ?? "https://<server-host>.<tailnet>.ts.net/ui/";
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
const panel = () => page.locator("div.relative.flex-1 > div.h-full:not(.hidden)");
await page.goto(BASE);
await page.evaluate(() => {
  localStorage.setItem("playground-decide-model", JSON.stringify("decide-jev-0.8b"));
  localStorage.setItem("playground-video-model", JSON.stringify("video-ltx2.5"));
  localStorage.setItem("ext-video-settings", JSON.stringify({ quality: "custom", pipeline: "two_stage", width: 256, height: 256, frames: 17, steps: 8, cfg: 3, stg: 1, refine: 2, audioGuidance: 7, seed: 7, lockSeed: true }));
});
async function tab(name) { await page.goto(BASE + "#/playground"); await page.reload(); await page.waitForTimeout(1000); await page.getByRole("tab", { name, exact: true }).click(); await page.waitForTimeout(700); }
const sections = async () => (await panel().locator("aside summary").allTextContents()).map((s) => s.trim()).join(" | ");

await tab("Decide");
console.log("decide panel:", await sections());
await panel().getByRole("button", { name: "Support ticket" }).click();
await panel().getByRole("button", { name: "Decide" }).click();
await page.waitForSelector("text=/ms ·/", { timeout: 300000 });
console.log("decide:", await panel().locator("text=/ms ·/").first().textContent(), "| badges:", (await panel().locator("span.rounded.px-1\\.5").allTextContents()).join(","));
await page.screenshot({ path: OUT + "decide-tab.png" });

await tab("Realtime");
console.log("realtime panel:", await sections(), "| gear gone:", !(await panel().locator('button[title="Realtime settings"]').count()));

await tab("Video");
console.log("video panel:", await sections());
await panel().locator("#video-prompt").fill("a red ball bouncing on grass, cheerful whistle");
await panel().getByRole("button", { name: /Generate .* video/ }).click();
const t = Date.now();
await page.waitForFunction(() => document.querySelector("div.h-full:not(.hidden) figure video") || document.querySelector("div.h-full:not(.hidden) span.text-destructive.text-sm"), null, { timeout: 580000 });
const err = await panel().locator("span.text-destructive.text-sm").first().textContent().catch(() => null);
console.log("video:", err ? "ERROR " + err : await panel().locator("figcaption .text-muted-foreground").first().textContent(), `(${Math.round((Date.now() - t) / 1000)} s)`);
await page.screenshot({ path: OUT + "video-tab.png" });

await page.setViewportSize({ width: 400, height: 860 }); await page.waitForTimeout(400);
await panel().getByRole("button", { name: /show controls/i }).click(); await page.waitForTimeout(400);
await page.screenshot({ path: OUT + "phone-video-controls.png" });
console.log("page errors:", errors.length ? errors : "none");
await b.close();
