import { chromium } from "playwright-core";
const BASE = process.env.UI_BASE ?? "https://<server-host>.<tailnet>.ts.net/ui/";
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } });
const page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
const panel = () => page.locator("div.relative.flex-1 > div.h-full:not(.hidden)");
async function tab(name) { await page.goto(BASE + "#/playground"); await page.waitForTimeout(800); await page.getByRole("tab", { name, exact: true }).click(); await page.waitForTimeout(800); }
const errText = async () => (await panel().locator("span.text-destructive.text-sm").first().textContent().catch(() => null));

// IMAGES: Z-Image turbo 512, steps 4
await page.goto(BASE);
await page.evaluate(() => { localStorage.setItem("playground-image-model", JSON.stringify("image-z-turbo")); localStorage.setItem("ext-image-settings", JSON.stringify({ width: 512, height: 512, count: 1, seed: 5, lockSeed: true, steps: 4, guidance: 1, negative: "", strength: 0.6, transparent: false, mode: "edit" })); });
await tab("Images");
console.log("images panel sections:", (await panel().locator("aside summary").allTextContents()).map((s) => s.trim()).join(" | "));
await panel().locator("#image-prompt").fill("a lighthouse at dusk, watercolor");
await panel().getByRole("button", { name: /Generate image/ }).click();
let t = Date.now();
await page.waitForFunction(() => document.querySelector("div.h-full:not(.hidden) figure img") || document.querySelector("div.h-full:not(.hidden) span.text-destructive.text-sm"), null, { timeout: 400000 });
console.log("image:", (await errText()) ?? (await panel().locator("figcaption .text-muted-foreground").first().textContent()), `${Math.round((Date.now() - t) / 1000)}s`);
await page.screenshot({ path: OUT + "images-tab.png" });

// SPEECH: kokoro
await page.evaluate(() => localStorage.setItem("playground-speech-model", JSON.stringify("tts-kokoro")));
await tab("Speech");
await page.waitForTimeout(2500);
console.log("voice options:", await panel().locator("aside select").first().locator("option").count());
await panel().getByPlaceholder("Type what to say…").fill("Hello from the new speech tab. This clip is saved in history.");
await panel().getByRole("button", { name: "Speak" }).click();
await page.waitForFunction(() => document.querySelector("div.h-full:not(.hidden) audio[src]") || document.querySelector("div.h-full:not(.hidden) span.text-destructive.text-sm"), null, { timeout: 300000 });
console.log("speech:", (await errText()) ?? (await panel().locator(".text-muted-foreground.truncate.text-xs").first().textContent()));
await page.screenshot({ path: OUT + "speech-tab.png" });

// TRANSCRIPTION: feed the kokoro clip via file input
const audioSrc = await panel().locator("audio[src]").first().getAttribute("src");
const bytes = await page.evaluate(async (u) => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())), audioSrc);
await page.evaluate(() => localStorage.setItem("playground-audio-model", JSON.stringify("stt-qwen3-asr")));
await tab("Transcription");
await panel().locator('input[type=file]').setInputFiles({ name: "hello.wav", mimeType: "audio/wav", buffer: Buffer.from(bytes) });
await panel().getByRole("button", { name: "Transcribe" }).click();
await page.waitForFunction(() => document.querySelector("div.h-full:not(.hidden) pre") || document.querySelector("div.h-full:not(.hidden) span.text-destructive.text-sm"), null, { timeout: 300000 });
console.log("transcript:", (await errText()) ?? (await panel().locator("pre").first().textContent()), "|", await panel().locator("pre + div").first().textContent().catch(() => ""));
await page.screenshot({ path: OUT + "transcribe-tab.png" });

// HISTORY survives reload
await page.reload(); await page.waitForTimeout(1000);
for (const name of ["Images", "Speech", "Transcription"]) {
  await tab(name);
  await panel().getByRole("button", { name: "History" }).click(); await page.waitForTimeout(500);
  console.log(name, "history entries:", await page.locator("[role=menuitem]").count() - 1);
  await page.keyboard.press("Escape");
}
console.log("page errors:", errors.length ? errors : "none");
await b.close();
