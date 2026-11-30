import { expect, test, type Page } from "@playwright/test";
import { enterAsGuest, playUntilEnd } from "./guest";

const OUTCOMES = ["win", "loss", "draw"];

async function playClassicRound(page: Page): Promise<void> {
  const next = page.getByRole("button", { name: /Next round|See results/ });
  if (await next.isVisible().catch(() => false)) {
    await next.click({ timeout: 2_000 }).catch(() => {});
    return;
  }
  const rock = page.getByRole("button", { name: "Rock", exact: true });
  if ((await rock.isVisible()) && (await rock.isEnabled())) await rock.click({ timeout: 2_000 }).catch(() => {});
}

test("plays a classic training match against the CPU to the end screen", async ({ page }) => {
  await enterAsGuest(page);
  await page.getByRole("button", { name: /^Training/ }).click();
  await page.getByRole("button", { name: /^Classic$/ }).click();
  await page.getByRole("button", { name: /^Play/ }).click();
  expect(OUTCOMES).toContain(await playUntilEnd(page, () => playClassicRound(page)));
});

test("plays a Classé duel against the CPU to the end screen", async ({ page }) => {
  await enterAsGuest(page);
  await page.getByRole("button", { name: /^Ranked/ }).click();
  await page.getByRole("button", { name: /vs CPU/ }).click();
  await page.getByRole("button", { name: /Guard/ }).click();
  await page.getByRole("button", { name: /Counter/ }).click();
  await page.getByRole("button", { name: /^Start/ }).click();
  expect(OUTCOMES).toContain(await playUntilEnd(page, () => playClassicRound(page)));
});

test("plays a Constellation match against the CPU to the end screen", async ({ page }) => {
  await enterAsGuest(page);
  await page.getByRole("button", { name: /^Constellation NEW/ }).click();
  await page.getByRole("button", { name: /^Play/ }).click();
  const outcome = await playUntilEnd(page, async () => {
    const pickRock = page.getByRole("button", { name: "Play Rock" });
    if (!(await pickRock.isVisible().catch(() => false))) return;
    for (let i = 0; i < 3; i++) await pickRock.click({ timeout: 2_000 }).catch(() => {});
    await page.getByRole("button", { name: /Lock all 3 picks/ }).click({ timeout: 2_000 }).catch(() => {});
  });
  expect(OUTCOMES).toContain(outcome);
});
