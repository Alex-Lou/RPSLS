import { expect, type Page } from "@playwright/test";

/** Splash → profil aléatoire → invité : arrive sur le menu des modes. */
export async function enterAsGuest(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByText(/tap to continue/i).waitFor();
  const { width, height } = page.viewportSize()!;
  await page.mouse.click(width / 2, height / 2);
  await page.getByRole("button", { name: /Skip · random/ }).click();
  await page.getByRole("button", { name: /Continue as guest/ }).click();
  await expect(page.getByText(/choose your battle/i)).toBeVisible();
}

/** Joue `pick` tant que l'écran de fin n'est pas affiché (au plus `budgetMs`). */
export async function playUntilEnd(page: Page, pick: () => Promise<void>, budgetMs = 100_000): Promise<string> {
  const end = page.locator("[data-match-end]");
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline && !(await end.isVisible())) {
    await pick();
    await page.waitForTimeout(300);
  }
  await expect(end).toBeVisible();
  return (await end.getAttribute("data-match-end")) ?? "";
}
