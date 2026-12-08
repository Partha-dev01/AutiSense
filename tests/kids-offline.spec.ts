import { test, expect, type BrowserContext, type Page } from "@playwright/test";

// Sign-in is answered in the browser, so these tests need no server session.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

async function signIn(context: BrowserContext) {
  const net = { offline: false };
  await context.route("**/api/**", (route) => {
    if (net.offline) return route.abort("internetdisconnected");
    if (route.request().url().includes("/api/auth/session")) {
      return route.fulfill({ json: { authenticated: true, user: { id: "test", email: "", name: "Test", picture: "" } } });
    }
    return route.fulfill({ status: 503, json: {} });
  });
  return {
    goOffline: async () => {
      net.offline = true;
      await context.setOffline(true);
    },
  };
}

async function passGrownUpCheck(page: Page) {
  const question = page.getByLabel(/What is \d+ × \d+\?/);
  const text = (await page.getByText(/What is \d+ × \d+\?/).textContent()) ?? "";
  const [a, b] = (text.match(/\d+/g) ?? []).map(Number);
  await question.fill(String(a * b));
  await page.getByRole("button", { name: "Open" }).click();
}

test("games and kid pages open offline after one visit to the dashboard", async ({ page, context }) => {
  test.setTimeout(120_000);
  const { goOffline } = await signIn(context);
  await page.goto("/kid-dashboard");
  await page.waitForFunction(() => localStorage.getItem("autisense-offline-saved"), null, { timeout: 60_000 });
  await goOffline();

  // A page that was never saved proves that the network is really gone.
  await page.goto("/kid-dashboard/reports");
  await expect(page).toHaveURL(/\/offline\?from=%2Fkid-dashboard%2Freports/);
  await expect(page.getByRole("link", { name: "Memory" })).toBeVisible();

  for (const [path, heading] of [
    ["/kid-dashboard", "Hi,"],
    ["/kid-dashboard/my-day", "My Day"],
    ["/kid-dashboard/games", "All Games"],
    ["/kid-dashboard/games/bubble-pop", "Bubble Pop"],
    ["/games/breathing", "Calm Breathing"],
    ["/games/sorting", "Category Sorting"],
  ]) {
    await page.goto(path);
    await expect(page.locator("h1")).toContainText(heading);
    expect(new URL(page.url()).pathname).toBe(path);
  }
  await expect(page.getByRole("status").filter({ hasText: "offline" })).toBeVisible();
});

test("the camera worker starts when its script comes from the service worker", async ({ page, context }) => {
  test.setTimeout(180_000);
  await signIn(context);
  await page.goto("/kid-dashboard/detection");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // Wait until the page and the worker script are saved, then open it again.
  await page.waitForFunction(async () => {
    const files = await (await caches.open("autisense-static-v1")).keys();
    return files.some((f) => f.url.includes("turbopack-worker"));
  }, null, { timeout: 60_000 }).catch(() => {});
  await page.reload();
  await page.waitForFunction(async () => {
    const files = await (await caches.open("autisense-static-v1")).keys();
    return files.some((f) => f.url.includes("turbopack-worker"));
  }, null, { timeout: 60_000 });
  await page.reload();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByRole("button", { name: /start/i }).first().click();
  await expect(page.getByText("Live", { exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/Worker error/)).toHaveCount(0);
});

test("My Day: plan behind the grown-up check, ticks survive a reload", async ({ page, context }) => {
  await signIn(context);
  await page.goto("/kid-dashboard/my-day");
  await page.getByRole("button", { name: "Plan the day" }).click();
  await expect(page.getByText("Ask a grown-up")).toBeVisible();
  await passGrownUpCheck(page);
  await page.getByRole("button", { name: "Morning" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Wake up, not done yet" }).click();
  await expect(page.getByLabel("First and then")).toContainText("Toilet");
  await expect(page.getByRole("button", { name: "Wake up, done" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Wake up, done" })).toBeVisible();
});

test("Calm settings apply to the play area and not to the screening", async ({ page, context }) => {
  await signIn(context);
  await page.goto("/kid-dashboard/settings");
  await passGrownUpCheck(page);
  await page.getByRole("switch", { name: "Less movement" }).click();
  await page.getByRole("switch", { name: "Clocks and countdowns" }).click();

  await page.goto("/kid-dashboard/games/bubble-pop");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "less");
  await expect(page.getByText("take all the time you like")).toBeVisible();

  const duration = (selector: string) =>
    page.locator(selector).first().evaluate((e) => parseFloat(getComputedStyle(e).animationDuration));
  expect(await duration(".fade")).toBeLessThan(0.001);
  await page.goto("/intake/motor");
  expect(await duration(".screening .fade")).toBeGreaterThan(0.1);
});
