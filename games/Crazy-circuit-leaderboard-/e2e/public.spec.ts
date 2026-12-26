import { expect, test } from "@playwright/test";

test.describe("public pages", () => {
  test("landing page explains the flow with the official round names", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Every point");
    for (const name of ["Doodle Decode", "Convince the Captain", "Order of Minds"]) {
      await expect(page.getByRole("heading", { name })).toBeVisible();
    }
  });

  test("host routes are never reachable without signing in", async ({ page }) => {
    for (const path of ["/host", "/host/setup", "/host/round/1", "/host/shortlist", "/host/final", "/host/results"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/(login|setup-required)/);
    }
  });

  test("export API refuses anonymous requests", async ({ request }) => {
    const res = await request.get("/api/export/00000000-0000-4000-8000-000000000000?type=full");
    expect([401, 503]).toContain(res.status());
    expect(res.headers()["content-type"] ?? "").not.toContain("text/csv");
  });

  test("projector has no host controls", async ({ page }) => {
    await page.goto("/display");
    await expect(page.getByRole("button", { name: /finish|save|reveal|shortlist/i })).toHaveCount(0);
    await expect(page.locator("input")).toHaveCount(0);
  });
});
