import { expect, test, type Page } from "@playwright/test";
import type { ApiSchema } from "@/lib/api/client";
import { mockOnboarding, user } from "./onboarding-fixture";

type WireMessage = ApiSchema["MessageResponse"];
async function journalFixture(page: Page) {
  await mockOnboarding(page, true, true);
  const scanId = "33333333-3333-4333-8333-333333333333";
  const scanThreadId = "44444444-4444-4444-8444-444444444444";
  const timestamp = "2026-11-30T08:00:00Z";
  const answer: ApiSchema["AnswerResult"] = { task: "question_answering", status: "answered", answer: "Look at both sides of the leaf and note what changes.", confidence: "low", context_used: ["conversation"], weather_summary: null, next_steps: ["Keep a note of what you see."], warnings: ["Check the product label and your local rules before using any chemical."], follow_up_questions: [], refusal: null };
  const scan: ApiSchema["ScanDetail"] = { id: scanId, user_id: user.id, subject: "crop", subject_type: "cassava", farm_id: null, unit_id: null, status: "done", prompt_version: "2", model: "test", created_at: timestamp, result: { task: "scan_analysis", status: "completed", overall_confidence: "low", likely_causes: [{ name: "Possible leaf damage", confidence: "low", reasoning: "Visible leaf edges" }], observations: ["Leaf edges need a closer look."], next_steps: [], follow_up_questions: [], weather_relevance: null, needs_better_photo: false, better_photo_hint: null, protective_gear_warning: null, pollinator_warning: null, label_notice: answer.warnings[0], expert_referral: null, suggested_record: null, refusal: null, disclaimer_version: "1" } };
  const threads = new Map<string, ApiSchema["ThreadResponse"]>();
  const messages = new Map<string, WireMessage[]>();
  const records: ApiSchema["RecordResponse"][] = [];
  let requests = 0;
  let uploadedPhotos = 0;
  const photoKey = `scans/${user.id}/${crypto.randomUUID().replaceAll("-", "")}.webp`;
  let failOnce = false;
  await page.context().route(/\/api\/v1\/(scans|records|assistant)(?:[/?]|$)/, async route => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname.replace("/api/v1", "");
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,PUT,OPTIONS" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path === "/records/timeline") return route.fulfill({ headers, json: { items: [{ kind: "scan", id: scan.id, occurred_at: scan.created_at, scan, record: null }, ...records.map(record => ({ kind: "log", id: record.id, occurred_at: record.occurred_at, record, scan: null }))], next_cursor: null } });
    if (path === "/scans/photos") {
      expect(req.headers().authorization).toMatch(/^Bearer /);
      expect(req.headers()["content-type"]).toBe("application/octet-stream");
      expect(req.postDataBuffer()?.subarray(8, 12).toString()).toBe("WEBP");
      uploadedPhotos++;
      return route.fulfill({ status: 201, headers, json: { key: photoKey } });
    }
    if (path === "/scans") return route.fulfill({ headers, json: [scan] });
    if (path === `/scans/${scanId}`) return route.fulfill({ headers, json: scan });
    if (path === `/scans/${scanId}/conversation`) {
      threads.set(scanThreadId, { id: scanThreadId, user_id: user.id, scan_id: scanId, title: "cassava scan", farm_id: null, unit_id: null, created_at: timestamp, updated_at: timestamp });
      return route.fulfill({ headers, json: threads.get(scanThreadId) });
    }
    if (path === "/assistant/threads") {
      if (req.method() === "POST") { const id = req.postDataJSON().client_id; if (!threads.has(id)) threads.set(id, { id, user_id: user.id, scan_id: null, title: "Crop question", farm_id: null, unit_id: null, created_at: timestamp, updated_at: timestamp }); return route.fulfill({ status: 201, headers, json: threads.get(id) }); }
      return route.fulfill({ headers, json: [...threads.values()] });
    }
    const match = path.match(/^\/assistant\/threads\/([^/]+)\/messages$/);
    if (match) {
      if (!threads.has(match[1])) return route.fulfill({ status: 404, headers, json: { detail: "Not found" } });
      if (req.method() === "GET") {
        const history = messages.get(match[1]) || [];
        const end = url.searchParams.get("before") ? history.findIndex(message => message.id === url.searchParams.get("before")) : history.length;
        return route.fulfill({ headers, json: history.slice(Math.max(0, end - 50), end) });
      }
      requests++;
      if (failOnce) { failOnce = false; return route.fulfill({ status: 503, headers, json: { detail: "Unavailable" } }); }
      const body = req.postDataJSON(); const history = messages.get(match[1]) || [];
      if (!history.some(message => message.client_id === body.client_id)) {
        for (const role of ["user", "assistant"] as const) history.push({ id: crypto.randomUUID(), thread_id: match[1], role, body: role === "user" ? body.text : answer.answer, client_id: body.client_id, state: "sent", attachments: role === "user" ? body.image_keys ?? null : null, safety: null, result: role === "assistant" ? answer : null, created_at: timestamp, feedback: null });
      }
      messages.set(match[1], history);
      return route.fulfill({ headers, json: answer });
    }
    if (path === "/records") {
      if (req.method() === "POST") { const body = req.postDataJSON(); if (!records.some(row => row.client_id === body.client_id)) records.push({ ...body, id: crypto.randomUUID(), status: "saved", source: "manual", created_at: timestamp, updated_at: timestamp }); return route.fulfill({ status: 201, headers, json: records.at(-1) }); }
      return route.fulfill({ headers, json: records });
    }
    return route.fulfill({ status: 404, headers, json: {} });
  });
  return { seedHistory: (threadId: string) => { messages.set(threadId, Array.from({ length: 126 }, (_, index) => ({ id: crypto.randomUUID(), thread_id: threadId, role: index % 2 ? "assistant" as const : "user" as const, body: `Archived message ${index}`, client_id: crypto.randomUUID(), state: "sent" as const, attachments: null, safety: null, result: null, feedback: null, created_at: new Date(Date.parse(timestamp) + index * 1000).toISOString() }))); }, scanId, records, uploadedPhotos: () => uploadedPhotos, fail: () => { failOnce = true; }, requests: () => requests };
}

test("reopens a scan conversation from Records and retains its answer", async ({ page }, testInfo) => {
  const data = await journalFixture(page);
  await page.goto("/records");
  await expect(page.getByRole("link", { name: /Possible leaf damage/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("records.png") });
  await page.getByRole("link", { name: /Possible leaf damage/ }).click();
  await page.getByRole("link", { name: "Ask about this scan", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Ask a follow-up…" });
  await input.fill("What should I watch for next?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Look at both sides of the leaf and note what changes.", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("conversation.png") });
  await page.reload();
  await expect(page.getByText("What should I watch for next?", { exact: true })).toBeVisible();
  await page.goto("/records");
  await page.getByRole("tab", { name: "AI conversations", exact: true }).click();
  await page.getByRole("link", { name: /cassava scan/ }).click();
  await expect(page).toHaveURL(new RegExp(data.scanId));
  await expect(page.getByText("Look at both sides of the leaf and note what changes.", { exact: true })).toBeVisible();
  expect(data.requests()).toBe(1);
});

test("sends a photo directly from a legacy crop link and reopens the saved answer", async ({ page, context }) => {
  const data = await journalFixture(page);
  await page.goto("/scan?subject=crop");
  await expect(page).toHaveURL(/\/ask\?subject=crop/);
  await expect(page.getByRole("textbox", { name: "Ask ThinkBee anything…" })).toBeEnabled();
  await context.setOffline(true);
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Add photos" }).click(),
  ]);
  await picker.setFiles("public/photos/glossy-leaves.webp");
  await expect(page.getByRole("img", { name: "glossy-leaves.webp" })).toBeVisible();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("What visible signs should I check in these crop photos?", { exact: true })).toBeVisible();
  expect(data.uploadedPhotos()).toBe(0);
  await context.setOffline(false);
  await expect(page.getByText("Confidence: Low")).toBeVisible();
  expect(data.uploadedPhotos()).toBe(1);
  await page.reload();
  await expect(page.getByText("1 attached photo", { exact: true })).toBeVisible();
  await expect(page.getByText("Check the product label and your local rules before using any chemical.")).toBeVisible();
  expect(data.requests()).toBe(1);
});

test.describe("installed assistant", () => {
  test.use({ serviceWorkers: "allow" });

  test("restores an unsent draft when its new conversation URL reloads offline", async ({ page, context }) => {
    await journalFixture(page);
    await page.goto("/ask");
    const input = page.getByRole("textbox", { name: "Ask ThinkBee anything…" });
    await expect(input).toBeEnabled();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await input.fill("Can I check this hive tomorrow?");
    await expect.poll(() => privateJournalCount(page, "drafts")).toBe(1);
    const conversationUrl = page.url();
    await context.setOffline(true);
    await page.reload();
    await expect(input).toHaveValue("Can I check this hive tomorrow?");
    await expect(page).toHaveURL(conversationUrl);
  });
});

test("queues a general question offline and safely retries a failed answer", async ({ page, context }) => {
  const data = await journalFixture(page);
  await page.goto("/ask");
  const input = page.getByRole("textbox", { name: "Ask ThinkBee anything…" });
  await expect(input).toBeEnabled();
  await context.setOffline(true);
  await input.fill("Why are the leaves curling?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Why are the leaves curling?", { exact: true })).toBeVisible();
  expect(data.requests()).toBe(0);
  data.fail(); await context.setOffline(false);
  await expect(page.getByText("We couldn’t get an answer. Your question is saved. Retry when you’re ready.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).last().click();
  await expect(page.getByText("Look at both sides of the leaf and note what changes.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Why are the leaves curling?", { exact: true })).toBeVisible();
  expect(data.requests()).toBe(2);
});

test("saves a confirmed field log locally while offline and syncs it once", async ({ page, context }) => {
  const data = await journalFixture(page);
  await page.goto("/records/log");
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await expect(page.getByRole("button", { name: "Confirm and save log", exact: true })).toBeEnabled();
  await title.fill("Observed the lower leaves");
  await page.getByRole("textbox", { name: "Your notes", exact: true }).fill("No treatment applied.");
  await page.getByRole("button", { name: "Confirm and save log", exact: true }).click();
  await expect(page.getByText("Check the title, date and confirmation before saving.", { exact: true })).toBeVisible();
  expect(data.records).toHaveLength(0);
  await page.goto("/records");
  await page.getByRole("link", { name: /Observed the lower leaves[\s\S]*Draft/ }).click();
  await expect(title).toHaveValue("Observed the lower leaves");
  await context.setOffline(true);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Confirm and save log", exact: true }).click();
  await expect(page).toHaveURL(/\/records$/);
  await expect(page.getByRole("heading", { name: "Observed the lower leaves", exact: true })).toBeVisible();
  expect(data.records).toHaveLength(0);
  await context.setOffline(false);
  await expect.poll(() => data.records.length).toBe(1);
  await expect(page.getByRole("link", { name: /Observed the lower leaves/ })).toBeVisible();
});

async function privateJournalCount(page: Page, store: string): Promise<number> {
  return page.evaluate(storeName => new Promise<number>((resolve, reject) => {
    const opened = indexedDB.open("thinkbee-journal");
    opened.onerror = () => reject(opened.error);
    opened.onsuccess = () => {
      const db = opened.result;
      const count = db.transaction(storeName).objectStore(storeName).count();
      count.onsuccess = () => { db.close(); resolve(count.result); };
      count.onerror = () => { db.close(); reject(count.error); };
    };
  }), store);
}

test("sign-out clears private journal snapshots and question drafts", async ({ page }) => {
  await journalFixture(page);
  await page.goto("/records");
  await expect(page.getByRole("link", { name: /Possible leaf damage/ })).toBeVisible();
  await page.goto("/ask");
  await page.getByRole("textbox", { name: "Ask ThinkBee anything…" }).fill("Private unsent question");
  await expect.poll(() => privateJournalCount(page, "drafts")).toBe(1);
  expect(await privateJournalCount(page, "snapshots")).toBeGreaterThan(0);
  await page.goto("/me");
  await page.getByRole("button", { name: "Sign out on this device", exact: true }).click();
  await page.getByRole("button", { name: "Discard drafts and sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  for (const store of ["snapshots", "jobs", "drafts"]) expect(await privateJournalCount(page, store)).toBe(0);
});

test("can reopen the start of a conversation with more than one hundred messages", async ({ page }) => {
  const data = await journalFixture(page);
  await page.goto("/ask");
  await page.getByRole("textbox", { name: "Ask ThinkBee anything…" }).fill("Start this conversation");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Look at both sides of the leaf and note what changes.", { exact: true })).toBeVisible();
  const threadId = new URL(page.url()).searchParams.get("threadId")!;
  data.seedHistory(threadId);
  await page.reload();
  await expect(page.getByText("Archived message 125", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Earlier messages", exact: true }).click();
  await expect(page.getByText("Archived message 75", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Earlier messages", exact: true }).click();
  await expect(page.getByText("Archived message 0", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Latest messages", exact: true }).click();
  await expect(page.getByText("Archived message 125", { exact: true })).toBeVisible();
});

test("finds an unsent general question in Records after leaving its screen", async ({ page }) => {
  await journalFixture(page);
  await page.goto("/ask");
  await page.getByRole("textbox", { name: "Ask ThinkBee anything…" }).fill("A question to return to later");
  await expect.poll(() => privateJournalCount(page, "drafts")).toBe(1);
  await page.goto("/records");
  await page.getByRole("tab", { name: "AI conversations", exact: true }).click();
  await page.getByRole("link", { name: /A question to return to later/ }).click();
  await expect(page.getByRole("textbox", { name: "Ask ThinkBee anything…" })).toHaveValue("A question to return to later");
});
