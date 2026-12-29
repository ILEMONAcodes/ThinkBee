import { expect, test } from "@playwright/test";

import { mockOnboarding, disableAppLock } from "./onboarding-fixture";

test.beforeEach(async ({ page, context }) => {
  console.log("[TEST] Before mockOnboarding, context:", !!context);
  disableAppLock(context);
  await mockOnboarding(page, true, true);
});

test("navigation, target sizes and empty Home", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => console.log("[PAGE CONSOLE]", msg.type(), msg.text()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your farm dashboard");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 }).first()).toHaveText("Check today");
  const community = main.getByRole("region", { name: "Community Chat" });
  await expect(community).toHaveCSS("background-color", "rgb(252, 153, 0)");
  const communityLink = community.getByRole("link", { name: "Join Conversations", exact: true });
  await expect(communityLink).toHaveAttribute("href", "/chats");
  await expect(main.getByRole("link", { name: "Records and reminders" })).toHaveAttribute("href", "/records");
  await expect(main.getByRole("link", { name: /Inspect your hive frames/ })).toHaveAttribute("href", "/ask?subject=hive");
  const crops = main.getByRole("link", { name: "Crops", exact: true });
  await expect(crops).toHaveAttribute("href", "/ask?subject=crop");
  await expect(main.getByRole("link", { name: "View Records" })).toHaveAttribute("href", "/records");
  await expect(main.getByRole("heading", { name: "Quick Actions" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Ask ThinkBee", exact: true })).toHaveAttribute("href", "/ask");
  await expect(main.getByRole("link", { name: "Farm History & Logbook" })).toHaveAttribute("href", "/records");
  await expect(main.getByRole("link", { name: "Community & Peer Advice" })).toHaveAttribute("href", "/chats");
  await expect(main.getByRole("heading", { name: "Activity & History" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Open Logbook" })).toHaveAttribute("href", "/records");
  expect(await page.locator("h1").evaluate((heading) => getComputedStyle(heading).fontFamily)).toMatch(/fraunces/i);
  expect(await page.locator("body").evaluate((body) => getComputedStyle(body).fontFamily)).toMatch(/inter/i);
  const mobile = info.project.name.startsWith("mobile");
  const nav = page.locator(mobile ? ".mobile-navigation" : ".rail-destinations");
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link")).toHaveCount(5);
  for (const link of await nav.getByRole("link").all()) {
    const box = await link.boundingBox();
    // Layout can report a 48px target a tiny fraction under 48.
    expect(box?.width).toBeGreaterThan(47.99);
    expect(box?.height).toBeGreaterThan(47.99);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("home.png"), fullPage: true, animations: "disabled" });
  await crops.click();
  await expect(page.getByRole("heading", { name: "Ask ThinkBee" })).toBeVisible();
  const composer = page.getByRole("textbox", { name: "Ask ThinkBee anything…" });
  await expect(composer).toBeEnabled();
  await page.getByRole("button", { name: /Check a crop/ }).click();
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue("Can you help me check what’s affecting my crop?");
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await nav.getByRole("link", { name: "Records", exact: true }).click();
  await expect(page).toHaveURL(/\/records$/);
  await expect(page.getByRole("heading", { name: "Records", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ask ThinkBee", exact: true }).first()).toHaveAttribute("href", "/ask");
  await page.screenshot({ path: info.outputPath("records.png"), animations: "disabled" });
  await expect(nav.getByRole("link", { name: "Records", exact: true })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Me", exact: true }).click();
  await expect(page.getByRole("group", { name: "Appearance" })).toBeVisible();
  await nav.getByRole("link", { name: "Ask ThinkBee", exact: true }).click();
  await expect(page).toHaveURL(/\/ask\?threadId=/);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Ask ThinkBee" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Inspect a hive/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Check a crop/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add photos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Take a photo" })).toBeVisible();
  await expect(composer).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("ask-thinkbee.png"), animations: "disabled" });
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  expect(errors).toEqual([]);
});

test("Home and Me show the signed-in farmer and saved farm", async ({ page }, info) => {
  const id = crypto.randomUUID();
  const timestamp = "2026-11-07T00:00:00Z";
  const account = await mockOnboarding(page, true, true);
  account.farms.set(id, {
    id,
    client_id: id,
    name: "North Field & Apiary",
    kind: "both",
    created_at: timestamp,
    updated_at: timestamp,
  });
  await page.goto("/");
  await expect(page.getByText("Hello, AdaFarm")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "North Field & Apiary" })).toBeVisible();
  const nav = page.locator(info.project.name.startsWith("mobile") ? ".mobile-navigation" : ".rail-destinations");
  await nav.getByRole("link", { name: "Me", exact: true }).click();
  await expect(page.getByRole("heading", { name: "AdaFarm", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "My farms" }).getByText("North Field & Apiary")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out on this device" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Set up a PIN" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("me.png"), fullPage: true, animations: "disabled" });
});

test("keyboard skip link, reduced motion and tablet rail", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const skipLink = page.getByRole("link", { name: "Skip to content" });
  await expect(skipLink).toBeAttached();
  await page.keyboard.press("Tab");
  await expect(skipLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  await page.setViewportSize({ width: 834, height: 1112 });
  const home = page.locator(".rail-destinations").getByRole("link", { name: "Home", exact: true });
  await home.focus();
  await expect(page.locator(".desktop-rail")).toHaveCSS("width", "264px");
  await page.getByRole("button", { name: "Pin sidebar", exact: true }).click();
  await page.locator("h1").click();
  await expect(page.locator(".shell-main")).toHaveCSS("margin-left", "264px");
  await page.reload();
  await expect(page.getByRole("button", { name: "Unpin sidebar", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Unpin sidebar", exact: true }).click();
  await expect(page.locator(".shell-main")).toHaveCSS("margin-left", "88px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
