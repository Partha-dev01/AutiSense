import { test, expect, type BrowserContext, type Page } from "@playwright/test";

// What leaves the device, and when. Sign-in and the upload are answered in the
// browser, so nothing reaches a server.
test.use({
  permissions: ["camera"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

async function signIn(context: BrowserContext) {
  const net = { offline: false, uploadStatus: 200 };
  const sent: string[] = [];
  const bodies: string[] = [];
  await context.route("**/api/**", (route) => {
    if (net.offline) return route.abort("internetdisconnected");
    const url = route.request().url();
    if (url.includes("/api/auth/session")) {
      return route.fulfill({ json: { authenticated: true, user: { id: "test", email: "", name: "Test", picture: "" } } });
    }
    if (url.includes("/api/sync")) {
      if (net.uploadStatus === 200) sent.push(route.request().postDataJSON().session.id);
      bodies.push(route.request().postData() ?? "");
      return route.fulfill({ status: net.uploadStatus, json: {} });
    }
    return route.fulfill({ status: 503, json: {} });
  });
  return { net, sent, bodies };
}

/** Puts a screening on the device, the way the child-profile step does. */
async function addScreening(page: Page, id: string, status: "in_progress" | "completed" = "in_progress") {
  await page.evaluate(
    async ({ id, status }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("AutiSenseDB");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction(["sessions", "syncQueue"], "readwrite");
      const now = Date.now();
      tx.objectStore("sessions").add({
        id, userId: "anon-test", childName: "Secret Name", ageMonths: 40, language: "en", gender: "other",
        createdAt: now, completedAt: status === "completed" ? now : null, status, synced: false,
      });
      tx.objectStore("syncQueue").add({ sessionId: id, queuedAt: now, retryCount: 0 });
      await new Promise((resolve) => { tx.oncomplete = resolve; });
      db.close();
      localStorage.setItem("autisense-current-session-id", id);
    },
    { id, status },
  );
}

async function openHome(page: Page) {
  await page.clock.install();
  await page.goto("/kid-dashboard");
  await expect(page.locator("h1")).toContainText("Hi,");
  await expect(page.getByText("My Day").first()).toBeVisible(); // the database is open
}

/** The last screening step, up to the summary. Its 30 seconds are skipped. */
async function finishScreening(page: Page, saveToCloud: boolean) {
  await page.goto("/intake/video-capture");
  await page.getByRole("button", { name: /Start Video Analysis/ }).click();
  await expect(page.getByText("Camera: OK")).toBeVisible();
  await page.clock.fastForward(31_000);
  const box = page.getByRole("checkbox", { name: /Save anonymised results to cloud/ });
  await box.setChecked(saveToCloud);
  await page.getByRole("button", { name: /View Summary/ }).click();
  await expect(page.locator("h1")).toContainText("screening summary");
}

async function passGrownUpCheck(page: Page) {
  const text = (await page.getByText(/What is \d+ × \d+\?/).textContent()) ?? "";
  const [a, b] = (text.match(/\d+/g) ?? []).map(Number);
  await page.getByLabel(/What is \d+ × \d+\?/).fill(String(a * b));
  await page.getByRole("button", { name: "Open" }).click();
}

test("a screening kept on the device is not sent with a later one", async ({ page, context }) => {
  const { sent, bodies } = await signIn(context);
  await openHome(page);

  await addScreening(page, "abandoned");
  await addScreening(page, "kept-here");
  await finishScreening(page, false);
  await page.waitForTimeout(1000);
  expect(sent).toEqual([]);

  await addScreening(page, "shared");
  await finishScreening(page, true);
  await expect(page.getByText("Results saved to cloud")).toBeVisible();
  expect(sent).toEqual(["shared"]);
  expect(bodies.join()).not.toContain("Secret Name");
});

test("a screening finished offline waits until a grown-up says yes", async ({ page, context }) => {
  const { net, sent } = await signIn(context);
  await openHome(page);
  await expect(page.getByText(/waiting/)).toHaveCount(0);

  await addScreening(page, "offline-one");
  net.uploadStatus = 503; // reaching the site, but not the upload
  await finishScreening(page, true);
  await expect(page.getByText(/Saved on this device/)).toBeVisible();
  await expect(page.getByText("Results saved to cloud")).toHaveCount(0);

  net.uploadStatus = 200;
  await openHome(page);
  await expect(page.getByText("1 screening is waiting")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(sent).toEqual([]); // nothing goes out before the answer

  await page.getByRole("button", { name: "Upload" }).click();
  await passGrownUpCheck(page);
  await expect(page.getByText("Uploaded. Thank you!")).toBeVisible();
  expect(sent).toEqual(["offline-one"]);

  await openHome(page);
  await expect(page.getByText(/waiting/)).toHaveCount(0);
});

test("a grown-up can keep waiting screenings on the device for good", async ({ page, context }) => {
  const { sent } = await signIn(context);
  await openHome(page);
  await addScreening(page, "one", "completed");
  await addScreening(page, "two", "completed");
  await addScreening(page, "not-finished");

  await openHome(page);
  await expect(page.getByText("2 screenings are waiting")).toBeVisible();
  await page.getByRole("button", { name: "Keep on this device" }).click();
  await passGrownUpCheck(page);
  await expect(page.getByText(/waiting/)).toHaveCount(0);

  await openHome(page);
  await expect(page.getByText(/waiting/)).toHaveCount(0);
  expect(sent).toEqual([]);
});

test("a failed upload says so and can be tried again", async ({ page, context }) => {
  const { net, sent } = await signIn(context);
  await openHome(page);
  await addScreening(page, "one", "completed");
  await openHome(page);

  net.uploadStatus = 500;
  await page.getByRole("button", { name: "Upload" }).click();
  await passGrownUpCheck(page);
  await expect(page.getByText(/didn't work/)).toBeVisible();

  net.uploadStatus = 200;
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText("Uploaded. Thank you!")).toBeVisible();
  expect(sent).toEqual(["one"]);
});
