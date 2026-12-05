import { chromium } from "playwright-core";
const BASE = process.env.UI_BASE ?? "https://<server-host>.<tailnet>.ts.net/ui/";
const OUT = new URL(".", import.meta.url).pathname;
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const page = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(BASE);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("playground-selected-model", JSON.stringify("chat-qwen3.6-35b")); });
await page.goto(BASE + "#/playground");
await page.waitForTimeout(1000);
console.log("tabs:", (await page.getByRole("tab").allTextContents()).join(" | "));
console.log("panel visible:", await page.getByText("Controls", { exact: true }).first().isVisible(), "| gear gone:", !(await page.locator('button[title="Chat settings"]').count()));
await page.screenshot({ path: OUT + "chat-panel.png" });

// Thinking off + Schema with the Support ticket template via the dialog
await page.getByRole("radio", { name: "Off" }).click().catch(async () => page.getByText("Off", { exact: true }).first().click());
await page.getByText("Schema", { exact: true }).click();
await page.getByText("Edit", { exact: true }).first().click();
await page.getByRole("button", { name: "Support ticket triage" }).click();
await page.waitForTimeout(300);
const names = await page.locator('[role=dialog] input[placeholder="field_name"]').evaluateAll((els) => els.map((e) => e.value));
console.log("fields after template:", names.join(", "));
await page.locator('[role=dialog] input[placeholder="field_name"]').last().fill("language");
await page.screenshot({ path: OUT + "schema-dialog.png" });
await page.getByRole("button", { name: "Done" }).click();

const box = page.getByPlaceholder("Type a message...");
await box.fill("My package arrived broken and I was charged twice. Fix it today or I cancel! (written in English)");
await box.press("Enter");
await page.waitForSelector("text=/Matches the schema|schema problem|Not valid JSON/", { timeout: 300000 });
console.log("verdict:", await page.locator("text=/Matches the schema|schema problem|Not valid JSON/").first().textContent());
await page.screenshot({ path: OUT + "schema-reply.png" });

// Tools: text format, tools on, weather
await page.getByRole("button", { name: /New Chat/ }).click();
await page.getByText("Text", { exact: true }).click();
await page.getByRole("switch", { name: "Use tools" }).click();
await box.fill("What's the weather in Lisbon right now?");
await box.press("Enter");
await page.waitForSelector("text=/wants to call/", { timeout: 300000 });
console.log("tool form shown:", await page.locator("text=/wants to call/").textContent());
await page.getByRole("button", { name: "Sample result" }).click();
await page.getByRole("button", { name: /Send result/ }).click();
await page.waitForFunction(() => !document.querySelector("text") && document.body.innerText.match(/21|sunny/i), null, { timeout: 300000 });
await page.waitForTimeout(3000);
await page.screenshot({ path: OUT + "tool-reply.png" });
console.log("final reply mentions result:", /21|sunny/i.test(await page.locator("body").innerText()));

// narrow screen: panel hidden, toggle works
await page.setViewportSize({ width: 420, height: 900 });
await page.waitForTimeout(500);
console.log("narrow: controls button:", await page.getByRole("button", { name: /Controls/ }).isVisible());
console.log("page errors:", errors.length ? errors : "none");
await b.close();
