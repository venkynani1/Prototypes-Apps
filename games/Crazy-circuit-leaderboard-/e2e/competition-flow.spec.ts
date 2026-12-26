import { expect, test, type Page } from "@playwright/test";

/**
 * Full host + projector flow against a real database.
 * Requires a database plus DEMO_HOST_EMAIL / DEMO_HOST_PASSWORD for a host account
 * (`npm run seed:demo` creates it).
 */
const email = process.env.DEMO_HOST_EMAIL;
const password = process.env.DEMO_HOST_PASSWORD;
const configured = !!((process.env.DATABASE_URL || process.env.E2E_BASE_URL) && email && password);

test.skip(!configured, "Set DATABASE_URL (or E2E_BASE_URL), DEMO_HOST_EMAIL and DEMO_HOST_PASSWORD to run the end-to-end flow.");

const TEAMS = ["Alpha", "Beta", "Gamma", "Delta", "Echo", "Foxtrot"];
// R1 / R2 / Final (Order of Minds) — Alpha leads after round 2, Beta wins the final.
const SCORES: Record<string, [number, number, number | null]> = {
  Alpha: [90, 85, 60],
  Beta: [80, 90, 100],
  Gamma: [70, 75, 70],
  Delta: [60, 65, null],
  Echo: [0, 50, null],
  Foxtrot: [55, 40, null],
};

async function confirm(page: Page, name: string | RegExp) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

async function enterScores(page: Page, label: string, round: 0 | 1 | 2, teams = TEAMS) {
  for (const t of teams) {
    const v = SCORES[t][round];
    await page.getByLabel(`${label} score for ${t}`).fill(String(v));
  }
  // scores autosave; wait until every change is stored
  await expect(page.getByText("All changes saved")).toBeVisible({ timeout: 30_000 });
}

test("host runs a full competition and the projector follows", async ({ page, context }) => {
  // --- sign in ----------------------------------------------------------------
  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/host/);

  // --- setup ------------------------------------------------------------------
  await page.goto("/host/setup?new=1");
  const compName = `E2E ${Date.now()}`;
  await page.getByLabel("Competition name").fill(compName);
  await page.getByLabel("How many teams are participating?").fill(String(TEAMS.length));
  await page.getByRole("button", { name: "Generate" }).click();
  for (const [i, t] of TEAMS.entries()) await page.getByLabel(`Team ${i + 1} name`).fill(t);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByLabel("Round 1")).toHaveValue("Doodle Decode");
  await expect(page.getByLabel("Round 2")).toHaveValue("Convince the Captain");
  await expect(page.getByLabel("Final round")).toHaveValue("Order of Minds");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Start competition" }).click();
  await confirm(page, "Start competition");
  await expect(page).toHaveURL(/\/host\/round\/1/);

  const href = await page.getByRole("link", { name: /open projector/i }).getAttribute("href");
  const projectorUrl = href!;
  const projector = await context.newPage();
  await projector.goto(projectorUrl);
  await expect(projector.getByText("Let the competition begin")).toBeVisible();

  // --- round 1 ----------------------------------------------------------------
  await enterScores(page, "R1", 0);
  await expect(projector.getByText("Alpha")).toHaveCount(0); // nothing unpublished leaks
  await page.getByRole("button", { name: "Finish Round 1" }).click();
  await confirm(page, "Finish Round 1");
  await expect(page.getByText("Round locked", { exact: true })).toBeVisible();
  await expect(projector.getByText("Alpha")).toHaveCount(0); // finishing does not publish
  await page.getByRole("button", { name: "Display Round 1 leaderboard" }).click();
  await expect(projector.getByRole("heading", { name: "Doodle Decode" })).toBeVisible();
  await expect(projector.getByText("Alpha")).toBeVisible();

  // --- round 2 ----------------------------------------------------------------
  await page.getByRole("button", { name: /Next: Round 2/ }).click();
  await confirm(page, "Start Round 2");
  await expect(page).toHaveURL(/\/host\/round\/2/);
  await expect(projector.getByText("Round in progress")).toBeVisible();
  await enterScores(page, "R2", 1);
  await page.getByRole("button", { name: "Finish Round 2" }).click();
  await confirm(page, "Finish Round 2");
  await page.getByRole("button", { name: "Display Round 2 leaderboard" }).click();
  await expect(projector.getByRole("heading", { name: "Convince the Captain" })).toBeVisible();

  // projector refresh recovers the published state
  await projector.reload();
  await expect(projector.getByRole("heading", { name: "Convince the Captain" })).toBeVisible();

  // --- shortlist --------------------------------------------------------------
  await page.getByRole("button", { name: "Shortlist finalists" }).click();
  await confirm(page, "Shortlist finalists");
  await expect(page).toHaveURL(/\/host\/shortlist/);
  await expect(projector.getByText("Who makes the final?")).toBeVisible();
  await page.getByLabel("How many teams should qualify for the final round?").fill("3");
  await page.getByRole("button", { name: /Confirm 3 finalists/ }).click();
  await confirm(page, "Confirm shortlist");
  await page.getByRole("button", { name: "Reveal finalists" }).click();
  await confirm(page, "Start reveal");
  await page.getByRole("button", { name: /Reveal next/ }).click();
  await expect(projector.getByText("Gamma").first()).toBeVisible(); // lowest qualifier first (shortlist on R1+R2)
  await page.getByRole("button", { name: /Reveal all/ }).click();
  await expect(projector.getByText("Alpha").first()).toBeVisible();

  // --- final round: Order of Minds ---------------------------------------------
  await page.getByRole("button", { name: /Start Order of Minds/ }).click();
  await confirm(page, "Start final round");
  await expect(page).toHaveURL(/\/host\/final/);
  await enterScores(page, "Final", 2, ["Alpha", "Beta", "Gamma"]);
  await page.getByRole("button", { name: "Complete final round" }).click();
  await confirm(page, "Complete final round");
  await expect(projector.getByText("The scores are locked.")).toBeVisible();
  await expect(projector.getByText("Beta")).toHaveCount(0);

  // --- reveal -----------------------------------------------------------------
  await page.getByRole("link", { name: /Go to winner reveal/ }).click();
  await page.getByRole("button", { name: "Reveal final leaderboard" }).click();
  await confirm(page, "Start the reveal");
  await page.getByRole("button", { name: /Start the rankings|Reveal next/ }).click();
  await page.getByRole("button", { name: /Reveal next/ }).click();
  await expect(projector.getByText("Champion — still locked")).toBeVisible();
  await expect(projector.getByText("Beta")).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal champion" }).click();
  await confirm(page, "Reveal champion");
  await expect(projector.getByText("CRAZY CIRCUIT CHAMPIONS")).toBeVisible();
  await expect(projector.getByRole("heading", { name: "Beta" })).toBeVisible();

  // projector refresh during the celebration
  await projector.reload();
  await expect(projector.getByRole("heading", { name: "Beta" })).toBeVisible();

  // --- export -----------------------------------------------------------------
  const id = new URL(projectorUrl, "http://x").searchParams.get("c");
  const csv = await page.request.get(`/api/export/${id}?type=full`);
  expect(csv.status()).toBe(200);
  const text = await csv.text();
  expect(text).toContain("Round 1 - Doodle Decode");
  expect(text).toContain("Beta,80,90,170,Qualified,100,270,1");
});
