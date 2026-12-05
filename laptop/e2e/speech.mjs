import { chromium } from "playwright-core";
const BASE = process.env.UI_BASE ?? "https://<server-host>.<tailnet>.ts.net/ui/";
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const page = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(BASE);
// reproduce the user's state: alias "lfm3-omni" selected with OpenAI voice "coral"
await page.evaluate(() => {
  localStorage.setItem("playground-speech-model", JSON.stringify("lfm3-omni"));
  localStorage.setItem("playground-speech-voice", JSON.stringify("coral"));
});
await page.reload();
const panel = () => page.locator("div.relative.flex-1 > div.h-full:not(.hidden)");

for (const tab of (process.argv[2] === "speech" ? [] : ["Chat", "Images", "Video", "Speech", "Transcription", "Realtime", "Decide"])) {
  await page.goto(BASE + "#/playground");
  await page.getByRole("tab", { name: tab, exact: true }).click();
  await page.waitForTimeout(300);
  const p = panel();
  const input = p.getByRole("combobox", { name: "Model" });
  if (!(await input.count())) {
    console.log(`${tab.padEnd(13)} ->`, (await p.locator("div.text-muted-foreground.text-sm").first().textContent())?.trim());
    continue;
  }
  await input.click();
  await page.waitForTimeout(300);
  const rows = await page.locator("[data-slot=combobox-item]").allTextContents();
  console.log(`${tab.padEnd(13)} (${rows.length}) shown as "${await input.inputValue()}":`, rows.map((r) => r.replace(/\s+/g, " ").trim()).join(" | "));
  if (tab === "Chat") await page.screenshot({ path: OUT + "dropdown-chat.png" });
  await page.keyboard.press("Escape");
}

// Speech: the user's failing case, then Kokoro
async function speak(modelName) {
  await page.goto(BASE + "#/playground");
  await page.getByRole("tab", { name: "Speech", exact: true }).click();
  const p = panel();
  if (modelName) {
    const input = p.getByRole("combobox", { name: "Model" });
    await input.click();
    await page.locator("[data-slot=combobox-item]", { hasText: modelName }).first().click();
  }
  await page.waitForTimeout(4000); // voices load on model change
  const voice = (await p.locator("button[data-slot=select-trigger]").first().textContent()).trim();
  await p.locator("textarea").first().fill("Hello from the inference server.");
  await p.getByRole("button", { name: /Generate|Speak/ }).first().click();
  await page.waitForFunction(() => document.querySelector("audio source[src]") || /error/i.test(document.querySelector("div.relative.flex-1 > div.h-full:not(.hidden)")?.innerText ?? ""), null, { timeout: 300_000 });
  const err = await p.getByText(/error/i).first().textContent().catch(() => null);
  console.log(`speech ${modelName || "(saved lfm3-omni)"} voice=${voice}:`, err ? `ERROR ${err}` : "audio OK");
}
await speak(null);
console.log("   voices offered:", await page.evaluate(() => JSON.parse(localStorage.getItem("playground-speech-voices-cache") || "{}")["lfm3-omni"]));
await page.screenshot({ path: OUT + "speech-lfm3.png" });
await speak("Kokoro");
console.log("page errors:", errors.length ? errors : "none");
await b.close();
